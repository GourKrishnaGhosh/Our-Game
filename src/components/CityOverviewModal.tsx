import React, { useRef, useState } from "react";
import { CheckCircle2, Circle, ShieldAlert, X } from "lucide-react";
import {
  computeServicesFromGrid,
  getDistrictUpgradeValidation,
  getNextTierRequirements,
  getRegionRoadAnalysis,
  getRegisteredBusStopSegmentIds,
} from "../state/cityStore";
import { getRoadClassificationGuide } from "../state/roadNetwork";
import type {
  EffectiveGraphicsQuality,
  GraphicsQualityMode,
} from "../world/CityWorldBuilder";
import type {
  CityRegionState,
  FactionId,
  LivingRealmSave,
  RegionId,
  UpgradeCategory,
} from "../types/city";

const REGION_ORDER: RegionId[] = [
  "sunlit_valley",
  "coastal_harbor",
  "alpine_hub",
  "arid_oasis",
];

const UPGRADE_DESCRIPTIONS: Record<UpgradeCategory, { title: string; summary: string }> = {
  infrastructure: {
    title: "District Infrastructure",
    summary: "Expands water and power mains and unlocks Level 2–3 buildings.",
  },
  transit: {
    title: "Public Transit Fleet",
    summary: "Upgrades vehicles from buses to trams, cutting traffic smog.",
  },
  workers: {
    title: "Workforce Training",
    summary: "Trains skilled specialists to keep advanced facilities efficient.",
  },
};

