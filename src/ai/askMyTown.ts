import {
  FACILITY_CATALOG,
  findUpgradeableFacilityCandidate,
  getDistrictUpgradeValidation,
  getNextTierRequirements,
  getRegionRoadAnalysis,
  getRegisteredBusStopSegmentIds,
  getRoadBatchUpgradeValidation,
  validateBuyBus,
  validateFacilityConstruction,
  validateHireStaff,
} from "../state/cityStore";
import { generateTownPlanReport } from "../state/townPlanner";
import type {
  CityBlock,
  CityRegionState,
  FacilityType,
  QuarterId,
  TownMemoryEntry,
  TownPulseCategory,
  UpgradeCategory,
} from "../types/city";

export type AskTownActionKind =
  | "focus_parcel"
  | "preview_build"
  | "hire_staff"
  | "buy_bus"
  | "upgrade_roads"
  | "upgrade_district"
  | "upgrade_facility";

export interface AskTownFinding {
  title: string;
  detail: string;
  targetPlot?: { row: number; col: number };
  suggestedFacility?: Exclude<FacilityType, "none">;
}

export interface AskTownRecommendation {
  id: string;
  title: string;
  rationale: string;
  priority: "critical" | "high" | "medium" | "low";
  actionKind: AskTownActionKind;
  targetPlot?: { row: number; col: number };
  suggestedFacility?: Exclude<FacilityType, "none">;
  upgradeCategory?: UpgradeCategory;
  permitted: boolean;
  validationNote: string | null;
}

export interface AskTownQuotaStatus {
  minuteUsed: number;
  minuteLimit: number;
  dayUsed: number;
  dayLimit: number;
  cooldownRemainingSec: number;
  concurrentActive?: boolean;
}

export interface AskTownResponse {
  question: string;
  answer: string;
  problems: AskTownFinding[];
  opportunities: AskTownFinding[];
  recommendations: AskTownRecommendation[];
  source: "gemini" | "deterministic";
  cached: boolean;
  quota?: AskTownQuotaStatus;
  errorNote?: string;
  townFactsSnapshot: {
    regionName: string;
    cycle: number;
    cash: number;
    netPerSec: number;
    population: number;
    housingCapacity: number;
    vacantConnectedCount: number;
    builtCount: number;
  };
}

export interface GroundedPlotInfo {
  row: number;
  col: number;
  quarter: QuarterId;
  roadTier: string;
}

export interface GroundedBuildingInfo {
  row: number;
  col: number;
  facility: Exclude<FacilityType, "none">;
  label: string;
  level: number;
  quarter: QuarterId;
  roadConnected: boolean;
}

export interface AskTownContext {
  regionId: string;
  regionName: string;
  tier: number;
  cycle: number;
  treasury: number;
  grossPerDay: number;
  upkeepPerDay: number;
  netPerDay: number;
  netPerSec: number;
  population: {
    total: number;
    housingCapacity: number;
    employed: number;
    jobsAvailable: number;
  };
  workforce: {
    hiredStaff: number;
    workerEfficiency: number;
    skilledWorkers: number;
    requiredSkilledWorkers: number;
    totalWorkers: number;
    requiredWorkers: number;
  };
  services: {
    waterSupply: number;
    waterDemand: number;
    powerSupply: number;
    powerDemand: number;
    healthcareCoverage: number;
    educationCoverage: number;
  };
  transit: {
    fleetVehicles: number;
    purchasedBuses: number;
    registeredBusStops: number;
    passengerCapacity: number;
    reliability: number;
  };
  roads: {
    totalSegments: number;
    connectedSegments: number;
    disconnectedSegments: number;
    unconnectedBuiltBuildings: number;
    transitCorridorSegments: number;
  };
  upgrades: {
    infrastructure: number;
    transit: number;
    workers: number;
  };
  nextTierSummary: string;
  townPulse: TownPulseCategory[];
  recentMemory: Array<{ kind: TownMemoryEntry["kind"]; summary: string }>;
  buildings: GroundedBuildingInfo[];
  vacantConnectedPlots: GroundedPlotInfo[];
  vacantDisconnectedPlots: GroundedPlotInfo[];
  topPlannerPriorities: Array<{
    title: string;
    description: string;
    priority: string;
    suggestedFacility?: Exclude<FacilityType, "none">;
    targetPlot?: { row: number; col: number };
  }>;
}

const VALID_FACILITIES = new Set<string>(
  Object.keys(FACILITY_CATALOG).filter((k) => k !== "none")
);

