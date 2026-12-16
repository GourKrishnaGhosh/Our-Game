import React, { useRef, useState } from "react";
import { CloudRain, ShieldAlert, Sun, X } from "lucide-react";
import {
  computeCityEconomySummary,
  computeServicesFromGrid,
  getAddVehiclesValidation,
  getDistrictUpgradeValidation,
  getHireWorkersValidation,
  WEATHER_CATALOG,
} from "../state/cityStore";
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
  schools: {
    title: "Public Schools",
    summary: "Adds school seats, lifts skilled worker supply, and boosts economic productivity.",
  },
  transit: {
    title: "Public Transit Fleet",
    summary: "Upgrades vehicles from buses to trams, raising fare revenue and cutting smog.",
  },
  workers: {
    title: "Workforce Training",
    summary: "Trains skilled specialists to keep advanced facilities operating at full output.",
  },
};

interface CityOverviewModalProps {
  save: LivingRealmSave;
  region: CityRegionState;
  onPurchaseUpgrade: (category: UpgradeCategory) => void;
  onHireWorkers: () => void;
  onAddVehicles: () => void;
  onSwitchRegion: (regionId: RegionId) => void;
  onExportSave: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onResetRealm: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

type OverviewTab = "matrix" | "transit" | "vision";

export function CityOverviewModal({
  save,
  region,
  onPurchaseUpgrade,
  onHireWorkers,
  onAddVehicles,
  onSwitchRegion,
  onExportSave,
  onImportFile,
  onResetRealm,
  onClose,
  stopCanvasPropagation,
}: CityOverviewModalProps) {
  const [tab, setTab] = useState<OverviewTab>("matrix");
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const economy = computeCityEconomySummary(region);
  const env = region.environment;
  const weatherInfo = WEATHER_CATALOG[env.weather] ?? WEATHER_CATALOG.clear;
  const wf = region.workforce;
  const tr = region.transit;
  const coreMeters = region.coreMeters ?? {
    environment: 50,
    publicHealth: 50,
    prosperity: 50,
    order: 50,
  };
  const damagedCount = region.grid.filter((b) => b.unlocked && b.damaged).length;
  const activeDisruptions = (["guild", "commons", "directorate"] as FactionId[])
    .map((id) => region.factions[id])
    .filter((f) => f.resistance !== "none");
  const civicMorale = Math.round(
    (region.factions.guild.loyalty +
      region.factions.commons.loyalty +
      region.factions.directorate.loyalty) /
      3
  );

  const hireCheck = getHireWorkersValidation(region);
  const vehicleCheck = getAddVehiclesValidation(region);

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
        className="w-[min(720px,100%)] max-h-[86vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 p-5 shadow-2xl text-xs space-y-4 tabular-nums"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              {region.name} · City Overview
            </h2>
            <p className="text-[11px] text-stone-300">
              Tier {region.tier} · Day {region.dayCount} · {region.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-200 hover:text-white"
            aria-label="Close city overview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/15">
          {(
            [
              { id: "matrix", label: "City Overview" },
              { id: "transit", label: "Economy & Upgrades" },
              { id: "vision", label: "Administration & Save" },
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
          {tab === "matrix" && (
            <div className="space-y-3">
              {(region.recoveryTurnRequired || damagedCount > 0) && (
                <div className="rounded-xl border border-rose-400/35 bg-rose-950/40 px-3.5 py-2.5 text-[11px] text-rose-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {region.recoveryTurnRequired
                      ? "Recovery Turn active — stabilize city pillars above 25 to lift Compound Collapse."
                      : "Compound Collapse damage present."}
                  </span>
                  {damagedCount > 0 && (
                    <span className="font-semibold">
                      {damagedCount} damaged {damagedCount === 1 ? "facility" : "facilities"} (50% output — click parcel to repair)
                    </span>
                  )}
                </div>
              )}

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-stone-200">City Pillars</h3>
                  <span className="text-[11px] text-stone-300">
                    Trust {region.metrics.trust}% · Stability {region.metrics.stability}% · Momentum {region.metrics.momentum}%
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  {[
                    { label: "Environment", val: coreMeters.environment, tone: "text-emerald-300" },
                    { label: "Public Health", val: coreMeters.publicHealth, tone: "text-sky-300" },
                    { label: "Prosperity", val: coreMeters.prosperity, tone: "text-amber-300" },
                    { label: "Order", val: coreMeters.order, tone: "text-purple-300" },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-lg bg-slate-950/70 border border-white/10 px-2.5 py-2 flex items-center justify-between"
                    >
                      <span className="text-stone-300">{m.label}</span>
                      <span className={`font-semibold ${m.val < 25 ? "text-rose-300" : m.tone}`}>
                        {m.val}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-200">Treasury & Daily Economy</h3>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-stone-300">Treasury Balance</span>
                      <span className={region.metrics.cash < 0 ? "text-rose-300 font-semibold" : "text-emerald-300 font-semibold"}>
                        {region.metrics.cash < 0
                          ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
                          : `$${region.metrics.cash.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Daily Revenue vs Upkeep</span>
                      <span className="text-stone-100">
                        +${economy.dailyRevenue} / -${economy.dailyUpkeep}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Net Daily Cashflow</span>
                      <span className={economy.netDailyIncome < 0 ? "text-rose-300 font-semibold" : "text-emerald-300 font-semibold"}>
                        {economy.netDailyIncome >= 0 ? `+$${economy.netDailyIncome}/day` : `-$${Math.abs(economy.netDailyIncome)}/day`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Employment</span>
                      <span className="text-stone-100">
                        {region.population.employed} / {region.population.total} ({economy.employmentPct}%)
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-200">Workforce & Education</h3>
                  {wf && (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-stone-300">Staff Efficiency</span>
                        <span className={wf.workerEfficiency < 90 ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
                          {wf.workerEfficiency}%
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">Skilled Workers</span>
                        <span className="text-stone-100">
                          {wf.skilledWorkers} / {wf.requiredSkilledWorkers} required
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">Total Workers (Hired)</span>
                        <span className="text-stone-100">
                          {wf.totalWorkers} / {wf.requiredWorkers} (+{region.hiredWorkers ?? 0} hired)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">School Seats</span>
                        <span className={services.educationCoverage < 60 ? "text-amber-300 font-semibold" : "text-emerald-300 font-semibold"}>
                          {services.educationCapacity} / {services.educationDemand} ({services.educationCoverage}%)
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-200">Utilities & Public Health</h3>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-stone-300">Water Grid</span>
                      <span className={services.waterSupply < services.waterDemand ? "text-rose-300 font-semibold" : "text-sky-200"}>
                        {services.waterDemand} used / {services.waterSupply} supply ({env.waterSecurity}% sec)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Power Grid</span>
                      <span className={services.powerSupply < services.powerDemand ? "text-rose-300 font-semibold" : "text-amber-200"}>
                        {services.powerDemand} used / {services.powerSupply} supply ({env.energySecurity}% sec)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Healthcare Coverage</span>
                      <span className={services.healthcareCoverage < 60 ? "text-amber-300" : "text-emerald-300"}>
                        {services.healthcareCapacity} / {services.healthcareDemand} ({services.healthcareCoverage}%)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Air Pollution · Greenery</span>
                      <span className={env.pollution >= 55 ? "text-amber-300 font-semibold" : "text-stone-100"}>
                        {env.pollution}% smog · {env.greenery}% green
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-stone-200">Active Weather</h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        weatherInfo.polarity === "good"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : weatherInfo.polarity === "bad"
                            ? "bg-rose-500/20 text-rose-200"
                            : "bg-sky-500/20 text-sky-200"
                      }`}
                    >
                      {weatherInfo.polarity === "good" ? (
                        <Sun className="w-3 h-3" />
                      ) : (
                        <CloudRain className="w-3 h-3" />
                      )}
                      <span>
                        {weatherInfo.label} ({weatherInfo.polarity})
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">{weatherInfo.summary}</p>
                  <p className="text-[11px] text-amber-200 font-medium">{weatherInfo.effectsLabel}</p>
                </section>
              </div>
            </div>
          )}

          {tab === "transit" && (
            <div className="space-y-3">
              {tr && (
                <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div>
                    <div className="font-semibold text-stone-100">{tr.tierLabel}</div>
                    <div className="text-stone-300">
                      {tr.fleetVehicles} vehicles · Capacity {tr.passengerCapacity} · {tr.reliability}% reliability
                    </div>
                  </div>
                  <div className="text-emerald-300 font-semibold">
                    +${tr.dailyTransitRevenue}/day fares · -${tr.dailyTransitUpkeep}/day upkeep
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-stone-100">Hire Municipal Workers</div>
                    <div className="text-[11px] text-stone-300">
                      +{hireCheck.batchSize} staff ({hireCheck.currentHired}/{hireCheck.maxHired} hired · +${hireCheck.dailyPayrollDelta}/d)
                    </div>
                    {hireCheck.reason && (
                      <div className="text-[11px] text-amber-300">{hireCheck.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!hireCheck.permitted}
                    onClick={onHireWorkers}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-semibold shrink-0"
                  >
                    Hire (${hireCheck.cost})
                  </button>
                </div>

                <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-stone-100">Add Transit Vehicles</div>
                    <div className="text-[11px] text-stone-300">
                      +{vehicleCheck.batchSize} fleet units ({vehicleCheck.currentExtra}/{vehicleCheck.maxExtra} extra)
                    </div>
                    {vehicleCheck.reason && (
                      <div className="text-[11px] text-amber-300">{vehicleCheck.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!vehicleCheck.permitted}
                    onClick={onAddVehicles}
                    className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-semibold shrink-0"
                  >
                    Add (${vehicleCheck.cost})
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {(["infrastructure", "schools", "transit", "workers"] as UpgradeCategory[]).map((cat) => {
                  const check = getDistrictUpgradeValidation(region, cat);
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
                        <p className="text-[11px] text-stone-300">{copy.summary}</p>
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
                        {check.level >= 4 ? "Max Level" : `Upgrade ($${check.cost})`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "vision" && (
            <div className="space-y-4">
              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-stone-200">Civic Administration</h3>
                  <span
                    className={`font-semibold text-[11px] ${
                      civicMorale < 45 ? "text-rose-300" : "text-emerald-300"
                    }`}
                  >
                    Administration Standing: {civicMorale}%
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 leading-relaxed">
                  Your administration coordinates municipal builders, neighborhood health services,
                  and urban operations. Keep Trust and Prosperity rising to prevent delays.
                </p>
                {activeDisruptions.length > 0 && (
                  <div className="flex items-center gap-1.5 text-rose-300 pt-1 text-[11px]">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Civic disruption active (
                      {activeDisruptions.map((f) => f.resistance.replace("_", " ")).join(", ")}):
                      raise city pillars and Trust to restore normal operations.
                    </span>
                  </div>
                )}
              </section>

              <section className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-200">City Regions</h3>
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

              <section className="rounded-xl bg-slate-900/90 border border-white/15 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-stone-300">
                  Progress saves automatically in your browser. You can also export, import, or reset your town.
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportSave}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-stone-100 font-medium"
                  >
                    Export Save
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-stone-100 font-medium"
                  >
                    Import Save
                  </button>
                  <button
                    type="button"
                    onClick={onResetRealm}
                    className="px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/30 text-rose-200 font-medium"
                  >
                    Reset Town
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