interface CityOverviewModalProps {
  save: LivingRealmSave;
  region: CityRegionState;
  graphicsQuality?: GraphicsQualityMode;
  effectiveGraphicsQuality?: EffectiveGraphicsQuality;
  onChangeGraphicsQuality?: (mode: GraphicsQualityMode) => void;
  onPurchaseUpgrade: (category: UpgradeCategory) => void;
  onSwitchRegion: (regionId: RegionId) => void;
  onToggleUnlimited: () => void;
  onReplayTutorial?: () => void;
  onExportSave: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onResetRealm: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

type OverviewTab = "services" | "upgrades" | "council";

const QUALITY_MODES: Array<{ id: GraphicsQualityMode; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

export function CityOverviewModal({
  save,
  region,
  graphicsQuality = "auto",
  effectiveGraphicsQuality = "high",
  onChangeGraphicsQuality,
  onPurchaseUpgrade,
  onSwitchRegion,
  onToggleUnlimited,
  onReplayTutorial,
  onExportSave,
  onImportFile,
  onResetRealm,
  onClose,
  stopCanvasPropagation,
}: CityOverviewModalProps) {
  const [tab, setTab] = useState<OverviewTab>("services");
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const env = region.environment;
  const wf = region.workforce;
  const tr = region.transit;
  const roadSummary = region.roadNetwork ?? getRegionRoadAnalysis(region).summary;
  const demoMode = Boolean(save.judgeDemoMode);
  const tierReq = getNextTierRequirements(region);
  const busStopCount = getRegisteredBusStopSegmentIds(region).length;
  const roadGuide = getRoadClassificationGuide();
  const activeResistances = (["guild", "commons", "directorate"] as FactionId[])
    .map((id) => region.factions[id])
    .filter((f) => f.resistance !== "none");

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(700px,100%)] max-h-[86vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 p-5 shadow-2xl text-xs space-y-4 tabular-nums"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-stone-100">
              {region.name} · City Overview
            </h2>
            <p className="text-[11px] text-stone-400">
              Tier {region.tier} · Day {region.dayCount} · {region.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close city overview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
          {(
            [
              { id: "services", label: "Services & Economy" },
              { id: "upgrades", label: "Upgrades & Transit" },
              { id: "council", label: "Factions, Regions & Save" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                tab === item.id
                  ? "bg-amber-400 text-slate-950 font-semibold"
                  : "text-stone-300 hover:text-white hover:bg-white/10"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto pr-1 space-y-4">
          {tab === "services" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Governance & Economy</h3>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-stone-400">Treasury</span>
                    <span className={region.metrics.cash < 0 ? "text-rose-300 font-semibold" : "text-emerald-300 font-semibold"}>
                      {region.metrics.cash < 0
                        ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
                        : `$${region.metrics.cash.toLocaleString()}`}
                    </span>
                  </div>
                  {region.economy && (
                    <div className="flex justify-between">
                      <span className="text-stone-400">Live Cashflow</span>
                      <span className={region.economy.netPerSec >= 0 ? "text-emerald-300 font-semibold" : "text-rose-300 font-semibold"}>
                        {region.economy.netPerSec >= 0 ? "+" : "-"}${Math.abs(region.economy.netPerSec).toFixed(2)}/s (+${region.economy.grossPerDay} / -${region.economy.upkeepPerDay})
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-stone-400">Employment</span>
                    <span className="text-stone-100">
                      {region.population.employed} / {region.population.total} employed ({region.population.jobsAvailable} jobs)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Reputation · Stability</span>
                    <span className="text-stone-100">
                      {region.metrics.reputation} Rep · {region.metrics.stability}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Momentum · Trust</span>
                    <span className="text-stone-100">
                      {region.metrics.momentum}% · {region.metrics.trust}%
                    </span>
                  </div>
                </div>
              </section>

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Workforce</h3>
                {wf && (
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-stone-400">Staff Efficiency</span>
                      <span className={wf.workerEfficiency < 90 ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
                        {wf.workerEfficiency}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Skilled Workers</span>
                      <span className="text-stone-100">
                        {wf.skilledWorkers} / {wf.requiredSkilledWorkers} required
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Total Workers</span>
                      <span className="text-stone-100">
                        {wf.totalWorkers} / {wf.requiredWorkers} required
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Hired Municipal Staff</span>
                      <span className="text-sky-200 font-semibold">
                        {region.hiredStaff ?? wf.hiredStaff ?? 0} hired
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Training Level</span>
                      <span className="text-stone-100">Level {wf.trainingLevel}</span>
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Utilities & Public Services</h3>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-stone-400">Water Grid</span>
                    <span className={services.waterSupply < services.waterDemand ? "text-rose-300 font-semibold" : "text-sky-200"}>
                      {services.waterDemand} used / {services.waterSupply} supply ({env.waterSecurity}% sec)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Power Grid</span>
                    <span className={services.powerSupply < services.powerDemand ? "text-rose-300 font-semibold" : "text-amber-200"}>
                      {services.powerDemand} used / {services.powerSupply} supply ({env.energySecurity}% sec)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Healthcare Coverage</span>
                    <span className={services.healthcareCoverage < 60 ? "text-amber-300" : "text-emerald-300"}>
                      {services.healthcareCapacity} / {services.healthcareDemand} ({services.healthcareCoverage}%)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">School Coverage</span>
                    <span className={services.educationCoverage < 60 ? "text-amber-300" : "text-emerald-300"}>
                      {services.educationCapacity} / {services.educationDemand} ({services.educationCoverage}%)
                    </span>
                  </div>
                </div>
              </section>

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Environment & Weather</h3>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-stone-400">Public Health</span>
                    <span className="text-stone-100">{env.publicHealth}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Air Pollution</span>
                    <span className={env.pollution >= 55 ? "text-amber-300 font-semibold" : "text-stone-100"}>
                      {env.pollution}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Greenery · Cleanliness</span>
                    <span className="text-stone-100">
                      {env.greenery}% · {env.cleanliness}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-400">Flood Risk · Weather</span>
                    <span className="text-stone-100 capitalize">
                      {env.floodRisk}% · {env.weather}
                    </span>
                  </div>
                </div>
              </section>

              <section className="sm:col-span-2 rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Road Network & Connectivity</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                  <div>
                    <div className="text-stone-400">Paved Segments</div>
                    <div className="text-stone-100 font-semibold">
                      {roadSummary.totalSegments} ({roadSummary.connectedSegments} linked)
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-400">Intersections</div>
                    <div className="text-stone-100 font-semibold">
                      {roadSummary.intersectionCount} ({roadSummary.fourWayCount} 4-way, {roadSummary.tJunctionCount} T)
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-400">Transit Corridors</div>
                    <div className="text-sky-200 font-semibold">
                      {roadSummary.transitCorridorSegments} segments
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-400">Building Access</div>
                    <div
                      className={
                        roadSummary.unconnectedBuiltBuildings > 0 || roadSummary.disconnectedSegments > 0
                          ? "text-rose-300 font-semibold"
                          : "text-emerald-300 font-semibold"
                      }
                    >
                      {roadSummary.unconnectedBuiltBuildings > 0
                        ? `${roadSummary.unconnectedBuiltBuildings} unconnected`
                        : roadSummary.disconnectedSegments > 0
                          ? `${roadSummary.disconnectedSegments} isolated roads`
                          : `${roadSummary.connectedBuiltBuildings} connected`}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === "upgrades" && (
            <div className="space-y-3">
              {/* Territory Expansion Progress */}
              <div className="rounded-xl bg-slate-900/90 border border-amber-400/25 p-3.5 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-200">
                    Territory Expansion · Tier {tierReq.currentTier} ({tierReq.unlockedParcels} plots)
                  </span>
                  {tierReq.nextTier && (
                    <span className="text-stone-400">
                      Tier {tierReq.nextTier}: {tierReq.nextTierParcels} plots
                    </span>
                  )}
                </div>
                <p className="text-stone-300">{tierReq.summary}</p>
                {tierReq.requirements.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {tierReq.requirements.map((req) => (
                      <div
                        key={req.label}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 border border-white/5 px-2.5 py-1.5"
                      >
                        <span className="flex items-center gap-1.5 text-stone-300 truncate">
                          {req.met ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                          )}
                          <span className="truncate">{req.label}</span>
                        </span>
                        <span className={req.met ? "text-emerald-300 font-semibold" : "text-amber-300"}>
                          {req.current}/{req.target}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {tr && (
                <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div>
                    <div className="font-semibold text-stone-100">{tr.tierLabel}</div>
                    <div className="text-stone-400">
                      {tr.fleetVehicles} vehicles ({region.purchasedBuses ?? tr.purchasedBuses ?? 0} municipal buses) · {busStopCount} active stops · Capacity {tr.passengerCapacity} · {tr.reliability}% reliability
                    </div>
                  </div>
                  <div className="text-emerald-300 font-semibold">
                    +${tr.dailyTransitRevenue}/cycle fares · -{tr.dailyTransitUpkeep}/cycle upkeep
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {(["infrastructure", "transit", "workers"] as UpgradeCategory[]).map((cat) => {
                  const check = getDistrictUpgradeValidation(region, cat, demoMode);
                  const copy = UPGRADE_DESCRIPTIONS[cat];
                  return (
                    <div
                      key={cat}
                      className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="font-semibold text-stone-100">
                          {copy.title} · Level {check.level}/4
                        </div>
                        <p className="text-[11px] text-stone-400">{copy.summary}</p>
                        {!check.permitted && check.reason && (
                          <p className="text-[11px] text-amber-300">{check.reason}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!check.permitted}
                        onClick={() => onPurchaseUpgrade(cat)}
                        className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-semibold text-xs whitespace-nowrap shrink-0 transition"
                      >
                        {check.level >= 4 ? "Max Level" : demoMode ? "Upgrade (Free)" : `Upgrade ($${check.cost})`}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2 text-[11px]">
                <div className="font-semibold text-stone-200">Road Classification Quick Guide</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {roadGuide.map((item) => (
                    <div key={item.category} className="rounded-lg bg-slate-950/60 border border-white/5 p-2">
                      <div className="flex justify-between font-semibold text-stone-100">
                        <span>{item.label}</span>
                        <span className="text-amber-300">${item.cost}/seg</span>
                      </div>
                      <div className="text-[10px] text-sky-300">
                        Cap {item.capacity} ·{" "}
                        {item.supportsTram
                          ? "Cars + Bus + Tram"
                          : item.supportsBus
                            ? "Cars + Bus Stops"
                            : "Cars & Service"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "council" && (
            <div className="space-y-4">
              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">City Factions</h3>
                <div className="space-y-1.5 text-[11px]">
                  {(["guild", "commons", "directorate"] as FactionId[]).map((fId) => {
                    const fac = region.factions[fId];
                    return (
                      <div key={fId} className="flex items-center justify-between gap-2">
                        <span className="text-stone-200">{fac.name}</span>
                        <span className={fac.resistance !== "none" ? "text-rose-300 font-semibold" : "text-stone-300"}>
                          {fac.loyalty}% loyalty
                          {fac.resistance !== "none" ? ` (${fac.resistance.replace("_", " ")})` : ""}
                        </span>
                      </div>
                    );
                  })}
                  {activeResistances.length > 0 && (
                    <div className="flex items-center gap-1.5 text-rose-300 pt-1">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>Active unrest lowers revenue or raises build costs until loyalty recovers.</span>
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">Regions</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {REGION_ORDER.map((rId) => {
                    const reg = save.regions[rId];
                    const open = reg.unlocked || save.judgeDemoMode;
                    return (
                      <button
                        key={rId}
                        type="button"
                        disabled={!open}
                        onClick={() => onSwitchRegion(rId)}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left transition ${
                          rId === save.activeRegionId
                            ? "bg-amber-400/20 border-amber-300/50 text-amber-200 font-semibold"
                            : "bg-white/5 hover:bg-white/10 border-white/10 text-stone-200 disabled:opacity-40"
                        }`}
                      >
                        <span className="truncate">{reg.name}</span>
                        <span className="text-[11px] shrink-0">
                          {open ? `Tier ${reg.tier}` : "Locked"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {onChangeGraphicsQuality && (
                <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-stone-200">Graphics Quality</div>
                    <div className="text-[11px] text-stone-400">
                      {graphicsQuality === "auto"
                        ? `Auto (${effectiveGraphicsQuality.charAt(0).toUpperCase()}${effectiveGraphicsQuality.slice(1)} active)`
                        : `Locked to ${graphicsQuality.charAt(0).toUpperCase()}${graphicsQuality.slice(1)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 p-1">
                    {QUALITY_MODES.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`graphics-quality-${opt.id}`}
                        onClick={() => onChangeGraphicsQuality(opt.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                          graphicsQuality === opt.id
                            ? "bg-sky-600 text-white font-semibold"
                            : "text-stone-300 hover:text-white hover:bg-white/10"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleUnlimited}
                    data-testid="toggle-demo-mode"
                    className={`px-3 py-1.5 rounded-lg font-medium text-[11px] transition ${
                      save.judgeDemoMode
                        ? "bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-semibold"
                        : "bg-white/10 hover:bg-white/15 text-stone-200"
                    }`}
                  >
                    Demo Mode (Unlimited Money & Regions): {save.judgeDemoMode ? "ON" : "OFF"}
                  </button>
                  {onReplayTutorial && (
                    <button
                      type="button"
                      onClick={() => {
                        onReplayTutorial();
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 font-medium text-[11px]"
                    >
                      Replay Tutorial
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportSave}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-medium"
                  >
                    Export Save
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-medium"
                  >
                    Import Save
                  </button>
                  <button
                    type="button"
                    onClick={onResetRealm}
                    data-testid="overview-reset-btn"
                    className="px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 text-rose-200 font-medium"
                  >
                    Reset
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={onImportFile}
                    className="hidden"
                  />
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