export function buildAskTownContext(region: CityRegionState): AskTownContext {
  const roadAnalysis = getRegionRoadAnalysis(region);
  const report = generateTownPlanReport(region);
  const tierReq = getNextTierRequirements(region);
  const registeredStops = getRegisteredBusStopSegmentIds(region, roadAnalysis);
  const buildings: GroundedBuildingInfo[] = [];
  const vacantConnectedPlots: GroundedPlotInfo[] = [];
  const vacantDisconnectedPlots: GroundedPlotInfo[] = [];

  for (const b of region.grid) {
    if (!b.unlocked || b.quarter === "civic_square") continue;
    const access = roadAnalysis.parcelAccess.get(`${b.row},${b.col}`);
    if (b.facility !== "none") {
      buildings.push({
        row: b.row,
        col: b.col,
        facility: b.facility,
        label: FACILITY_CATALOG[b.facility].label,
        level: b.facilityLevel ?? 1,
        quarter: b.quarter,
        roadConnected: access ? access.isConnectedToNetwork : false,
      });
    } else {
      const plot: GroundedPlotInfo = {
        row: b.row,
        col: b.col,
        quarter: b.quarter,
        roadTier: access?.highestCategory ?? "none",
      };
      if (access?.isConnectedToNetwork) {
        vacantConnectedPlots.push(plot);
      } else {
        vacantDisconnectedPlots.push(plot);
      }
    }
  }

  return {
    regionId: region.id,
    regionName: region.name,
    tier: region.tier,
    cycle: region.dayCount,
    treasury: region.metrics.cash,
    grossPerDay: region.economy?.grossPerDay ?? 0,
    upkeepPerDay: region.economy?.upkeepPerDay ?? 0,
    netPerDay: region.economy?.netPerDay ?? 0,
    netPerSec: region.economy?.netPerSec ?? 0,
    population: {
      total: region.population.total,
      housingCapacity: region.population.housingCapacity,
      employed: region.population.employed,
      jobsAvailable: region.population.jobsAvailable,
    },
    workforce: {
      hiredStaff: region.hiredStaff ?? region.workforce?.hiredStaff ?? 0,
      workerEfficiency: region.workforce?.workerEfficiency ?? 100,
      skilledWorkers: region.workforce?.skilledWorkers ?? 0,
      requiredSkilledWorkers: region.workforce?.requiredSkilledWorkers ?? 0,
      totalWorkers: region.workforce?.totalWorkers ?? 0,
      requiredWorkers: region.workforce?.requiredWorkers ?? 0,
    },
    services: {
      waterSupply: region.services?.waterSupply ?? 0,
      waterDemand: region.services?.waterDemand ?? 0,
      powerSupply: region.services?.powerSupply ?? 0,
      powerDemand: region.services?.powerDemand ?? 0,
      healthcareCoverage: region.services?.healthcareCoverage ?? 0,
      educationCoverage: region.services?.educationCoverage ?? 0,
    },
    transit: {
      fleetVehicles: region.transit?.fleetVehicles ?? 0,
      purchasedBuses: region.purchasedBuses ?? region.transit?.purchasedBuses ?? 0,
      registeredBusStops: registeredStops.length,
      passengerCapacity: region.transit?.passengerCapacity ?? 0,
      reliability: region.transit?.reliability ?? 0,
    },
    roads: {
      totalSegments: roadAnalysis.summary.totalSegments,
      connectedSegments: roadAnalysis.summary.connectedSegments,
      disconnectedSegments: roadAnalysis.summary.disconnectedSegments,
      unconnectedBuiltBuildings: roadAnalysis.summary.unconnectedBuiltBuildings,
      transitCorridorSegments: roadAnalysis.summary.transitCorridorSegments,
    },
    upgrades: { ...region.upgrades },
    nextTierSummary: tierReq.summary,
    townPulse: report.townPulse,
    recentMemory: (region.townMemory ?? []).slice(0, 6).map((m) => ({
      kind: m.kind,
      summary: m.summary,
    })),
    buildings,
    vacantConnectedPlots,
    vacantDisconnectedPlots,
    topPlannerPriorities: report.priorities.slice(0, 5).map((p) => ({
      title: p.title,
      description: p.description,
      priority: p.priority,
      suggestedFacility: p.suggestedFacility,
      targetPlot: p.targetParcel,
    })),
  };
}

