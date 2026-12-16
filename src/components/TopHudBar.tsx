import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Compass,
  FastForward,
  Grid3x3,
  LayoutGrid,
  MessageSquareHeart,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { computeCityEconomySummary } from "../state/cityStore";
import type { CityAlertItem } from "../state/cityAlerts";
import type { CityRegionState, SimSpeed } from "../types/city";

interface TopHudBarProps {
  region: CityRegionState;
  alerts: CityAlertItem[];
  activeRequestCount: number;
  readyRequestCount: number;
  simSpeed: SimSpeed;
  zoningOverlay: boolean;
  plannerOpen: boolean;
  requestsOpen: boolean;
  overviewOpen: boolean;
  guideOpen: boolean;
  journalOpen: boolean;
  sfxMuted: boolean;
  onChangeSimSpeed: (speed: SimSpeed) => void;
  onToggleMute: () => void;
  onToggleGuide: () => void;
  onTogglePlots: () => void;
  onTogglePlanner: () => void;
  onToggleRequests: () => void;
  onToggleTownHall: () => void;
  onToggleJournal: () => void;
  onOpenAlertOverview: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function TopHudBar({
  region,
  alerts,
  activeRequestCount,
  readyRequestCount,
  simSpeed,
  zoningOverlay,
  plannerOpen,
  requestsOpen,
  overviewOpen,
  guideOpen,
  journalOpen,
  sfxMuted,
  onChangeSimSpeed,
  onToggleMute,
  onToggleGuide,
  onTogglePlots,
  onTogglePlanner,
  onToggleRequests,
  onToggleTownHall,
  onToggleJournal,
  onOpenAlertOverview,
  stopCanvasPropagation,
}: TopHudBarProps) {
  const moneyText =
    region.metrics.cash < 0
      ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
      : `$${region.metrics.cash.toLocaleString()}`;

  const economy = computeCityEconomySummary(region);
  const netRateText =
    economy.netPerSec >= 0
      ? `+$${economy.netPerSec.toFixed(1)}/sec`
      : `-$${Math.abs(economy.netPerSec).toFixed(1)}/sec`;
  const economyTooltip = `Income: +$${economy.incomePerSec.toFixed(1)}/s · Expenses: -$${economy.expensesPerSec.toFixed(1)}/s (Wages: -$${economy.wagesPerSec.toFixed(1)}/s, Upkeep: -$${economy.upkeepPerSec.toFixed(1)}/s)`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:p-3">
      {/* Strictly 4 Primary HUD Metrics: Money, Residents, Net income/sec, Town level */}
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl bg-[#0F1E24]/95 border border-white/15 px-3.5 py-2 text-xs shadow-xl tabular-nums max-w-full"
      >
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="font-display text-sm font-semibold tracking-tight text-[#F6F3EB]">
            Newleaf
          </span>
          <span aria-hidden="true" className="text-stone-500">·</span>
          <span className="text-stone-300 text-[11px] truncate max-w-[110px] sm:max-w-none">
            {region.name}
          </span>
        </div>

        <div className="h-3.5 w-px bg-white/15 hidden sm:block" />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px]">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap" data-testid="hud-money">
            <span className="font-sans text-[11px] text-stone-300 font-medium">Money</span>
            <span
              className={`font-semibold ${
                region.metrics.cash < 0 ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {moneyText}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5 whitespace-nowrap" data-testid="hud-residents">
            <span className="font-sans text-[11px] text-stone-300 font-medium">Residents</span>
            <span className="font-semibold text-white">
              {region.population.total}
            </span>
          </div>

          <div
            className="flex items-baseline gap-1.5 whitespace-nowrap"
            data-testid="hud-net-income"
            title={economyTooltip}
          >
            <span className="font-sans text-[11px] text-stone-300 font-medium">Net</span>
            <span
              className={`font-semibold ${
                economy.netPerSec < 0 ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {netRateText}
            </span>
          </div>

          <div
            className="flex items-baseline gap-1.5 whitespace-nowrap"
            data-testid="hud-town-level"
            title={`Day ${region.dayCount} · ${region.subtitle}`}
          >
            <span className="font-sans text-[11px] text-stone-300 font-medium">Town level</span>
            <span className="font-semibold text-amber-200">
              Level {region.tier}
            </span>
          </div>
        </div>

        {alerts.length > 0 && (
          <>
            <div className="h-3.5 w-px bg-white/15 hidden md:block" />
            <button
              type="button"
              onClick={onOpenAlertOverview}
              title={alerts.map((a) => `${a.label}: ${a.detail}`).join(" | ")}
              className="flex items-center gap-1.5 text-left text-[11px] hover:underline whitespace-nowrap text-amber-200 font-medium"
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 ${
                  alerts.some((a) => a.severity === "critical")
                    ? "text-rose-300"
                    : "text-amber-300"
                }`}
              />
              <span>{alerts.map((a) => a.label).join(" · ")}</span>
            </button>
          </>
        )}
      </div>

      {/* Top-Right Compact Controls */}
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 max-w-full"
      >
        {/* Pause / 1x / 2x Speed Toggle */}
        <div
          className="flex items-center rounded-xl bg-[#0F1E24]/95 border border-white/15 p-0.5 shadow-lg shrink-0"
          role="group"
          aria-label="Simulation speed"
        >
          <button
            type="button"
            onClick={() => onChangeSimSpeed(0)}
            data-testid="sim-speed-0"
            title="Pause simulation"
            aria-label="Pause simulation"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              simSpeed === 0
                ? "bg-amber-400 text-slate-950"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Pause className="w-3 h-3" />
            <span className="hidden sm:inline">Pause</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSimSpeed(1)}
            data-testid="sim-speed-1"
            title="Normal 1x speed"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              simSpeed === 1
                ? "bg-emerald-500 text-slate-950"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Play className="w-3 h-3" />
            <span>1x</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeSimSpeed(2)}
            data-testid="sim-speed-2"
            title="Fast 2x speed"
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
              simSpeed === 2
                ? "bg-sky-400 text-slate-950"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <FastForward className="w-3 h-3" />
            <span>2x</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onTogglePlanner}
          data-testid="open-planner-btn"
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            plannerOpen
              ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
              : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-amber-300/35 text-amber-200"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Town Planner</span>
        </button>

        <button
          type="button"
          onClick={onToggleRequests}
          data-testid="open-requests-btn"
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            requestsOpen
              ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
              : readyRequestCount > 0
                ? "bg-emerald-600 hover:bg-emerald-500 border-emerald-400/50 text-white font-semibold"
                : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-white/15 text-stone-100"
          }`}
        >
          <MessageSquareHeart className="w-3.5 h-3.5" />
          <span>
            Requests ({activeRequestCount})
            {readyRequestCount > 0 ? ` · ${readyRequestCount} Ready` : ""}
          </span>
        </button>

        <button
          type="button"
          onClick={onTogglePlots}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            zoningOverlay
              ? "bg-sky-400 border-sky-300 text-slate-950 font-semibold"
              : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-white/15 text-stone-100"
          }`}
        >
          <Grid3x3 className="w-3.5 h-3.5" />
          <span>Plots</span>
        </button>

        <button
          type="button"
          onClick={onToggleTownHall}
          data-testid="open-town-hall-btn"
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            overviewOpen
              ? "bg-[#1F3A44] border-white/35 text-white font-semibold"
              : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-white/15 text-stone-100"
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
          <span>Town Hall</span>
        </button>

        <button
          type="button"
          onClick={onToggleGuide}
          data-testid="open-guide-btn"
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            guideOpen
              ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
              : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-white/15 text-amber-200"
          }`}
        >
          <Compass className="w-3.5 h-3.5" />
          <span>Guide</span>
        </button>

        <button
          type="button"
          onClick={onToggleJournal}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            journalOpen
              ? "bg-[#1F3A44] border-white/35 text-white font-semibold"
              : "bg-[#0F1E24]/95 hover:bg-[#162A31] border-white/15 text-stone-100"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-200" />
          <span>Journal ({region.chronicle.length})</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          title={sfxMuted ? "Unmute sound" : "Mute sound"}
          aria-label={sfxMuted ? "Unmute sound" : "Mute sound"}
          className="flex items-center justify-center rounded-xl bg-[#0F1E24]/95 hover:bg-[#162A31] border border-white/15 p-2 text-stone-100 shadow-lg transition shrink-0"
        >
          {sfxMuted ? (
            <VolumeX className="w-3.5 h-3.5 text-stone-400" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
          )}
        </button>
      </div>
    </header>
  );
}
