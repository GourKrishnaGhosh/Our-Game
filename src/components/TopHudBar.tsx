import React from "react";
import {
  Award,
  CalendarClock,
  Grid3x3,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { computeCityEconomySummary } from "../state/cityStore";
import type { CityAlertItem } from "../state/cityAlerts";
import type { CityRegionState } from "../types/city";

interface TopHudBarProps {
  region: CityRegionState;
  alerts: CityAlertItem[];
  quotaLabel: string;
  activeMissionCount: number;
  zoningOverlay: boolean;
  missionsOpen: boolean;
  overviewOpen: boolean;
  councilOpen?: boolean;
  judgeMenuOpen?: boolean;
  sfxMuted: boolean;
  councilResumeLabel?: string;
  onToggleMute: () => void;
  onToggleJudgeMenu: () => void;
  onToggleZoning: () => void;
  onOpenDirector: () => void;
  onToggleMissions: () => void;
  onToggleOverview: () => void;
  onOpenChronicle: () => void;
  onAdvanceDay: () => void;
  onOpenAlertOverview: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function TopHudBar({
  region,
  alerts,
  zoningOverlay,
  councilOpen = false,
  judgeMenuOpen = false,
  sfxMuted,
  onToggleMute,
  onToggleJudgeMenu,
  onToggleZoning,
  onOpenDirector,
  onToggleOverview,
  onAdvanceDay,
  onOpenAlertOverview,
  stopCanvasPropagation,
}: TopHudBarProps) {
  const economy = computeCityEconomySummary(region);
  const money = region.metrics.cash;
  const dailyIncome = economy.netDailyIncome;
  const cashLabel = `${money < 0 ? "-$" : "$"}${Math.abs(money).toLocaleString()}`;
  const incomeLabel = `${dailyIncome >= 0 ? "+" : "-"}$${Math.abs(dailyIncome).toLocaleString()}/day`;

  return (
    <div className="flex items-start justify-between gap-3 p-3">
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-white/15 bg-slate-950/90 px-4 py-3 text-xs shadow-xl backdrop-blur-xl"
      >
        <div className="min-w-[110px]">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-300">Newleaf</div>
          <div className="mt-0.5 text-sm font-bold text-white">{region.name} <span className="font-normal text-stone-400">· Day {region.dayCount}</span></div>
        </div>
        <div className="hidden h-8 w-px bg-white/15 sm:block" />
        <div className="min-w-[78px]">
          <div className="text-[10px] uppercase tracking-wide text-stone-400">Money</div>
          <div className={`mt-0.5 text-sm font-bold tabular-nums ${money < 0 ? "text-rose-300" : "text-emerald-300"}`}>{cashLabel}</div>
        </div>
        <div className="min-w-[78px]">
          <div className="text-[10px] uppercase tracking-wide text-stone-400">Residents</div>
          <div className="mt-0.5 text-sm font-bold tabular-nums text-white">{region.population.total}<span className="ml-1 text-[10px] font-normal text-stone-400">/ {region.population.housingCapacity}</span></div>
        </div>
        <div className="min-w-[90px]">
          <div className="text-[10px] uppercase tracking-wide text-stone-400">Daily income</div>
          <div className={`mt-0.5 text-sm font-bold tabular-nums ${dailyIncome < 0 ? "text-rose-300" : "text-emerald-300"}`}>{incomeLabel}</div>
        </div>
        <div className="min-w-[72px]">
          <div className="text-[10px] uppercase tracking-wide text-stone-400">Town level</div>
          <div className="mt-0.5 text-sm font-bold text-amber-200">Level {region.tier}</div>
        </div>
        {alerts.length > 0 && (
          <button
            type="button"
            onClick={onOpenAlertOverview}
            className="rounded-lg border border-amber-300/25 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/20"
            title={alerts.map((alert) => `${alert.label}: ${alert.detail}`).join(" | ")}
          >
            {alerts.length} town alert{alerts.length === 1 ? "" : "s"}
          </button>
        )}
      </div>

      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5"
      >
        <button type="button" onClick={onToggleMute} title={sfxMuted ? "Turn sound on" : "Turn sound off"} aria-label={sfxMuted ? "Turn sound on" : "Turn sound off"} className="rounded-xl border border-white/15 bg-slate-950/90 p-2 text-stone-100 shadow-lg hover:bg-slate-800">
          {sfxMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-emerald-300" />}
        </button>
        <button type="button" onClick={onToggleZoning} className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold shadow-lg ${zoningOverlay ? "border-sky-300 bg-sky-400 text-slate-950" : "border-white/15 bg-slate-950/90 text-stone-100 hover:bg-slate-800"}`}>
          <Grid3x3 className="h-3.5 w-3.5" /> Plots
        </button>
        <button type="button" onClick={onToggleJudgeMenu} className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold shadow-lg ${judgeMenuOpen ? "border-amber-200 bg-amber-300 text-slate-950" : "border-white/15 bg-slate-950/90 text-amber-100 hover:bg-slate-800"}`}>
          <Award className="h-3.5 w-3.5" /> Guide
        </button>
        <button type="button" onClick={onOpenDirector} className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shadow-lg transition ${councilOpen ? "bg-emerald-300 text-slate-950 ring-2 ring-emerald-200/50" : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"}`}>
          <Sparkles className="h-3.5 w-3.5" /> Community Requests
        </button>
        <button type="button" onClick={onToggleOverview} className="rounded-xl border border-white/15 bg-slate-950/90 px-2.5 py-2 text-xs font-semibold text-stone-100 shadow-lg hover:bg-slate-800">
          Town
        </button>
        <button type="button" onClick={onAdvanceDay} className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400">
          <CalendarClock className="h-3.5 w-3.5" /> Next Day
        </button>
      </div>
    </div>
  );
}