function getBlockAt(region: CityRegionState, row: unknown, col: unknown): CityBlock | null {
  if (typeof row !== "number" || typeof col !== "number") return null;
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (row < 0 || row >= 12 || col < 0 || col >= 12) return null;
  return region.grid.find((b) => b.row === row && b.col === col) ?? null;
}

function validateRecommendationPlot(
  region: CityRegionState,
  actionKind: AskTownActionKind,
  candidatePlot: { row: number; col: number } | undefined,
  fallbackPlot: GroundedPlotInfo | undefined
): { row: number; col: number } | undefined {
  if (
    actionKind === "hire_staff" ||
    actionKind === "buy_bus" ||
    actionKind === "upgrade_roads" ||
    actionKind === "upgrade_district"
  ) {
    return undefined;
  }
  const blk = candidatePlot ? getBlockAt(region, candidatePlot.row, candidatePlot.col) : null;
  if (actionKind === "preview_build") {
    if (blk && blk.unlocked && blk.quarter !== "civic_square" && blk.facility === "none") {
      return { row: blk.row, col: blk.col };
    }
    return fallbackPlot ? { row: fallbackPlot.row, col: fallbackPlot.col } : undefined;
  }
  if (actionKind === "upgrade_facility") {
    if (blk && blk.unlocked && blk.quarter !== "civic_square" && blk.facility !== "none") {
      return { row: blk.row, col: blk.col };
    }
    const upg = findUpgradeableFacilityCandidate(region);
    return upg ? { row: upg.block.row, col: upg.block.col } : undefined;
  }
  if (blk && blk.unlocked) {
    return { row: blk.row, col: blk.col };
  }
  return undefined;
}

function enrichRecommendationValidation(
  region: CityRegionState,
  rec: Omit<AskTownRecommendation, "permitted" | "validationNote">,
  vacantFallback: GroundedPlotInfo | undefined
): AskTownRecommendation {
  const safePlot = validateRecommendationPlot(region, rec.actionKind, rec.targetPlot, vacantFallback);
  const safeFacility: Exclude<FacilityType, "none"> | undefined =
    rec.suggestedFacility && VALID_FACILITIES.has(rec.suggestedFacility)
      ? rec.suggestedFacility
      : undefined;

  if (rec.actionKind === "hire_staff") {
    const check = validateHireStaff(region);
    return {
      ...rec,
      targetPlot: undefined,
      permitted: check.permitted,
      validationNote: check.permitted ? `Cost $${check.cost}` : check.reason,
    };
  }
  if (rec.actionKind === "buy_bus") {
    const check = validateBuyBus(region);
    return {
      ...rec,
      targetPlot: undefined,
      permitted: check.permitted,
      validationNote: check.permitted ? `Cost $${check.cost}` : check.reason,
    };
  }
  if (rec.actionKind === "upgrade_roads") {
    const check = getRoadBatchUpgradeValidation(region);
    return {
      ...rec,
      targetPlot: undefined,
      permitted: check.permitted,
      validationNote: check.permitted ? `Cost $${check.cost}` : check.reason,
    };
  }
  if (rec.actionKind === "upgrade_district") {
    const cat: UpgradeCategory = rec.upgradeCategory ?? "infrastructure";
    const check = getDistrictUpgradeValidation(region, cat);
    return {
      ...rec,
      targetPlot: undefined,
      upgradeCategory: cat,
      permitted: check.permitted,
      validationNote: check.permitted ? `Cost $${check.cost}` : check.reason,
    };
  }
  if (rec.actionKind === "preview_build") {
    const blk = safePlot ? getBlockAt(region, safePlot.row, safePlot.col) : null;
    if (blk && safeFacility) {
      const check = validateFacilityConstruction(region, blk, safeFacility);
      return {
        ...rec,
        targetPlot: safePlot,
        suggestedFacility: safeFacility,
        permitted: Boolean(safePlot),
        validationNote: check.permitted ? `Build cost $${check.cost}` : check.reason,
      };
    }
    return {
      ...rec,
      targetPlot: safePlot,
      suggestedFacility: safeFacility,
      permitted: Boolean(safePlot),
      validationNote: safePlot ? "Open plot ready to inspect" : "No connected vacant plots at this tier",
    };
  }
  if (rec.actionKind === "upgrade_facility") {
    const cand = findUpgradeableFacilityCandidate(region);
    const targetBlk = safePlot ? getBlockAt(region, safePlot.row, safePlot.col) : cand?.block ?? null;
    if (targetBlk && cand) {
      return {
        ...rec,
        targetPlot: { row: targetBlk.row, col: targetBlk.col },
        permitted: cand.validation.permitted,
        validationNote: cand.validation.permitted
          ? `Upgrade cost $${cand.validation.cost}`
          : cand.validation.reason,
      };
    }
    return {
      ...rec,
      targetPlot: safePlot,
      permitted: false,
      validationNote: "No upgradeable buildings available",
    };
  }

  return {
    ...rec,
    targetPlot: safePlot,
    suggestedFacility: safeFacility,
    permitted: Boolean(safePlot),
    validationNote: safePlot ? `Parcel (${safePlot.row + 1},${safePlot.col + 1})` : null,
  };
}

