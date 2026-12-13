import type {
  ChronicleEntry,
  CityBlock,
  CityRegionState,
  CityServicesState,
  CityTier,
  CivicContract,
  CoreMetrics,
  DailyQuotaState,
  EnvironmentState,
  FacilityCategory,
  FacilityType,
  FactionId,
  FactionStanding,
  GovernorProfile,
  LivingRealmSave,
  MissionState,
  PopulationState,
  QuarterId,
  RegionId,
  ResistanceKind,
  UpgradeCategory,
  WeatherType,
  WorldCommand,
} from "../types/city";

export const REALM_SAVE_KEY = "arioron_living_realm_save_v2";
export const MAX_DAILY_AI_QUESTIONS = 3;

export interface FacilitySpec {
  id: Exclude<FacilityType, "none">;
  label: string;
  category: FacilityCategory;
  cost: number;
  dailyUpkeep: number;
  dailyRevenue: number;
  housingBonus: number;
  jobsBonus: number;
  healthcareCapacity: number;
  educationCapacity: number;
  waterSupply: number;
  waterDemand: number;
  powerSupply: number;
  powerDemand: number;
  minTier: CityTier;
  envDelta: Partial<Omit<EnvironmentState, "weather">>;
  metricBonus: Partial<CoreMetrics>;
  purpose: string;
  benefits: string[];
  requirementsLabel: string;
  summary: string;
}

