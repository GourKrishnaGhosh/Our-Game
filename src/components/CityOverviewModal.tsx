import React, { useRef, useState } from "react";
import { CloudRain, Sun, X } from "lucide-react";
import {
  computeCityEconomySummary,
  computeServicesFromGrid,
  getAddVehiclesValidation,
  getDistrictUpgradeValidation,
  getHireWorkersValidation,
  TOWN_DAY_DURATION_SEC,
  WEATHER_CATALOG,
} from "../state/cityStore";
import type {
  CityRegionState,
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
    title: "Town Utilities",
    summary: "Expands water and power capacity and unlocks Level 2–3 buildings.",
  },
  schools: {
    title: "Public Schools",
    summary: "Adds school seats and helps neighbors staff larger town buildings.",
  },
  transit: {
    title: "Town Bus & Tram Network",
    summary: "Upgrades buses into modern trams for cleaner air and steady ticket income.",
  },
  workers: {
    title: "Job Training",
    summary: "Helps town staff run shops, clinics, and utilities at full speed.",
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

type OverviewTab = "overview" | "upgrades" | "save";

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
  const [tab, setTab] = useState<OverviewTab>("overview");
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
  const damagedCount = region.grid.filter((b) => b.unlocked && b.damaged).length;
  const homesAvailable = Math.max(0, region.population.housingCapacity - region.population.total);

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
        data-testid="town-hall-modal"
        className="w-[min(700px,100%)] max-h-[86vh] flex flex-col rounded-2xl bg-[#0F1E24] border border-white/15 p-5 shadow-2xl text-xs space-y-4 tabular-nums"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F6F3EB]">
              {region.name} · Town Hall
            </h2>
            <p className="text-[11px] text-stone-300">
              Town Level {region.tier} · Day {region.dayCount} · {region.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-200 hover:text-white"
            aria-label="Close Town Hall"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 bg-[#152830] p-1 rounded-xl border border-white/10">
          {(
            [
              { id: "overview", label: "Town Summary" },
              { id: "upgrades", label: "Town Upgrades" },
              { id: "save", label: "Regions & Save" },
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
          {tab === "overview" && (
            <div className="space-y-3">
              {damagedCount > 0 && (
                <div className="rounded-xl border border-amber-400/35 bg-amber-950/50 px-3.5 py-2.5 text-[11px] text-amber-200">
                  {damagedCount} {damagedCount === 1 ? "building needs" : "buildings need"} repairs. Click any flagged plot in town to fix it.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-100">Money &amp; Live Economy</h3>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-stone-300">Current Money</span>
                      <span className={region.metrics.cash < 0 ? "text-rose-300 font-mono font-semibold" : "text-emerald-300 font-mono font-semibold"}>
                        {region.metrics.cash < 0
                          ? `-$${Math.abs(region.metrics.cash).toLocaleString()}`
                          : `$${region.metrics.cash.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Income vs Expenses</span>
                      <span className="font-mono text-stone-100">
                        +${economy.incomePerSec.toFixed(1)}/s / -${economy.expensesPerSec.toFixed(1)}/s
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Staff Wages &amp; Upkeep</span>
                      <span className="font-mono text-stone-300">
                        -${economy.wagesPerSec.toFixed(1)}/s wages · -${economy.upkeepPerSec.toFixed(1)}/s upkeep
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Net Income / sec</span>
                      <span className={economy.netPerSec < 0 ? "text-rose-300 font-mono font-semibold" : "text-emerald-300 font-mono font-semibold"}>
                        {economy.netPerSec >= 0 ? `+$${economy.netPerSec.toFixed(1)}/sec` : `-$${Math.abs(economy.netPerSec).toFixed(1)}/sec`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Residents &amp; Open Homes</span>
                      <span className="font-mono text-stone-100">
                        {region.population.total} living · {homesAvailable} open homes
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-100">Workforce & Schools</h3>
                  {wf && (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-stone-300">Building Staffing</span>
                        <span className={wf.workerEfficiency < 90 ? "text-amber-300 font-mono font-semibold" : "text-emerald-300 font-mono font-semibold"}>
                          {wf.workerEfficiency}%
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">Skilled Staff</span>
                        <span className="font-mono text-stone-100">
                          {wf.skilledWorkers} / {wf.requiredSkilledWorkers} needed
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">Jobs Filled</span>
                        <span className="font-mono text-stone-100">
                          {region.population.employed} / {region.population.jobsAvailable}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-300">School Coverage</span>
                        <span className={services.educationCoverage < 60 ? "text-amber-300 font-mono font-semibold" : "text-emerald-300 font-mono font-semibold"}>
                          {services.educationCapacity} / {services.educationDemand} seats ({services.educationCoverage}%)
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-2">
                  <h3 className="font-semibold text-stone-100">Water, Power & Nature</h3>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-stone-300">Water Supply</span>
                      <span className={services.waterSupply < services.waterDemand ? "text-rose-300 font-mono font-semibold" : "text-sky-200 font-mono"}>
                        {services.waterSupply} supply / {services.waterDemand} used
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Power Supply</span>
                      <span className={services.powerSupply < services.powerDemand ? "text-rose-300 font-mono font-semibold" : "text-amber-200 font-mono"}>
                        {services.powerSupply} supply / {services.powerDemand} used
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Health Care</span>
                      <span className={services.healthcareCoverage < 60 ? "text-amber-300 font-mono" : "text-emerald-300 font-mono"}>
                        {services.healthcareCoverage}% ({env.publicHealth}% health)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-300">Greenery & Clean Air</span>
                      <span className="font-mono text-stone-100">
                        {env.greenery}% green · {Math.max(0, 100 - env.pollution)}% clean air
                      </span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-stone-100">Today&apos;s Weather</h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-200">
                      {weatherInfo.polarity === "good" ? (
                        <Sun className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <CloudRain className="w-3.5 h-3.5 text-sky-300" />
                      )}
                      <span>{weatherInfo.label}</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">{weatherInfo.summary}</p>
                  <p className="text-[11px] text-amber-200 font-medium">{weatherInfo.effectsLabel}</p>
                </section>
              </div>
            </div>
          )}

          {tab === "upgrades" && (
            <div className="space-y-3">
              {tr && (
                <div className="rounded-xl bg-[#152830] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div>
                    <div className="font-semibold text-stone-100">{tr.tierLabel}</div>
                    <div className="text-stone-300">
                      {tr.fleetVehicles} vehicles · {tr.passengerCapacity} daily seats
                    </div>
                  </div>
                  <div className="font-mono text-emerald-300 font-semibold">
                    +${(tr.dailyTransitRevenue / TOWN_DAY_DURATION_SEC).toFixed(1)}/s fares · -${(tr.dailyTransitUpkeep / TOWN_DAY_DURATION_SEC).toFixed(1)}/s upkeep
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#152830] border border-white/10 p-3.5 flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-stone-100">Hire Town Staff</div>
                    <div className="text-[11px] text-stone-300">
                      +{hireCheck.batchSize} staff ({hireCheck.currentHired}/{hireCheck.maxHired} hired)
                    </div>
                    {hireCheck.reason && (
                      <div className="text-[11px] text-amber-300">{hireCheck.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!hireCheck.permitted}
                    onClick={onHireWorkers}
                    className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold shrink-0"
                  >
                    Hire (${hireCheck.cost})
                  </button>
                </div>

                <div className="rounded-xl bg-[#152830] border border-white/10 p-3.5 flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-stone-100">Add Town Buses</div>
                    <div className="text-[11px] text-stone-300">
                      +{vehicleCheck.batchSize} buses ({vehicleCheck.currentExtra}/{vehicleCheck.maxExtra} added)
                    </div>
                    <div className="text-[10px] text-stone-400">
                      Each Road Connector adds 2 fleet slots.
                    </div>
                    {vehicleCheck.reason && (
                      <div className="text-[11px] text-amber-300">{vehicleCheck.reason}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!vehicleCheck.permitted}
                    onClick={onAddVehicles}
                    className="px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold shrink-0"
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
                      className="rounded-xl bg-[#152830] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3"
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
                        className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 transition"
                      >
                        {check.level >= 4 ? "Max Level" : `Upgrade ($${check.cost})`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "save" && (
            <div className="space-y-4">
              <section className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-2">
                <h3 className="font-semibold text-stone-100">Town Regions</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {REGION_ORDER.map((rId) => {
                    const reg = save.regions[rId];
                    const open = reg.unlocked || save.showcaseMode;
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
                          {open ? `Level ${reg.tier}` : "Locked"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl bg-[#152830] border border-white/15 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-stone-300">
                  Your town saves automatically in this browser.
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
                    Start New Town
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