export function buildDeterministicTownResponse(
  rawQuestion: string,
  region: CityRegionState
): AskTownResponse {
  const question = rawQuestion.trim() || `What should ${region.name} focus on next?`;
  const q = question.toLowerCase();
  const ctx = buildAskTownContext(region);
  const vacant = ctx.vacantConnectedPlots[0];

  const problems: AskTownFinding[] = [];
  const opportunities: AskTownFinding[] = [];
  const rawRecs: Array<Omit<AskTownRecommendation, "permitted" | "validationNote">> = [];

  const waterSurplus = ctx.services.waterSupply - ctx.services.waterDemand;
  const powerSurplus = ctx.services.powerSupply - ctx.services.powerDemand;

  if (waterSurplus < 0) {
    problems.push({
      title: `Water Deficit (${waterSurplus} supply)`,
      detail: `Demand is ${ctx.services.waterDemand} vs ${ctx.services.waterSupply} supply.`,
      targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
      suggestedFacility: "water_plant",
    });
  }
  if (powerSurplus < 0) {
    problems.push({
      title: `Power Brownout (${powerSurplus} supply)`,
      detail: `Power demand (${ctx.services.powerDemand}) exceeds supply (${ctx.services.powerSupply}), cutting tax revenue by 28%.`,
      targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
      suggestedFacility: "solar_array",
    });
  }
  if (ctx.roads.unconnectedBuiltBuildings > 0) {
    const offRoad = ctx.buildings.find((b) => !b.roadConnected);
    problems.push({
      title: `${ctx.roads.unconnectedBuiltBuildings} Unconnected Building${ctx.roads.unconnectedBuiltBuildings === 1 ? "" : "s"}`,
      detail: offRoad
        ? `${offRoad.label} at (${offRoad.row + 1},${offRoad.col + 1}) is cut off from the city road network and earns reduced revenue.`
        : "Some buildings lack road access to Town Square.",
      targetPlot: offRoad ? { row: offRoad.row, col: offRoad.col } : undefined,
    });
  }
  if (ctx.workforce.workerEfficiency < 92) {
    problems.push({
      title: `Workforce Shortage (${ctx.workforce.workerEfficiency}% eff.)`,
      detail: `Skilled staff: ${ctx.workforce.skilledWorkers}/${ctx.workforce.requiredSkilledWorkers}; total workers: ${ctx.workforce.totalWorkers}/${ctx.workforce.requiredWorkers}.`,
    });
  }
  if (ctx.netPerSec < 0) {
    problems.push({
      title: `Negative Cashflow (${ctx.netPerSec.toFixed(2)}/s)`,
      detail: `Upkeep ($${ctx.upkeepPerDay}/cycle) exceeds revenue ($${ctx.grossPerDay}/cycle).`,
    });
  }
  if (region.population.housingCapacity - region.population.total <= 6) {
    problems.push({
      title: "Tight Housing Capacity",
      detail: `${region.population.total}/${region.population.housingCapacity} homes occupied; growth will stall without housing.`,
      targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
      suggestedFacility: "housing",
    });
  }

  if (vacant) {
    const bestFac: Exclude<FacilityType, "none"> =
      waterSurplus < 4
        ? "water_plant"
        : powerSurplus < 4
          ? "solar_array"
          : ctx.netPerSec < 1.2
            ? "market"
            : region.population.housingCapacity - region.population.total < 10
              ? "housing"
              : "clinic";
    opportunities.push({
      title: `${ctx.vacantConnectedPlots.length} Road-Connected Build Plots Ready`,
      detail: `Open parcel (${vacant.row + 1},${vacant.col + 1}) on a ${vacant.roadTier} road is ready for ${FACILITY_CATALOG[bestFac].label}.`,
      targetPlot: { row: vacant.row, col: vacant.col },
      suggestedFacility: bestFac,
    });
  }

  const busCheck = validateBuyBus(region);
  if (busCheck.permitted) {
    opportunities.push({
      title: `Expand Public Bus Fleet (${ctx.transit.fleetVehicles} active · ${ctx.transit.registeredBusStops} stops)`,
      detail: `Adding a bus ($${busCheck.cost}) adds +24 passenger capacity and generates +$24/cycle base fare revenue.`,
    });
  }

  const roadCheck = getRoadBatchUpgradeValidation(region);
  if (roadCheck.totalEligibleCount > 0 && roadCheck.toCategory) {
    opportunities.push({
      title: `Corridor Upgrades Available (${roadCheck.totalEligibleCount} segs)`,
      detail: `Next batch upgrades ${roadCheck.segmentCount} segments to ${roadCheck.toCategory} ($${roadCheck.cost}).`,
    });
  }

  const rateSign = ctx.netPerSec >= 0 ? "+" : "-";
  const rateStr = `${rateSign}$${Math.abs(ctx.netPerSec).toFixed(2)}/s`;
  let answer = "";

  if (q.includes("tier") || q.includes("unlock") || q.includes("territory") || q.includes("land")) {
    answer = `Territory Tier ${ctx.tier}: ${ctx.nextTierSummary}`;
  } else if (q.includes("water") || q.includes("power") || q.includes("electric") || q.includes("brownout")) {
    answer = `${ctx.regionName} utilities: Water ${ctx.services.waterSupply}/${ctx.services.waterDemand} (${waterSurplus >= 0 ? `+${waterSurplus}` : waterSurplus}), Power ${ctx.services.powerSupply}/${ctx.services.powerDemand} (${powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus}). ${
      powerSurplus < 0
        ? "Build a Solar Microgrid immediately to stop the 28% brownout tax penalty."
        : waterSurplus < 0
          ? "Build a Water Station on an open plot to restore water security."
          : "Both utility grids are currently in surplus."
    }`;
  } else if (q.includes("money") || q.includes("cash") || q.includes("income") || q.includes("econom") || q.includes("budget")) {
    answer = `Treasury sits at $${ctx.treasury.toLocaleString()} earning ${rateStr} (+$${ctx.grossPerDay} gross vs -$${ctx.upkeepPerDay} upkeep per cycle). ${
      ctx.workforce.workerEfficiency < 95
        ? `Hiring staff or adding a Public School will raise staff efficiency from ${ctx.workforce.workerEfficiency}% and lift tax revenue.`
        : vacant
          ? `Adding a Town Market ($${FACILITY_CATALOG.market.cost}) at (${vacant.row + 1},${vacant.col + 1}) or another municipal bus ($${busCheck.cost || 150}) grows steady per-second income.`
          : "Upgrading existing Markets or Workshops boosts net tax revenue."
    }`;
  } else if (q.includes("bus") || q.includes("traffic") || q.includes("transit") || q.includes("road") || q.includes("stop")) {
    answer = `Road network has ${ctx.roads.connectedSegments}/${ctx.roads.totalSegments} connected segments (${ctx.roads.transitCorridorSegments} transit corridors), ${ctx.transit.registeredBusStops} active bus stops, and ${ctx.transit.fleetVehicles} vehicles (${ctx.transit.purchasedBuses} municipal buses, ${ctx.transit.reliability}% reliability). ${
      ctx.roads.unconnectedBuiltBuildings > 0
        ? `${ctx.roads.unconnectedBuiltBuildings} built parcel(s) need a connected road link.`
        : roadCheck.permitted
          ? `Upgrading ${roadCheck.segmentCount} streets to ${roadCheck.toCategory} ($${roadCheck.cost}) expands traffic capacity.`
          : "Use Place Bus Stop on Collector+ corridors so buses stop exactly where riders need them."
    }`;
  } else if (q.includes("staff") || q.includes("worker") || q.includes("employ") || q.includes("job")) {
    answer = `Workforce efficiency is ${ctx.workforce.workerEfficiency}% (${ctx.workforce.skilledWorkers}/${ctx.workforce.requiredSkilledWorkers} skilled, ${ctx.workforce.hiredStaff} hired municipal staff) with ${ctx.population.employed}/${ctx.population.total} residents employed across ${ctx.population.jobsAvailable} jobs.`;
  } else if (q.includes("build") || q.includes("plot") || q.includes("where") || q.includes("expand")) {
    const topPriority = ctx.topPlannerPriorities[0];
    answer = vacant
      ? `${ctx.vacantConnectedPlots.length} open road-connected plots are ready—best immediate plot is (${vacant.row + 1},${vacant.col + 1}) on a ${vacant.roadTier} street. ${topPriority ? `Top municipal priority: ${topPriority.title}.` : ""}`
      : `All currently unlocked road-connected parcels are occupied (${ctx.buildings.length} buildings). Upgrade existing buildings or pave roads to remaining plots. ${ctx.nextTierSummary}`;
  } else {
    const topIssue = problems[0];
    answer = `${ctx.regionName} (Tier ${ctx.tier}, Cycle ${ctx.cycle}) holds $${ctx.treasury.toLocaleString()} (${rateStr}), ${ctx.population.total}/${ctx.population.housingCapacity} residents, and ${ctx.buildings.length} active facilities. ${
      topIssue
        ? `Main issue: ${topIssue.title} — ${topIssue.detail}`
        : vacant
          ? `Core systems are balanced; ${ctx.vacantConnectedPlots.length} connected plots are open starting at (${vacant.row + 1},${vacant.col + 1}).`
          : "All core services and roads are balanced."
    }`;
  }

  if (waterSurplus < 0 && vacant) {
    rawRecs.push({
      id: "rec_water",
      title: `Preview Water Station at (${vacant.row + 1},${vacant.col + 1})`,
      rationale: "Eliminates water deficit and protects public health.",
      priority: "critical",
      actionKind: "preview_build",
      targetPlot: { row: vacant.row, col: vacant.col },
      suggestedFacility: "water_plant",
    });
  }
  if (powerSurplus < 0 && vacant) {
    rawRecs.push({
      id: "rec_power",
      title: `Preview Solar Microgrid at (${vacant.row + 1},${vacant.col + 1})`,
      rationale: "Ends the 28% brownout revenue penalty immediately.",
      priority: "critical",
      actionKind: "preview_build",
      targetPlot: { row: vacant.row, col: vacant.col },
      suggestedFacility: "solar_array",
    });
  }
  if (ctx.workforce.workerEfficiency < 96 || q.includes("staff") || q.includes("worker")) {
    rawRecs.push({
      id: "rec_staff",
      title: "Hire Municipal Staff (+4 workers, +3 skilled)",
      rationale: `Current worker efficiency is ${ctx.workforce.workerEfficiency}%. Hiring boosts citywide productivity.`,
      priority: ctx.workforce.workerEfficiency < 85 ? "high" : "medium",
      actionKind: "hire_staff",
    });
  }
  if (q.includes("bus") || q.includes("transit") || ctx.transit.passengerCapacity < ctx.population.total) {
    rawRecs.push({
      id: "rec_bus",
      title: "Commission Municipal Bus (+24 capacity)",
      rationale: "Expands live street bus routes and adds continuous fare revenue.",
      priority: "medium",
      actionKind: "buy_bus",
    });
  }
  if (roadCheck.totalEligibleCount > 0 && roadCheck.toCategory) {
    rawRecs.push({
      id: "rec_roads",
      title: `Upgrade ${roadCheck.segmentCount} Roads -> ${roadCheck.toCategory}`,
      rationale: "Improves traffic flow, road capacity, and bus transit access.",
      priority: "medium",
      actionKind: "upgrade_roads",
    });
  }
  if (vacant && rawRecs.length < 3) {
    const suggested: Exclude<FacilityType, "none"> =
      ctx.topPlannerPriorities[0]?.suggestedFacility ??
      (ctx.netPerSec < 1.5 ? "market" : "housing");
    rawRecs.push({
      id: "rec_build_next",
      title: `Preview ${FACILITY_CATALOG[suggested].label} at (${vacant.row + 1},${vacant.col + 1})`,
      rationale: `Road-connected parcel in ${vacant.quarter.replace("_", " ")} ready for development.`,
      priority: "medium",
      actionKind: "preview_build",
      targetPlot: { row: vacant.row, col: vacant.col },
      suggestedFacility: suggested,
    });
  }
  const upgradeCand = findUpgradeableFacilityCandidate(region);
  if (upgradeCand && rawRecs.length < 4) {
    const fac = upgradeCand.block.facility !== "none" ? FACILITY_CATALOG[upgradeCand.block.facility].label : "Facility";
    rawRecs.push({
      id: "rec_upg_fac",
      title: `Focus ${fac} (${upgradeCand.block.row + 1},${upgradeCand.block.col + 1}) for L${upgradeCand.validation.nextLevel}`,
      rationale: upgradeCand.validation.permitted
        ? `Ready to upgrade now for $${upgradeCand.validation.cost}.`
        : upgradeCand.validation.reason ?? "Inspect building upgrade status.",
      priority: "low",
      actionKind: upgradeCand.validation.permitted ? "upgrade_facility" : "focus_parcel",
      targetPlot: { row: upgradeCand.block.row, col: upgradeCand.block.col },
    });
  }

  return {
    question,
    answer,
    problems: problems.slice(0, 4),
    opportunities: opportunities.slice(0, 4),
    recommendations: rawRecs
      .slice(0, 4)
      .map((r) => enrichRecommendationValidation(region, r, vacant)),
    source: "deterministic",
    cached: false,
    townFactsSnapshot: {
      regionName: ctx.regionName,
      cycle: ctx.cycle,
      cash: ctx.treasury,
      netPerSec: ctx.netPerSec,
      population: ctx.population.total,
      housingCapacity: ctx.population.housingCapacity,
      vacantConnectedCount: ctx.vacantConnectedPlots.length,
      builtCount: ctx.buildings.length,
    },
  };
}

