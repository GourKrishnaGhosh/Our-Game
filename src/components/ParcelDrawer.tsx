import React, { useMemo, useState } from "react";
import {
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Crosshair,
  Move,
  Trash2,
  X,
} from "lucide-react";
import {
  evaluateParcelInfrastructure,
  FACILITY_CATALOG,
  getFacilityLevelStats,
  getFacilityMaxLevel,
  getFacilityOperationalReport,
  getNextTierRequirements,
  validateFacilityConstruction,
  validateFacilityUpgrade,
} from "../state/cityStore";
import { BuildingThumbnail } from "./BuildingThumbnail";
import type {
  BuildingLevel,
  CityBlock,
  CityRegionState,
  CivicContract,
  FacilityCategory,
  FacilityType,
  QuarterId,
} from "../types/city";

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

const BUILDABLE_FACILITIES: Array<Exclude<FacilityType, "none">> = [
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
];

const CATEGORY_FILTERS: Array<{ id: "all" | FacilityCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "housing", label: "Housing" },
  { id: "civic", label: "Civic" },
  { id: "utilities", label: "Utilities" },
  { id: "economy", label: "Economy" },
];

const SHORT_EXPLANATIONS: Record<Exclude<FacilityType, "none">, string> = {
  housing: "Adds homes so more citizens can move in and pay taxes.",
  market: "Local shops that create jobs and steady city income.",
  workshop: "High-income craft production that creates jobs and some smog.",
  clinic: "Treats residents and raises overall public health.",
  school: "Educates citizens so your city can staff advanced buildings.",
  water_plant: "Pumps clean water needed for city growth and health.",
  solar_array: "Generates clean electricity to prevent city brownouts.",
  park: "Clears air pollution, reduces flood risk, and lifts morale.",
  recycling: "Cuts industrial smog and keeps streets clean.",
  transit_hub: "Boosts commuter capacity and reduces traffic pollution.",
  airport: "Multi-parcel aviation hub connecting commercial flights and helicopters.",
};

interface ParcelDrawerProps {
  region: CityRegionState;
  block: CityBlock;
  selectedBlueprint: Exclude<FacilityType, "none">;
  openContracts: CivicContract[];
  demoMode?: boolean;
  onSelectBlueprint: (facility: Exclude<FacilityType, "none">) => void;
  onBuild: (facility: Exclude<FacilityType, "none">) => void;
  onUpgrade: () => void;
  onStartMove?: (row: number, col: number) => void;
  onDemolish: () => void;
  onCompleteContract: (contractId: string) => void;
  onFocusParcel: (row: number, col: number) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case "operational":
      return "Operational";
    case "understaffed":
      return "Needs Skilled Staff";
    case "brownout":
      return "Low Power";
    case "water_shortage":
      return "Low Water";
    case "protest_disrupted":
      return "Slowed by Protest";
    case "offline":
      return "Offline (No Road Link)";
    default:
      return "Inactive";
  }
}