export const FACILITY_CATALOG: Record<Exclude<FacilityType, "none">, FacilitySpec> = {
  housing: {
    id: "housing",
    label: "Housing Block",
    category: "housing",
    cost: 180,
    dailyUpkeep: 8,
    dailyRevenue: 22,
    housingBonus: 26,
    jobsBonus: 2,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 4,
    powerSupply: 0,
    powerDemand: 5,
    minTier: 1,
    envDelta: { pollution: 2, greenery: -2 },
    metricBonus: { stability: 3 },
    purpose: "Expands residential neighborhoods to house incoming families and steady tax revenue.",
    benefits: ["+26 Housing Capacity", "+$22/day resident tax", "+2 maintenance jobs", "+3 Stability"],
    requirementsLabel: "Unlocked parcel · Road access · 4 Water · 5 Power",
    summary: "+26 housing capacity, steady resident tax",
  },
  market: {
    id: "market",
    label: "Local Market",
    category: "economy",
    cost: 210,
    dailyUpkeep: 10,
    dailyRevenue: 44,
    housingBonus: 0,
    jobsBonus: 14,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 3,
    powerSupply: 0,
    powerDemand: 5,
    minTier: 1,
    envDelta: { pollution: 3, cleanliness: -2 },
    metricBonus: { momentum: 4 },
    purpose: "Neighborhood commercial plaza supporting shops, daily commerce, and local employment.",
    benefits: ["+14 Jobs", "+$44/day trade revenue", "+4 Momentum"],
    requirementsLabel: "Unlocked parcel · Road access · 3 Water · 5 Power",
    summary: "+14 jobs, strong daily trade revenue",
  },
  workshop: {
    id: "workshop",
    label: "Craft Workshop",
    category: "economy",
    cost: 240,
    dailyUpkeep: 12,
    dailyRevenue: 58,
    housingBonus: 0,
    jobsBonus: 20,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 6,
    powerSupply: 0,
    powerDemand: 9,
    minTier: 1,
    envDelta: { pollution: 7, cleanliness: -4, publicHealth: -2 },
    metricBonus: { momentum: 5 },
    purpose: "Productive fabrication yard creating skilled jobs and high daily output with smoke emissions.",
    benefits: ["+20 Jobs", "+$58/day industrial output", "+5 Momentum"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Water · 9 Power",
    summary: "+20 jobs & high income, increases pollution",
  },
  clinic: {
    id: "clinic",
    label: "Civic Clinic",
    category: "civic",
    cost: 250,
    dailyUpkeep: 22,
    dailyRevenue: 0,
    housingBonus: 0,
    jobsBonus: 8,
    healthcareCapacity: 65,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 7,
    powerSupply: 0,
    powerDemand: 8,
    minTier: 1,
    envDelta: { publicHealth: 12, cleanliness: 3 },
    metricBonus: { trust: 5, reputation: 4 },
    purpose: "District healthcare center providing patient capacity, triage care, and disease prevention.",
    benefits: ["+65 Healthcare Capacity", "+12 Public Health", "+8 Jobs", "+5 Trust · +4 Rep"],
    requirementsLabel: "Unlocked parcel · Road access · 7 Water · 8 Power",
    summary: "+65 Healthcare, +12 Public Health, +8 jobs",
  },
  school: {
    id: "school",
    label: "Public School",
    category: "civic",
    cost: 230,
    dailyUpkeep: 18,
    dailyRevenue: 0,
    housingBonus: 0,
    jobsBonus: 8,
    healthcareCapacity: 0,
    educationCapacity: 65,
    waterSupply: 0,
    waterDemand: 6,
    powerSupply: 0,
    powerDemand: 6,
    minTier: 1,
    envDelta: { cleanliness: 2 },
    metricBonus: { trust: 5, stability: 4, reputation: 5 },
    purpose: "Public school campus raising workforce skill, civic stability, and neighborhood trust.",
    benefits: ["+65 Education Capacity", "+8 Jobs", "+5 Trust · +4 Stability · +5 Rep"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Water · 6 Power",
    summary: "+65 Education seats, lifts Stability & Trust",
  },
  water_plant: {
    id: "water_plant",
    label: "Water Station",
    category: "utilities",
    cost: 240,
    dailyUpkeep: 18,
    dailyRevenue: 8,
    housingBonus: 0,
    jobsBonus: 6,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 55,
    waterDemand: 0,
    powerSupply: 0,
    powerDemand: 6,
    minTier: 1,
    envDelta: { waterSecurity: 15, publicHealth: 6, floodRisk: -5 },
    metricBonus: { stability: 4 },
    purpose: "Municipal filtration plant and water tower supplying clean pressure for city growth.",
    benefits: ["+55 Water Supply", "+15 Water Security", "+6 Public Health · -5 Flood Risk", "+6 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Power",
    summary: "+55 Water Supply, +15 Water Security, -5 Flood Risk",
  },
  solar_array: {
    id: "solar_array",
    label: "Solar Microgrid",
    category: "utilities",
    cost: 260,
    dailyUpkeep: 10,
    dailyRevenue: 14,
    housingBonus: 0,
    jobsBonus: 5,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 1,
    powerSupply: 55,
    powerDemand: 0,
    minTier: 1,
    envDelta: { energySecurity: 16, pollution: -5 },
    metricBonus: { momentum: 3, reputation: 3 },
    purpose: "Clean photovoltaic array and battery bank powering new clinics, homes, and workshops.",
    benefits: ["+55 Power Supply", "+16 Energy Security", "-5 Pollution", "+5 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 1 Water",
    summary: "+55 Power Supply, +16 Energy Security, -5 Pollution",
  },
  park: {
    id: "park",
    label: "Green Park",
    category: "civic",
    cost: 140,
    dailyUpkeep: 8,
    dailyRevenue: 0,
    housingBonus: 0,
    jobsBonus: 2,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 3,
    powerSupply: 0,
    powerDemand: 1,
    minTier: 1,
    envDelta: { greenery: 11, pollution: -5, floodRisk: -5, publicHealth: 4 },
    metricBonus: { trust: 4 },
    purpose: "Landscaped public green space with footpaths and shade trees that cools and cleans blocks.",
    benefits: ["+11 Greenery", "-5 Pollution · -5 Flood Risk", "+4 Public Health · +4 Trust"],
    requirementsLabel: "Unlocked parcel · Road access · 3 Water · 1 Power",
    summary: "+11 Greenery, -5 Pollution, lowers flood risk",
  },
  recycling: {
    id: "recycling",
    label: "Waste & Recycling",
    category: "utilities",
    cost: 220,
    dailyUpkeep: 14,
    dailyRevenue: 10,
    housingBonus: 0,
    jobsBonus: 9,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 4,
    powerSupply: 0,
    powerDemand: 6,
    minTier: 1,
    envDelta: { cleanliness: 12, pollution: -9, publicHealth: 4 },
    metricBonus: { stability: 3 },
    purpose: "Modern sorting depot cutting industrial pollution and keeping streets clean.",
    benefits: ["+12 Cleanliness", "-9 Pollution", "+4 Public Health · +9 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 4 Water · 6 Power",
    summary: "+12 Cleanliness, -9 Pollution, +9 jobs",
  },
  transit_hub: {
    id: "transit_hub",
    label: "Transit Stop",
    category: "economy",
    cost: 250,
    dailyUpkeep: 16,
    dailyRevenue: 20,
    housingBonus: 0,
    jobsBonus: 10,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 2,
    powerSupply: 0,
    powerDemand: 6,
    minTier: 1,
    envDelta: { pollution: -5 },
    metricBonus: { momentum: 6, stability: 3 },
    purpose: "Connected bus and commuter station linking neighborhoods and reducing traffic smog.",
    benefits: ["+6 Momentum · +3 Stability", "+$20/day fares", "-5 Pollution · +10 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 2 Water · 6 Power",
    summary: "+6 Momentum, -5 Pollution, +10 jobs",
  },
};

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function classifyQuarter(row: number, col: number): {
  quarter: QuarterId;
  kind: CityBlock["kind"];
  inStarterCore: boolean;
} {
  const inStarterCore = row >= 3 && row <= 8 && col >= 3 && col <= 8;

  if ((row === 5 || row === 6) && (col === 5 || col === 6)) {
    return { quarter: "civic_square", kind: "plaza", inStarterCore: true };
  }

  if (!inStarterCore) {
    return { quarter: "outskirts", kind: "outskirts", inStarterCore: false };
  }

  if (row <= 5 && col <= 5) {
    return { quarter: "commercial_nw", kind: "commercial", inStarterCore: true };
  }
  if (row <= 5 && col >= 6) {
    return { quarter: "residential_ne", kind: "residential", inStarterCore: true };
  }
  if (row >= 6 && col <= 5) {
    return { quarter: "waterfront_sw", kind: "park", inStarterCore: true };
  }
  return { quarter: "transit_se", kind: "transit", inStarterCore: true };
}

function starterFacilityForBlock(row: number, col: number, kind: CityBlock["kind"]): FacilityType {
  if (kind === "plaza" || kind === "outskirts") return "none";
  if (row === 4 && col === 4) return "market";
  if (row === 4 && col === 5) return "workshop";
  if (row === 3 && col === 4) return "market";
  if (row === 4 && col === 7) return "housing";
  if (row === 4 && col === 8) return "housing";
  if (row === 3 && col === 7) return "housing";
  if (row === 7 && col === 4) return "park";
  if (row === 7 && col === 3) return "water_plant";
  if (row === 7 && col === 7) return "transit_hub";
  if (row === 8 && col === 7) return "workshop";
  return "none";
}

export function generate12x12Grid(): CityBlock[] {
  const blocks: CityBlock[] = [];
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const { quarter, kind, inStarterCore } = classifyQuarter(row, col);
      blocks.push({
        row,
        col,
        quarter,
        unlocked: inStarterCore,
        blockTier: 1,
        kind,
        facility: inStarterCore ? starterFacilityForBlock(row, col, kind) : "none",
        hasSolarRoof: false,
        hasBusLane: false,
        hasTramTrack: false,
        hasProtest: false,
      });
    }
  }
  return blocks;
}

export function createInitialEnvironment(regionId: RegionId): EnvironmentState {
  switch (regionId) {
    case "coastal_harbor":
      return {
        pollution: 32,
        waterSecurity: 64,
        energySecurity: 56,
        greenery: 54,
        cleanliness: 56,
        floodRisk: 46,
        publicHealth: 62,
        weather: "cloudy",
      };
    case "alpine_hub":
      return {
        pollution: 22,
        waterSecurity: 72,
        energySecurity: 64,
        greenery: 68,
        cleanliness: 66,
        floodRisk: 26,
        publicHealth: 68,
        weather: "clear",
      };
    case "arid_oasis":
      return {
        pollution: 30,
        waterSecurity: 38,
        energySecurity: 66,
        greenery: 34,
        cleanliness: 58,
        floodRisk: 14,
        publicHealth: 56,
        weather: "heatwave",
      };
    case "sunlit_valley":
    default:
      return {
        pollution: 34,
        waterSecurity: 58,
        energySecurity: 54,
        greenery: 60,
        cleanliness: 58,
        floodRisk: 24,
        publicHealth: 62,
        weather: "clear",
      };
  }
}

export function computePopulationFromGrid(
  grid: CityBlock[],
  env: EnvironmentState,
  metrics: CoreMetrics,
  prevTotal = 72
): PopulationState {
  let housingCapacity = 24; // Base central dwellings
  let jobsAvailable = 14; // Base civic/plaza jobs

  for (const b of grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const spec = FACILITY_CATALOG[b.facility];
    if (!spec) continue;
    housingCapacity += spec.housingBonus;
    jobsAvailable += spec.jobsBonus;
  }

  const satisfaction = clamp(
    Math.round(
      env.publicHealth * 0.3 +
        env.waterSecurity * 0.2 +
        metrics.trust * 0.25 +
        metrics.stability * 0.25 -
        Math.max(0, env.pollution - 45) * 0.35
    )
  );

  const total = clamp(prevTotal, 18, Math.max(18, housingCapacity));
  const employed = Math.min(total, jobsAvailable);

  return {
    total,
    housingCapacity,
    employed,
    jobsAvailable,
    satisfaction,
  };
}

export function computeServicesFromGrid(
  grid: CityBlock[],
  popTotal: number,
  infrastructureLevel: number
): CityServicesState {
  let healthcareCapacity = 20;
  let educationCapacity = 18;
  let waterSupply = 45 + infrastructureLevel * 18;
  let waterDemand = 4; // Civic plaza & municipal core
  let powerSupply = 75 + infrastructureLevel * 18;
  let powerDemand = 6; // Civic plaza & street lighting

  for (const b of grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const spec = FACILITY_CATALOG[b.facility];
    if (!spec) continue;
    healthcareCapacity += spec.healthcareCapacity;
    educationCapacity += spec.educationCapacity;
    waterSupply += spec.waterSupply;
    waterDemand += spec.waterDemand;
    powerSupply += spec.powerSupply;
    powerDemand += spec.powerDemand;
  }

  const healthcareDemand = Math.max(25, Math.round(popTotal * 0.85));
  const educationDemand = Math.max(25, Math.round(popTotal * 0.8));

  return {
    healthcareCapacity,
    healthcareDemand,
    healthcareCoverage: clamp(Math.round((healthcareCapacity / Math.max(1, healthcareDemand)) * 100)),
    educationCapacity,
    educationDemand,
    educationCoverage: clamp(Math.round((educationCapacity / Math.max(1, educationDemand)) * 100)),
    waterSupply,
    waterDemand,
    powerSupply,
    powerDemand,
  };
}

export function getBlockUnlockTier(row: number, col: number): CityTier {
  const ringDist = Math.max(Math.abs(row - 5.5), Math.abs(col - 5.5));
  if (ringDist <= 2.5) return 1;
  if (ringDist <= 3.5) return 2;
  if (ringDist <= 4.5) return 3;
  return 4;
}

export interface ParcelInfrastructureReport {
  roadTier: "Civic Boulevard" | "Collector Street" | "Neighborhood Lane" | "Unpaved Outskirts";
  hasRoadAccess: boolean;
  waterSurplus: number;
  powerSurplus: number;
  utilityStatus: "Sufficient" | "Strained" | "Deficit";
  nearbyFacilities: Array<{ label: string; facility: Exclude<FacilityType, "none"> }>;
  synergyNotes: string[];
  requiredTier: CityTier;
}

export function evaluateParcelInfrastructure(
  region: CityRegionState,
  block: CityBlock
): ParcelInfrastructureReport {
  const services =
    region.services ??
    computeServicesFromGrid(region.grid, region.population.total, region.upgrades.infrastructure);
  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const utilityStatus: ParcelInfrastructureReport["utilityStatus"] =
    waterSurplus < 0 || powerSurplus < 0
      ? "Deficit"
      : waterSurplus < 8 || powerSurplus < 8
        ? "Strained"
        : "Sufficient";

  const isBoulevardAdjacent =
    block.unlocked && (block.row >= 4 && block.row <= 7 && block.col >= 4 && block.col <= 7);
  const isCollectorAdjacent =
    block.unlocked &&
    (block.row === 3 || block.row === 8 || block.col === 3 || block.col === 8);

  const roadTier: ParcelInfrastructureReport["roadTier"] = !block.unlocked
    ? "Unpaved Outskirts"
    : isBoulevardAdjacent
      ? "Civic Boulevard"
      : isCollectorAdjacent
        ? "Collector Street"
        : "Neighborhood Lane";

  const nearbyFacilities: Array<{ label: string; facility: Exclude<FacilityType, "none"> }> = [];
  for (const other of region.grid) {
    if (!other.unlocked || other.facility === "none") continue;
    if (other.row === block.row && other.col === block.col) continue;
    const dist = Math.max(Math.abs(other.row - block.row), Math.abs(other.col - block.col));
    if (dist <= 2) {
      nearbyFacilities.push({
        label: FACILITY_CATALOG[other.facility].label,
        facility: other.facility,
      });
    }
  }

  const synergyNotes: string[] = [];
  if (nearbyFacilities.some((n) => n.facility === "park")) {
    synergyNotes.push("Adjacent green park boosts livability");
  }
  if (nearbyFacilities.some((n) => n.facility === "clinic" || n.facility === "school")) {
    synergyNotes.push("Covered by nearby civic services");
  }
  if (nearbyFacilities.some((n) => n.facility === "transit_hub")) {
    synergyNotes.push("Within transit station walk radius");
  }
  if (nearbyFacilities.some((n) => n.facility === "workshop")) {
    synergyNotes.push("Workshop noise & smoke nearby");
  }
  if (block.unlocked && synergyNotes.length === 0) {
    synergyNotes.push("Connected to municipal street grid");
  }

  return {
    roadTier,
    hasRoadAccess: block.unlocked,
    waterSurplus,
    powerSurplus,
    utilityStatus,
    nearbyFacilities,
    synergyNotes,
    requiredTier: getBlockUnlockTier(block.row, block.col),
  };
}

export interface ConstructionValidation {
  permitted: boolean;
  reason: string | null;
  cost: number;
}

export function validateFacilityConstruction(
  region: CityRegionState,
  block: CityBlock,
  facility: Exclude<FacilityType, "none">
): ConstructionValidation {
  const cost = getFacilityCost(region, facility);
  const spec = FACILITY_CATALOG[facility];
  const services =
    region.services ??
    computeServicesFromGrid(region.grid, region.population.total, region.upgrades.infrastructure);

  if (!block.unlocked) {
    return {
      permitted: false,
      reason: `Locked outskirts — reach Tier ${getBlockUnlockTier(block.row, block.col)} to unlock`,
      cost,
    };
  }
  if (block.quarter === "civic_square") {
    return {
      permitted: false,
      reason: "Central Town Square is protected civic ground",
      cost,
    };
  }
  if (block.facility !== "none") {
    return {
      permitted: false,
      reason: `Occupied by ${FACILITY_CATALOG[block.facility].label} — demolish first to redevelop`,
      cost,
    };
  }
  if (region.tier < spec.minTier) {
    return {
      permitted: false,
      reason: `Requires City Tier ${spec.minTier}`,
      cost,
    };
  }
  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
      cost,
    };
  }

  const isUtilityProducer = facility === "water_plant" || facility === "solar_array";
  if (!isUtilityProducer) {
    const waterAfter = services.waterSupply - (services.waterDemand + spec.waterDemand);
    if (waterAfter < 0) {
      return {
        permitted: false,
        reason: `Insufficient Water (${services.waterSupply - services.waterDemand} avail, needs ${spec.waterDemand}) — build Water Station`,
        cost,
      };
    }
    const powerAfter = services.powerSupply - (services.powerDemand + spec.powerDemand);
    if (powerAfter < 0) {
      return {
        permitted: false,
        reason: `Insufficient Power (${services.powerSupply - services.powerDemand} avail, needs ${spec.powerDemand}) — build Solar Microgrid`,
        cost,
      };
    }
  }

  return { permitted: true, reason: null, cost };
}

export function createInitialFactions(regionId: RegionId): Record<FactionId, FactionStanding> {
  const regionalFlavor: Record<
    RegionId,
    { guild: string; commons: string; directorate: string }
  > = {
    sunlit_valley: {
      guild: "Valley Builders Guild",
      commons: "Civic Neighborhood Commons",
      directorate: "Urban Planning Directorate",
    },
    coastal_harbor: {
      guild: "Harbor Trade Syndicate",
      commons: "Dockworkers & Fisher Commons",
      directorate: "Maritime Port Authority",
    },
    alpine_hub: {
      guild: "Alpine Grid Consortium",
      commons: "Highland Residents Union",
      directorate: "Energy & Elevation Board",
    },
    arid_oasis: {
      guild: "Solar & Logistics Guild",
      commons: "Oasis Water Stewards",
      directorate: "Resource Rationing Directorate",
    },
  };

  const names = regionalFlavor[regionId];

  return {
    guild: {
      id: "guild",
      name: names.guild,
      role: "Merchants, Contractors & Builders",
      loyalty: 54,
      resistance: "none",
      grievance: "Watching permit speed, employment, and commercial return on capital.",
    },
    commons: {
      id: "commons",
      name: names.commons,
      role: "Workers, Families & Everyday Citizens",
      loyalty: 56,
      resistance: "none",
      grievance: "Expecting clean air, healthcare access, housing, and kept promises.",
    },
    directorate: {
      id: "directorate",
      name: names.directorate,
      role: "Regulators, Engineers & Civic Planners",
      loyalty: 55,
      resistance: "none",
      grievance: "Demanding water/energy resilience, structural stability, and fiscal balance.",
    },
  };
}

export function createInitialMissions(regionId: RegionId): MissionState[] {
  return [
    {
      id: `${regionId}_m_clinic`,
      title: "Establish Neighborhood Clinic",
      category: "healthcare",
      summary: "Construct a Civic Clinic on any unlocked plot to raise Public Health.",
      context:
        "Citizens in the expanding quarters lack nearby medical care, leaving public health vulnerable to rising workshop smoke.",
      objective: {
        type: "build_facility",
        label: "Build 1 Civic Clinic on an unlocked plot",
        facility: "clinic",
        targetValue: 1,
      },
      rewardMetrics: { cash: 180, reputation: 12, trust: 6 },
      rewardEnv: { publicHealth: 4 },
      rewardFactions: { commons: 8, directorate: 4 },
      penaltyMetrics: { trust: -7, stability: -5 },
      penaltyFactions: { commons: -8 },
      startDay: 1,
      deadlineDay: 6,
      status: "active",
      followUpTopic: "Now that our Clinic is open, how should we staff and fund preventative care?",
    },
    {
      id: `${regionId}_m_clean`,
      title: "Keep Air & Streets Clean",
      category: "environment",
      summary: "Ensure town Pollution stays at or below 28% by building green or recycling works.",
      context:
        "Workshops keep jobs flowing, yet unchecked emissions risk triggering urban smog.",
      objective: {
        type: "env_at_most",
        label: "Reduce Pollution to 28% or lower",
        envKey: "pollution",
        targetValue: 28,
      },
      rewardMetrics: { cash: 150, reputation: 10, stability: 5 },
      rewardEnv: { publicHealth: 5, greenery: 3 },
      rewardFactions: { commons: 6, directorate: 6 },
      penaltyMetrics: { reputation: -6, trust: -5 },
      penaltyFactions: { directorate: -6 },
      startDay: 1,
      deadlineDay: 7,
      status: "active",
      followUpTopic: "Should we attract more clean industry now that emissions are controlled?",
    },
  ];
}

export function createDailyContracts(regionId: RegionId): CivicContract[] {
  return [
    {
      id: `${regionId}_c1`,
      title: "Inspect Central Fountain & Stone Benches",
      quarter: "civic_square",
      description: "Verify masonry and water pressure in the central park square.",
      cashReward: 120,
      reputationReward: 6,
      row: 5,
      col: 5,
      completed: false,
    },
  ];
}

function createRegionState(
  id: RegionId,
  name: string,
  subtitle: string,
  unlocked: boolean
): CityRegionState {
  const grid = generate12x12Grid();
  const environment = createInitialEnvironment(id);
  const metrics: CoreMetrics = {
    cash: unlocked ? 650 : 500,
    reputation: unlocked ? 15 : 0,
    momentum: 52,
    stability: 58,
    trust: 55,
  };
  const population = computePopulationFromGrid(grid, environment, metrics, 72);
  const services = computeServicesFromGrid(grid, population.total, 0);

  return {
    id,
    name,
    subtitle,
    unlocked,
    tier: 1,
    dayCount: 1,
    metrics,
    environment,
    population,
    services,
    factions: createInitialFactions(id),
    upgrades: {
      infrastructure: 0,
      transit: 0,
      workers: 0,
    },
    grid,
    missions: createInitialMissions(id),
    contracts: createDailyContracts(id),
    chronicle: [],
  };
}

export function createDefaultRealmSave(
  governor?: Partial<GovernorProfile>
): LivingRealmSave {
  return {
    version: 2,
    activeRegionId: "sunlit_valley",
    governor: {
      name: governor?.name?.trim() || "Governor",
      title: governor?.title?.trim() || "Steward of the Realm",
      principle: governor?.principle ?? "pragmatic_strategist",
      createdAt: Date.now(),
    },
    quota: {
      dateKey: getTodayDateKey(),
      questionsUsed: 0,
      maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS,
    },
    judgeDemoMode: false,
    regions: {
      sunlit_valley: createRegionState(
        "sunlit_valley",
        "Sunlit Valley",
        "Heartland Starter Town -> Balanced Metropolis",
        true
      ),
      coastal_harbor: createRegionState(
        "coastal_harbor",
        "Coastal Harbor Port",
        "Maritime Trade & Storm-Resilient Docks",
        false
      ),
      alpine_hub: createRegionState(
        "alpine_hub",
        "Highland Alpine Tech Hub",
        "Terraced Innovation & Clean Hydro Grid",
        false
      ),
      arid_oasis: createRegionState(
        "arid_oasis",
        "Arid Oasis Outpost",
        "Solar Engineering & Water Logistics",
        false
      ),
    },
    lastSavedAt: Date.now(),
  };
}

function hydrateRegion(reg: CityRegionState): CityRegionState {
  const defaultEnv = createInitialEnvironment(reg.id);
  const environment: EnvironmentState = {
    ...defaultEnv,
    ...(reg.environment ?? {}),
  };
  const grid = (reg.grid && reg.grid.length === 144 ? reg.grid : generate12x12Grid()).map(
    (b) => ({
      ...b,
      facility: b.facility ?? (b.unlocked ? starterFacilityForBlock(b.row, b.col, b.kind) : "none"),
    })
  );
  const population = reg.population
    ? {
        ...computePopulationFromGrid(grid, environment, reg.metrics, reg.population.total),
        ...reg.population,
      }
    : computePopulationFromGrid(grid, environment, reg.metrics, 72);
  const services = computeServicesFromGrid(
    grid,
    population.total,
    reg.upgrades?.infrastructure ?? 0
  );

  const missions = Array.isArray(reg.missions) ? reg.missions : createInitialMissions(reg.id);
  const chronicle = (reg.chronicle ?? []).map((entry) => ({
    ...entry,
    kind: entry.kind ?? "decree",
  }));

  return {
    ...reg,
    environment,
    population,
    services,
    grid,
    missions,
    chronicle,
  };
}

export function refreshDailyQuota(quota: DailyQuotaState): DailyQuotaState {
  const today = getTodayDateKey();
  if (quota.dateKey === today) return quota;
  return {
    dateKey: today,
    questionsUsed: 0,
    maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS,
  };
}

export function canAskDilemmaToday(save: LivingRealmSave): boolean {
  if (save.judgeDemoMode) return true;
  const fresh = refreshDailyQuota(save.quota);
  return fresh.questionsUsed < fresh.maxQuestionsPerDay;
}

export function evaluateFactionResistance(
  factions: Record<FactionId, FactionStanding>
): Record<FactionId, FactionStanding> {
  const mapResistance = (id: FactionId, loyalty: number): ResistanceKind => {
    if (loyalty >= 30) return "none";
    if (id === "guild") return "construction_strike";
    if (id === "commons") return "plaza_protest";
    return "maintenance_decay";
  };

  return {
    guild: {
      ...factions.guild,
      resistance: mapResistance("guild", factions.guild.loyalty),
    },
    commons: {
      ...factions.commons,
      resistance: mapResistance("commons", factions.commons.loyalty),
    },
    directorate: {
      ...factions.directorate,
      resistance: mapResistance("directorate", factions.directorate.loyalty),
    },
  };
}

export function getUpgradeCost(
  region: CityRegionState,
  category: UpgradeCategory
): number {
  const currentLevel = region.upgrades[category];
  const baseCost = 320 + currentLevel * 280;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.4 : 1.0;
  return Math.round(baseCost * strikeMultiplier);
}

export function getFacilityCost(
  region: CityRegionState,
  facility: Exclude<FacilityType, "none">
): number {
  const base = FACILITY_CATALOG[facility].cost;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  return Math.round(base * strikeMultiplier);
}

export function computeCityTier(region: CityRegionState): CityTier {
  const totalUpgrades =
    region.upgrades.infrastructure +
    region.upgrades.transit +
    region.upgrades.workers;
  const builtFacilities = region.grid.filter(
    (b) => b.unlocked && b.facility && b.facility !== "none"
  ).length;
  const avgPillar =
    (region.metrics.momentum +
      region.metrics.stability +
      region.metrics.trust) /
    3;

  if (
    (totalUpgrades >= 9 || builtFacilities >= 36) &&
    avgPillar >= 66 &&
    region.metrics.reputation >= 120
  ) {
    return 4;
  }
  if (
    (totalUpgrades >= 6 || builtFacilities >= 22) &&
    avgPillar >= 56 &&
    region.metrics.reputation >= 70
  ) {
    return 3;
  }
  if (
    (totalUpgrades >= 3 || builtFacilities >= 14) &&
    region.metrics.reputation >= 30
  ) {
    return 2;
  }
  return 1;
}

export function applyTierAndUpgradesToGrid(
  region: CityRegionState
): CityBlock[] {
  const tier = computeCityTier(region);
  const hasProtests =
    region.factions.commons.resistance === "plaza_protest";

  return region.grid.map((block) => {
    const ringDist = Math.max(
      Math.abs(block.row - 5.5),
      Math.abs(block.col - 5.5)
    );
    const unlocked =
      tier === 1
        ? ringDist <= 2.5
        : tier === 2
          ? ringDist <= 3.5
          : tier === 3
            ? ringDist <= 4.5
            : true;

    const quarter =
      block.quarter === "outskirts" && unlocked
        ? block.row <= 5 && block.col <= 5
          ? "commercial_nw"
          : block.row <= 5 && block.col >= 6
            ? "residential_ne"
            : block.row >= 6 && block.col <= 5
              ? "waterfront_sw"
              : "transit_se"
        : block.quarter;

    const kind: CityBlock["kind"] =
      quarter === "civic_square"
        ? "plaza"
        : quarter === "commercial_nw"
          ? "commercial"
          : quarter === "residential_ne"
            ? "residential"
            : quarter === "waterfront_sw"
              ? "park"
              : quarter === "transit_se"
                ? "transit"
                : "outskirts";

    return {
      ...block,
      unlocked,
      quarter,
      kind,
      facility: block.facility ?? "none",
      blockTier: unlocked ? tier : 1,
      hasSolarRoof:
        unlocked &&
        region.upgrades.infrastructure >= 2 &&
        (kind === "residential" || kind === "commercial"),
      hasBusLane:
        unlocked &&
        region.upgrades.transit >= 1 &&
        (block.row === 5 || block.col === 6),
      hasTramTrack:
        unlocked &&
        region.upgrades.transit >= 3 &&
        (block.row === 4 || block.row === 7),
      hasProtest:
        hasProtests && quarter === "civic_square" && block.row === 5 && block.col === 6,
    };
  });
}

function applyMetricDeltas(metrics: CoreMetrics, delta: Partial<CoreMetrics>): CoreMetrics {
  return {
    cash: Math.max(0, metrics.cash + Math.round(delta.cash ?? 0)),
    reputation: Math.max(0, metrics.reputation + Math.round(delta.reputation ?? 0)),
    momentum: clamp(metrics.momentum + (delta.momentum ?? 0)),
    stability: clamp(metrics.stability + (delta.stability ?? 0)),
    trust: clamp(metrics.trust + (delta.trust ?? 0)),
  };
}

function applyEnvDeltas(
  env: EnvironmentState,
  delta: Partial<Omit<EnvironmentState, "weather">>
): EnvironmentState {
  return {
    ...env,
    pollution: clamp(env.pollution + (delta.pollution ?? 0)),
    waterSecurity: clamp(env.waterSecurity + (delta.waterSecurity ?? 0)),
    energySecurity: clamp(env.energySecurity + (delta.energySecurity ?? 0)),
    greenery: clamp(env.greenery + (delta.greenery ?? 0)),
    cleanliness: clamp(env.cleanliness + (delta.cleanliness ?? 0)),
    floodRisk: clamp(env.floodRisk + (delta.floodRisk ?? 0)),
    publicHealth: clamp(env.publicHealth + (delta.publicHealth ?? 0)),
  };
}

function applyFactionDeltas(
  factions: Record<FactionId, FactionStanding>,
  delta: Partial<Record<FactionId, number>>
): Record<FactionId, FactionStanding> {
  return evaluateFactionResistance({
    guild: {
      ...factions.guild,
      loyalty: clamp(factions.guild.loyalty + (delta.guild ?? 0)),
    },
    commons: {
      ...factions.commons,
      loyalty: clamp(factions.commons.loyalty + (delta.commons ?? 0)),
    },
    directorate: {
      ...factions.directorate,
      loyalty: clamp(factions.directorate.loyalty + (delta.directorate ?? 0)),
    },
  });
}

export function getMissionProgress(region: CityRegionState, mission: MissionState): {
  current: number;
  target: number;
  met: boolean;
  progressText: string;
} {
  const obj = mission.objective;
  switch (obj.type) {
    case "build_facility": {
      const matches = region.grid.filter(
        (b) =>
          b.unlocked &&
          b.facility === obj.facility &&
          (!obj.quarter || b.quarter === obj.quarter)
      ).length;
      return {
        current: matches,
        target: obj.targetValue,
        met: matches >= obj.targetValue,
        progressText: `${matches}/${obj.targetValue} built`,
      };
    }
    case "env_at_least": {
      const val = obj.envKey ? region.environment[obj.envKey] : 0;
      return {
        current: val,
        target: obj.targetValue,
        met: val >= obj.targetValue,
        progressText: `${val}% / ${obj.targetValue}%+`,
      };
    }
    case "env_at_most": {
      const val = obj.envKey ? region.environment[obj.envKey] : 100;
      return {
        current: val,
        target: obj.targetValue,
        met: val <= obj.targetValue,
        progressText: `${val}% (goal ≤ ${obj.targetValue}%)`,
      };
    }
    case "metric_at_least": {
      const val = obj.metricKey ? region.metrics[obj.metricKey] : 0;
      return {
        current: val,
        target: obj.targetValue,
        met: val >= obj.targetValue,
        progressText: `${val} / ${obj.targetValue}+`,
      };
    }
    case "upgrade_at_least": {
      const val = obj.upgradeKey ? region.upgrades[obj.upgradeKey] : 0;
      return {
        current: val,
        target: obj.targetValue,
        met: val >= obj.targetValue,
        progressText: `Lvl ${val} / ${obj.targetValue}`,
      };
    }
  }
}

export function evaluateMissions(region: CityRegionState): CityRegionState {
  let nextMetrics = region.metrics;
  let nextEnv = region.environment;
  let nextFactions = region.factions;
  const newEntries: ChronicleEntry[] = [];

  const updatedMissions = region.missions.map((m) => {
    if (m.status !== "active") return m;
    const progress = getMissionProgress(region, m);
    if (progress.met) {
      nextMetrics = applyMetricDeltas(nextMetrics, m.rewardMetrics);
      nextEnv = applyEnvDeltas(nextEnv, m.rewardEnv);
      nextFactions = applyFactionDeltas(nextFactions, m.rewardFactions);
      newEntries.push({
        id: `chr_mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        day: region.dayCount,
        timestamp: Date.now(),
        regionId: region.id,
        kind: "mission_completed",
        question: m.sourceQuestion || m.title,
        chosenStance: `Mission Completed: ${m.title}`,
        advisorPushback: m.context,
        consequenceSummary: `${m.objective.label} achieved (+$${m.rewardMetrics.cash ?? 0}, +${m.rewardMetrics.reputation ?? 0} Rep).`,
        pillarDelta: m.rewardMetrics,
        factionDelta: m.rewardFactions,
      });
      return { ...m, status: "completed" as const };
    }
    if (region.dayCount > m.deadlineDay) {
      nextMetrics = applyMetricDeltas(nextMetrics, m.penaltyMetrics);
      nextFactions = applyFactionDeltas(nextFactions, m.penaltyFactions);
      newEntries.push({
        id: `chr_mf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        day: region.dayCount,
        timestamp: Date.now(),
        regionId: region.id,
        kind: "mission_failed",
        question: m.sourceQuestion || m.title,
        chosenStance: `Mission Failed: ${m.title}`,
        advisorPushback: m.context,
        consequenceSummary: `Deadline Day ${m.deadlineDay} missed (${progress.progressText}).`,
        pillarDelta: m.penaltyMetrics,
        factionDelta: m.penaltyFactions,
      });
      return { ...m, status: "failed" as const };
    }
    return m;
  });

  if (newEntries.length === 0) return region;

  const drafted: CityRegionState = {
    ...region,
    metrics: nextMetrics,
    environment: nextEnv,
    factions: nextFactions,
    missions: updatedMissions,
    chronicle: [...newEntries, ...region.chronicle],
  };

  const nextTier = computeCityTier(drafted);
  const nextGrid = applyTierAndUpgradesToGrid({ ...drafted, tier: nextTier });
  const nextPop = computePopulationFromGrid(
    nextGrid,
    nextEnv,
    nextMetrics,
    drafted.population.total
  );
  return {
    ...drafted,
    tier: nextTier,
    grid: nextGrid,
    population: nextPop,
    services: computeServicesFromGrid(nextGrid, nextPop.total, drafted.upgrades.infrastructure),
  };
}

function finalizeRegionUpdate(
  save: LivingRealmSave,
  updatedRegion: CityRegionState
): LivingRealmSave {
  const evaluated = evaluateMissions(updatedRegion);
  const nextTier = computeCityTier(evaluated);
  const nextGrid = applyTierAndUpgradesToGrid({ ...evaluated, tier: nextTier });
  const nextPopulation = computePopulationFromGrid(
    nextGrid,
    evaluated.environment,
    evaluated.metrics,
    evaluated.population.total
  );
  const nextServices = computeServicesFromGrid(
    nextGrid,
    nextPopulation.total,
    evaluated.upgrades.infrastructure
  );

  const finalizedRegion: CityRegionState = {
    ...evaluated,
    tier: nextTier,
    grid: nextGrid,
    population: nextPopulation,
    services: nextServices,
  };

  const nextRegions = { ...save.regions, [finalizedRegion.id]: finalizedRegion };
  if (nextTier === 4) {
    const order: RegionId[] = [
      "sunlit_valley",
      "coastal_harbor",
      "alpine_hub",
      "arid_oasis",
    ];
    const currentIdx = order.indexOf(finalizedRegion.id);
    const nextRegionId = order[currentIdx + 1];
    if (nextRegionId && !nextRegions[nextRegionId].unlocked) {
      nextRegions[nextRegionId] = {
        ...nextRegions[nextRegionId],
        unlocked: true,
      };
    }
  }

  return {
    ...save,
    regions: nextRegions,
    lastSavedAt: Date.now(),
  };
}

export function constructFacilityOnBlock(
  save: LivingRealmSave,
  row: number,
  col: number,
  facility: Exclude<FacilityType, "none">
): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) return save;
  const block = reg.grid[blockIdx];
  const validation = validateFacilityConstruction(reg, block, facility);
  if (!validation.permitted) return save;

  const spec = FACILITY_CATALOG[facility];
  const cost = validation.cost;

  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx ? { ...b, facility } : b
  );
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    ...spec.metricBonus,
    cash: -cost,
  });
  const nextEnv = applyEnvDeltas(reg.environment, spec.envDelta);
  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const nextServices = computeServicesFromGrid(
    nextGrid,
    nextPop.total,
    reg.upgrades.infrastructure
  );

  const entry: ChronicleEntry = {
    id: `chr_bld_${Date.now()}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Development at Parcel (${row + 1},${col + 1})`,
    chosenStance: `Built ${spec.label}`,
    advisorPushback: spec.purpose,
    consequenceSummary: `Spent $${cost} constructing ${spec.label} in ${block.quarter.replace("_", " ")} (Upkeep $${spec.dailyUpkeep}/day).`,
    pillarDelta: { ...spec.metricBonus, cash: -cost },
    factionDelta: {},
  };

  return finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    environment: nextEnv,
    population: nextPop,
    services: nextServices,
    chronicle: [entry, ...reg.chronicle],
  });
}