export function sanitizeAndGroundTownResponse(
  raw: Record<string, unknown>,
  question: string,
  region: CityRegionState,
  source: "gemini" | "deterministic"
): AskTownResponse {
  const baseline = buildDeterministicTownResponse(question, region);
  const ctx = buildAskTownContext(region);
  const vacant = ctx.vacantConnectedPlots[0];

  const answer =
    typeof raw.answer === "string" && raw.answer.trim().length > 8
      ? raw.answer.trim().slice(0, 650)
      : baseline.answer;

  const parseFindingList = (val: unknown, fallback: AskTownFinding[]): AskTownFinding[] => {
    if (!Array.isArray(val) || val.length === 0) return fallback;
    const out: AskTownFinding[] = [];
    for (const item of val.slice(0, 4)) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 90) : "";
      const detail = typeof obj.detail === "string" ? obj.detail.trim().slice(0, 220) : "";
      if (!title || !detail) continue;
      const blk = getBlockAt(region, obj.row, obj.col);
      const safePlot = blk && blk.unlocked ? { row: blk.row, col: blk.col } : undefined;
      const fac =
        typeof obj.suggestedFacility === "string" && VALID_FACILITIES.has(obj.suggestedFacility)
          ? (obj.suggestedFacility as Exclude<FacilityType, "none">)
          : undefined;
      out.push({ title, detail, targetPlot: safePlot, suggestedFacility: fac });
    }
    return out.length > 0 ? out : fallback;
  };

  const validActionKinds = new Set<AskTownActionKind>([
    "focus_parcel",
    "preview_build",
    "hire_staff",
    "buy_bus",
    "upgrade_roads",
    "upgrade_district",
    "upgrade_facility",
  ]);

  let recommendations: AskTownRecommendation[] = baseline.recommendations;
  if (Array.isArray(raw.recommendations) && raw.recommendations.length > 0) {
    const parsedRecs: AskTownRecommendation[] = [];
    for (let i = 0; i < Math.min(4, raw.recommendations.length); i++) {
      const item = raw.recommendations[i] as Record<string, unknown> | null;
      if (!item || typeof item !== "object") continue;
      const title = typeof item.title === "string" ? item.title.trim().slice(0, 95) : "";
      const rationale =
        typeof item.rationale === "string" ? item.rationale.trim().slice(0, 200) : "";
      const actionKind =
        typeof item.actionKind === "string" && validActionKinds.has(item.actionKind as AskTownActionKind)
          ? (item.actionKind as AskTownActionKind)
          : "focus_parcel";
      const priority =
        item.priority === "critical" ||
        item.priority === "high" ||
        item.priority === "medium" ||
        item.priority === "low"
          ? item.priority
          : "medium";
      if (!title || !rationale) continue;

      const upgradeCategory: UpgradeCategory | undefined =
        item.upgradeCategory === "infrastructure" ||
        item.upgradeCategory === "transit" ||
        item.upgradeCategory === "workers"
          ? item.upgradeCategory
          : undefined;

      const fac =
        typeof item.suggestedFacility === "string" && VALID_FACILITIES.has(item.suggestedFacility)
          ? (item.suggestedFacility as Exclude<FacilityType, "none">)
          : undefined;

      const candidatePlot =
        typeof item.row === "number" && typeof item.col === "number"
          ? { row: item.row, col: item.col }
          : undefined;

      parsedRecs.push(
        enrichRecommendationValidation(
          region,
          {
            id: `ai_rec_${i}`,
            title,
            rationale,
            priority,
            actionKind,
            targetPlot: candidatePlot,
            suggestedFacility: fac,
            upgradeCategory,
          },
          vacant
        )
      );
    }
    if (parsedRecs.length > 0) {
      recommendations = parsedRecs;
    }
  }

  return {
    question,
    answer,
    problems: parseFindingList(raw.problems, baseline.problems),
    opportunities: parseFindingList(raw.opportunities, baseline.opportunities),
    recommendations,
    source,
    cached: false,
    quota:
      raw.quota && typeof raw.quota === "object"
        ? (raw.quota as AskTownQuotaStatus)
        : undefined,
    townFactsSnapshot: baseline.townFactsSnapshot,
  };
}

