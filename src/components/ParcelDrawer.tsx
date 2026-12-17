import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  evaluateParcelInfrastructure,
  FACILITY_CATALOG,
  getFacilityLevelStats,
  getFacilityOperationalReport,
  getFacilityRepairCost,
  MAX_BUILDING_LEVEL,
  TOWN_DAY_DURATION_SEC,
  validateFacilityConstruction,
  validateFacilityUpgrade,
} from "../state/cityStore";
import type {
  BuildingLevel,
  CityBlock,
  CityRegionState,
  CivicContract,
  FacilityCategory,
  FacilityType,
  QuarterId,
} from "../types/city";
import { useBuildingThumbnail } from "../world/BuildingThumbnails";

type BuildableFacility = Exclude<FacilityType, "none" | "airport">;

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "Market Quarter",
  residential_ne: "Maple Homes",
  waterfront_sw: "Meadow Parkland",
  transit_se: "Craft & Transit",
  outskirts: "Outer Meadow",
};

const BUILDABLE_FACILITIES: BuildableFacility[] = [
  "housing",
  "market",
  "workshop",
  "clinic",
  "school",
  "water_plant",
  "solar_array",
  "park",
  "recycling",
  "transit_hub",
  "road",
];

const CATEGORY_FILTERS: Array<{ id: "all" | FacilityCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "housing", label: "Homes" },
  { id: "economy", label: "Work & Shops" },
  { id: "civic", label: "Town Care" },
  { id: "utilities", label: "Power & Water" },
];

const FRIENDLY_BENEFITS: Record<BuildableFacility, { desc: string; benefit: string }> = {
  housing: {
    desc: "Cozy homes that welcome new families into town.",
    benefit: "+26 homes · +$0.7/sec",
  },
  market: {
    desc: "Neighborhood shops that bring steady per-second income.",
    benefit: "+$1.7/sec · +14 jobs",
  },
  workshop: {
    desc: "Craft makers earning strong per-second income for town.",
    benefit: "+$2.3/sec · +20 jobs",
  },
  clinic: {
    desc: "Keeps neighbors healthy and well cared for.",
    benefit: "+12% health · +65 care",
  },
  school: {
    desc: "Teaches residents so shops and clinics thrive.",
    benefit: "+65 school seats",
  },
  water_plant: {
    desc: "Supplies fresh water for homes and parks.",
    benefit: "+55 water supply",
  },
  solar_array: {
    desc: "Clean sunshine power that keeps lights bright.",
    benefit: "+55 power supply",
  },
  park: {
    desc: "Trees, flowers, and benches for fresh clean air.",
    benefit: "+11% greenery · cleaner air",
  },
  recycling: {
    desc: "Keeps town streets tidy and clears away smoke.",
    benefit: "+12% tidy streets",
  },
  transit_hub: {
    desc: "Connects neighborhoods with friendly town buses.",
    benefit: "+10 jobs · +$0.2/sec",
  },
  road: {
    desc: "Paved connector road expanding town transport and traffic pathways.",
    benefit: "+2 traffic flow · +$0.2/sec",
  },
};

interface BuildingOptionCardProps {
  facility: BuildableFacility;
  cost: number;
  permitted: boolean;
  active: boolean;
  onSelect: () => void;
  onHoverChange?: (hovering: boolean) => void;
}