export function demolishFacilityOnBlock(
  save: LivingRealmSave,
  row: number,
  col: number
): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) return save;
  const block = reg.grid[blockIdx];
  if (!block.unlocked || block.quarter === "civic_square" || block.facility === "none") {
    return save;
  }

  const prevSpec = FACILITY_CATALOG[block.facility];
  const salvage = Math.round(prevSpec.cost * 0.35);
  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx ? { ...b, facility: "none" as const } : b
  );
  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: salvage });
  const nextPop = computePopulationFromGrid(
    nextGrid,
    reg.environment,
    nextMetrics,
    reg.population.total
  );
  const nextServices = computeServicesFromGrid(
    nextGrid,
    nextPop.total,
    reg.upgrades.infrastructure
  );

  const entry: ChronicleEntry = {
    id: `chr_dem_${Date.now()}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Parcel Redevelopment at (${row + 1},${col + 1})`,
    chosenStance: `Cleared ${prevSpec.label}`,
    advisorPushback: "Parcel cleared and returned to buildable land.",
    consequenceSummary: `Decommissioned ${prevSpec.label} on Parcel (${row + 1},${col + 1}), recovering $${salvage} salvage.`,
    pillarDelta: { cash: salvage },
    factionDelta: {},
  };

  return finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    population: nextPop,
    services: nextServices,
    chronicle: [entry, ...reg.chronicle],
  });
}