const askTownResponseCache = new Map<string, AskTownResponse>();
const MAX_ASK_CACHE_ENTRIES = 40;

export function clearAskTownCache(): void {
  askTownResponseCache.clear();
}

export function computeAskTownCacheKey(question: string, region: CityRegionState): string {
  const normQ = question.trim().toLowerCase().replace(/\s+/g, " ");
  const roadsSig = (region.roads ?? [])
    .map((s) => `${s.id}:${s.category}`)
    .sort()
    .join(",");
  const stopsSig = (region.busStopSegmentIds ?? []).slice().sort().join(",");
  const builtSig = region.grid
    .filter((b) => b.unlocked && b.facility !== "none")
    .map((b) => `${b.row},${b.col}:${b.facility}:${b.facilityLevel ?? 1}`)
    .join(";");
  const cashBand = Math.floor(region.metrics.cash / 25);
  return [
    region.id,
    region.tier,
    region.dayCount,
    cashBand,
    region.population.total,
    region.hiredStaff ?? 0,
    region.purchasedBuses ?? 0,
    region.upgrades.infrastructure,
    region.upgrades.transit,
    region.upgrades.workers,
    builtSig,
    roadsSig,
    stopsSig,
    normQ,
  ].join("|");
}

export interface AskTownQueryOptions {
  allowAi?: boolean;
  fetchFn?: typeof fetch;
}