function BuildingOptionCard({
  facility,
  cost,
  permitted,
  active,
  onSelect,
  onHoverChange,
}: BuildingOptionCardProps) {
  const thumb = useBuildingThumbnail(facility, 1);
  const spec = FACILITY_CATALOG[facility];
  const copy = FRIENDLY_BENEFITS[facility];

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      data-testid={`building-card-${facility}`}
      className={`group flex flex-col rounded-xl border text-left overflow-hidden transition ${
        active
          ? "bg-emerald-500/20 border-emerald-400 text-white shadow-md"
          : permitted
            ? "bg-[#152830] hover:bg-[#1B333D] border-white/10 text-stone-100"
            : "bg-[#122229] border-white/5 text-stone-400 opacity-75"
      }`}
    >
      <div className="relative h-20 w-full bg-[#EDF2EA] overflow-hidden">
        <img
          src={thumb}
          alt={spec.label}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      </div>
      <div className="p-2 space-y-0.5">
        <div className="flex items-center justify-between gap-1">
          <span className="font-semibold text-[11px] truncate">{spec.label}</span>
          <span className="font-mono text-[11px] text-amber-200 font-semibold shrink-0">
            ${cost}
          </span>
        </div>
        <div className="text-[10px] text-emerald-300 font-medium truncate">
          {copy.benefit}
        </div>
      </div>
    </button>
  );
}

interface ParcelDrawerProps {
  region: CityRegionState;
  block: CityBlock;
  selectedBlueprint: BuildableFacility;
  openContracts: CivicContract[];
  onSelectBlueprint: (facility: BuildableFacility) => void;
  onHoverBlueprint?: (facility: BuildableFacility | null) => void;
  onBuild: (facility: BuildableFacility) => void;
  onUpgrade: () => void;
  onRepair: () => void;
  onDemolish: () => void;
  onCompleteContract: (contractId: string) => void;
  onFocusParcel: (row: number, col: number) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case "operational":
      return "Running smoothly";
    case "damaged":
      return "Needs repair (50% output)";
    case "understaffed":
      return "Needs skilled staff";
    case "brownout":
      return "Needs more power";
    case "water_shortage":
      return "Needs more water";
    default:
      return "Getting ready";
  }
}