function deriveWeatherFromState(regionId: RegionId, env: EnvironmentState): WeatherType {
  if (env.pollution >= 68) return "smog";
  if (env.floodRisk >= 74) return "flooding";
  if (regionId === "coastal_harbor" && env.floodRisk >= 52) return "storm";
  if (regionId === "arid_oasis" && env.waterSecurity <= 45) return "heatwave";
  if (env.floodRisk >= 45 && env.greenery < 50) return "rain";
  if (env.pollution >= 48) return "cloudy";
  return "clear";
}

export function advanceDay(save: LivingRealmSave): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const nextDay = reg.dayCount + 1;
  const services =
    reg.services ??
    computeServicesFromGrid(reg.grid, reg.population.total, reg.upgrades.infrastructure);

  const eduProductivityMult = services.educationCoverage >= 75 ? 1.15 : 1.0;
  let grossRevenue = 45 + Math.round(reg.population.employed * 1.6 * eduProductivityMult);
  let totalUpkeep = 20;
  let dailyPollution = 1;
  let dailyGreenery = 0;
  let dailyCleanliness = -1;

  for (const b of reg.grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const spec = FACILITY_CATALOG[b.facility];
    grossRevenue += spec.dailyRevenue;
    totalUpkeep += spec.dailyUpkeep;
    if (b.facility === "workshop" || b.facility === "market") {
      dailyPollution += b.facility === "workshop" ? 3 : 1;
    }
    if (b.facility === "park") {
      dailyPollution -= 2;
      dailyGreenery += 1;
    }
    if (b.facility === "recycling") {
      dailyPollution -= 3;
      dailyCleanliness += 3;
    }
    if (b.facility === "solar_array") {
      dailyPollution -= 1;
    }
  }

  grossRevenue += reg.upgrades.workers * 18 + reg.upgrades.transit * 12;
  if (reg.factions.directorate.resistance === "maintenance_decay") {
    totalUpkeep += 60;
  }

  const netCash = grossRevenue - totalUpkeep;

  // Environmental & Service Capacities interactions
  const nextPollution = clamp(
    reg.environment.pollution + dailyPollution - reg.upgrades.infrastructure
  );
  const nextGreenery = clamp(reg.environment.greenery + dailyGreenery);
  const nextCleanliness = clamp(reg.environment.cleanliness + dailyCleanliness);

  let healthDelta = 0;
  if (nextPollution >= 60) healthDelta -= 4;
  else if (nextPollution <= 30) healthDelta += 2;
  if (reg.environment.waterSecurity < 45 || services.waterSupply < services.waterDemand) healthDelta -= 4;
  else if (reg.environment.waterSecurity >= 65) healthDelta += 1;
  if (nextCleanliness < 40) healthDelta -= 2;
  if (services.healthcareCoverage >= 80) healthDelta += 3;
  else if (services.healthcareCoverage < 45) healthDelta -= 3;

  const nextHealth = clamp(reg.environment.publicHealth + healthDelta);

  const floodBaseDelta =
    (reg.id === "coastal_harbor" ? 2 : 0) +
    (nextGreenery < 45 ? 2 : -1) -
    Math.floor(reg.upgrades.infrastructure / 2);
  const nextFloodRisk = clamp(reg.environment.floodRisk + floodBaseDelta);

  const draftEnv: EnvironmentState = {
    ...reg.environment,
    pollution: nextPollution,
    greenery: nextGreenery,
    cleanliness: nextCleanliness,
    publicHealth: nextHealth,
    floodRisk: nextFloodRisk,
  };
  draftEnv.weather = deriveWeatherFromState(reg.id, draftEnv);

  // Population growth / decline
  let popGrowth = 0;
  if (
    reg.population.total < reg.population.housingCapacity &&
    nextHealth >= 55 &&
    reg.metrics.trust >= 45
  ) {
    popGrowth = 3;
  } else if (nextHealth < 40 || reg.environment.waterSecurity < 35) {
    popGrowth = -3;
  }

  const nextPopTotal = clamp(
    reg.population.total + popGrowth,
    18,
    Math.max(18, reg.population.housingCapacity)
  );
  const unemployment = Math.max(0, nextPopTotal - reg.population.jobsAvailable);
  const utilityShortfall =
    services.waterSupply < services.waterDemand || services.powerSupply < services.powerDemand;

  const metricDrift: Partial<CoreMetrics> = {
    cash: netCash,
    stability:
      (unemployment > 18 ? -3 : nextHealth < 45 ? -2 : 1) +
      (services.educationCoverage >= 75 ? 1 : services.educationCoverage < 40 ? -1 : 0) +
      (utilityShortfall ? -2 : 0),
    trust:
      (nextPollution >= 65 ? -3 : nextHealth >= 68 ? 1 : 0) +
      (services.educationCoverage >= 75 ? 1 : 0),
    momentum:
      (draftEnv.weather === "storm" || draftEnv.weather === "flooding" ? -3 : 1) +
      (utilityShortfall ? -2 : 0),
  };

  const nextMetrics = applyMetricDeltas(reg.metrics, metricDrift);
  const nextPop = computePopulationFromGrid(reg.grid, draftEnv, nextMetrics, nextPopTotal);
  const nextServices = computeServicesFromGrid(
    reg.grid,
    nextPop.total,
    reg.upgrades.infrastructure
  );

  const summaryEntry: ChronicleEntry = {
    id: `chr_day_${nextDay}_${Date.now()}`,
    day: nextDay,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "day_summary",
    question: `End of Day ${reg.dayCount} Ledger`,
    chosenStance: `Day ${nextDay} · Weather: ${draftEnv.weather}`,
    advisorPushback: `Revenue +$${grossRevenue}, Upkeep -$${totalUpkeep} (Net ${netCash >= 0 ? "+" : ""}$${netCash}).`,
    consequenceSummary: `Pop ${nextPop.total} (${nextPop.employed} emp), Health ${nextHealth}%, Edu ${nextServices.educationCoverage}%, Care ${nextServices.healthcareCoverage}%.`,
    pillarDelta: metricDrift,
    factionDelta: {},
  };

  return finalizeRegionUpdate(save, {
    ...reg,
    dayCount: nextDay,
    metrics: nextMetrics,
    environment: draftEnv,
    population: nextPop,
    services: nextServices,
    chronicle: [summaryEntry, ...reg.chronicle],
  });
}

