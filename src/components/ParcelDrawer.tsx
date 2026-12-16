import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Sparkles,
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
};

const BUILDING_THUMBNAILS: Record<Exclude<FacilityType, "none">, { body: string; roof: string; accent: string }> = {
  housing: { body: "#F3C98B", roof: "#B85E4B", accent: "#6F9D70" },
  market: { body: "#F1D7A5", roof: "#4F9B87", accent: "#D98C58" },
  workshop: { body: "#AEB9C1", roof: "#596B7A", accent: "#E3A84D" },
  clinic: { body: "#E8F0E9", roof: "#6D9F8C", accent: "#D96B70" },
  school: { body: "#E8C77F", roof: "#6D789E", accent: "#F0E5C6" },
  water_plant: { body: "#B8DDE5", roof: "#528DA7", accent: "#E8F4F4" },
  solar_array: { body: "#E5D8A2", roof: "#D9A548", accent: "#507FA3" },
  park: { body: "#B6D99B", roof: "#5C9B62", accent: "#8C633F" },
  recycling: { body: "#B9D7C2", roof: "#4C8D68", accent: "#E4D27A" },
  transit_hub: { body: "#B8C8D8", roof: "#5D7897", accent: "#E6B65F" },
};

function BuildingThumbnail({
  facility,
  large = false,
}: {
  facility: Exclude<FacilityType, "none">;
  large?: boolean;
}) {
  const colors = BUILDING_THUMBNAILS[facility];
  const isPark = facility === "park";
  const isSolar = facility === "solar_array";
  const isTransit = facility === "transit_hub";
  const isWorkshop = facility === "workshop";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 ${large ? "h-12 w-14" : "h-9 w-11"}`}
      style={{ background: "linear-gradient(145deg, #314B4A, #182A36)" }}
    >
      <svg viewBox="0 0 64 48" className="h-full w-full" role="presentation">
        <path d="M3 42 Q32 37 61 42" fill="none" stroke="#8FB18A" strokeWidth="2" />
        {isPark ? (
          <>
            <path d="M0 39 L64 39 L64 48 L0 48Z" fill="#5F9A5D" />
            <rect x="29" y="25" width="5" height="17" rx="1" fill="#8C633F" />
            <circle cx="31.5" cy="18" r="12" fill="#78B96F" />
            <circle cx="23" cy="23" r="7" fill="#91C77A" />
            <circle cx="40" cy="23" r="7" fill="#6DAF65" />
            <path d="M8 39 L15 39 L12 29Z" fill="#E5D78C" />
          </>
        ) : isSolar ? (
          <>
            <path d="M10 29 L54 29 L49 42 L15 42Z" fill="#D9A548" />
            <path d="M13 12 L51 12 L56 28 L9 28Z" fill="#416D91" stroke="#91C6D7" strokeWidth="1.5" />
            <path d="M24 12 L21 28 M37 12 L39 28 M11 20 L53 20" stroke="#A8D7E4" strokeWidth="1" />
            <path d="M31 29 L31 42" stroke="#F0D68B" strokeWidth="2" />
          </>
        ) : isTransit ? (
          <>
            <path d="M8 19 L56 19 L56 40 L8 40Z" fill={colors.body} />
            <path d="M6 18 L32 7 L58 18Z" fill={colors.roof} />
            <rect x="13" y="23" width="15" height="9" rx="1" fill="#9ED2E0" />
            <rect x="34" y="23" width="15" height="9" rx="1" fill="#9ED2E0" />
            <rect x="28" y="32" width="8" height="8" fill="#58636B" />
            <path d="M12 42 L52 42" stroke="#E6B65F" strokeWidth="2" />
          </>
        ) : (
          <>
            {isWorkshop ? <><path d="M44 5 L51 5 L51 21 L44 21Z" fill="#788C99" /><path d="M43 5 L52 5 L52 8 L43 8Z" fill="#D4DEE2" /></> : null}
            <path d="M10 20 L32 7 L54 20Z" fill={colors.roof} />
            <path d="M14 19 L50 19 L50 41 L14 41Z" fill={colors.body} stroke="#F8E8C8" strokeOpacity=".25" />
            <rect x="20" y="24" width="8" height="8" rx="1" fill="#8CC5D3" />
            <rect x="36" y="24" width="8" height="8" rx="1" fill="#8CC5D3" />
            <rect x="29" y="30" width="7" height="11" rx="1" fill={colors.accent} />
            {facility === "clinic" ? <path d="M32 12 V18 M29 15 H35" stroke="#FFF9E9" strokeWidth="2.5" strokeLinecap="round" /> : null}
            {facility === "school" ? <><circle cx="32" cy="13" r="3" fill="#F6E8C5" /><path d="M32 11 V13 H34" stroke="#68749A" strokeWidth="1" /></> : null}
            {facility === "market" ? <path d="M13 20 L51 20 L47 26 L17 26Z" fill={colors.accent} /> : null}
            {facility === "water_plant" ? <><rect x="25" y="3" width="14" height="8" rx="3" fill="#C9EDF2" /><path d="M32 11 V18" stroke="#C9EDF2" strokeWidth="2" /></> : null}
            {facility === "recycling" ? <path d="M28 12 L36 12 L33 8 M36 12 L39 17" fill="none" stroke="#F4E8A8" strokeWidth="2" strokeLinecap="round" /> : null}
          </>
        )}
      </svg>
    </span>
  );
}

interface ParcelDrawerProps {
  region: CityRegionState;
  block: CityBlock;
  selectedBlueprint: Exclude<FacilityType, "none">;
  openContracts: CivicContract[];
  onSelectBlueprint: (facility: Exclude<FacilityType, "none">) => void;
  onBuild: (facility: Exclude<FacilityType, "none">) => void;
  onUpgrade: () => void;
  onRepair: () => void;
  onDemolish: () => void;
  onCompleteContract: (contractId: string) => void;
  onFocusParcel: (row: number, col: number) => void;
  onOpenCommunityRequests?: (row: number, col: number) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case "operational":
      return "Operational";
    case "damaged":
      return "Damaged (50% Output)";
    case "understaffed":
      return "Needs Skilled Staff";
    case "brownout":
      return "Low Power";
    case "water_shortage":
      return "Low Water";
    case "protest_disrupted":
      return "Slowed by Protest";
    default:
      return "Inactive";
  }
}

export function ParcelDrawer({
  region,
  block,
  selectedBlueprint,
  openContracts,
  onSelectBlueprint,
  onBuild,
  onUpgrade,
  onRepair,
  onDemolish,
  onCompleteContract,
  onFocusParcel,
  onOpenCommunityRequests,
  onClose,
  stopCanvasPropagation,
}: ParcelDrawerProps) {
  const [facilityFilter, setFacilityFilter] = useState<"all" | FacilityCategory>("all");
  const [showDetails, setShowDetails] = useState<boolean>(false);

  const occupiedSpec =
    block.facility !== "none" ? FACILITY_CATALOG[block.facility] : null;
  const occupiedLevel: BuildingLevel = block.facilityLevel ?? 1;
  const occupiedStats =
    block.facility !== "none"
      ? getFacilityLevelStats(block.facility, occupiedLevel)
      : null;

  const operationalReport = useMemo(
    () => getFacilityOperationalReport(region, block),
    [region, block]
  );
  const upgradeCheck = useMemo(
    () => validateFacilityUpgrade(region, block),
    [region, block]
  );
  const nextStats =
    block.facility !== "none" && upgradeCheck.nextLevel
      ? getFacilityLevelStats(block.facility, upgradeCheck.nextLevel)
      : null;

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
        ? `Outskirts Plot (${block.row + 1},${block.col + 1})`
        : occupiedSpec
          ? `${occupiedSpec.label} · Level ${occupiedLevel}`
          : `Open Parcel (${block.row + 1},${block.col + 1})`;

  const conditionText =
    block.quarter === "civic_square"
      ? "Protected central park"
      : !block.unlocked
        ? `Unlocks at City Tier ${parcelInfra.requiredTier}`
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
    if (occupiedStats.housingBonus > 0) mainStats.push(`+${occupiedStats.housingBonus} Homes`);
    if (occupiedStats.jobsBonus > 0) mainStats.push(`+${occupiedStats.jobsBonus} Jobs`);
    if (occupiedStats.healthcareCapacity > 0) mainStats.push(`+${occupiedStats.healthcareCapacity} Care`);
    if (occupiedStats.educationCapacity > 0) mainStats.push(`+${occupiedStats.educationCapacity} School Seats`);
    if (occupiedStats.waterSupply > 0) mainStats.push(`+${occupiedStats.waterSupply} Water`);
    if (occupiedStats.powerSupply > 0) mainStats.push(`+${occupiedStats.powerSupply} Power`);
    const netDaily = occupiedStats.dailyRevenue - occupiedStats.dailyUpkeep;
    mainStats.push(
      occupiedStats.dailyRevenue === 0
        ? `-$${occupiedStats.dailyUpkeep}/day upkeep`
        : `${netDaily >= 0 ? `+$${netDaily}` : `-$${Math.abs(netDaily)}`}/day net`
    );
  }

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto absolute bottom-44 sm:bottom-32 lg:bottom-20 left-3 w-[340px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-215px)] sm:max-h-[calc(100vh-190px)] lg:max-h-[calc(100vh-160px)] overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-md border border-white/20 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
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

      {/* 2A. Built Facility: Main Stats + Available Actions */}
      {block.unlocked && block.quarter !== "civic_square" && occupiedSpec && occupiedStats && (
        <div className="space-y-3">
          <p className="text-[11px] text-stone-300 leading-relaxed">
            {SHORT_EXPLANATIONS[occupiedSpec.id]}
          </p>

          <div className="text-[11px] font-medium text-emerald-300 leading-relaxed">
            {mainStats.join(" · ")}
          </div>

          {operationalReport.operationalStatus !== "operational" && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>
                  {operationalReport.operationalStatus === "brownout"
                    ? "Power Grid Deficit (Brownout)"
                    : operationalReport.operationalStatus === "water_shortage"
                      ? "Water Grid Shortage"
                      : operationalReport.operationalStatus === "damaged"
                        ? "Facility Sustained Damage"
                        : operationalReport.operationalStatus === "understaffed"
                          ? "Skilled Workforce Shortage"
                          : "Civic Disruption"}
                </span>
              </div>
              <p className="text-[11px] text-stone-200 leading-relaxed">
                {operationalReport.operationalStatus === "brownout"
                  ? `Grid power is running a deficit (${parcelInfra.powerSurplus} P). Building output is reduced to ${operationalReport.efficiencyPct}%.`
                  : operationalReport.operationalStatus === "water_shortage"
                    ? `Municipal water supply is short by ${Math.abs(parcelInfra.waterSurplus)} W. Output is reduced to ${operationalReport.efficiencyPct}%.`
                    : operationalReport.operationalStatus === "damaged"
                      ? "Physical structural damage is cutting output by 50% until repaired."
                      : operationalReport.operationalStatus === "understaffed"
                        ? `Lacks skilled technicians. City education coverage is ${region.services.educationCoverage}%.`
                        : operationalReport.shortfallNotes.join(" · ")}
              </p>
              {onOpenCommunityRequests && (
                <button
                  type="button"
                  onClick={() => onOpenCommunityRequests(block.row, block.col)}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow transition"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>View Community Requests</span>
                </button>
              )}
            </div>
          )}

          {block.damaged && (
            <div className="space-y-1">
              <button
                type="button"
                disabled={!canAffordRepair}
                onClick={onRepair}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-stone-400 text-slate-950 font-semibold text-xs transition"
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {canAffordRepair
                    ? `Repair Facility ($${repairCost})`
                    : `Repair Needs $${repairCost} (Short $${repairCost - region.metrics.cash})`}
                </span>
              </button>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex items-center gap-2">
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
                    ? `Upgrade L${upgradeCheck.nextLevel} ($${upgradeCheck.cost})`
                    : upgradeCheck.status === "locked_prereq"
                      ? `Needs Infra L${upgradeCheck.requiredInfraLevel}`
                      : `Upgrade ($${upgradeCheck.cost})`}
                </span>
              </button>
            ) : (
              <div className="flex-1 py-2 px-3 rounded-xl bg-white/10 border border-white/15 text-center text-[11px] font-medium text-emerald-300">
                Fully Upgraded (Level {MAX_BUILDING_LEVEL})
              </div>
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

          <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto pr-0.5">
            {filteredFacilities.map((facId) => {
              const spec = FACILITY_CATALOG[facId];
              const check = validateFacilityConstruction(region, block, facId);
              const active = selectedBlueprint === facId;
              return (
                <button
                  key={facId}
                  type="button"
                  onClick={() => onSelectBlueprint(facId)}
                  className={`flex items-center gap-2 px-2 py-2 rounded-lg border text-left transition ${
                    active
                      ? "bg-amber-400/20 border-amber-300 text-white"
                      : check.permitted
                        ? "bg-white/5 hover:bg-white/10 border-white/10 text-stone-200"
                        : "bg-white/5 border-white/5 text-stone-500"
                  }`}
                >
                  <BuildingThumbnail facility={facId} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-semibold">{spec.label}</span>
                    <span className="mt-0.5 block text-[10px] text-amber-200">${check.cost}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-1 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-semibold text-amber-200"><BuildingThumbnail facility={selectedBlueprint} large />{blueprintSpec.label}</span>
              <span className="text-[11px] text-stone-300">
                {blueprintSpec.dailyRevenue > 0
                  ? `+$${blueprintSpec.dailyRevenue - blueprintSpec.dailyUpkeep}/day net`
                  : `-$${blueprintSpec.dailyUpkeep}/day upkeep`}
              </span>
            </div>
            <p className="text-[11px] text-stone-300 leading-relaxed">
              {SHORT_EXPLANATIONS[selectedBlueprint]}
            </p>
            <div className="text-[11px] text-emerald-300">{blueprintSpec.summary}</div>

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
                ? `Build ${blueprintSpec.label} ($${blueprintCheck.cost})`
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
          className="w-full flex items-center justify-between text-[11px] text-stone-300 hover:text-white py-0.5"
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
              Road: <span className="text-stone-100">{parcelInfra.roadTier}</span> · Utilities:{" "}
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