export async function fetchAskTownQuotaStatus(
  fetchFn: typeof fetch = fetch
): Promise<AskTownQuotaStatus | null> {
  try {
    const res = await fetchFn("/api/ask-town/quota", { method: "GET" });
    if (!res.ok) return null;
    return (await res.json()) as AskTownQuotaStatus;
  } catch {
    return null;
  }
}

export async function queryAskMyTown(
  rawQuestion: string,
  region: CityRegionState,
  options: AskTownQueryOptions | typeof fetch = {}
): Promise<AskTownResponse> {
  const resolvedOpts: AskTownQueryOptions =
    typeof options === "function"
      ? { allowAi: true, fetchFn: options }
      : options;

  const allowAi = resolvedOpts.allowAi === true;
  const fetchFn = resolvedOpts.fetchFn ?? fetch;
  const question = rawQuestion.trim() || `What should ${region.name} focus on next?`;

  // Local deterministic mode (zero Gemini calls, zero network latency)
  if (!allowAi) {
    return buildDeterministicTownResponse(question, region);
  }

  const cacheKey = computeAskTownCacheKey(question, region);
  const hit = askTownResponseCache.get(cacheKey);
  if (hit && hit.source === "gemini") {
    return { ...hit, cached: true };
  }

  let result: AskTownResponse | null = null;
  let errorNote: string | undefined;
  let quotaFromError: AskTownQuotaStatus | undefined;

  try {
    const context = buildAskTownContext(region);
    const res = await fetchFn("/api/ask-town", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, context }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (data.quota && typeof data.quota === "object") {
      quotaFromError = data.quota as AskTownQuotaStatus;
    }
    if (res.ok) {
      result = sanitizeAndGroundTownResponse(data, question, region, "gemini");
      if (data.cached === true) {
        result.cached = true;
      }
    } else if (typeof data.error === "string") {
      errorNote = data.error;
    }
  } catch {
    errorNote = "Advisor server unreachable; answered locally using town records.";
  }

  if (!result) {
    const det = buildDeterministicTownResponse(question, region);
    det.quota = quotaFromError;
    det.errorNote = errorNote;
    return det;
  }

  if (askTownResponseCache.size >= MAX_ASK_CACHE_ENTRIES) {
    const oldestKey = askTownResponseCache.keys().next().value;
    if (oldestKey) askTownResponseCache.delete(oldestKey);
  }
  askTownResponseCache.set(cacheKey, result);
  return result;
}