export function applyWorldCommands(
  save: LivingRealmSave,
  commands: WorldCommand[],
  sourceQuestion?: string
): LivingRealmSave {
  let reg = save.regions[save.activeRegionId];

  for (const cmd of commands) {
    switch (cmd.type) {
      case "ADJUST_METRICS": {
        reg = {
          ...reg,
          metrics: applyMetricDeltas(reg.metrics, {
            cash: clamp(cmd.delta.cash ?? 0, -600, 600),
            reputation: clamp(cmd.delta.reputation ?? 0, -30, 30),
            momentum: clamp(cmd.delta.momentum ?? 0, -25, 25),
            stability: clamp(cmd.delta.stability ?? 0, -25, 25),
            trust: clamp(cmd.delta.trust ?? 0, -25, 25),
          }),
        };
        break;
      }
      case "ADJUST_ENVIRONMENT": {
        reg = {
          ...reg,
          environment: applyEnvDeltas(reg.environment, {
            pollution: clamp(cmd.delta.pollution ?? 0, -25, 25),
            waterSecurity: clamp(cmd.delta.waterSecurity ?? 0, -25, 25),
            energySecurity: clamp(cmd.delta.energySecurity ?? 0, -25, 25),
            greenery: clamp(cmd.delta.greenery ?? 0, -25, 25),
            cleanliness: clamp(cmd.delta.cleanliness ?? 0, -25, 25),
            floodRisk: clamp(cmd.delta.floodRisk ?? 0, -25, 25),
            publicHealth: clamp(cmd.delta.publicHealth ?? 0, -25, 25),
          }),
        };
        break;
      }
      case "ADJUST_FACTIONS": {
        reg = {
          ...reg,
          factions: applyFactionDeltas(reg.factions, {
            guild: clamp(cmd.delta.guild ?? 0, -25, 25),
            commons: clamp(cmd.delta.commons ?? 0, -25, 25),
            directorate: clamp(cmd.delta.directorate ?? 0, -25, 25),
          }),
        };
        break;
      }
      case "SET_WEATHER": {
        reg = {
          ...reg,
          environment: { ...reg.environment, weather: cmd.weather },
        };
        break;
      }
      case "START_MISSION": {
        const activeCount = reg.missions.filter((m) => m.status === "active").length;
        if (activeCount < 5) {
          const duration = Math.max(2, Math.min(10, Math.round(cmd.mission.durationDays || 4)));
          const newMission: MissionState = {
            id: `mis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: cmd.mission.title,
            category: cmd.mission.category,
            summary: cmd.mission.summary,
            context: cmd.mission.context,
            sourceQuestion: cmd.mission.sourceQuestion || sourceQuestion,
            objective: cmd.mission.objective,
            targetRow: cmd.mission.targetRow,
            targetCol: cmd.mission.targetCol,
            rewardMetrics: cmd.mission.rewardMetrics,
            rewardEnv: cmd.mission.rewardEnv,
            rewardFactions: cmd.mission.rewardFactions,
            penaltyMetrics: cmd.mission.penaltyMetrics,
            penaltyFactions: cmd.mission.penaltyFactions,
            startDay: reg.dayCount,
            deadlineDay: reg.dayCount + duration,
            status: "active",
            followUpTopic: cmd.mission.followUpTopic,
          };
          reg = {
            ...reg,
            missions: [newMission, ...reg.missions],
          };
        }
        break;
      }
      case "CONSTRUCT_FACILITY": {
        if (cmd.facility !== "none") {
          const targetCell =
            typeof cmd.row === "number" && typeof cmd.col === "number"
              ? reg.grid.find((b) => b.row === cmd.row && b.col === cmd.col && b.unlocked)
              : reg.grid.find(
                  (b) =>
                    b.unlocked &&
                    b.quarter !== "civic_square" &&
                    b.facility === "none" &&
                    (!cmd.quarter || b.quarter === cmd.quarter)
                ) ??
                reg.grid.find((b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none");

          if (targetCell) {
            const spec = FACILITY_CATALOG[cmd.facility];
            const cost = cmd.cost ?? getFacilityCost(reg, cmd.facility);
            if (reg.metrics.cash >= cost) {
              reg = {
                ...reg,
                grid: reg.grid.map((b) =>
                  b.row === targetCell.row && b.col === targetCell.col
                    ? { ...b, facility: cmd.facility }
                    : b
                ),
                metrics: applyMetricDeltas(reg.metrics, { ...spec.metricBonus, cash: -cost }),
                environment: applyEnvDeltas(reg.environment, spec.envDelta),
              };
            }
          }
        }
        break;
      }
      case "ERECT_MONUMENT": {
        const r = typeof cmd.row === "number" ? cmd.row : 5;
        const c = typeof cmd.col === "number" ? cmd.col : 5;
        const monId = `mon_${Date.now()}`;
        reg = {
          ...reg,
          grid: reg.grid.map((b) =>
            b.row === r && b.col === c ? { ...b, monumentId: monId } : b
          ),
        };
        break;
      }
    }
  }

  return finalizeRegionUpdate(save, reg);
}

export function applyChronicleResolution(
  save: LivingRealmSave,
  entry: Omit<ChronicleEntry, "id" | "day" | "timestamp" | "regionId" | "kind"> & {
    commands?: WorldCommand[];
  },
  countTowardDailyQuota = true
): LivingRealmSave {
  const quota = refreshDailyQuota(save.quota);
  const afterCommands = entry.commands?.length
    ? applyWorldCommands(save, entry.commands, entry.question)
    : save;

  const region = afterCommands.regions[afterCommands.activeRegionId];

  const nextMetrics = applyMetricDeltas(region.metrics, entry.pillarDelta);
  const evaluatedFactions = applyFactionDeltas(region.factions, entry.factionDelta);

  const fullEntry: ChronicleEntry = {
    id: `chr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
    kind: "decree",
    question: entry.question,
    chosenStance: entry.chosenStance,
    advisorPushback: entry.advisorPushback,
    consequenceSummary: entry.consequenceSummary,
    pillarDelta: entry.pillarDelta,
    factionDelta: entry.factionDelta,
    erectedMonument: entry.erectedMonument,
  };

  let nextGrid = region.grid;
  if (fullEntry.erectedMonument) {
    const m = fullEntry.erectedMonument;
    nextGrid = nextGrid.map((b) =>
      b.row === m.row && b.col === m.col ? { ...b, monumentId: m.id } : b
    );
  }

  const finalized = finalizeRegionUpdate(afterCommands, {
    ...region,
    metrics: nextMetrics,
    factions: evaluatedFactions,
    grid: nextGrid,
    chronicle: [fullEntry, ...region.chronicle],
  });

  return {
    ...finalized,
    quota: countTowardDailyQuota
      ? { ...quota, questionsUsed: quota.questionsUsed + 1 }
      : quota,
  };
}

export function loadRealmSave(): LivingRealmSave {
  try {
    const raw = localStorage.getItem(REALM_SAVE_KEY);
    if (!raw) return createDefaultRealmSave();
    const parsed = JSON.parse(raw) as LivingRealmSave;
    if (parsed?.version !== 2 || !parsed.regions?.sunlit_valley) {
      return createDefaultRealmSave();
    }
    return {
      ...parsed,
      quota: refreshDailyQuota(parsed.quota),
      regions: {
        sunlit_valley: hydrateRegion(parsed.regions.sunlit_valley),
        coastal_harbor: hydrateRegion(parsed.regions.coastal_harbor),
        alpine_hub: hydrateRegion(parsed.regions.alpine_hub),
        arid_oasis: hydrateRegion(parsed.regions.arid_oasis),
      },
    };
  } catch {
    return createDefaultRealmSave();
  }
}

export function persistRealmSave(save: LivingRealmSave): void {
  try {
    localStorage.setItem(
      REALM_SAVE_KEY,
      JSON.stringify({ ...save, lastSavedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function exportRealmSaveJson(save: LivingRealmSave): string {
  return JSON.stringify(save, null, 2);
}

export function importRealmSaveJson(rawJson: string): LivingRealmSave | null {
  try {
    const parsed = JSON.parse(rawJson) as LivingRealmSave;
    if (parsed?.version !== 2 || !parsed.regions?.sunlit_valley) {
      return null;
    }
    const hydrated: LivingRealmSave = {
      ...parsed,
      quota: refreshDailyQuota(parsed.quota),
      regions: {
        sunlit_valley: hydrateRegion(parsed.regions.sunlit_valley),
        coastal_harbor: hydrateRegion(parsed.regions.coastal_harbor),
        alpine_hub: hydrateRegion(parsed.regions.alpine_hub),
        arid_oasis: hydrateRegion(parsed.regions.arid_oasis),
      },
      lastSavedAt: Date.now(),
    };
    persistRealmSave(hydrated);
    return hydrated;
  } catch {
    return null;
  }
}