export function ParcelDrawer({
  region,
  block,
  selectedBlueprint,
  openContracts,
  demoMode = false,
  onSelectBlueprint,
  onBuild,
  onUpgrade,
  onStartMove,
  onDemolish,
  onCompleteContract,
  onFocusParcel,
  onClose,
  stopCanvasPropagation,
}: ParcelDrawerProps) {
  const [facilityFilter, setFacilityFilter] = useState<"all" | FacilityCategory>("all");
  const [showDetails, setShowDetails] = useState<boolean>(false);

  const displayBlock = useMemo(() => {
    if (block.facility === "airport" && block.airportFootprint) {
      const fp = block.airportFootprint;
      return (
        region.grid.find((b) => b.row === fp.anchorRow && b.col === fp.anchorCol) ?? block
      );
    }
    return block;
  }, [block, region.grid]);

  const isAirport = displayBlock.facility === "airport";
  const airportFp = displayBlock.airportFootprint;
  const occupiedSpec =
    displayBlock.facility !== "none" ? FACILITY_CATALOG[displayBlock.facility] : null;
  const occupiedLevel: BuildingLevel = displayBlock.facilityLevel ?? 1;
  const occupiedMaxLevel =
    displayBlock.facility !== "none" ? getFacilityMaxLevel(displayBlock.facility) : 3;
  const occupiedStats =
    displayBlock.facility !== "none"
      ? getFacilityLevelStats(displayBlock.facility, occupiedLevel)
      : null;

  const operationalReport = useMemo(
    () => getFacilityOperationalReport(region, displayBlock),
    [region, displayBlock]
  );
  const upgradeCheck = useMemo(
    () => validateFacilityUpgrade(region, displayBlock, demoMode),
    [region, displayBlock, demoMode]
  );
  const nextStats =
    displayBlock.facility !== "none" && upgradeCheck.nextLevel
      ? getFacilityLevelStats(displayBlock.facility, upgradeCheck.nextLevel)
      : null;

  const parcelInfra = useMemo(
    () => evaluateParcelInfrastructure(region, displayBlock),
    [region, displayBlock]
  );
  const tierReq = useMemo(() => getNextTierRequirements(region), [region]);

  const filteredFacilities = useMemo(() => {
    if (facilityFilter === "all") return BUILDABLE_FACILITIES;
    return BUILDABLE_FACILITIES.filter(
      (id) => FACILITY_CATALOG[id].category === facilityFilter
    );
  }, [facilityFilter]);

  const blueprintSpec = FACILITY_CATALOG[selectedBlueprint];
  const blueprintCheck = useMemo(
    () => validateFacilityConstruction(region, displayBlock, selectedBlueprint, demoMode),
    [region, displayBlock, selectedBlueprint, demoMode]
  );

  const parcelContracts = openContracts.filter(
    (c) => c.row === displayBlock.row && c.col === displayBlock.col
  );

  const headerTitle =
    displayBlock.quarter === "civic_square"
      ? "Town Square"
      : !displayBlock.unlocked
        ? `Outskirts Plot (${displayBlock.row + 1},${displayBlock.col + 1})`
        : isAirport
          ? `${occupiedLevel >= 2 ? "International Airport" : "Regional Airport"} · ${
              airportFp ? `${airportFp.spanRows}×${airportFp.spanCols}` : "Hub"
            }`
          : occupiedSpec
            ? `${occupiedSpec.label} · Level ${occupiedLevel}`
            : `Open Parcel (${displayBlock.row + 1},${displayBlock.col + 1})`;

  const conditionText =
    block.quarter === "civic_square"
      ? "Protected central park"
      : !block.unlocked
        ? `Unlocks at City Tier ${parcelInfra.requiredTier}`
        : occupiedSpec
          ? `${formatStatusLabel(operationalReport.operationalStatus)} · ${operationalReport.efficiencyPct}% output`
          : !parcelInfra.hasRoadAccess
            ? `${parcelInfra.roadTier} · ${QUARTER_LABELS[block.quarter]}`
            : `${parcelInfra.roadTier} · ${QUARTER_LABELS[block.quarter]}`;

  const conditionTone =
    block.quarter === "civic_square" || !block.unlocked
      ? "text-stone-400"
      : occupiedSpec
        ? operationalReport.operationalStatus === "operational"
          ? "text-emerald-300"
          : operationalReport.operationalStatus === "offline"
            ? "text-rose-300"
            : "text-amber-300"
        : !parcelInfra.hasRoadAccess
          ? "text-rose-300"
          : "text-sky-300";

  const mainStats: string[] = [];
  if (occupiedStats) {
    if (occupiedStats.housingBonus > 0) mainStats.push(`+${occupiedStats.housingBonus} Homes`);
    if (occupiedStats.jobsBonus > 0) mainStats.push(`+${occupiedStats.jobsBonus} Jobs`);
    if (occupiedStats.healthcareCapacity > 0) mainStats.push(`+${occupiedStats.healthcareCapacity} Care`);
    if (occupiedStats.educationCapacity > 0) mainStats.push(`+${occupiedStats.educationCapacity} School Seats`);
    if (occupiedStats.waterSupply > 0) mainStats.push(`+${occupiedStats.waterSupply} Water`);
    if (occupiedStats.powerSupply > 0) mainStats.push(`+${occupiedStats.powerSupply} Power`);
    const netDaily = occupiedStats.dailyRevenue - occupiedStats.dailyUpkeep;
    mainStats.push(`${netDaily >= 0 ? `+$${netDaily}` : `-$${Math.abs(netDaily)}`}/day net`);
  }

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto absolute bottom-3 left-3 w-[316px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-120px)] overflow-y-auto rounded-2xl bg-slate-950/95 border border-white/15 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
    >
      {/* 1. Name, Level & Operational Condition */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-sm font-semibold text-stone-100 truncate">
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
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition"
            title="Center camera on parcel"
            aria-label="Center camera on parcel"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition"
            title="Close parcel panel"
            aria-label="Close parcel panel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Civic Inspection Callout if present */}
      {parcelContracts.map((c) => (
        <div
          key={c.id}
          className="rounded-xl bg-amber-950/50 border border-amber-400/30 p-2.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-amber-200 truncate">{c.title}</span>
            <span className="text-emerald-300 font-semibold shrink-0">+${c.cashReward}</span>
          </div>
          <button
            type="button"
            onClick={() => onCompleteContract(c.id)}
            className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11px]"
          >
            Complete Inspection
          </button>
        </div>
      ))}

      {/* Locked Territory Expansion Requirements */}
      {!block.unlocked && block.quarter !== "civic_square" && (
        <div className="rounded-xl bg-slate-900/90 border border-amber-400/25 p-3 space-y-2">
          <div className="font-semibold text-amber-200 text-xs">
            Territory Expansion · Tier {tierReq.currentTier}
            {tierReq.nextTier ? ` → Tier ${tierReq.nextTier}` : ""}
          </div>
          <p className="text-[11px] text-stone-300 leading-snug">{tierReq.summary}</p>
          {tierReq.requirements.length > 0 && (
            <div className="space-y-1 pt-1">
              {tierReq.requirements.map((req) => (
                <div
                  key={req.label}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="flex items-center gap-1.5 text-stone-300">
                    {req.met ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    )}
                    <span>{req.label}</span>
                  </span>
                  <span className={req.met ? "text-emerald-300 font-semibold" : "text-amber-300"}>
                    {req.current}/{req.target}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2A. Built Facility: Main Stats + Available Actions */}
      {block.unlocked && block.quarter !== "civic_square" && occupiedSpec && occupiedStats && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/10">
            <BuildingThumbnail facility={displayBlock.facility} size="md" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-semibold text-stone-100 text-xs truncate">
                {occupiedSpec.label} Level {occupiedLevel}
              </div>
              <p className="text-[11px] text-stone-300 leading-tight">
                {SHORT_EXPLANATIONS[occupiedSpec.id]}
              </p>
            </div>
          </div>

          <div className="text-[11px] font-medium text-emerald-300 leading-relaxed">
            {mainStats.join(" · ")}
          </div>

          {isAirport && region.aviation && (
            <div className="text-[11px] text-sky-200">
              Active Fleet: {region.aviation.activeAircraft} aircraft ·{" "}
              {region.aviation.activeHelicopters} helicopter
              {region.aviation.activeHelicopters === 1 ? "" : "s"}
            </div>
          )}

          {operationalReport.shortfallNotes[0] && (
            <p
              className={`text-[11px] font-medium ${
                operationalReport.operationalStatus === "offline"
                  ? "text-rose-300"
                  : "text-amber-200"
              }`}
            >
              {operationalReport.shortfallNotes[0]}
            </p>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {upgradeCheck.nextLevel ? (
              <button
                type="button"
                disabled={!upgradeCheck.permitted}
                onClick={onUpgrade}
                title={upgradeCheck.reason ?? undefined}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-stone-400 text-white font-semibold text-xs transition whitespace-nowrap"
              >
                <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {upgradeCheck.permitted
                    ? isAirport
                      ? `Expand to Intl (${demoMode ? "Free" : `$${upgradeCheck.cost}`})`
                      : `Upgrade L${upgradeCheck.nextLevel} (${demoMode ? "Free" : `$${upgradeCheck.cost}`})`
                    : upgradeCheck.status === "locked_prereq"
                      ? `Needs Infra L${upgradeCheck.requiredInfraLevel}`
                      : `Upgrade ($${upgradeCheck.cost})`}
                </span>
              </button>
            ) : (
              <div className="flex-1 py-2 px-3 rounded-xl bg-white/5 text-center text-[11px] font-medium text-emerald-300">
                Max Level ({occupiedMaxLevel})
              </div>
            )}

            {!isAirport && onStartMove && (
              <button
                type="button"
                onClick={() => onStartMove(displayBlock.row, displayBlock.col)}
                data-testid="parcel-move-btn"
                className="flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-white/10 hover:bg-sky-900/70 border border-white/15 text-sky-200 font-medium text-xs transition shrink-0"
                title="Relocate building to another connected open parcel (keeps level)"
              >
                <Move className="w-3.5 h-3.5" />
                <span>Move</span>
              </button>
            )}

            <button
              type="button"
              onClick={onDemolish}
              className="flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/25 text-rose-200 font-medium text-xs transition shrink-0"
              title="Clear building and recover partial cost"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>

          {!upgradeCheck.permitted && upgradeCheck.reason && upgradeCheck.nextLevel && (
            <p className="text-[11px] text-rose-300">{upgradeCheck.reason}</p>
          )}
        </div>
      )}

      {/* 2B. Vacant Plot: Concise Facility Picker + Build Action */}
      {block.unlocked && block.quarter !== "civic_square" && !occupiedSpec && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-white/10 overflow-x-auto">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFacilityFilter(cat.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                  facilityFilter === cat.id
                    ? "bg-amber-400 text-slate-950 font-semibold"
                    : "text-stone-300 hover:text-white hover:bg-white/10"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
            {filteredFacilities.map((facId) => {
              const spec = FACILITY_CATALOG[facId];
              const check = validateFacilityConstruction(region, block, facId);
              const active = selectedBlueprint === facId;
              return (
                <button
                  key={facId}
                  type="button"
                  onClick={() => onSelectBlueprint(facId)}
                  className={`flex items-center gap-1.5 p-1.5 rounded-lg border text-left transition ${
                    active
                      ? "bg-amber-400/20 border-amber-300 text-white"
                      : check.permitted
                        ? "bg-white/5 hover:bg-white/10 border-white/10 text-stone-200"
                        : "bg-white/5 border-white/5 text-stone-500"
                  }`}
                >
                  <BuildingThumbnail facility={facId} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[11px] truncate">{spec.label}</div>
                    <div className="text-[10px] text-amber-200">
                      {demoMode ? "Free" : `$${check.cost}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-1.5 border-t border-white/10 space-y-2">
            <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/10">
              <BuildingThumbnail facility={selectedBlueprint} size="md" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-amber-200 truncate">
                    {blueprintSpec.label}
                  </span>
                  <span className="text-[10px] text-stone-300 shrink-0">
                    {blueprintSpec.dailyRevenue > 0
                      ? `+$${blueprintSpec.dailyRevenue - blueprintSpec.dailyUpkeep}/d`
                      : `-$${blueprintSpec.dailyUpkeep}/d`}
                  </span>
                </div>
                <div className="text-[10px] text-emerald-300 truncate">
                  {blueprintSpec.summary}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              {SHORT_EXPLANATIONS[selectedBlueprint]}
            </p>

            {!blueprintCheck.permitted && blueprintCheck.reason && (
              <p className="text-[11px] text-rose-300">{blueprintCheck.reason}</p>
            )}

            <button
              type="button"
              disabled={!blueprintCheck.permitted}
              onClick={() => onBuild(selectedBlueprint)}
              className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-semibold text-xs transition"
            >
              {blueprintCheck.permitted
                ? `Build ${blueprintSpec.label} (${demoMode ? "Free" : `$${blueprintCheck.cost}`})`
                : "Cannot Build Yet"}
            </button>
          </div>
        </div>
      )}

      {/* 3. Progressive Disclosure: Optional Parcel & Infrastructure Details */}
      <div className="pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="w-full flex items-center justify-between text-[11px] text-stone-400 hover:text-stone-200 py-0.5"
        >
          <span>{showDetails ? "Hide details" : "More details"}</span>
          {showDetails ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showDetails && (
          <div className="mt-2 space-y-1.5 text-[11px] text-stone-300">
            <div>
              Road:{" "}
              <span className={parcelInfra.hasRoadAccess ? "text-stone-100" : "text-rose-300 font-medium"}>
                {parcelInfra.roadTier}
              </span>
              {parcelInfra.hasTramCorridor
                ? " (Bus + Tram)"
                : parcelInfra.hasBusAccess
                  ? " (Bus Lane)"
                  : ""}{" "}
              · Utilities:{" "}
              <span className="text-stone-100">
                {parcelInfra.waterSurplus >= 0 ? `+${parcelInfra.waterSurplus}` : parcelInfra.waterSurplus} Water,{" "}
                {parcelInfra.powerSurplus >= 0 ? `+${parcelInfra.powerSurplus}` : parcelInfra.powerSurplus} Power
              </span>
            </div>

            {occupiedStats && (
              <div>
                Requires: {occupiedStats.requiredWorkers} staff ({occupiedStats.requiredSkilledWorkers} skilled) ·{" "}
                {occupiedStats.waterDemand} Water · {occupiedStats.powerDemand} Power
              </div>
            )}

            {nextStats && (
              <div className="text-sky-200">
                Next level: {nextStats.upgradeNote} (needs {nextStats.requiredSkilledWorkers} skilled staff)
              </div>
            )}

            {!occupiedStats && block.unlocked && block.quarter !== "civic_square" && (
              <div>{blueprintSpec.requirementsLabel}</div>
            )}

            {parcelInfra.nearbyFacilities.length > 0 && (
              <div className="text-stone-400">
                Nearby:{" "}
                {Array.from(new Set(parcelInfra.nearbyFacilities.map((f) => f.label)))
                  .slice(0, 4)
                  .join(", ")}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