export function ParcelDrawer({
  region,
  block,
  selectedBlueprint,
  openContracts,
  onSelectBlueprint,
  onHoverBlueprint,
  onBuild,
  onUpgrade,
  onRepair,
  onDemolish,
  onCompleteContract,
  onFocusParcel,
  onClose,
  stopCanvasPropagation,
}: ParcelDrawerProps) {
  const [facilityFilter, setFacilityFilter] = useState<"all" | FacilityCategory>("all");
  const [showDetails, setShowDetails] = useState<boolean>(false);

  const occupiedFacility =
    block.facility !== "none" && block.facility !== "airport" ? block.facility : null;
  const occupiedSpec = occupiedFacility ? FACILITY_CATALOG[occupiedFacility] : null;
  const occupiedLevel: BuildingLevel = block.facilityLevel ?? 1;
  const occupiedStats =
    occupiedFacility
      ? getFacilityLevelStats(occupiedFacility, occupiedLevel)
      : null;

  const occupiedThumb = useBuildingThumbnail(
    occupiedFacility ?? selectedBlueprint,
    occupiedFacility ? occupiedLevel : 1
  );

  const operationalReport = useMemo(
    () => getFacilityOperationalReport(region, block),
    [region, block]
  );
  const upgradeCheck = useMemo(
    () => validateFacilityUpgrade(region, block),
    [region, block]
  );
  const nextStats =
    occupiedFacility && upgradeCheck.nextLevel
      ? getFacilityLevelStats(occupiedFacility, upgradeCheck.nextLevel)
      : null;
  const nextLevelThumb = useBuildingThumbnail(
    occupiedFacility ?? selectedBlueprint,
    upgradeCheck.nextLevel ?? 2
  );

  const parcelInfra = useMemo(
    () => evaluateParcelInfrastructure(region, block),
    [region, block]
  );

  const filteredFacilities = useMemo(() => {
    if (facilityFilter === "all") return BUILDABLE_FACILITIES;
    return BUILDABLE_FACILITIES.filter(
      (id) => FACILITY_CATALOG[id].category === facilityFilter
    );
  }, [facilityFilter]);

  const blueprintSpec = FACILITY_CATALOG[selectedBlueprint];
  const blueprintCheck = useMemo(
    () => validateFacilityConstruction(region, block, selectedBlueprint),
    [region, block, selectedBlueprint]
  );

  const parcelContracts = openContracts.filter(
    (c) => c.row === block.row && c.col === block.col
  );

  const repairCost =
    block.facility !== "none" && block.damaged
      ? getFacilityRepairCost(block.facility)
      : 0;
  const canAffordRepair = region.metrics.cash >= repairCost;

  const headerTitle =
    block.quarter === "civic_square"
      ? "Town Square"
      : !block.unlocked
        ? `Outer Meadow (${block.row + 1},${block.col + 1})`
        : occupiedSpec
          ? `${occupiedSpec.label} · Level ${occupiedLevel}`
          : `Open Plot (${block.row + 1},${block.col + 1})`;

  const conditionText =
    block.quarter === "civic_square"
      ? "Protected town green & fountain"
      : !block.unlocked
        ? `Unlocks at Town Level ${parcelInfra.requiredTier}`
        : occupiedSpec
          ? `${formatStatusLabel(operationalReport.operationalStatus)} · ${operationalReport.efficiencyPct}% output`
          : `Ready to build · ${QUARTER_LABELS[block.quarter]}`;

  const conditionTone =
    block.quarter === "civic_square" || !block.unlocked
      ? "text-stone-400"
      : occupiedSpec
        ? operationalReport.operationalStatus === "operational"
          ? "text-emerald-300"
          : operationalReport.operationalStatus === "damaged"
            ? "text-rose-300"
            : "text-amber-300"
        : "text-sky-300";

  const mainStats: string[] = [];
  if (occupiedStats) {
    if (occupiedStats.housingBonus > 0) mainStats.push(`+${occupiedStats.housingBonus} homes`);
    if (occupiedStats.jobsBonus > 0) mainStats.push(`+${occupiedStats.jobsBonus} jobs`);
    if (occupiedStats.healthcareCapacity > 0) mainStats.push(`+${occupiedStats.healthcareCapacity} care`);
    if (occupiedStats.educationCapacity > 0) mainStats.push(`+${occupiedStats.educationCapacity} school seats`);
    if (occupiedStats.waterSupply > 0) mainStats.push(`+${occupiedStats.waterSupply} water`);
    if (occupiedStats.powerSupply > 0) mainStats.push(`+${occupiedStats.powerSupply} power`);
    const netPerSec = (occupiedStats.dailyRevenue - occupiedStats.dailyUpkeep) / TOWN_DAY_DURATION_SEC;
    const upkeepPerSec = occupiedStats.dailyUpkeep / TOWN_DAY_DURATION_SEC;
    mainStats.push(
      occupiedStats.dailyRevenue === 0
        ? `-$${upkeepPerSec.toFixed(1)}/sec upkeep`
        : `${netPerSec >= 0 ? `+$${netPerSec.toFixed(1)}` : `-$${Math.abs(netPerSec).toFixed(1)}`}/sec net`
    );
  }

  return (
    <aside
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      data-testid="parcel-drawer"
      className="pointer-events-auto absolute bottom-36 sm:bottom-28 lg:bottom-20 left-3 w-[360px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-200px)] sm:max-h-[calc(100vh-175px)] overflow-y-auto rounded-2xl bg-[#0F1E24]/95 border border-white/15 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display text-base font-semibold text-[#F6F3EB] truncate">
            {headerTitle}
          </h2>
          <p className={`text-[11px] font-medium ${conditionTone}`}>
            {conditionText}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onFocusParcel(block.row, block.col)}
            className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition"
            title="Center camera on plot"
            aria-label="Center camera on plot"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition"
            title="Close plot panel"
            aria-label="Close plot panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Neighborhood Bonus Tasks on this plot */}
      {parcelContracts.map((c) => (
        <div
          key={c.id}
          className="rounded-xl bg-[#183037] border border-amber-300/30 p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-200 truncate">{c.title}</span>
            <span className="font-mono text-emerald-300 font-semibold shrink-0">
              +${c.cashReward}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onCompleteContract(c.id)}
            className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11px]"
          >
            Finish Task
          </button>
        </div>
      ))}

      {/* Built Plot: 3D Preview + Status + Upgrade / Repair / Clear */}
      {block.unlocked && block.quarter !== "civic_square" && occupiedSpec && occupiedStats && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-xl bg-[#152830] border border-white/10 p-2.5">
            <img
              src={occupiedThumb}
              alt={occupiedSpec.label}
              referrerPolicy="no-referrer"
              className="w-20 h-16 rounded-lg object-cover bg-[#EDF2EA] shrink-0"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] text-stone-200 leading-snug">
                {occupiedFacility ? FRIENDLY_BENEFITS[occupiedFacility].desc : ""}
              </p>
              <div className="text-[11px] font-medium text-emerald-300">
                {mainStats.join(" · ")}
              </div>
            </div>
          </div>

          {operationalReport.operationalStatus !== "operational" && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-400/35 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>{formatStatusLabel(operationalReport.operationalStatus)}</span>
              </div>
              <p className="text-[11px] text-stone-200 leading-relaxed">
                {operationalReport.operationalStatus === "brownout"
                  ? `Your town needs more electricity (${parcelInfra.powerSurplus} power). Build a Solar Microgrid on an open plot.`
                  : operationalReport.operationalStatus === "water_shortage"
                    ? `Your town needs more water (${parcelInfra.waterSurplus} water). Build a Water Station on an open plot.`
                    : operationalReport.operationalStatus === "damaged"
                      ? "Weather damage slowed this building down. Repair it to bring output back to 100%."
                      : `Build or upgrade Public Schools so neighbors learn the skills needed here.`}
              </p>
            </div>
          )}

          {block.damaged && (
            <button
              type="button"
              disabled={!canAffordRepair}
              onClick={onRepair}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-stone-400 text-slate-950 font-semibold text-xs transition"
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span>
                {canAffordRepair
                  ? `Repair Building ($${repairCost})`
                  : `Needs $${repairCost} to repair`}
              </span>
            </button>
          )}

          {/* Upgrade Preview Card */}
          {upgradeCheck.nextLevel && nextStats && (
            <div className="rounded-xl bg-[#152830] border border-white/10 p-2.5 flex items-center gap-2.5">
              <img
                src={nextLevelThumb}
                alt={`Level ${upgradeCheck.nextLevel} preview`}
                referrerPolicy="no-referrer"
                className="w-16 h-12 rounded-lg object-cover bg-[#EDF2EA] shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="font-semibold text-sky-200 text-[11px]">
                  Next: Level {upgradeCheck.nextLevel}
                </div>
                <div className="text-[11px] text-stone-300 leading-snug">
                  {nextStats.upgradeNote}
                </div>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex items-center gap-2">
            {upgradeCheck.nextLevel ? (
              <button
                type="button"
                disabled={!upgradeCheck.permitted}
                onClick={onUpgrade}
                data-testid="upgrade-building-btn"
                title={upgradeCheck.reason ?? undefined}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-stone-400 text-white font-semibold text-xs transition whitespace-nowrap"
              >
                <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {upgradeCheck.permitted
                    ? `Upgrade L${upgradeCheck.nextLevel} ($${upgradeCheck.cost})`
                    : upgradeCheck.status === "locked_prereq"
                      ? `Needs Utilities L${upgradeCheck.requiredInfraLevel}`
                      : `Upgrade ($${upgradeCheck.cost})`}
                </span>
              </button>
            ) : (
              <div className="flex-1 py-2 px-3 rounded-xl bg-white/10 border border-white/15 text-center text-[11px] font-medium text-emerald-300">
                Top Level ({MAX_BUILDING_LEVEL})
              </div>
            )}

            <button
              type="button"
              onClick={onDemolish}
              className="flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/25 text-rose-200 font-medium text-xs transition shrink-0"
              title="Clear plot and recover part of the cost"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>

          {!upgradeCheck.permitted && upgradeCheck.reason && upgradeCheck.nextLevel && (
            <p className="text-[11px] text-amber-300">{upgradeCheck.reason}</p>
          )}
        </div>
      )}

      {/* Vacant Plot: 3D-Rendered Building Selection Cards */}
      {block.unlocked && block.quarter !== "civic_square" && !occupiedSpec && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1 bg-[#152830] p-1 rounded-xl border border-white/10">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFacilityFilter(cat.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition whitespace-nowrap ${
                  facilityFilter === cat.id
                    ? "bg-amber-400 text-slate-950 font-semibold"
                    : "text-stone-300 hover:text-white hover:bg-white/10"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
            {filteredFacilities.map((facId) => {
              const check = validateFacilityConstruction(region, block, facId);
              return (
                <BuildingOptionCard
                  key={facId}
                  facility={facId}
                  cost={check.cost}
                  permitted={check.permitted}
                  active={selectedBlueprint === facId}
                  onSelect={() => onSelectBlueprint(facId)}
                  onHoverChange={(hovering) =>
                    onHoverBlueprint?.(hovering ? facId : null)
                  }
                />
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-200">{blueprintSpec.label}</span>
              <span className="font-mono text-[11px] text-emerald-300">
                {blueprintSpec.dailyRevenue > 0
                  ? `+$${((blueprintSpec.dailyRevenue - blueprintSpec.dailyUpkeep) / TOWN_DAY_DURATION_SEC).toFixed(1)}/sec`
                  : `-$${(blueprintSpec.dailyUpkeep / TOWN_DAY_DURATION_SEC).toFixed(1)}/sec upkeep`}
              </span>
            </div>
            <p className="text-[11px] text-stone-200 leading-relaxed">
              {FRIENDLY_BENEFITS[selectedBlueprint].desc}
            </p>

            {!blueprintCheck.permitted && blueprintCheck.reason && (
              <p className="text-[11px] text-amber-300">{blueprintCheck.reason}</p>
            )}

            <button
              type="button"
              disabled={!blueprintCheck.permitted}
              onClick={() => onBuild(selectedBlueprint)}
              data-testid="build-selected-btn"
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-xs transition"
            >
              {blueprintCheck.permitted
                ? `Build ${blueprintSpec.label} ($${blueprintCheck.cost})`
                : "Not Enough Money Yet"}
            </button>
          </div>
        </div>
      )}

      {/* Optional Plot Details */}
      <div className="pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="w-full flex items-center justify-between text-[11px] text-stone-300 hover:text-white py-0.5"
        >
          <span>{showDetails ? "Hide plot info" : "Plot info"}</span>
          {showDetails ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showDetails && (
          <div className="mt-2 space-y-1.5 text-[11px] text-stone-300">
            <div>
              Road: <span className="text-stone-100">{parcelInfra.roadTier}</span> · Water:{" "}
              <span className="text-stone-100">
                {parcelInfra.waterSurplus >= 0 ? `+${parcelInfra.waterSurplus}` : parcelInfra.waterSurplus}
              </span>{" "}
              · Power:{" "}
              <span className="text-stone-100">
                {parcelInfra.powerSurplus >= 0 ? `+${parcelInfra.powerSurplus}` : parcelInfra.powerSurplus}
              </span>
            </div>

            {occupiedStats && (
              <div>
                Staff: {occupiedStats.requiredWorkers} ({occupiedStats.requiredSkilledWorkers} skilled) ·
                Uses {occupiedStats.waterDemand} water, {occupiedStats.powerDemand} power
              </div>
            )}

            {parcelInfra.nearbyFacilities.length > 0 && (
              <div className="text-stone-400">
                Neighbors:{" "}
                {Array.from(new Set(parcelInfra.nearbyFacilities.map((f) => f.label)))
                  .slice(0, 4)
                  .join(", ")}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
