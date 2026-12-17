import React from "react";
import {
  AlertTriangle,
  BookOpen,
  Compass,
  Grid3x3,
  HeartHandshake,
  HelpCircle,
  LayoutGrid,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CityRegionState } from "../types/city";
import type { CityAlertItem } from "../state/cityAlerts";
import { soundEngine } from "../world/soundEngine";

interface TopHudBarProps {
  region: CityRegionState;
  alerts: CityAlertItem[];
  activeMissionCount: number;
  zoningOverlay: boolean;
  missionsOpen: boolean;
  overviewOpen: boolean;
  requestsOpen: boolean;
  askTownOpen: boolean;
  tutorialVisible?: boolean;
  demoMode?: boolean;
  isMuted: boolean;
  communityRequestsCount: number;
  onToggleZoning: () => void;
  onOpenAskTown: () => void;
  onToggleMissions: () => void;
  onToggleOverview: () => void;
  onToggleRequests: () => void;
  onToggleTutorial?: () => void;
  onToggleSound: () => void;
  onOpenChronicle: () => void;
  onOpenAlertOverview: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function TopHudBar({
  region,
  alerts,
  activeMissionCount,
  zoningOverlay,
  missionsOpen,
  overviewOpen,
  requestsOpen,
  askTownOpen,
  tutorialVisible = false,
  demoMode = false,
  isMuted,
  communityRequestsCount,
  onToggleZoning,
  onOpenAskTown,
  onToggleMissions,
  onToggleOverview,
  onToggleRequests,
  onToggleTutorial,
  onToggleSound,
  onOpenChronicle,
  onOpenAlertOverview,
  stopCanvasPropagation,
}: TopHudBarProps) {
  const cashText =
    region.metrics.cash < 0
      ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
      : `$${region.metrics.cash.toLocaleString()}`;
  const netPerSec = region.economy?.netPerSec ?? 0;
  const rateText =
    netPerSec >= 0
      ? `+$${netPerSec.toFixed(2)}/s`
      : `-$${Math.abs(netPerSec).toFixed(2)}/s`;

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 p-3">
      {/* Essential Top-Left HUD: Treasury + Live Rate, Population, Cycle, and Alerts */}
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-slate-950/90 border border-white/15 px-4 py-2 text-xs shadow-lg tabular-nums"
      >
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="font-semibold text-stone-100">{region.name}</span>
          <span aria-hidden="true" className="text-stone-600">·</span>
          <span className="text-amber-300 font-semibold">Cycle {region.dayCount}</span>
          {demoMode && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-semibold">
              DEMO · FREE
            </span>
          )}
        </div>

        <div className="h-3.5 w-px bg-white/15 hidden sm:block" />

        <div className="flex items-center gap-4 whitespace-nowrap">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] text-stone-400">Treasury</span>
            <span
              className={`font-semibold ${
                region.metrics.cash < 0 ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {cashText}
            </span>
            <span
              className={`text-[10px] font-medium ${
                netPerSec >= 0 ? "text-emerald-400/90" : "text-rose-400/90"
              }`}
              title={`Gross +$${region.economy?.grossPerDay ?? 0}/cycle · Upkeep -$${region.economy?.upkeepPerDay ?? 0}/cycle`}
            >
              ({rateText})
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] text-stone-400">Population</span>
            <span className="font-semibold text-stone-100">
              {region.population.total}
              <span className="text-stone-400 font-normal">/{region.population.housingCapacity}</span>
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
              className="flex items-center gap-2 text-left text-[11px] hover:underline whitespace-nowrap"
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 shrink-0 ${
                  alerts.some((a) => a.severity === "critical")
                    ? "text-rose-300"
                    : "text-amber-300"
                }`}
              />
              <span
                className={
                  alerts.some((a) => a.severity === "critical")
                    ? "text-rose-200 font-semibold"
                    : "text-amber-200 font-semibold"
                }
              >
                {alerts.map((a) => a.label).join(" · ")}
              </span>
            </button>
          </>
        )}
      </div>

      {/* Top-Right Compact Actions */}
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center justify-end gap-2"
      >
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleSound();
          }}
          className={`flex items-center justify-center p-2 rounded-xl border text-xs shadow-lg transition whitespace-nowrap shrink-0 ${
            isMuted
              ? "bg-slate-900 border-white/10 text-stone-500 hover:text-stone-300"
              : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
          }`}
          title={isMuted ? "Unmute audio" : "Mute audio"}
          aria-label={isMuted ? "Unmute audio" : "Mute audio"}
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
        </button>

        {onToggleTutorial && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onToggleTutorial();
            }}
            className={`flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
              tutorialVisible
                ? "bg-amber-400/20 border-amber-300/60 text-amber-200"
                : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
            }`}
            title="Show or hide gameplay guide"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
            <span>Guide</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleZoning();
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            zoningOverlay
              ? "bg-sky-500 border-sky-300 text-slate-950 font-semibold"
              : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
          }`}
        >
          <Grid3x3 className="w-3.5 h-3.5" />
          <span>Parcels</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleRequests();
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            requestsOpen
              ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
              : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
          }`}
        >
          <HeartHandshake className="w-3.5 h-3.5 text-amber-300" />
          <span>Requests ({communityRequestsCount})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleMissions();
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            missionsOpen
              ? "bg-white/20 border-white/30 text-white font-semibold"
              : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
          }`}
        >
          <Compass className="w-3.5 h-3.5 text-amber-300" />
          <span>Missions ({activeMissionCount})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleOverview();
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            overviewOpen
              ? "bg-white/20 border-white/30 text-white font-semibold"
              : "bg-slate-950/90 hover:bg-slate-900 border-white/15 text-stone-200"
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
          <span>City Overview</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenChronicle();
          }}
          className="flex items-center gap-1.5 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-white/15 px-3 py-2 text-xs font-medium text-stone-200 shadow-lg transition whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-200" />
          <span>Chronicle ({region.chronicle.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenAskTown();
          }}
          data-testid="open-ask-town"
          className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-lg transition whitespace-nowrap shrink-0 ${
            askTownOpen
              ? "bg-amber-300 text-slate-950 ring-2 ring-amber-200"
              : "bg-amber-400 hover:bg-amber-300 text-slate-950"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Ask My Town</span>
        </button>
      </div>
    </div>
  );
}
