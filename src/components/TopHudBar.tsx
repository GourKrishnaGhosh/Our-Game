import React from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarClock,
  CloudRain,
  Compass,
  Grid3x3,
  LayoutGrid,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { computeCityEconomySummary, WEATHER_CATALOG } from "../state/cityStore";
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
  quotaLabel,
  activeMissionCount,
  zoningOverlay,
  missionsOpen,
  overviewOpen,
  councilOpen = false,
  judgeMenuOpen = false,
  sfxMuted,
  councilResumeLabel,
  onToggleMute,
  onToggleJudgeMenu,
  onToggleZoning,
  onOpenDirector,
  onToggleMissions,
  onToggleOverview,
  onOpenChronicle,
  onAdvanceDay,
  onOpenAlertOverview,
  stopCanvasPropagation,
}: TopHudBarProps) {
  const cashText =
    region.metrics.cash < 0
      ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
      : `$${region.metrics.cash.toLocaleString()}`;

  const meters = region.coreMeters ?? {
    environment: 50,
    publicHealth: 50,
    prosperity: 50,
    order: 50,
  };
  const economy = computeCityEconomySummary(region);
  const netText =
    economy.netDailyIncome >= 0
      ? `+$${economy.netDailyIncome}/d`
      : `-$${Math.abs(economy.netDailyIncome)}/d`;

  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const hasUtilityDeficit = waterSurplus < 0 || powerSurplus < 0;

  const weatherEntry = WEATHER_CATALOG[region.environment.weather] ?? WEATHER_CATALOG.clear;
  const weatherTone =
    weatherEntry.polarity === "good"
      ? "text-emerald-300 border-emerald-400/25 bg-emerald-500/10"
      : weatherEntry.polarity === "bad"
        ? "text-rose-200 border-rose-400/30 bg-rose-500/15"
        : "text-sky-200 border-sky-400/25 bg-sky-500/10";
  const WeatherIcon = weatherEntry.polarity === "good" ? Sun : CloudRain;

  return (
    <div className="flex flex-wrap items-start justify-between gap-2.5 p-3">
      {/* 4 Primary Municipal Indicators: Treasury, Population, Utilities, Trust */}
      <div
        onPointerDown={stopCanvasPropagation}
        onPointerUp={stopCanvasPropagation}
        onWheel={stopCanvasPropagation}
        className="pointer-events-auto flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-xl bg-slate-950/90 backdrop-blur-xl border border-white/20 px-4 py-2 text-xs shadow-xl tabular-nums"
      >
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="font-semibold text-white">{region.name}</span>
          <span aria-hidden="true" className="text-stone-500">·</span>
          <span className="text-amber-300 font-semibold">Day {region.dayCount}</span>
        </div>

        <div className="h-3.5 w-px bg-white/20 hidden sm:block" />

        <div className="flex flex-wrap items-center gap-3.5 whitespace-nowrap">
          {/* 1. Treasury & Cashflow */}
          <div
            className="flex items-baseline gap-1.5"
            title={`Municipal Treasury: ${cashText} · Daily Cashflow: ${netText}`}
          >
            <span className="text-[11px] text-stone-300 font-medium">Treasury</span>
            <span
              className={`font-semibold ${
                region.metrics.cash < 0 ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {cashText}
            </span>
            <span
              className={`text-[10px] font-medium ${
                economy.netDailyIncome < 0 ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              ({netText})
            </span>
          </div>

          {/* 2. Population & Jobs */}
          <div
            className="flex items-baseline gap-1"
            title={`Population: ${region.population.total} / Capacity ${region.population.housingCapacity} · Employed: ${region.population.employed} of ${region.population.jobsAvailable} Jobs`}
          >
            <span className="text-[11px] text-stone-300 font-medium">Pop</span>
            <span className="font-semibold text-white">
              {region.population.total}
              <span className="text-stone-400 font-normal">/{region.population.housingCapacity}</span>
            </span>
            <span className="text-[10px] text-sky-300 ml-0.5">
              ({region.population.employed} jobs)
            </span>
          </div>

          {/* 3. Utility Grid: Water & Power */}
          <div
            className={`flex items-baseline gap-1.5 px-2 py-0.5 rounded-lg border ${
              hasUtilityDeficit
                ? "bg-rose-500/20 border-rose-400/40 text-rose-200 animate-pulse"
                : "bg-white/5 border-white/10 text-stone-200"
            }`}
            title={`Water: ${services.waterSupply} supply / ${services.waterDemand} demand (${waterSurplus >= 0 ? `+${waterSurplus}` : waterSurplus} W) · Power: ${services.powerSupply} supply / ${services.powerDemand} demand (${powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus} P)`}
          >
            <span className="text-[11px] font-medium text-stone-300">Grid</span>
            <span className={waterSurplus < 0 ? "text-rose-300 font-bold" : "text-sky-300 font-medium"}>
              💧 {waterSurplus >= 0 ? `+${waterSurplus}` : waterSurplus}W
            </span>
            <span className="text-stone-500">·</span>
            <span className={powerSurplus < 0 ? "text-rose-300 font-bold" : "text-amber-300 font-medium"}>
              ⚡ {powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus}P
            </span>
            {hasUtilityDeficit && (
              <span className="text-[10px] font-bold text-rose-300 uppercase tracking-wide">
                DEFICIT
              </span>
            )}
          </div>

          {/* 4. Public Trust & Livability */}
          <div
            className="flex items-baseline gap-1"
            title={`Civic Trust: ${region.metrics.trust}% · Health: ${region.environment.publicHealth}% · Environment: ${region.environment.pollution}% smog`}
          >
            <span className="text-[11px] text-stone-300 font-medium">Trust</span>
            <span
              className={`font-semibold ${
                region.metrics.trust < 35
                  ? "text-rose-300"
                  : region.metrics.trust >= 65
                    ? "text-emerald-300"
                    : "text-amber-200"
              }`}
            >
              {region.metrics.trust}%
            </span>
          </div>

          {/* Weather Tag */}
          <div
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${weatherTone}`}
            title={`${weatherEntry.label} (${weatherEntry.polarity.toUpperCase()}): ${weatherEntry.effectsLabel}`}
          >
            <WeatherIcon className="w-3 h-3 shrink-0" />
            <span>{weatherEntry.label}</span>
          </div>
        </div>

        {alerts.length > 0 && (
          <>
            <div className="h-3.5 w-px bg-white/20 hidden md:block" />
            <button
              type="button"
              onClick={onOpenAlertOverview}
              title={alerts.map((a) => `${a.label}: ${a.detail}`).join(" | ")}
              className="flex items-center gap-1.5 text-left text-[11px] hover:underline whitespace-nowrap bg-rose-500/15 border border-rose-400/30 px-2 py-0.5 rounded-lg"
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
        className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5"
      >
        <button
          type="button"
          onClick={onToggleMute}
          title={sfxMuted ? "Unmute sound effects" : "Mute sound effects"}
          aria-label={sfxMuted ? "Unmute sound effects" : "Mute sound effects"}
          className="flex items-center justify-center rounded-xl bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border border-white/20 p-2 text-stone-100 shadow-lg transition shrink-0"
        >
          {sfxMuted ? (
            <VolumeX className="w-3.5 h-3.5 text-stone-300" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleJudgeMenu}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            judgeMenuOpen
              ? "bg-amber-400 border-amber-300 text-slate-950 font-semibold"
              : "bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border-white/20 text-amber-200"
          }`}
        >
          <Award className="w-3.5 h-3.5" />
          <span>Guide & Tiers</span>
        </button>

        <button
          type="button"
          onClick={onToggleZoning}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            zoningOverlay
              ? "bg-sky-400 border-sky-300 text-slate-950 font-semibold"
              : "bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border-white/20 text-stone-100"
          }`}
        >
          <Grid3x3 className="w-3.5 h-3.5" />
          <span>Parcels</span>
        </button>

        <button
          type="button"
          onClick={onToggleMissions}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            missionsOpen
              ? "bg-slate-800 border-white/35 text-white font-semibold"
              : "bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border-white/20 text-stone-100"
          }`}
        >
          <Compass className="w-3.5 h-3.5 text-amber-300" />
          <span>Missions ({activeMissionCount})</span>
        </button>

        <button
          type="button"
          onClick={onToggleOverview}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-lg transition whitespace-nowrap shrink-0 ${
            overviewOpen
              ? "bg-slate-800 border-white/35 text-white font-semibold"
              : "bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border-white/20 text-stone-100"
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-sky-300" />
          <span>City Overview</span>
        </button>

        <button
          type="button"
          onClick={onOpenChronicle}
          className="flex items-center gap-1.5 rounded-xl bg-slate-950/90 backdrop-blur-xl hover:bg-slate-900 border border-white/20 px-2.5 py-1.5 text-xs font-medium text-stone-100 shadow-lg transition whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-200" />
          <span>Chronicle ({region.chronicle.length})</span>
        </button>

        <button
          type="button"
          onClick={onOpenDirector}
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shadow-lg transition whitespace-nowrap shrink-0 ${
            councilOpen
              ? "bg-amber-300 text-slate-950 ring-2 ring-amber-200/60"
              : hasUtilityDeficit || alerts.length > 0
                ? "bg-rose-500 hover:bg-rose-400 text-white animate-pulse"
                : "bg-amber-400 hover:bg-amber-300 text-slate-950"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {hasUtilityDeficit
              ? "War Room · Crisis Alert"
              : councilResumeLabel
                ? `War Room · ${councilResumeLabel}`
                : `War Room (${quotaLabel})`}
          </span>
        </button>

        <button
          type="button"
          onClick={onAdvanceDay}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-semibold shadow-lg transition whitespace-nowrap shrink-0"
        >
          <CalendarClock className="w-3.5 h-3.5" />
          <span>Next Day</span>
        </button>
      </div>
    </div>
  );
}
