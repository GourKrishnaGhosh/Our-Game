import type {
  AirportFootprint,
  AviationSummary,
  BuildingLevel,
  ChronicleEntry,
  CityBlock,
  CityRegionState,
  CityServicesState,
  CityTier,
  CivicContract,
  CoreMetrics,
  CouncilTurnRecord,
  DailyQuotaState,
  EconomyRateSnapshot,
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
  RoadCategory,
  RoadNetworkSummary,
  RoadSegmentRecord,
  TransitState,
  TownMemoryEntry,
  TownProject,
  TownProjectStep,
  TutorialState,
  UpgradeCategory,
  WeatherType,
  WhatIfAction,
  WhatIfDeltaMetric,
  WhatIfResult,
  WorkforceState,
  WorldCommand,
} from "../types/city";
import {
  analyzeRoadNetwork,
  buildRoadPathSegments,
  collectOccupiedAirportInteriorEdges,
  generateStarterRoadsForTier,
  getAirportFootprintDimensions,
  getAirportFootprintParcels,
  getAirportInteriorEdgeIds,
  getAirportPerimeterEdgeIds,
  isAirportAnchorBlock,
  makeRoadEdgeId,
  normalizeRoadSegments,
  ROAD_CATEGORY_ORDER,
  ROAD_CATEGORY_RANK,
  ROAD_CATEGORY_SPECS,
  type ParcelRoadAccess,
  type ParcelRoadAccessStatus,
  type RoadNetworkAnalysis,
  type RoadNodeCoord,
} from "./roadNetwork";

export const REALM_SAVE_KEY = "arioron_living_realm_save_v2";
export const MAX_DAILY_AI_QUESTIONS = 3;
export const MAX_BUILDING_LEVEL: BuildingLevel = 3;
export const MAX_UPGRADE_LEVEL = 4;
export const BUS_STOP_PLACEMENT_COST = 25;
export const MAX_TOWN_MEMORY_ENTRIES = 40;
export const MAX_HIRED_STAFF = 40;
export const MAX_PURCHASED_BUSES = 12;
export const SECONDS_PER_GAME_DAY = 30;
export const MIN_TREASURY_FLOOR = -1000;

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
  requiredWorkers: number;
  requiredSkilledWorkers: number;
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
    requiredWorkers: 2,
    requiredSkilledWorkers: 0,
    minTier: 1,
    envDelta: { pollution: 2, greenery: -2 },
    metricBonus: { stability: 3 },
    purpose: "Expands residential neighborhoods to house incoming families and steady tax revenue.",
    benefits: ["+26 Housing Capacity", "+$22/day resident tax", "+2 maintenance jobs", "+3 Stability"],
    requirementsLabel: "Unlocked parcel · Road access · 4 Water · 5 Power · 2 Workers",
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
    requiredWorkers: 8,
    requiredSkilledWorkers: 1,
    minTier: 1,
    envDelta: { pollution: 3, cleanliness: -2 },
    metricBonus: { momentum: 4 },
    purpose: "Neighborhood commercial plaza supporting shops, daily commerce, and local employment.",
    benefits: ["+14 Jobs", "+$44/day trade revenue", "+4 Momentum"],
    requirementsLabel: "Unlocked parcel · Road access · 3 Water · 5 Power · 8 Workers (1 Skilled)",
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
    requiredWorkers: 14,
    requiredSkilledWorkers: 3,
    minTier: 1,
    envDelta: { pollution: 7, cleanliness: -4, publicHealth: -2 },
    metricBonus: { momentum: 5 },
    purpose: "Productive fabrication yard creating skilled jobs and high daily output with smoke emissions.",
    benefits: ["+20 Jobs", "+$58/day industrial output", "+5 Momentum"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Water · 9 Power · 14 Workers (3 Skilled)",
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
    requiredWorkers: 8,
    requiredSkilledWorkers: 4,
    minTier: 1,
    envDelta: { publicHealth: 12, cleanliness: 3 },
    metricBonus: { trust: 5, reputation: 4 },
    purpose: "District healthcare center providing patient capacity, triage care, and disease prevention.",
    benefits: ["+65 Healthcare Capacity", "+12 Public Health", "+8 Jobs", "+5 Trust · +4 Rep"],
    requirementsLabel: "Unlocked parcel · Road access · 7 Water · 8 Power · 8 Workers (4 Skilled)",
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
    requiredWorkers: 8,
    requiredSkilledWorkers: 4,
    minTier: 1,
    envDelta: { cleanliness: 2 },
    metricBonus: { trust: 5, stability: 4, reputation: 5 },
    purpose: "Public school campus raising workforce skill, civic stability, and neighborhood trust.",
    benefits: ["+65 Education Capacity", "+8 Jobs", "+5 Trust · +4 Stability · +5 Rep"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Water · 6 Power · 8 Workers (4 Skilled)",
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
    requiredWorkers: 6,
    requiredSkilledWorkers: 2,
    minTier: 1,
    envDelta: { waterSecurity: 15, publicHealth: 6, floodRisk: -5 },
    metricBonus: { stability: 4 },
    purpose: "Municipal filtration plant and water tower supplying clean pressure for city growth.",
    benefits: ["+55 Water Supply", "+15 Water Security", "+6 Public Health · -5 Flood Risk", "+6 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 6 Power · 6 Workers (2 Skilled)",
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
    waterDemand: 0,
    powerSupply: 55,
    powerDemand: 0,
    requiredWorkers: 5,
    requiredSkilledWorkers: 2,
    minTier: 1,
    envDelta: { energySecurity: 16, pollution: -5 },
    metricBonus: { momentum: 3, reputation: 3 },
    purpose: "Clean photovoltaic array and battery bank powering new clinics, homes, and workshops.",
    benefits: ["+55 Power Supply", "+16 Energy Security", "-5 Pollution", "+5 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 5 Workers (2 Skilled)",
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
    requiredWorkers: 2,
    requiredSkilledWorkers: 0,
    minTier: 1,
    envDelta: { greenery: 11, pollution: -5, floodRisk: -5, publicHealth: 4 },
    metricBonus: { trust: 4 },
    purpose: "Landscaped public green space with footpaths and shade trees that cools and cleans blocks.",
    benefits: ["+11 Greenery", "-5 Pollution · -5 Flood Risk", "+4 Public Health · +4 Trust"],
    requirementsLabel: "Unlocked parcel · Road access · 3 Water · 1 Power · 2 Workers",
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
    requiredWorkers: 7,
    requiredSkilledWorkers: 2,
    minTier: 1,
    envDelta: { cleanliness: 12, pollution: -9, publicHealth: 4 },
    metricBonus: { stability: 3 },
    purpose: "Modern sorting depot cutting industrial pollution and keeping streets clean.",
    benefits: ["+12 Cleanliness", "-9 Pollution", "+4 Public Health · +9 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 4 Water · 6 Power · 7 Workers (2 Skilled)",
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
    requiredWorkers: 8,
    requiredSkilledWorkers: 2,
    minTier: 1,
    envDelta: { pollution: -5 },
    metricBonus: { momentum: 6, stability: 3 },
    purpose: "Connected bus and commuter station linking neighborhoods and reducing traffic smog.",
    benefits: ["+6 Momentum · +3 Stability", "+$20/day fares", "-5 Pollution · +10 Jobs"],
    requirementsLabel: "Unlocked parcel · Road access · 2 Water · 6 Power · 8 Workers (2 Skilled)",
    summary: "+6 Momentum, -5 Pollution, +10 jobs",
  },
  airport: {
    id: "airport",
    label: "Regional Airport",
    category: "economy",
    cost: 420,
    dailyUpkeep: 28,
    dailyRevenue: 95,
    housingBonus: 0,
    jobsBonus: 24,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 6,
    powerSupply: 0,
    powerDemand: 10,
    requiredWorkers: 16,
    requiredSkilledWorkers: 5,
    minTier: 1,
    envDelta: { pollution: 6 },
    metricBonus: { momentum: 8, reputation: 8 },
    purpose: "Multi-parcel aviation hub linking regional prop planes, jets, and helicopters to your city.",
    benefits: ["+24 Jobs · +$95/day air traffic", "+8 Momentum · +8 Rep", "Upgrades to 3×2 International Airport"],
    requirementsLabel: "2×2 clear unlocked parcels · No interior roads · Perimeter road access · 6 Water · 10 Power",
    summary: "2×2 regional aviation hub (+$95/d, +24 jobs)",
  },
};

export interface FacilityLevelStats {
  level: BuildingLevel;
  upgradeCost: number;
  requiredInfraLevel: number;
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
  requiredWorkers: number;
  requiredSkilledWorkers: number;
  upgradeNote: string;
}

const FACILITY_UPGRADE_PROFILES: Record<
  Exclude<FacilityType, "none">,
  {
    l2: {
      costMult: number;
      requiredInfra: number;
      upkeepMult: number;
      revMult: number;
      housingMult: number;
      jobsMult: number;
      careMult: number;
      eduMult: number;
      waterSupMult: number;
      powerSupMult: number;
      waterDemMult: number;
      powerDemMult: number;
      workerMult: number;
      skilledMin: number;
      note: string;
    };
    l3: {
      costMult: number;
      requiredInfra: number;
      upkeepMult: number;
      revMult: number;
      housingMult: number;
      jobsMult: number;
      careMult: number;
      eduMult: number;
      waterSupMult: number;
      powerSupMult: number;
      waterDemMult: number;
      powerDemMult: number;
      workerMult: number;
      skilledMin: number;
      note: string;
    };
  }
> = {
  housing: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.4, revMult: 1.72, housingMult: 1.7, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.4, powerDemMult: 1.4, workerMult: 1.5, skilledMin: 1, note: "Mid-rise residential apartments (+44 housing)" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.9, revMult: 2.55, housingMult: 2.6, jobsMult: 2.0, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.85, powerDemMult: 1.85, workerMult: 2.0, skilledMin: 2, note: "High-density civic tower (+68 housing)" },
  },
  market: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.45, revMult: 1.75, housingMult: 1, jobsMult: 1.6, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.4, workerMult: 1.45, skilledMin: 3, note: "Covered arcade & trade exchange (+$77/d)" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.95, revMult: 2.55, housingMult: 1, jobsMult: 2.3, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.75, powerDemMult: 1.8, workerMult: 1.9, skilledMin: 6, note: "Grand regional marketplace (+$112/d)" },
  },
  workshop: {
    l2: { costMult: 0.8, requiredInfra: 1, upkeepMult: 1.5, revMult: 1.78, housingMult: 1, jobsMult: 1.7, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.45, powerDemMult: 1.55, workerMult: 1.5, skilledMin: 6, note: "Mechanized tooling bay (+34 jobs, +$103/d)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 2.05, revMult: 2.68, housingMult: 1, jobsMult: 2.4, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.95, powerDemMult: 2.1, workerMult: 2.0, skilledMin: 10, note: "Precision engineering works (+48 jobs, +$155/d)" },
  },
  clinic: {
    l2: { costMult: 0.8, requiredInfra: 1, upkeepMult: 1.45, revMult: 1, housingMult: 1, jobsMult: 1.75, careMult: 1.78, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.4, powerDemMult: 1.45, workerMult: 1.5, skilledMin: 7, note: "Expanded urgent care wing (+116 care)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 1.95, revMult: 1, housingMult: 1, jobsMult: 2.6, careMult: 2.7, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.8, powerDemMult: 1.9, workerMult: 2.1, skilledMin: 11, note: "District medical hospital (+176 care)" },
  },
  school: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.45, revMult: 1, housingMult: 1, jobsMult: 1.65, careMult: 1, eduMult: 1.78, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.35, workerMult: 1.45, skilledMin: 7, note: "Technical secondary wing (+116 edu)" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.9, revMult: 1, housingMult: 1, jobsMult: 2.4, careMult: 1, eduMult: 2.7, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.7, powerDemMult: 1.75, workerMult: 2.0, skilledMin: 11, note: "Civic polytechnic institute (+176 edu)" },
  },
  water_plant: {
    l2: { costMult: 0.78, requiredInfra: 1, upkeepMult: 1.4, revMult: 1.5, housingMult: 1, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1.72, powerSupMult: 1, waterDemMult: 1, powerDemMult: 1.4, workerMult: 1.45, skilledMin: 4, note: "High-pressure filtration mains (+95 Water)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 1.85, revMult: 2.25, housingMult: 1, jobsMult: 2.15, careMult: 1, eduMult: 1, waterSupMult: 2.65, powerSupMult: 1, waterDemMult: 1, powerDemMult: 1.8, workerMult: 1.9, skilledMin: 7, note: "Regional desalination & pump station (+146 Water)" },
  },
  solar_array: {
    l2: { costMult: 0.78, requiredInfra: 1, upkeepMult: 1.35, revMult: 1.65, housingMult: 1, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1.7, waterDemMult: 1, powerDemMult: 1, workerMult: 1.4, skilledMin: 4, note: "Dual-axis solar + grid batteries (+94 Power)" },
    l3: { costMult: 1.18, requiredInfra: 3, upkeepMult: 1.8, revMult: 2.45, housingMult: 1, jobsMult: 2.2, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 2.65, waterDemMult: 1, powerDemMult: 1, workerMult: 1.85, skilledMin: 7, note: "Smart utility storage microgrid (+146 Power)" },
  },
  park: {
    l2: { costMult: 0.7, requiredInfra: 1, upkeepMult: 1.35, revMult: 1, housingMult: 1, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.25, powerDemMult: 1, workerMult: 1.4, skilledMin: 1, note: "Botanical promenade & bioswales (-pollution, -flood)" },
    l3: { costMult: 1.05, requiredInfra: 2, upkeepMult: 1.75, revMult: 1, housingMult: 1, jobsMult: 2.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.5, powerDemMult: 1.5, workerMult: 1.9, skilledMin: 2, note: "Central arboretum & flood basin (+greenery)" },
  },
  recycling: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.4, revMult: 1.8, housingMult: 1, jobsMult: 1.65, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.35, workerMult: 1.45, skilledMin: 4, note: "Automated materials recovery hub (-smog, +clean)" },
    l3: { costMult: 1.12, requiredInfra: 2, upkeepMult: 1.85, revMult: 2.6, housingMult: 1, jobsMult: 2.3, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.7, powerDemMult: 1.75, workerMult: 1.9, skilledMin: 6, note: "Zero-waste circular plant (+$26/d, deep scrub)" },
  },
  transit_hub: {
    l2: { costMult: 0.78, requiredInfra: 1, upkeepMult: 1.45, revMult: 1.8, housingMult: 1, jobsMult: 1.6, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.45, workerMult: 1.45, skilledMin: 4, note: "Multi-bay commuter interchange (+$36/d)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 1.95, revMult: 2.75, housingMult: 1, jobsMult: 2.4, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.75, powerDemMult: 1.9, workerMult: 1.95, skilledMin: 7, note: "Central rail & bus concourse (+$55/d)" },
  },
  airport: {
    l2: { costMult: 1.35, requiredInfra: 1, upkeepMult: 2.05, revMult: 2.26, housingMult: 1, jobsMult: 2.25, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 2.0, powerDemMult: 2.0, workerMult: 2.12, skilledMin: 12, note: "International Airport (3×2): jet bridges, long precision runway, cargo hub & 3 helipads (+$215/d)" },
    l3: { costMult: 1.35, requiredInfra: 1, upkeepMult: 2.05, revMult: 2.26, housingMult: 1, jobsMult: 2.25, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 2.0, powerDemMult: 2.0, workerMult: 2.12, skilledMin: 12, note: "International Airport (Max Level)" },
  },
};

export function getFacilityMaxLevel(facility: FacilityType): BuildingLevel {
  return facility === "airport" ? 2 : MAX_BUILDING_LEVEL;
}

export function getAirportDirectCost(
  region: CityRegionState,
  level: 1 | 2
): number {
  const base = level === 1 ? FACILITY_CATALOG.airport.cost : 920;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  return Math.round(base * strikeMultiplier);
}

function isCountableFacilityBlock(
  b: CityBlock
): b is CityBlock & { facility: Exclude<FacilityType, "none"> } {
  if (!b.unlocked || !b.facility || b.facility === "none") return false;
  if (b.facility === "airport") return isAirportAnchorBlock(b);
  return true;
}

export function getFacilityLevelStats(
  facility: Exclude<FacilityType, "none">,
  level: BuildingLevel = 1,
  strikeMultiplier = 1.0
): FacilityLevelStats {
  const base = FACILITY_CATALOG[facility];
  const clampedLevel = Math.min(getFacilityMaxLevel(facility), Math.max(1, level)) as BuildingLevel;
  if (clampedLevel <= 1) {
    return {
      level: 1,
      upgradeCost: Math.round(base.cost * strikeMultiplier),
      requiredInfraLevel: 0,
      dailyUpkeep: base.dailyUpkeep,
      dailyRevenue: base.dailyRevenue,
      housingBonus: base.housingBonus,
      jobsBonus: base.jobsBonus,
      healthcareCapacity: base.healthcareCapacity,
      educationCapacity: base.educationCapacity,
      waterSupply: base.waterSupply,
      waterDemand: base.waterDemand,
      powerSupply: base.powerSupply,
      powerDemand: base.powerDemand,
      requiredWorkers: base.requiredWorkers,
      requiredSkilledWorkers: base.requiredSkilledWorkers,
      upgradeNote: base.summary,
    };
  }

  const profile =
    clampedLevel === 2
      ? FACILITY_UPGRADE_PROFILES[facility].l2
      : FACILITY_UPGRADE_PROFILES[facility].l3;

  return {
    level: clampedLevel,
    upgradeCost: Math.round(base.cost * profile.costMult * strikeMultiplier),
    requiredInfraLevel: profile.requiredInfra,
    dailyUpkeep: Math.round(base.dailyUpkeep * profile.upkeepMult),
    dailyRevenue: Math.round(base.dailyRevenue * profile.revMult),
    housingBonus: Math.round(base.housingBonus * profile.housingMult),
    jobsBonus: Math.round(base.jobsBonus * profile.jobsMult),
    healthcareCapacity: Math.round(base.healthcareCapacity * profile.careMult),
    educationCapacity: Math.round(base.educationCapacity * profile.eduMult),
    waterSupply: Math.round(base.waterSupply * profile.waterSupMult),
    waterDemand: Math.round(base.waterDemand * profile.waterDemMult),
    powerSupply: Math.round(base.powerSupply * profile.powerSupMult),
    powerDemand: Math.round(base.powerDemand * profile.powerDemMult),
    requiredWorkers: Math.round(base.requiredWorkers * profile.workerMult),
    requiredSkilledWorkers: profile.skilledMin,
    upgradeNote: profile.note,
  };
}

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
      const facility = inStarterCore ? starterFacilityForBlock(row, col, kind) : "none";
      blocks.push({
        row,
        col,
        quarter,
        unlocked: inStarterCore,
        blockTier: 1,
        kind,
        facility,
        facilityLevel: facility !== "none" ? 1 : undefined,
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
    if (!isCountableFacilityBlock(b)) continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    housingCapacity += stats.housingBonus;
    jobsAvailable += stats.jobsBonus;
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

export function computeWorkforceFromGrid(
  grid: CityBlock[],
  popTotal: number,
  educationCoverage: number,
  workerUpgradeLevel: number,
  hiredStaff = 0
): WorkforceState {
  let requiredWorkers = 0;
  let requiredSkilledWorkers = 0;

  for (const b of grid) {
    if (!isCountableFacilityBlock(b)) continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    requiredWorkers += stats.requiredWorkers;
    requiredSkilledWorkers += stats.requiredSkilledWorkers;
  }

  const safeHired = Math.max(0, Math.round(hiredStaff));
  const skilledSharePct = Math.min(
    95,
    Math.max(15, Math.round(20 + workerUpgradeLevel * 16 + educationCoverage * 0.38))
  );
  const skilledWorkers = Math.round(popTotal * (skilledSharePct / 100)) + safeHired * 3;
  const totalWorkers = popTotal + safeHired * 4;
  const unskilledWorkers = Math.max(0, totalWorkers - skilledWorkers);

  const totalRatio =
    requiredWorkers > 0 ? Math.min(1, totalWorkers / requiredWorkers) : 1;
  const skilledRatio =
    requiredSkilledWorkers > 0
      ? Math.min(1, skilledWorkers / requiredSkilledWorkers)
      : 1;

  const rawEfficiency = Math.round((totalRatio * 0.45 + skilledRatio * 0.55) * 100);
  const workerEfficiency = clamp(rawEfficiency, 50, 100);

  return {
    totalWorkers,
    skilledWorkers,
    unskilledWorkers,
    requiredWorkers,
    requiredSkilledWorkers,
    workerEfficiency,
    trainingLevel: workerUpgradeLevel,
    hiredStaff: safeHired,
  };
}

export function computeServicesFromGrid(
  grid: CityBlock[],
  popTotal: number,
  infrastructureLevel: number,
  workerEfficiency = 100
): CityServicesState {
  let rawHealthcareCapacity = 20;
  let rawEducationCapacity = 18;
  let rawWaterSupply = 45 + infrastructureLevel * 18;
  let waterDemand = 4; // Civic plaza & municipal core
  let rawPowerSupply = 75 + infrastructureLevel * 18;
  let powerDemand = 6; // Civic plaza & street lighting

  for (const b of grid) {
    if (!isCountableFacilityBlock(b)) continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    rawHealthcareCapacity += stats.healthcareCapacity;
    rawEducationCapacity += stats.educationCapacity;
    rawWaterSupply += stats.waterSupply;
    waterDemand += stats.waterDemand;
    rawPowerSupply += stats.powerSupply;
    powerDemand += stats.powerDemand;
  }

  // Understaffing gently lowers service capacity (floor 65%)
  const effMult = 0.65 + (clamp(workerEfficiency, 50, 100) / 100) * 0.35;
  const healthcareCapacity = Math.round(rawHealthcareCapacity * effMult);
  const educationCapacity = Math.round(rawEducationCapacity * effMult);
  const waterSupply = Math.round(rawWaterSupply * (0.8 + (clamp(workerEfficiency, 50, 100) / 100) * 0.2));
  const powerSupply = Math.round(rawPowerSupply * (0.8 + (clamp(workerEfficiency, 50, 100) / 100) * 0.2));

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

export function computeRegionServicesAndWorkforce(
  grid: CityBlock[],
  popTotal: number,
  upgrades: { infrastructure: number; workers: number },
  hiredStaff = 0
): { services: CityServicesState; workforce: WorkforceState } {
  // Two-pass convergence so education coverage informs skilled worker count,
  // and worker efficiency scales effective service capacity without oscillation.
  const baseServices = computeServicesFromGrid(grid, popTotal, upgrades.infrastructure, 100);
  const workforce = computeWorkforceFromGrid(
    grid,
    popTotal,
    baseServices.educationCoverage,
    upgrades.workers,
    hiredStaff
  );
  const services = computeServicesFromGrid(
    grid,
    popTotal,
    upgrades.infrastructure,
    workforce.workerEfficiency
  );
  return { services, workforce };
}

export interface VehicleTierSpec {
  level: number;
  label: string;
  primaryVehicle: "scooter" | "pickup" | "bus" | "tram";
  requiredInfraLevel: number;
  baseFleetCount: number;
  capacityPerUnit: number;
  reliabilityBase: number;
  dailyUpkeep: number;
  revenuePerLevel: number;
  emissionsReduction: number;
}

export const VEHICLE_TIER_CATALOG: readonly VehicleTierSpec[] = [
  {
    level: 0,
    label: "Local Scooters & Pickups",
    primaryVehicle: "pickup",
    requiredInfraLevel: 0,
    baseFleetCount: 4,
    capacityPerUnit: 8,
    reliabilityBase: 55,
    dailyUpkeep: 0,
    revenuePerLevel: 0,
    emissionsReduction: 0,
  },
  {
    level: 1,
    label: "Dedicated Bus Corridors",
    primaryVehicle: "bus",
    requiredInfraLevel: 0,
    baseFleetCount: 6,
    capacityPerUnit: 12,
    reliabilityBase: 64,
    dailyUpkeep: 8,
    revenuePerLevel: 16,
    emissionsReduction: 1,
  },
  {
    level: 2,
    label: "Expanded Municipal Fleet",
    primaryVehicle: "bus",
    requiredInfraLevel: 1,
    baseFleetCount: 8,
    capacityPerUnit: 15,
    reliabilityBase: 73,
    dailyUpkeep: 16,
    revenuePerLevel: 32,
    emissionsReduction: 2,
  },
  {
    level: 3,
    label: "Light Rail & Tram Network",
    primaryVehicle: "tram",
    requiredInfraLevel: 1,
    baseFleetCount: 10,
    capacityPerUnit: 17,
    reliabilityBase: 82,
    dailyUpkeep: 24,
    revenuePerLevel: 48,
    emissionsReduction: 3,
  },
  {
    level: 4,
    label: "Integrated Metro Mobility",
    primaryVehicle: "tram",
    requiredInfraLevel: 2,
    baseFleetCount: 12,
    capacityPerUnit: 19,
    reliabilityBase: 91,
    dailyUpkeep: 32,
    revenuePerLevel: 64,
    emissionsReduction: 4,
  },
];

export function getTransitUpgradeRequiredInfra(nextTransitLevel: number): number {
  const clamped = Math.min(4, Math.max(0, Math.round(nextTransitLevel)));
  return VEHICLE_TIER_CATALOG[clamped]?.requiredInfraLevel ?? 0;
}

export function computeTransitFromState(
  grid: CityBlock[],
  transitLevel: number,
  weather: WeatherType,
  commonsResistance: ResistanceKind,
  workerEfficiency: number,
  roadSummary?: RoadNetworkSummary,
  purchasedBuses = 0
): TransitState {
  let hubCount = 0;
  for (const b of grid) {
    if (b.unlocked && b.facility === "transit_hub") {
      hubCount += b.facilityLevel ?? 1;
    }
  }

  const clampedLevel = Math.min(4, Math.max(0, Math.round(transitLevel)));
  const safePurchasedBuses = Math.max(0, Math.round(purchasedBuses));
  const tierSpec = VEHICLE_TIER_CATALOG[clampedLevel];
  const transitCorridors = roadSummary?.transitCorridorSegments ?? 0;
  const unconnectedPenalty =
    roadSummary && roadSummary.unconnectedBuiltBuildings > 0
      ? Math.min(18, roadSummary.unconnectedBuiltBuildings * 6)
      : 0;

  const fleetVehicles =
    tierSpec.baseFleetCount + hubCount + Math.floor(transitCorridors / 4) + safePurchasedBuses;
  const passengerCapacity =
    tierSpec.baseFleetCount * tierSpec.capacityPerUnit +
    hubCount * 35 +
    transitCorridors * 6 +
    safePurchasedBuses * 24;
  const reliability = clamp(
    tierSpec.reliabilityBase +
      Math.min(18, hubCount * 6) +
      Math.min(10, transitCorridors * 2) +
      Math.min(12, safePurchasedBuses * 2) +
      Math.round((workerEfficiency - 70) * 0.25) -
      unconnectedPenalty -
      (commonsResistance === "plaza_protest" ? 18 : 0) -
      (weather === "storm" || weather === "flooding" ? 14 : 0),
    25,
    100
  );
  const dailyTransitRevenue = Math.round(
    (tierSpec.revenuePerLevel + hubCount * 10 + transitCorridors * 4 + safePurchasedBuses * 24) *
      (reliability / 100)
  );
  const dailyTransitUpkeep = tierSpec.dailyUpkeep + safePurchasedBuses * 7;
  const emissionsReduction =
    tierSpec.emissionsReduction +
    Math.min(3, Math.floor(hubCount / 2)) +
    Math.min(2, Math.floor(transitCorridors / 3)) +
    Math.min(3, Math.floor(safePurchasedBuses / 2));

  return {
    level: clampedLevel,
    hubCount,
    fleetVehicles,
    purchasedBuses: safePurchasedBuses,
    passengerCapacity,
    reliability,
    dailyTransitRevenue,
    dailyTransitUpkeep,
    emissionsReduction,
    tierLabel: tierSpec.label,
  };
}

export function computeAviationFromGrid(
  grid: CityBlock[],
  workerEfficiency: number,
  roadAnalysis: RoadNetworkAnalysis,
  weather: WeatherType
): AviationSummary {
  let regionalCount = 0;
  let internationalCount = 0;
  let dailyAviationRevenue = 0;

  const weatherMult = weather === "storm" || weather === "flooding" ? 0.55 : 1.0;
  const staffMult = 0.65 + (clamp(workerEfficiency, 50, 100) / 100) * 0.35;

  for (const b of grid) {
    if (!b.unlocked || b.facility !== "airport" || !isAirportAnchorBlock(b)) continue;
    const lvl = (b.facilityLevel ?? 1) >= 2 ? 2 : 1;
    if (lvl === 2) internationalCount++;
    else regionalCount++;
    const stats = getFacilityLevelStats("airport", lvl);
    const roadAccess = roadAnalysis.parcelAccess.get(`${b.row},${b.col}`);
    const roadMult = roadAccess && !roadAccess.isConnectedToNetwork ? 0.35 : 1.0;
    dailyAviationRevenue += Math.round(stats.dailyRevenue * staffMult * roadMult * weatherMult);
  }

  const airportCount = regionalCount + internationalCount;
  const activeAircraft = Math.min(6, regionalCount * 2 + internationalCount * 3);
  const activeHelicopters = Math.min(5, regionalCount * 1 + internationalCount * 3);
  const passengerCapacity = regionalCount * 120 + internationalCount * 380;

  return {
    airportCount,
    regionalCount,
    internationalCount,
    activeAircraft,
    activeHelicopters,
    dailyAviationRevenue,
    passengerCapacity,
  };
}

export function getRegionRoads(region: CityRegionState): RoadSegmentRecord[] {
  return Array.isArray(region.roads)
    ? normalizeRoadSegments(region.roads)
    : generateStarterRoadsForTier(region.tier);
}

export function getRegionRoadAnalysis(region: CityRegionState): RoadNetworkAnalysis {
  return analyzeRoadNetwork(region.grid, getRegionRoads(region));
}

export function getDerivedTransitHubStopSegmentIds(
  region: CityRegionState,
  roadAnalysis?: RoadNetworkAnalysis
): string[] {
  const analysis = roadAnalysis ?? getRegionRoadAnalysis(region);
  const stopSegIds = new Set<string>();
  for (const b of region.grid) {
    if (!b.unlocked || b.facility !== "transit_hub") continue;
    const adj = [
      makeRoadEdgeId("h", b.row, b.col),
      makeRoadEdgeId("h", b.row + 1, b.col),
      makeRoadEdgeId("v", b.col, b.row),
      makeRoadEdgeId("v", b.col + 1, b.row),
    ];
    let picked: string | null = null;
    for (const eid of adj) {
      const seg = analysis.segmentsById.get(eid);
      if (
        seg &&
        analysis.connectedSegmentIds.has(eid) &&
        ROAD_CATEGORY_SPECS[seg.category].supportsBus
      ) {
        picked = eid;
        break;
      }
    }
    if (picked) stopSegIds.add(picked);
  }
  return Array.from(stopSegIds);
}

export function getRegisteredBusStopSegmentIds(
  region: CityRegionState,
  roadAnalysis?: RoadNetworkAnalysis
): string[] {
  const analysis = roadAnalysis ?? getRegionRoadAnalysis(region);
  const stops = new Set<string>(getDerivedTransitHubStopSegmentIds(region, analysis));
  for (const eid of region.busStopSegmentIds ?? []) {
    const seg = analysis.segmentsById.get(eid);
    if (
      seg &&
      analysis.connectedSegmentIds.has(eid) &&
      ROAD_CATEGORY_SPECS[seg.category].supportsBus
    ) {
      stops.add(eid);
    }
  }
  return Array.from(stops);
}

export interface BusStopToggleValidation {
  permitted: boolean;
  action: "add" | "remove" | "blocked";
  cost: number;
  segmentId: string;
  reason: string | null;
}

export function validateToggleBusStop(
  region: CityRegionState,
  segmentId: string,
  demoMode = false
): BusStopToggleValidation {
  const analysis = getRegionRoadAnalysis(region);
  const seg = analysis.segmentsById.get(segmentId);
  if (!seg) {
    return {
      permitted: false,
      action: "blocked",
      cost: 0,
      segmentId,
      reason: "Click an existing Collector, Boulevard, or Transit road segment",
    };
  }
  if (!analysis.connectedSegmentIds.has(segmentId)) {
    return {
      permitted: false,
      action: "blocked",
      cost: 0,
      segmentId,
      reason: "Connect this road segment to Town Square before placing a bus stop",
    };
  }
  if (!ROAD_CATEGORY_SPECS[seg.category].supportsBus) {
    return {
      permitted: false,
      action: "blocked",
      cost: 0,
      segmentId,
      reason: "Local Streets cannot host bus stops — upgrade to Collector or higher",
    };
  }

  const playerStops = new Set(region.busStopSegmentIds ?? []);
  if (playerStops.has(segmentId)) {
    return {
      permitted: true,
      action: "remove",
      cost: 0,
      segmentId,
      reason: null,
    };
  }

  const derivedStops = new Set(getDerivedTransitHubStopSegmentIds(region, analysis));
  if (derivedStops.has(segmentId)) {
    return {
      permitted: false,
      action: "blocked",
      cost: 0,
      segmentId,
      reason: "Transit Hub already operates a dedicated bus stop on this segment",
    };
  }

  const cost = demoMode ? 0 : BUS_STOP_PLACEMENT_COST;
  if (!demoMode && region.metrics.cash < BUS_STOP_PLACEMENT_COST) {
    return {
      permitted: false,
      action: "add",
      cost: BUS_STOP_PLACEMENT_COST,
      segmentId,
      reason: `Need $${BUS_STOP_PLACEMENT_COST} to register a bus stop`,
    };
  }

  return {
    permitted: true,
    action: "add",
    cost,
    segmentId,
    reason: null,
  };
}

export function getParcelRoadAccess(
  region: CityRegionState,
  row: number,
  col: number
): ParcelRoadAccess {
  const analysis = getRegionRoadAnalysis(region);
  return (
    analysis.parcelAccess.get(`${row},${col}`) ?? {
      row,
      col,
      accessStatus: "no_road",
      hasAdjacentRoad: false,
      isConnectedToNetwork: false,
      adjacentSegmentIds: [],
      connectedSegmentIds: [],
      highestCategory: null,
      hasBusAccess: false,
      hasTramCorridor: false,
    }
  );
}

export interface FacilityOperationalReport {
  operationalStatus:
    | "operational"
    | "understaffed"
    | "brownout"
    | "water_shortage"
    | "protest_disrupted"
    | "offline";
  efficiencyPct: number;
  shortfallNotes: string[];
}

export function getFacilityOperationalReport(
  region: CityRegionState,
  block: CityBlock
): FacilityOperationalReport {
  if (!block.unlocked || block.facility === "none" || block.quarter === "civic_square") {
    return {
      operationalStatus: block.unlocked ? "operational" : "offline",
      efficiencyPct: block.unlocked ? 100 : 0,
      shortfallNotes: [],
    };
  }

  const stats = getFacilityLevelStats(block.facility, block.facilityLevel ?? 1);
  const services =
    region.services ??
    computeServicesFromGrid(region.grid, region.population.total, region.upgrades.infrastructure);
  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const wf = region.workforce;

  const shortfallNotes: string[] = [];
  let efficiency = wf?.workerEfficiency ?? 100;
  let status: FacilityOperationalReport["operationalStatus"] = "operational";

  const roadAccess = getParcelRoadAccess(region, block.row, block.col);
  if (!roadAccess.isConnectedToNetwork) {
    shortfallNotes.push(
      roadAccess.accessStatus === "disconnected_road"
        ? "Adjacent road is disconnected from Town Square network"
        : "No road access — build a connected street bordering this parcel"
    );
    return {
      operationalStatus: "offline",
      efficiencyPct: 30,
      shortfallNotes,
    };
  }

  const hasProtest =
    region.factions.commons.resistance === "plaza_protest" &&
    (block.facility === "transit_hub" ||
      block.facility === "market" ||
      block.facility === "workshop");
  if (hasProtest) {
    shortfallNotes.push("Commons protest slows operations");
    efficiency = Math.min(efficiency, 72);
    status = "protest_disrupted";
  }

  const powerDeficit =
    powerSurplus < 0 && block.facility !== "solar_array" && stats.powerDemand > 0;
  if (powerDeficit) {
    shortfallNotes.push(`Power brownout (${powerSurplus} P grid deficit)`);
    efficiency = Math.min(efficiency, 72);
    status = "brownout";
  }

  const waterDeficit =
    waterSurplus < 0 && block.facility !== "water_plant" && stats.waterDemand > 0;
  if (waterDeficit) {
    shortfallNotes.push(`Water shortage (${waterSurplus} W grid deficit)`);
    efficiency = Math.min(efficiency, 76);
    if (status === "operational") status = "water_shortage";
  }

  const skilledShortfall =
    wf &&
    (wf.workerEfficiency < 90 ||
      (stats.requiredSkilledWorkers > 0 && wf.skilledWorkers < stats.requiredSkilledWorkers));
  if (skilledShortfall && wf) {
    shortfallNotes.push(
      `Understaffed (${wf.skilledWorkers}/${wf.requiredSkilledWorkers} skilled, ${wf.workerEfficiency}% district staffing)`
    );
    if (status === "operational") status = "understaffed";
  }

  return {
    operationalStatus: status,
    efficiencyPct: clamp(efficiency, 45, 100),
    shortfallNotes,
  };
}

export function evaluateFacilityOperationalSummary(region: CityRegionState): {
  totalBuilt: number;
  operational: number;
  understaffed: number;
  brownout: number;
  waterShortage: number;
  protestDisrupted: number;
} {
  let totalBuilt = 0;
  let operational = 0;
  let understaffed = 0;
  let brownout = 0;
  let waterShortage = 0;
  let protestDisrupted = 0;

  for (const b of region.grid) {
    if (!isCountableFacilityBlock(b) || b.quarter === "civic_square") continue;
    totalBuilt++;
    const report = getFacilityOperationalReport(region, b);
    if (report.operationalStatus === "operational") operational++;
    else if (report.operationalStatus === "understaffed") understaffed++;
    else if (report.operationalStatus === "brownout") brownout++;
    else if (report.operationalStatus === "water_shortage") waterShortage++;
    else if (report.operationalStatus === "protest_disrupted") protestDisrupted++;
  }

  return {
    totalBuilt,
    operational,
    understaffed,
    brownout,
    waterShortage,
    protestDisrupted,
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
  roadTier:
    | "Transit Corridor"
    | "Civic Boulevard"
    | "Collector Street"
    | "Local Street"
    | "Disconnected Road"
    | "No Road Access"
    | "Unpaved Outskirts";
  roadAccessStatus: ParcelRoadAccessStatus;
  hasRoadAccess: boolean;
  hasBusAccess: boolean;
  hasTramCorridor: boolean;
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

  const roadAccess = getParcelRoadAccess(region, block.row, block.col);

  const roadTier: ParcelInfrastructureReport["roadTier"] = !block.unlocked
    ? roadAccess.isConnectedToNetwork && roadAccess.highestCategory
      ? ROAD_CATEGORY_SPECS[roadAccess.highestCategory].id === "transit"
        ? "Transit Corridor"
        : ROAD_CATEGORY_SPECS[roadAccess.highestCategory].id === "boulevard"
          ? "Civic Boulevard"
          : ROAD_CATEGORY_SPECS[roadAccess.highestCategory].id === "collector"
            ? "Collector Street"
            : "Local Street"
      : "Unpaved Outskirts"
    : block.quarter === "civic_square"
      ? "Civic Boulevard"
      : roadAccess.accessStatus === "no_road"
        ? "No Road Access"
        : roadAccess.accessStatus === "disconnected_road"
          ? "Disconnected Road"
          : roadAccess.highestCategory === "transit"
            ? "Transit Corridor"
            : roadAccess.highestCategory === "boulevard"
              ? "Civic Boulevard"
              : roadAccess.highestCategory === "collector"
                ? "Collector Street"
                : "Local Street";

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
  if (block.unlocked && block.quarter !== "civic_square" && !roadAccess.isConnectedToNetwork) {
    synergyNotes.push(
      roadAccess.accessStatus === "disconnected_road"
        ? "Road edge is isolated from Town Square — link road segments to connect"
        : "Needs an adjacent connected road to build or operate at full efficiency"
    );
  }
  if (roadAccess.hasTramCorridor) {
    synergyNotes.push("Served by dedicated Public Transport Corridor");
  } else if (roadAccess.hasBusAccess) {
    synergyNotes.push("Direct arterial bus & service vehicle access");
  }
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
  if (block.unlocked && roadAccess.isConnectedToNetwork && synergyNotes.length === 0) {
    synergyNotes.push("Connected to municipal street grid");
  }

  return {
    roadTier,
    roadAccessStatus: roadAccess.accessStatus,
    hasRoadAccess: roadAccess.isConnectedToNetwork,
    hasBusAccess: roadAccess.hasBusAccess,
    hasTramCorridor: roadAccess.hasTramCorridor,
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
  facility: Exclude<FacilityType, "none">,
  demoMode = false
): ConstructionValidation {
  if (facility === "airport") {
    const check = validateMultiParcelAirportPlacement(
      region,
      block.row,
      block.col,
      1,
      0,
      demoMode
    );
    return {
      permitted: check.permitted,
      reason: check.reason ?? "Use the Airport Placement tool to place multi-parcel airports",
      cost: check.cost,
    };
  }

  const rawCost = getFacilityCost(region, facility);
  const cost = demoMode ? 0 : rawCost;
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
      reason: `Occupied by ${FACILITY_CATALOG[block.facility].label} — upgrade or demolish to redevelop`,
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

  const roadAccess = getParcelRoadAccess(region, block.row, block.col);
  if (!roadAccess.isConnectedToNetwork) {
    return {
      permitted: false,
      reason:
        roadAccess.accessStatus === "disconnected_road"
          ? "Adjacent road is disconnected from Town Square — connect the road network first"
          : "No road access — build a road bordering this parcel first",
      cost,
    };
  }

  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      reason: `Need $${rawCost} (short $${rawCost - region.metrics.cash})`,
      cost: rawCost,
    };
  }

  const isWaterProducer = facility === "water_plant";
  const isPowerProducer = facility === "solar_array";

  if (!isWaterProducer && spec.waterDemand > 0) {
    const waterAfter = services.waterSupply - (services.waterDemand + spec.waterDemand);
    if (waterAfter < 0) {
      return {
        permitted: false,
        reason: `Insufficient Water (${services.waterSupply - services.waterDemand} avail, needs ${spec.waterDemand}) — build Water Station or upgrade Infrastructure`,
        cost,
      };
    }
  }
  if (!isPowerProducer && spec.powerDemand > 0) {
    const powerAfter = services.powerSupply - (services.powerDemand + spec.powerDemand);
    if (powerAfter < 0) {
      return {
        permitted: false,
        reason: `Insufficient Power (${services.powerSupply - services.powerDemand} avail, needs ${spec.powerDemand}) — build Solar Microgrid or upgrade Infrastructure`,
        cost,
      };
    }
  }

  return { permitted: true, reason: null, cost };
}

export interface AirportPlacementValidation {
  permitted: boolean;
  reason: string | null;
  cost: number;
  level: 1 | 2;
  footprint: AirportFootprint;
  parcels: Array<{ row: number; col: number }>;
  blockingEdgeIds: string[];
  blockingParcels: Array<{ row: number; col: number }>;
}

export function validateMultiParcelAirportPlacement(
  region: CityRegionState,
  anchorRow: number,
  anchorCol: number,
  level: 1 | 2 = 1,
  rotationQuarter: 0 | 1 | 2 | 3 = 0,
  demoMode = false
): AirportPlacementValidation {
  const { spanRows, spanCols } = getAirportFootprintDimensions(level, rotationQuarter);
  const footprint: AirportFootprint = {
    anchorRow,
    anchorCol,
    spanRows,
    spanCols,
    rotationQuarter,
  };
  const rawCost = getAirportDirectCost(region, level);
  const cost = demoMode ? 0 : rawCost;
  const parcels = getAirportFootprintParcels(footprint);
  const blockingEdgeIds: string[] = [];
  const blockingParcels: Array<{ row: number; col: number }> = [];

  if (
    anchorRow < 0 ||
    anchorCol < 0 ||
    anchorRow + spanRows > 12 ||
    anchorCol + spanCols > 12
  ) {
    return {
      permitted: false,
      reason: `Exceeds 12×12 city boundaries (${spanRows}×${spanCols} footprint)`,
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  if (level === 2 && region.tier < 2) {
    return {
      permitted: false,
      reason: "International Airport requires City Tier 2 (or upgrade a Regional Airport)",
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  const gridByKey = new Map<string, CityBlock>();
  for (const b of region.grid) gridByKey.set(`${b.row},${b.col}`, b);

  let firstBlockReason: string | null = null;
  for (const cell of parcels) {
    const b = gridByKey.get(`${cell.row},${cell.col}`);
    if (!b || !b.unlocked) {
      blockingParcels.push(cell);
      if (!firstBlockReason) {
        firstBlockReason = `Parcel (${cell.row + 1},${cell.col + 1}) is locked — reach Tier ${getBlockUnlockTier(cell.row, cell.col)}`;
      }
    } else if (b.quarter === "civic_square") {
      blockingParcels.push(cell);
      if (!firstBlockReason) {
        firstBlockReason = "Cannot build over protected Central Town Square";
      }
    } else if (b.facility !== "none") {
      blockingParcels.push(cell);
      if (!firstBlockReason) {
        firstBlockReason = `Overlaps ${FACILITY_CATALOG[b.facility].label} at (${cell.row + 1},${cell.col + 1})`;
      }
    }
  }

  if (firstBlockReason) {
    return {
      permitted: false,
      reason: firstBlockReason,
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  const roadAnalysis = getRegionRoadAnalysis(region);
  const interiorEdgeIds = getAirportInteriorEdgeIds(footprint);
  for (const eid of interiorEdgeIds) {
    if (roadAnalysis.segmentsById.has(eid)) {
      blockingEdgeIds.push(eid);
    }
  }
  if (blockingEdgeIds.length > 0) {
    return {
      permitted: false,
      reason: `${blockingEdgeIds.length} interior road${blockingEdgeIds.length === 1 ? "" : "s"} cross runway zone — remove interior road segments first`,
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  const perimeterEdgeIds = getAirportPerimeterEdgeIds(footprint);
  const hasConnectedPerimeterRoad = perimeterEdgeIds.some((eid) =>
    roadAnalysis.connectedSegmentIds.has(eid)
  );
  if (!hasConnectedPerimeterRoad) {
    return {
      permitted: false,
      reason: "Airport perimeter must border at least 1 connected city road",
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  const stats = getFacilityLevelStats("airport", level);
  const services =
    region.services ??
    computeServicesFromGrid(region.grid, region.population.total, region.upgrades.infrastructure);

  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      reason: `Need $${rawCost} (short $${rawCost - region.metrics.cash})`,
      cost: rawCost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }
  if (services.waterSupply - (services.waterDemand + stats.waterDemand) < 0) {
    return {
      permitted: false,
      reason: `Insufficient Water (needs ${stats.waterDemand} W)`,
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }
  if (services.powerSupply - (services.powerDemand + stats.powerDemand) < 0) {
    return {
      permitted: false,
      reason: `Insufficient Power (needs ${stats.powerDemand} P)`,
      cost,
      level,
      footprint,
      parcels,
      blockingEdgeIds,
      blockingParcels,
    };
  }

  return {
    permitted: true,
    reason: null,
    cost,
    level,
    footprint,
    parcels,
    blockingEdgeIds,
    blockingParcels,
  };
}

export interface BuildingUpgradeValidation {
  status: "empty" | "protected" | "locked_land" | "max_level" | "locked_prereq" | "blocked_utility" | "blocked_cash" | "upgradeable";
  permitted: boolean;
  currentLevel: BuildingLevel;
  nextLevel: BuildingLevel | null;
  cost: number;
  requiredInfraLevel: number;
  requiredWorkers: number;
  requiredSkilledWorkers: number;
  reason: string | null;
}

function findAirportUpgradeFootprint(
  region: CityRegionState,
  anchorBlock: CityBlock
): {
  footprint: AirportFootprint | null;
  reason: string | null;
} {
  const fp = anchorBlock.airportFootprint ?? {
    anchorRow: anchorBlock.row,
    anchorCol: anchorBlock.col,
    spanRows: 2,
    spanCols: 2,
    rotationQuarter: 0 as const,
  };
  const rot = fp.rotationQuarter;
  const { spanRows, spanCols } = getAirportFootprintDimensions(2, rot);

  // Try extending forward (+1 along long axis) first, then backward (-1)
  const candidates: AirportFootprint[] =
    spanCols > spanRows
      ? [
          { anchorRow: fp.anchorRow, anchorCol: fp.anchorCol, spanRows, spanCols, rotationQuarter: rot },
          { anchorRow: fp.anchorRow, anchorCol: fp.anchorCol - 1, spanRows, spanCols, rotationQuarter: rot },
        ]
      : [
          { anchorRow: fp.anchorRow, anchorCol: fp.anchorCol, spanRows, spanCols, rotationQuarter: rot },
          { anchorRow: fp.anchorRow - 1, anchorCol: fp.anchorCol, spanRows, spanCols, rotationQuarter: rot },
        ];

  const existingKeys = new Set(
    getAirportFootprintParcels(fp).map((c) => `${c.row},${c.col}`)
  );
  const gridByKey = new Map<string, CityBlock>();
  for (const b of region.grid) gridByKey.set(`${b.row},${b.col}`, b);
  const roadAnalysis = getRegionRoadAnalysis(region);

  let lastReason = "Adjacent 1×2 parcels must be unlocked, vacant, and free of interior roads to expand to 3×2";

  for (const cand of candidates) {
    if (
      cand.anchorRow < 0 ||
      cand.anchorCol < 0 ||
      cand.anchorRow + cand.spanRows > 12 ||
      cand.anchorCol + cand.spanCols > 12
    ) {
      continue;
    }

    const cells = getAirportFootprintParcels(cand);
    let cellsOk = true;
    for (const c of cells) {
      if (existingKeys.has(`${c.row},${c.col}`)) continue;
      const b = gridByKey.get(`${c.row},${c.col}`);
      if (!b || !b.unlocked) {
        lastReason = `Expansion parcel (${c.row + 1},${c.col + 1}) is locked`;
        cellsOk = false;
        break;
      }
      if (b.quarter === "civic_square" || b.facility !== "none") {
        lastReason = `Expansion parcel (${c.row + 1},${c.col + 1}) is occupied`;
        cellsOk = false;
        break;
      }
    }
    if (!cellsOk) continue;

    const interiorEdges = getAirportInteriorEdgeIds(cand);
    const roadConflict = interiorEdges.some((eid) => roadAnalysis.segmentsById.has(eid));
    if (roadConflict) {
      lastReason = "Remove road segment between existing airport and adjacent 1×2 expansion parcels";
      continue;
    }

    return { footprint: cand, reason: null };
  }

  return { footprint: null, reason: lastReason };
}

export function validateFacilityUpgrade(
  region: CityRegionState,
  block: CityBlock,
  demoMode = false
): BuildingUpgradeValidation {
  if (!block.unlocked) {
    return {
      status: "locked_land",
      permitted: false,
      currentLevel: 1,
      nextLevel: null,
      cost: 0,
      requiredInfraLevel: 0,
      requiredWorkers: 0,
      requiredSkilledWorkers: 0,
      reason: `Locked outskirts — reach Tier ${getBlockUnlockTier(block.row, block.col)}`,
    };
  }
  if (block.quarter === "civic_square") {
    return {
      status: "protected",
      permitted: false,
      currentLevel: 1,
      nextLevel: null,
      cost: 0,
      requiredInfraLevel: 0,
      requiredWorkers: 0,
      requiredSkilledWorkers: 0,
      reason: "Protected Central Town Square",
    };
  }
  if (block.facility === "none") {
    return {
      status: "empty",
      permitted: false,
      currentLevel: 1,
      nextLevel: null,
      cost: 0,
      requiredInfraLevel: 0,
      requiredWorkers: 0,
      requiredSkilledWorkers: 0,
      reason: "Vacant parcel — construct a Level 1 facility first",
    };
  }

  const maxLevel = getFacilityMaxLevel(block.facility);
  const currentLevel: BuildingLevel = Math.min(maxLevel, block.facilityLevel ?? 1) as BuildingLevel;
  if (currentLevel >= maxLevel) {
    const currStats = getFacilityLevelStats(block.facility, currentLevel);
    return {
      status: "max_level",
      permitted: false,
      currentLevel,
      nextLevel: null,
      cost: 0,
      requiredInfraLevel: currStats.requiredInfraLevel,
      requiredWorkers: currStats.requiredWorkers,
      requiredSkilledWorkers: currStats.requiredSkilledWorkers,
      reason:
        block.facility === "airport"
          ? "International Airport (Max Hub)"
          : "Fully Upgraded (Level 3 Max)",
    };
  }

  const nextLevel = (currentLevel + 1) as BuildingLevel;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const currStats = getFacilityLevelStats(block.facility, currentLevel, strikeMultiplier);
  const nextStats = getFacilityLevelStats(block.facility, nextLevel, strikeMultiplier);
  const rawCost = nextStats.upgradeCost;
  const cost = demoMode ? 0 : rawCost;

  if (block.facility === "airport") {
    const anchorBlock = block.airportFootprint
      ? region.grid.find(
          (b) =>
            b.row === block.airportFootprint!.anchorRow &&
            b.col === block.airportFootprint!.anchorCol
        ) ?? block
      : block;
    const expansion = findAirportUpgradeFootprint(region, anchorBlock);
    if (!expansion.footprint) {
      return {
        status: "locked_prereq",
        permitted: false,
        currentLevel,
        nextLevel,
        cost,
        requiredInfraLevel: nextStats.requiredInfraLevel,
        requiredWorkers: nextStats.requiredWorkers,
        requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
        reason: expansion.reason ?? "Adjacent 1×2 clear expansion space required for 3×2 International Airport",
      };
    }
  }

  if (region.upgrades.infrastructure < nextStats.requiredInfraLevel) {
    return {
      status: "locked_prereq",
      permitted: false,
      currentLevel,
      nextLevel,
      cost,
      requiredInfraLevel: nextStats.requiredInfraLevel,
      requiredWorkers: nextStats.requiredWorkers,
      requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
      reason: `Locked — Requires District Infrastructure Level ${nextStats.requiredInfraLevel}`,
    };
  }

  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      status: "blocked_cash",
      permitted: false,
      currentLevel,
      nextLevel,
      cost: rawCost,
      requiredInfraLevel: nextStats.requiredInfraLevel,
      requiredWorkers: nextStats.requiredWorkers,
      requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
      reason: `Need $${rawCost} (short $${rawCost - region.metrics.cash})`,
    };
  }

  const services =
    region.services ??
    computeServicesFromGrid(region.grid, region.population.total, region.upgrades.infrastructure);
  const waterDelta = nextStats.waterDemand - currStats.waterDemand;
  const powerDelta = nextStats.powerDemand - currStats.powerDemand;

  if (block.facility !== "water_plant" && waterDelta > 0) {
    const waterAfter = services.waterSupply - (services.waterDemand + waterDelta);
    if (waterAfter < 0) {
      return {
        status: "blocked_utility",
        permitted: false,
        currentLevel,
        nextLevel,
        cost,
        requiredInfraLevel: nextStats.requiredInfraLevel,
        requiredWorkers: nextStats.requiredWorkers,
        requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
        reason: `Insufficient Water for upgrade (+${waterDelta} W needed)`,
      };
    }
  }
  if (block.facility !== "solar_array" && powerDelta > 0) {
    const powerAfter = services.powerSupply - (services.powerDemand + powerDelta);
    if (powerAfter < 0) {
      return {
        status: "blocked_utility",
        permitted: false,
        currentLevel,
        nextLevel,
        cost,
        requiredInfraLevel: nextStats.requiredInfraLevel,
        requiredWorkers: nextStats.requiredWorkers,
        requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
        reason: `Insufficient Power for upgrade (+${powerDelta} P needed)`,
      };
    }
  }

  return {
    status: "upgradeable",
    permitted: true,
    currentLevel,
    nextLevel,
    cost,
    requiredInfraLevel: nextStats.requiredInfraLevel,
    requiredWorkers: nextStats.requiredWorkers,
    requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
    reason: null,
  };
}

export type ParcelProgressionBadge =
  | "Available"
  | "Upgradeable"
  | "Locked"
  | "Understaffed"
  | "Fully Upgraded"
  | "Protected";

export function getParcelProgressionBadge(
  region: CityRegionState,
  block: CityBlock
): { badge: ParcelProgressionBadge; detail: string } {
  if (block.quarter === "civic_square") {
    return { badge: "Protected", detail: "Central Town Square" };
  }
  if (!block.unlocked) {
    return {
      badge: "Locked",
      detail: `Unlocks at City Tier ${getBlockUnlockTier(block.row, block.col)}`,
    };
  }
  if (block.facility === "none") {
    return { badge: "Available", detail: "Open parcel ready for Level 1 construction" };
  }

  const upgradeCheck = validateFacilityUpgrade(region, block);
  const workforce = region.workforce;
  const understaffed =
    workforce &&
    (workforce.workerEfficiency < 90 ||
      workforce.skilledWorkers < workforce.requiredSkilledWorkers);

  if (upgradeCheck.status === "max_level") {
    return understaffed
      ? {
          badge: "Understaffed",
          detail: `L3 Max · Staffing ${workforce.workerEfficiency}% (${workforce.skilledWorkers}/${workforce.requiredSkilledWorkers} skilled)`,
        }
      : { badge: "Fully Upgraded", detail: "Level 3 Maximum Capacity" };
  }
  if (upgradeCheck.status === "locked_prereq") {
    return {
      badge: "Locked",
      detail: upgradeCheck.reason ?? `Requires Infrastructure L${upgradeCheck.requiredInfraLevel}`,
    };
  }
  if (understaffed) {
    return {
      badge: "Understaffed",
      detail: `Staffing ${workforce.workerEfficiency}% (${workforce.skilledWorkers}/${workforce.requiredSkilledWorkers} skilled)`,
    };
  }
  return {
    badge: "Upgradeable",
    detail: upgradeCheck.permitted
      ? `Upgrade to Level ${upgradeCheck.nextLevel} for $${upgradeCheck.cost}`
      : upgradeCheck.reason ?? `Requires $${upgradeCheck.cost}`,
  };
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

export function createDailyContracts(regionId: RegionId, day = 1): CivicContract[] {
  if (day <= 1) {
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
      {
        id: `${regionId}_c2`,
        title: "Audit Water Station Filtration Gauge",
        quarter: "waterfront_sw",
        description: "Calibrate municipal intake valves on Parcel (8,4) before demand rises.",
        cashReward: 110,
        reputationReward: 5,
        row: 7,
        col: 3,
        completed: false,
      },
    ];
  }
  const templates = [
    {
      title: "Commercial Signage & Fire Safety Check",
      quarter: "commercial_nw" as QuarterId,
      description: "Inspect market stalls and awning clearances in NW Commercial.",
      cashReward: 115,
      reputationReward: 5,
      row: 4,
      col: 4,
    },
    {
      title: "Commuter Shelter Lighting Check",
      quarter: "transit_se" as QuarterId,
      description: "Verify transit timetable boards and shelter solar lamps in SE Transit.",
      cashReward: 125,
      reputationReward: 6,
      row: 7,
      col: 7,
    },
    {
      title: "Residential Hydrant & Curb Audit",
      quarter: "residential_ne" as QuarterId,
      description: "Confirm neighborhood hydrant pressure in NE Residential.",
      cashReward: 120,
      reputationReward: 6,
      row: 4,
      col: 7,
    },
  ];
  const pick = templates[day % templates.length];
  return [
    {
      id: `${regionId}_c_d${day}`,
      ...pick,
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
  const upgrades = {
    infrastructure: 0,
    transit: 0,
    workers: 0,
  };
  const factions = createInitialFactions(id);
  const population = computePopulationFromGrid(grid, environment, metrics, 72);
  const hiredStaff = 0;
  const purchasedBuses = 0;
  const { services, workforce } = computeRegionServicesAndWorkforce(
    grid,
    population.total,
    upgrades,
    hiredStaff
  );
  const roads = generateStarterRoadsForTier(1);
  const roadAnalysis = analyzeRoadNetwork(grid, roads);
  const roadNetwork = roadAnalysis.summary;
  const transit = computeTransitFromState(
    grid,
    upgrades.transit,
    environment.weather,
    factions.commons.resistance,
    workforce.workerEfficiency,
    roadNetwork,
    purchasedBuses
  );
  const aviation = computeAviationFromGrid(
    grid,
    workforce.workerEfficiency,
    roadAnalysis,
    environment.weather
  );

  const baseRegion: CityRegionState = {
    id,
    name,
    subtitle,
    unlocked,
    tier: 1,
    dayCount: 1,
    realTimeSeconds: 0,
    cashRemainder: 0,
    hiredStaff,
    purchasedBuses,
    busStopSegmentIds: [],
    metrics,
    environment,
    population,
    services,
    workforce,
    transit,
    aviation,
    factions,
    upgrades,
    grid,
    roads,
    roadNetwork,
    missions: createInitialMissions(id),
    contracts: createDailyContracts(id, 1),
    chronicle: [],
    councilHistory: [],
    townProjects: [],
    townMemory: [],
    askTownHistory: [],
  };
  return {
    ...baseRegion,
    economy: computeRegionEconomy(baseRegion),
  };
}

export function createDefaultTutorialState(): TutorialState {
  return {
    stepIndex: 0,
    completed: false,
    dismissed: false,
    skippedSteps: [],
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
    tutorialState: createDefaultTutorialState(),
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
  const upgrades = {
    infrastructure: reg.upgrades?.infrastructure ?? 0,
    transit: reg.upgrades?.transit ?? 0,
    workers: reg.upgrades?.workers ?? 0,
  };
  const hiredStaff = Math.max(0, Math.min(MAX_HIRED_STAFF, Math.round(reg.hiredStaff ?? reg.workforce?.hiredStaff ?? 0)));
  const purchasedBuses = Math.max(
    0,
    Math.min(MAX_PURCHASED_BUSES, Math.round(reg.purchasedBuses ?? reg.transit?.purchasedBuses ?? 0))
  );
  const factions = evaluateFactionResistance(reg.factions ?? createInitialFactions(reg.id));
  const grid = (reg.grid && reg.grid.length === 144 ? reg.grid : generate12x12Grid()).map(
    (b) => {
      const facility = b.facility ?? (b.unlocked ? starterFacilityForBlock(b.row, b.col, b.kind) : "none");
      return {
        ...b,
        facility,
        facilityLevel: facility !== "none" ? (b.facilityLevel ?? 1) : undefined,
      };
    }
  );
  const roads = Array.isArray(reg.roads)
    ? normalizeRoadSegments(reg.roads)
    : generateStarterRoadsForTier(reg.tier ?? 1);
  const roadAnalysis = analyzeRoadNetwork(grid, roads);
  const roadNetwork = roadAnalysis.summary;
  const busStopSegmentIds = Array.isArray(reg.busStopSegmentIds)
    ? Array.from(
        new Set(
          reg.busStopSegmentIds.filter((eid) => {
            const seg = roadAnalysis.segmentsById.get(eid);
            return Boolean(seg && ROAD_CATEGORY_SPECS[seg.category].supportsBus);
          })
        )
      )
    : [];

  const population = reg.population
    ? {
        ...computePopulationFromGrid(grid, environment, reg.metrics, reg.population.total),
        ...reg.population,
      }
    : computePopulationFromGrid(grid, environment, reg.metrics, 72);
  const { services, workforce } = computeRegionServicesAndWorkforce(
    grid,
    population.total,
    upgrades,
    hiredStaff
  );
  const transit = computeTransitFromState(
    grid,
    upgrades.transit,
    environment.weather,
    factions.commons.resistance,
    workforce.workerEfficiency,
    roadNetwork,
    purchasedBuses
  );
  const aviation = computeAviationFromGrid(
    grid,
    workforce.workerEfficiency,
    roadAnalysis,
    environment.weather
  );

  const missions = Array.isArray(reg.missions) ? reg.missions : createInitialMissions(reg.id);
  const contracts =
    Array.isArray(reg.contracts) && reg.contracts.length > 0
      ? reg.contracts
      : createDailyContracts(reg.id, reg.dayCount ?? 1);
  const chronicle = (reg.chronicle ?? []).map((entry) => ({
    ...entry,
    kind: entry.kind ?? "decree",
  }));
  const councilHistory: CouncilTurnRecord[] = Array.isArray(reg.councilHistory)
    ? reg.councilHistory
    : [];
  const townProjects: TownProject[] = Array.isArray(reg.townProjects) ? reg.townProjects : [];
  const townMemory: TownMemoryEntry[] = Array.isArray(reg.townMemory) ? reg.townMemory : [];
  const askTownHistory = Array.isArray(reg.askTownHistory) ? reg.askTownHistory : [];

  const hydrated: CityRegionState = {
    ...reg,
    realTimeSeconds: Math.max(0, Math.round(reg.realTimeSeconds ?? 0)),
    cashRemainder: Number.isFinite(reg.cashRemainder) ? Number(reg.cashRemainder) : 0,
    hiredStaff,
    purchasedBuses,
    busStopSegmentIds,
    upgrades,
    factions,
    environment,
    population,
    services,
    workforce,
    transit,
    aviation,
    grid,
    roads,
    roadNetwork,
    missions,
    contracts,
    chronicle,
    councilHistory,
    townProjects,
    townMemory,
    askTownHistory,
  };
  return {
    ...hydrated,
    townProjects: reconcileTownProjects(hydrated),
    economy: computeRegionEconomy(hydrated),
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
  const builtFacilities = region.grid.filter((b) =>
    isCountableFacilityBlock(b)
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

export interface NextTierRequirementBreakdown {
  currentTier: CityTier;
  nextTier: CityTier | null;
  unlockedParcels: number;
  nextTierParcels: number;
  builtFacilities: number;
  totalUpgrades: number;
  reputation: number;
  avgPillar: number;
  requirements: Array<{
    label: string;
    current: number;
    target: number;
    met: boolean;
  }>;
  summary: string;
}

export function getNextTierRequirements(
  region: CityRegionState
): NextTierRequirementBreakdown {
  const currentTier = region.tier;
  const totalUpgrades =
    region.upgrades.infrastructure +
    region.upgrades.transit +
    region.upgrades.workers;
  const builtFacilities = region.grid.filter((b) =>
    isCountableFacilityBlock(b)
  ).length;
  const avgPillar = Math.round(
    (region.metrics.momentum +
      region.metrics.stability +
      region.metrics.trust) /
      3
  );
  const unlockedParcels = region.grid.filter(
    (b) => b.unlocked && b.quarter !== "civic_square"
  ).length;

  if (currentTier >= 4) {
    return {
      currentTier,
      nextTier: null,
      unlockedParcels,
      nextTierParcels: 140,
      builtFacilities,
      totalUpgrades,
      reputation: region.metrics.reputation,
      avgPillar,
      requirements: [],
      summary: "All 12×12 city territory parcels unlocked (Tier 4 Metropolis).",
    };
  }

  const nextTier = (currentTier + 1) as CityTier;
  const targetUpgrades = nextTier === 2 ? 3 : nextTier === 3 ? 6 : 9;
  const targetBuilt = nextTier === 2 ? 14 : nextTier === 3 ? 22 : 36;
  const targetRep = nextTier === 2 ? 30 : nextTier === 3 ? 70 : 120;
  const targetPillar = nextTier === 2 ? 0 : nextTier === 3 ? 56 : 66;
  const nextTierParcels = nextTier === 2 ? 60 : nextTier === 3 ? 96 : 140;

  const scaleMet = totalUpgrades >= targetUpgrades || builtFacilities >= targetBuilt;
  const requirements: NextTierRequirementBreakdown["requirements"] = [
    {
      label: `District Upgrades (${targetUpgrades}) OR Built Facilities (${targetBuilt})`,
      current: Math.max(
        Math.round((totalUpgrades / targetUpgrades) * 100),
        Math.round((builtFacilities / targetBuilt) * 100)
      ),
      target: 100,
      met: scaleMet,
    },
    {
      label: `Reputation`,
      current: region.metrics.reputation,
      target: targetRep,
      met: region.metrics.reputation >= targetRep,
    },
  ];
  if (targetPillar > 0) {
    requirements.push({
      label: "Avg Civic Pillar (Momentum/Stability/Trust)",
      current: avgPillar,
      target: targetPillar,
      met: avgPillar >= targetPillar,
    });
  }

  const unmet = requirements.filter((r) => !r.met).map((r) => `${r.label} (${r.current}/${r.target})`);
  return {
    currentTier,
    nextTier,
    unlockedParcels,
    nextTierParcels,
    builtFacilities,
    totalUpgrades,
    reputation: region.metrics.reputation,
    avgPillar,
    requirements,
    summary:
      unmet.length === 0
        ? `Ready for Tier ${nextTier} expansion`
        : `Unlock Tier ${nextTier} (${nextTierParcels} parcels): need ${unmet.join(" & ")}`,
  };
}

export function applyTierAndUpgradesToGrid(
  region: CityRegionState
): CityBlock[] {
  const tier = computeCityTier(region);
  const hasProtests =
    region.factions.commons.resistance === "plaza_protest";
  const roads = getRegionRoads(region);
  const roadById = new Map<string, RoadSegmentRecord>();
  for (const r of roads) roadById.set(r.id, r);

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

    const adjRoads = [
      roadById.get(makeRoadEdgeId("h", block.row, block.col)),
      roadById.get(makeRoadEdgeId("h", block.row + 1, block.col)),
      roadById.get(makeRoadEdgeId("v", block.col, block.row)),
      roadById.get(makeRoadEdgeId("v", block.col + 1, block.row)),
    ].filter((seg): seg is RoadSegmentRecord => Boolean(seg));

    const hasAdjacentTransit = adjRoads.some((s) => s.category === "transit");
    const hasAdjacentBoulevard = adjRoads.some((s) => s.category === "boulevard");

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
        (hasAdjacentTransit ||
          (region.upgrades.transit >= 1 && hasAdjacentBoulevard)),
      hasTramTrack:
        unlocked &&
        (hasAdjacentTransit ||
          (region.upgrades.transit >= 3 && hasAdjacentBoulevard)),
      hasProtest:
        hasProtests && quarter === "civic_square" && block.row === 5 && block.col === 6,
    };
  });
}

function applyMetricDeltas(
  metrics: CoreMetrics,
  delta: Partial<CoreMetrics>,
  allowNegativeCash = false
): CoreMetrics {
  const nextCashRaw = metrics.cash + Math.round(delta.cash ?? 0);
  const cash = allowNegativeCash
    ? Math.max(MIN_TREASURY_FLOOR, nextCashRaw)
    : Math.max(0, nextCashRaw);
  return {
    cash,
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

function negatePartialNumeric<T extends Record<string, number | undefined>>(
  obj?: T
): T {
  if (!obj) return {} as T;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "number" && v !== 0) {
      out[k] = -v;
    }
  }
  return out as T;
}

function computeActualMetricDiff(
  before: CoreMetrics,
  after: CoreMetrics
): Partial<CoreMetrics> {
  const diff: Partial<CoreMetrics> = {};
  const keys: Array<keyof Omit<CoreMetrics, "cash">> = [
    "reputation",
    "momentum",
    "stability",
    "trust",
  ];
  for (const k of keys) {
    const d = after[k] - before[k];
    if (d !== 0) diff[k] = d;
  }
  return diff;
}

function computeActualEnvDiff(
  before: EnvironmentState,
  after: EnvironmentState
): Partial<Omit<EnvironmentState, "weather">> {
  const diff: Partial<Omit<EnvironmentState, "weather">> = {};
  const keys: Array<keyof Omit<EnvironmentState, "weather">> = [
    "pollution",
    "waterSecurity",
    "energySecurity",
    "greenery",
    "cleanliness",
    "floodRisk",
    "publicHealth",
  ];
  for (const k of keys) {
    const d = after[k] - before[k];
    if (d !== 0) diff[k] = d;
  }
  return diff;
}

function mergePartialDiffs<T extends Record<string, number | undefined>>(
  a?: T,
  b?: T
): T {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a ?? {})) {
    if (typeof v === "number") out[k] = (out[k] ?? 0) + v;
  }
  for (const [k, v] of Object.entries(b ?? {})) {
    if (typeof v === "number") out[k] = (out[k] ?? 0) + v;
  }
  return out as T;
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
          isCountableFacilityBlock(b) &&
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
  const hiredStaff = Math.max(0, drafted.hiredStaff ?? drafted.workforce?.hiredStaff ?? 0);
  const purchasedBuses = Math.max(
    0,
    drafted.purchasedBuses ?? drafted.transit?.purchasedBuses ?? 0
  );
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, drafted.upgrades, hiredStaff);
  const roads = getRegionRoads(region);
  const roadAnalysis = analyzeRoadNetwork(nextGrid, roads);
  const roadNetwork = roadAnalysis.summary;
  const nextTransit = computeTransitFromState(
    nextGrid,
    drafted.upgrades.transit,
    nextEnv.weather,
    nextFactions.commons.resistance,
    nextWorkforce.workerEfficiency,
    roadNetwork,
    purchasedBuses
  );
  const nextAviation = computeAviationFromGrid(
    nextGrid,
    nextWorkforce.workerEfficiency,
    roadAnalysis,
    nextEnv.weather
  );

  const outDraft: CityRegionState = {
    ...drafted,
    tier: nextTier,
    hiredStaff,
    purchasedBuses,
    grid: nextGrid,
    roads,
    roadNetwork,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    transit: nextTransit,
    aviation: nextAviation,
  };
  return {
    ...outDraft,
    economy: computeRegionEconomy(outDraft),
  };
}

export function appendTownMemoryEntry(
  existing: TownMemoryEntry[] | undefined,
  entry: Omit<TownMemoryEntry, "id" | "timestamp">
): TownMemoryEntry[] {
  const list = Array.isArray(existing) ? existing : [];
  const next: TownMemoryEntry = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    ...entry,
  };
  return [next, ...list].slice(0, MAX_TOWN_MEMORY_ENTRIES);
}

export function reconcileTownProjects(region: CityRegionState): TownProject[] {
  const projects = region.townProjects ?? [];
  if (projects.length === 0) return [];
  const roadAnalysis = getRegionRoadAnalysis(region);
  const stopSet = new Set(getRegisteredBusStopSegmentIds(region, roadAnalysis));

  return projects.map((project) => {
    if (project.status !== "active") return project;
    const steps: TownProjectStep[] = project.steps.map((step) => {
      if (step.status !== "pending") return step;
      switch (step.kind) {
        case "build_facility": {
          if (step.targetPlot && step.facility) {
            const blk = region.grid.find(
              (b) => b.row === step.targetPlot!.row && b.col === step.targetPlot!.col
            );
            if (!blk || !blk.unlocked || blk.quarter === "civic_square") {
              return { ...step, status: "invalidated", invalidationReason: "Target plot unavailable" };
            }
            if (blk.facility === step.facility) {
              return { ...step, status: "completed" };
            }
            if (blk.facility !== "none") {
              // Check if same facility was built elsewhere before invalidating
              const builtElsewhere = region.grid.some(
                (b) => b.unlocked && b.facility === step.facility
              );
              return builtElsewhere
                ? { ...step, status: "completed" }
                : {
                    ...step,
                    status: "invalidated",
                    invalidationReason: `Plot occupied by ${FACILITY_CATALOG[blk.facility].label}`,
                  };
            }
          } else if (step.facility) {
            const built = region.grid.some((b) => b.unlocked && b.facility === step.facility);
            if (built) return { ...step, status: "completed" };
          }
          return step;
        }
        case "upgrade_facility": {
          if (step.targetPlot) {
            const blk = region.grid.find(
              (b) => b.row === step.targetPlot!.row && b.col === step.targetPlot!.col
            );
            if (!blk || blk.facility === "none") {
              return { ...step, status: "invalidated", invalidationReason: "Target building no longer exists on plot" };
            }
            if ((blk.facilityLevel ?? 1) >= (step.targetValue ?? 2)) {
              return { ...step, status: "completed" };
            }
          }
          return step;
        }
        case "hire_staff": {
          if ((region.hiredStaff ?? 0) >= (step.targetValue ?? 1)) {
            return { ...step, status: "completed" };
          }
          return step;
        }
        case "buy_bus": {
          if ((region.purchasedBuses ?? 0) >= (step.targetValue ?? 1)) {
            return { ...step, status: "completed" };
          }
          return step;
        }
        case "place_bus_stop": {
          if (stopSet.size >= (step.targetValue ?? 2)) {
            return { ...step, status: "completed" };
          }
          return step;
        }
        case "upgrade_roads": {
          const upgradedCount = getRegionRoads(region).filter(
            (r) => ROAD_CATEGORY_RANK[r.category] >= ROAD_CATEGORY_RANK.boulevard
          ).length;
          if (upgradedCount >= (step.targetValue ?? 26)) {
            return { ...step, status: "completed" };
          }
          return step;
        }
        case "upgrade_district": {
          const cat = step.upgradeCategory ?? "infrastructure";
          if (region.upgrades[cat] >= (step.targetValue ?? 1)) {
            return { ...step, status: "completed" };
          }
          return step;
        }
      }
    });

    const allResolved = steps.every((s) => s.status !== "pending");
    const anyCompleted = steps.some((s) => s.status === "completed");
    return {
      ...project,
      steps,
      status: allResolved && anyCompleted ? "completed" : project.status,
    };
  });
}

function finalizeRegionUpdate(
  save: LivingRealmSave,
  updatedRegion: CityRegionState
): LivingRealmSave {
  const evaluated = evaluateMissions(updatedRegion);
  const nextTier = computeCityTier(evaluated);
  const roads = getRegionRoads(evaluated);
  const nextGrid = applyTierAndUpgradesToGrid({ ...evaluated, tier: nextTier, roads });
  const roadAnalysis = analyzeRoadNetwork(nextGrid, roads);
  const roadNetwork = roadAnalysis.summary;
  const cleanedBusStops = (evaluated.busStopSegmentIds ?? []).filter((eid) => {
    const seg = roadAnalysis.segmentsById.get(eid);
    return Boolean(seg && ROAD_CATEGORY_SPECS[seg.category].supportsBus);
  });
  const nextPopulation = computePopulationFromGrid(
    nextGrid,
    evaluated.environment,
    evaluated.metrics,
    evaluated.population.total
  );
  const hiredStaff = Math.max(0, evaluated.hiredStaff ?? evaluated.workforce?.hiredStaff ?? 0);
  const purchasedBuses = Math.max(
    0,
    evaluated.purchasedBuses ?? evaluated.transit?.purchasedBuses ?? 0
  );
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPopulation.total, evaluated.upgrades, hiredStaff);
  const nextTransit = computeTransitFromState(
    nextGrid,
    evaluated.upgrades.transit,
    evaluated.environment.weather,
    evaluated.factions.commons.resistance,
    nextWorkforce.workerEfficiency,
    roadNetwork,
    purchasedBuses
  );
  const nextAviation = computeAviationFromGrid(
    nextGrid,
    nextWorkforce.workerEfficiency,
    roadAnalysis,
    evaluated.environment.weather
  );

  const preFinalized: CityRegionState = {
    ...evaluated,
    tier: nextTier,
    hiredStaff,
    purchasedBuses,
    busStopSegmentIds: cleanedBusStops,
    grid: nextGrid,
    roads,
    roadNetwork,
    population: nextPopulation,
    services: nextServices,
    workforce: nextWorkforce,
    transit: nextTransit,
    aviation: nextAviation,
  };
  const finalizedRegion: CityRegionState = {
    ...preFinalized,
    townProjects: reconcileTownProjects(preFinalized),
    economy: computeRegionEconomy(preFinalized),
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

export interface TransactionResult {
  save: LivingRealmSave;
  ok: boolean;
  reason: string;
  cost: number;
}

export function attemptConstructFacility(
  save: LivingRealmSave,
  row: number,
  col: number,
  facility: Exclude<FacilityType, "none">
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  const block = reg.grid[blockIdx];
  const demoMode = Boolean(save.judgeDemoMode);
  const validation = validateFacilityConstruction(reg, block, facility, demoMode);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Construction requirements not met",
      cost: validation.cost,
    };
  }

  const spec = FACILITY_CATALOG[facility];
  const cost = demoMode ? 0 : validation.cost;

  const nextMetrics = applyMetricDeltas(reg.metrics, {
    ...spec.metricBonus,
    cash: -cost,
  });
  const nextEnv = applyEnvDeltas(reg.environment, spec.envDelta);
  const actualMetricBonus = computeActualMetricDiff(reg.metrics, nextMetrics);
  const actualEnvDelta = computeActualEnvDiff(reg.environment, nextEnv);

  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx
      ? {
          ...b,
          facility,
          facilityLevel: 1 as BuildingLevel,
          appliedMetricBonus: actualMetricBonus,
          appliedEnvDelta: actualEnvDelta,
        }
      : b
  );
  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades, reg.hiredStaff ?? 0);

  const entry: ChronicleEntry = {
    id: `chr_bld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Development at Parcel (${row + 1},${col + 1})`,
    chosenStance: `Built ${spec.label} (L1)`,
    advisorPushback: spec.purpose,
    consequenceSummary: demoMode
      ? `Built ${spec.label} in ${block.quarter.replace("_", " ")} under Demo Mode.`
      : `Spent $${cost} constructing ${spec.label} in ${block.quarter.replace("_", " ")} (Upkeep $${spec.dailyUpkeep}/day).`,
    pillarDelta: { ...actualMetricBonus, cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    environment: nextEnv,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "build",
      summary: `Built ${spec.label} at (${row + 1},${col + 1})`,
      detail: `Added L1 ${spec.label} in ${block.quarter.replace("_", " ")} (${demoMode ? "Demo Mode" : `-$${cost}`}).`,
      targetPlot: { row, col },
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason: demoMode
      ? `Built ${spec.label} at (${row + 1},${col + 1}) (Demo Free)`
      : `Built ${spec.label} at (${row + 1},${col + 1}) for $${cost}`,
    cost,
  };
}

export function constructFacilityOnBlock(
  save: LivingRealmSave,
  row: number,
  col: number,
  facility: Exclude<FacilityType, "none">
): LivingRealmSave {
  return attemptConstructFacility(save, row, col, facility).save;
}

export function attemptConstructAirport(
  save: LivingRealmSave,
  anchorRow: number,
  anchorCol: number,
  level: 1 | 2 = 1,
  rotationQuarter: 0 | 1 | 2 | 3 = 0
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const validation = validateMultiParcelAirportPlacement(
    reg,
    anchorRow,
    anchorCol,
    level,
    rotationQuarter,
    demoMode
  );
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Cannot place airport at selected location",
      cost: validation.cost,
    };
  }

  const label = level === 2 ? "International Airport" : "Regional Airport";
  const cost = demoMode ? 0 : validation.cost;
  const metricBonus: Partial<CoreMetrics> =
    level === 2
      ? { momentum: 16, reputation: 18 }
      : { ...FACILITY_CATALOG.airport.metricBonus };
  const envDelta: Partial<Omit<EnvironmentState, "weather">> =
    level === 2 ? { pollution: 10 } : { ...FACILITY_CATALOG.airport.envDelta };

  const nextMetrics = applyMetricDeltas(reg.metrics, {
    ...metricBonus,
    cash: -cost,
  });
  const nextEnv = applyEnvDeltas(reg.environment, envDelta);
  const actualMetricBonus = computeActualMetricDiff(reg.metrics, nextMetrics);
  const actualEnvDelta = computeActualEnvDiff(reg.environment, nextEnv);

  const parcelKeys = new Set(validation.parcels.map((c) => `${c.row},${c.col}`));
  const nextGrid = reg.grid.map((b) => {
    if (!parcelKeys.has(`${b.row},${b.col}`)) return b;
    const isAnchor = b.row === anchorRow && b.col === anchorCol;
    return {
      ...b,
      facility: "airport" as const,
      facilityLevel: level as BuildingLevel,
      airportFootprint: validation.footprint,
      appliedMetricBonus: isAnchor ? actualMetricBonus : undefined,
      appliedEnvDelta: isAnchor ? actualEnvDelta : undefined,
    };
  });

  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades, reg.hiredStaff ?? 0);
  const fp = validation.footprint;

  const entry: ChronicleEntry = {
    id: `chr_air_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `${label} Commissioning`,
    chosenStance: `Built ${label} (${fp.spanRows}×${fp.spanCols})`,
    advisorPushback:
      level === 2
        ? "Opened long-runway terminal, cargo complex, jet bridges, and helicopter bays."
        : "Opened regional passenger terminal, paved runway, ATC tower, and hangar.",
    consequenceSummary: `Constructed ${label} across ${validation.parcels.length} parcels from (${anchorRow + 1},${anchorCol + 1}) for $${cost}.`,
    pillarDelta: { ...actualMetricBonus, cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    environment: nextEnv,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "build",
      summary: `Constructed ${label} at (${anchorRow + 1},${anchorCol + 1})`,
      detail: `${fp.spanRows}×${fp.spanCols} aviation complex (${demoMode ? "Demo Free" : `-$${cost}`}).`,
      targetPlot: { row: anchorRow, col: anchorCol },
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Built ${label} (${fp.spanRows}×${fp.spanCols}) for $${cost}`,
    cost,
  };
}

export function attemptUpgradeFacility(
  save: LivingRealmSave,
  row: number,
  col: number
): TransactionResult & { newLevel?: BuildingLevel } {
  const reg = save.regions[save.activeRegionId];
  const clickedBlock = reg.grid.find((b) => b.row === row && b.col === col);
  if (!clickedBlock) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }

  const targetRow =
    clickedBlock.facility === "airport" && clickedBlock.airportFootprint
      ? clickedBlock.airportFootprint.anchorRow
      : row;
  const targetCol =
    clickedBlock.facility === "airport" && clickedBlock.airportFootprint
      ? clickedBlock.airportFootprint.anchorCol
      : col;

  const blockIdx = reg.grid.findIndex((b) => b.row === targetRow && b.col === targetCol);
  if (blockIdx === -1) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  const block = reg.grid[blockIdx];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = validateFacilityUpgrade(reg, block, demoMode);
  if (!check.permitted || !check.nextLevel || block.facility === "none") {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Upgrade requirements not met",
      cost: check.cost,
    };
  }

  const spec = FACILITY_CATALOG[block.facility];
  const cost = demoMode ? 0 : check.cost;
  const nextLevel = check.nextLevel;

  const upgradeMetricBonus: Partial<CoreMetrics> =
    block.facility === "airport"
      ? { reputation: 10, momentum: 8 }
      : {
          reputation: 2,
          stability: block.facility === "school" || block.facility === "housing" || block.facility === "water_plant" ? 2 : 0,
          momentum: block.facility === "market" || block.facility === "workshop" || block.facility === "transit_hub" ? 2 : 0,
          trust: block.facility === "clinic" || block.facility === "park" ? 2 : 0,
        };
  const upgradeEnvDelta: Partial<Omit<EnvironmentState, "weather">> =
    block.facility === "workshop"
      ? { pollution: 2 }
      : block.facility === "airport"
        ? { pollution: 4 }
        : block.facility === "park" || block.facility === "recycling"
          ? { pollution: -2, greenery: block.facility === "park" ? 3 : 0, cleanliness: 2 }
          : block.facility === "clinic"
            ? { publicHealth: 3 }
            : block.facility === "water_plant"
              ? { waterSecurity: 4 }
              : block.facility === "solar_array"
                ? { energySecurity: 4, pollution: -1 }
                : {};

  const nextMetrics = applyMetricDeltas(reg.metrics, {
    ...upgradeMetricBonus,
    cash: -cost,
  });
  const nextEnv = applyEnvDeltas(reg.environment, upgradeEnvDelta);
  const actualMetricDiff = computeActualMetricDiff(reg.metrics, nextMetrics);
  const actualEnvDiff = computeActualEnvDiff(reg.environment, nextEnv);

  let nextGrid: CityBlock[];
  let upgradedLabel = spec.label;

  if (block.facility === "airport") {
    const expansion = findAirportUpgradeFootprint(reg, block);
    if (!expansion.footprint) {
      return {
        save,
        ok: false,
        reason: expansion.reason ?? "Adjacent 1×2 clear expansion space required",
        cost,
      };
    }
    const nextFp = expansion.footprint;
    const fpKeys = new Set(
      getAirportFootprintParcels(nextFp).map((c) => `${c.row},${c.col}`)
    );
    const prevBonus = block.appliedMetricBonus;
    const prevEnv = block.appliedEnvDelta;

    nextGrid = reg.grid.map((b) => {
      if (!fpKeys.has(`${b.row},${b.col}`)) return b;
      const isNewAnchor = b.row === nextFp.anchorRow && b.col === nextFp.anchorCol;
      return {
        ...b,
        facility: "airport" as const,
        facilityLevel: nextLevel,
        airportFootprint: nextFp,
        appliedMetricBonus: isNewAnchor
          ? mergePartialDiffs(prevBonus, actualMetricDiff)
          : undefined,
        appliedEnvDelta: isNewAnchor
          ? mergePartialDiffs(prevEnv, actualEnvDiff)
          : undefined,
      };
    });
    upgradedLabel = "International Airport";
  } else {
    nextGrid = reg.grid.map((b, i) =>
      i === blockIdx
        ? {
            ...b,
            facilityLevel: nextLevel,
            appliedMetricBonus: mergePartialDiffs(b.appliedMetricBonus, actualMetricDiff),
            appliedEnvDelta: mergePartialDiffs(b.appliedEnvDelta, actualEnvDiff),
          }
        : b
    );
  }

  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades, reg.hiredStaff ?? 0);

  const entry: ChronicleEntry = {
    id: `chr_upg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Facility Expansion at Parcel (${targetRow + 1},${targetCol + 1})`,
    chosenStance:
      block.facility === "airport"
        ? `Expanded to International Airport (3×2)`
        : `Upgraded ${spec.label} to Level ${nextLevel}`,
    advisorPushback: `Expanded ${upgradedLabel} using Infrastructure Level ${reg.upgrades.infrastructure}.`,
    consequenceSummary: `Invested $${cost} upgrading ${upgradedLabel} to Level ${nextLevel} (${check.requiredSkilledWorkers} skilled workers required).`,
    pillarDelta: { ...actualMetricDiff, cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    environment: nextEnv,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "upgrade",
      summary: `Upgraded ${upgradedLabel} to L${nextLevel} at (${targetRow + 1},${targetCol + 1})`,
      detail: `${check.requiredSkilledWorkers} skilled workers required (${demoMode ? "Demo Free" : `-$${cost}`}).`,
      targetPlot: { row: targetRow, col: targetCol },
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason:
      block.facility === "airport"
        ? `Expanded to International Airport ($${cost})`
        : `Upgraded ${spec.label} to Level ${nextLevel} ($${cost})`,
    cost,
    newLevel: nextLevel,
  };
}

export function attemptUpgradeDistrict(
  save: LivingRealmSave,
  category: UpgradeCategory
): TransactionResult & { newLevel?: number } {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = getDistrictUpgradeValidation(reg, category, demoMode);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? `Cannot upgrade ${category}`,
      cost: check.cost,
    };
  }
  const currentLevel = check.level;
  const cost = demoMode ? 0 : check.cost;

  const nextLevel = currentLevel + 1;
  const nextUpgrades = {
    ...reg.upgrades,
    [category]: nextLevel,
  };
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -cost,
    momentum: 4,
    stability: 4,
    reputation: 3,
  });

  const entry: ChronicleEntry = {
    id: `chr_dupg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Municipal ${category} modernization`,
    chosenStance: `Upgraded ${category} to Level ${nextLevel}`,
    advisorPushback:
      category === "infrastructure"
        ? "Expanded water/power mains and unlocked higher building density."
        : category === "transit"
          ? "Expanded transit fleet and corridors across the quarters."
          : "Expanded vocational training, increasing skilled worker share.",
    consequenceSummary: `Spent $${cost} raising ${category} to Level ${nextLevel}.`,
    pillarDelta: { cash: -cost, momentum: 4, stability: 4, reputation: 3 },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    upgrades: nextUpgrades,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "upgrade",
      summary: `District ${category} upgraded to Level ${nextLevel}`,
      detail: `Municipal system upgrade (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Upgraded ${category} to Level ${nextLevel}`,
    cost,
    newLevel: nextLevel,
  };
}

export function attemptDemolishFacility(
  save: LivingRealmSave,
  row: number,
  col: number
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const clickedBlock = reg.grid.find((b) => b.row === row && b.col === col);
  if (!clickedBlock) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  if (!clickedBlock.unlocked || clickedBlock.quarter === "civic_square" || clickedBlock.facility === "none") {
    return { save, ok: false, reason: "Parcel has no demolishable facility", cost: 0 };
  }

  const anchorRow =
    clickedBlock.facility === "airport" && clickedBlock.airportFootprint
      ? clickedBlock.airportFootprint.anchorRow
      : row;
  const anchorCol =
    clickedBlock.facility === "airport" && clickedBlock.airportFootprint
      ? clickedBlock.airportFootprint.anchorCol
      : col;
  const blockIdx = reg.grid.findIndex((b) => b.row === anchorRow && b.col === anchorCol);
  const block = blockIdx >= 0 ? reg.grid[blockIdx] : clickedBlock;
  if (block.facility === "none") {
    return { save, ok: false, reason: "Parcel has no demolishable facility", cost: 0 };
  }

  const prevSpec = FACILITY_CATALOG[block.facility];
  const level = block.facilityLevel ?? 1;
  const totalInvested =
    block.facility === "airport"
      ? level >= 2
        ? 920
        : prevSpec.cost
      : prevSpec.cost +
        (level >= 2 ? Math.round(prevSpec.cost * 0.75) : 0) +
        (level >= 3 ? Math.round(prevSpec.cost * 1.15) : 0);
  const salvage = Math.round(totalInvested * 0.35);

  const reversedMetrics = negatePartialNumeric(block.appliedMetricBonus);
  const reversedEnv = negatePartialNumeric(block.appliedEnvDelta);

  const clearKeys = new Set<string>(
    block.facility === "airport" && block.airportFootprint
      ? getAirportFootprintParcels(block.airportFootprint).map((c) => `${c.row},${c.col}`)
      : [`${anchorRow},${anchorCol}`]
  );

  const nextGrid = reg.grid.map((b) =>
    clearKeys.has(`${b.row},${b.col}`)
      ? {
          ...b,
          facility: "none" as const,
          facilityLevel: undefined,
          airportFootprint: undefined,
          appliedMetricBonus: undefined,
          appliedEnvDelta: undefined,
        }
      : b
  );
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    ...reversedMetrics,
    cash: salvage,
  });
  const nextEnv = applyEnvDeltas(reg.environment, reversedEnv);
  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades, reg.hiredStaff ?? 0);

  const label =
    block.facility === "airport"
      ? level >= 2
        ? "International Airport"
        : "Regional Airport"
      : prevSpec.label;

  const entry: ChronicleEntry = {
    id: `chr_dem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Parcel Redevelopment at (${anchorRow + 1},${anchorCol + 1})`,
    chosenStance: `Cleared ${label} (L${level})`,
    advisorPushback:
      block.facility === "airport"
        ? "Cleared entire airport footprint, retired active aircraft slots, and restored parcels."
        : "Parcel cleared, structural bonuses reversed, and land returned to buildable inventory.",
    consequenceSummary: `Decommissioned ${label}, recovering $${salvage} salvage.`,
    pillarDelta: { ...reversedMetrics, cash: salvage },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    environment: nextEnv,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Cleared ${label} (+$${salvage} salvage)`,
    cost: 0,
  };
}

export function demolishFacilityOnBlock(
  save: LivingRealmSave,
  row: number,
  col: number
): LivingRealmSave {
  return attemptDemolishFacility(save, row, col).save;
}

export interface FacilityMoveValidation {
  permitted: boolean;
  reason: string | null;
  cost: number;
  facility: FacilityType;
  level: BuildingLevel;
}

export function validateFacilityMove(
  region: CityRegionState,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number,
  demoMode = false
): FacilityMoveValidation {
  const fromBlock = region.grid.find((b) => b.row === fromRow && b.col === fromCol);
  if (!fromBlock || fromBlock.facility === "none" || fromBlock.quarter === "civic_square" || !fromBlock.unlocked) {
    return {
      permitted: false,
      reason: "Select an existing unlocked building to move",
      cost: 0,
      facility: "none",
      level: 1,
    };
  }
  if (fromBlock.facility === "airport") {
    return {
      permitted: false,
      reason: "Multi-parcel airports cannot be relocated once paved (demolish & rebuild elsewhere)",
      cost: 0,
      facility: fromBlock.facility,
      level: fromBlock.facilityLevel ?? 1,
    };
  }

  const spec = FACILITY_CATALOG[fromBlock.facility];
  const rawCost = Math.max(15, Math.round(spec.cost * 0.25));
  const cost = demoMode ? 0 : rawCost;
  const level = fromBlock.facilityLevel ?? 1;

  if (fromRow === toRow && fromCol === toCol) {
    return {
      permitted: false,
      reason: "Choose a different vacant parcel to relocate to",
      cost,
      facility: fromBlock.facility,
      level,
    };
  }

  const toBlock = region.grid.find((b) => b.row === toRow && b.col === toCol);
  if (!toBlock) {
    return {
      permitted: false,
      reason: "Destination parcel is out of bounds",
      cost,
      facility: fromBlock.facility,
      level,
    };
  }
  if (!toBlock.unlocked) {
    return {
      permitted: false,
      reason: `Destination parcel (${toRow + 1},${toCol + 1}) is locked until City Tier ${getBlockUnlockTier(toRow, toCol)}`,
      cost,
      facility: fromBlock.facility,
      level,
    };
  }
  if (toBlock.quarter === "civic_square") {
    return {
      permitted: false,
      reason: "Cannot relocate into Central Town Square",
      cost,
      facility: fromBlock.facility,
      level,
    };
  }
  if (toBlock.facility !== "none") {
    return {
      permitted: false,
      reason: `Destination occupied by ${FACILITY_CATALOG[toBlock.facility].label}`,
      cost,
      facility: fromBlock.facility,
      level,
    };
  }
  const roadAccess = getParcelRoadAccess(region, toRow, toCol);
  if (!roadAccess.isConnectedToNetwork) {
    return {
      permitted: false,
      reason: "Destination parcel needs an adjacent road connected to Town Square",
      cost,
      facility: fromBlock.facility,
      level,
    };
  }
  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      reason: `Need $${rawCost} relocation fee (short $${rawCost - region.metrics.cash})`,
      cost: rawCost,
      facility: fromBlock.facility,
      level,
    };
  }

  return {
    permitted: true,
    reason: null,
    cost,
    facility: fromBlock.facility,
    level,
  };
}

export function attemptMoveFacility(
  save: LivingRealmSave,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = validateFacilityMove(reg, fromRow, fromCol, toRow, toCol, demoMode);
  if (!check.permitted || check.facility === "none") {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot relocate building",
      cost: check.cost,
    };
  }

  const fromBlock = reg.grid.find((b) => b.row === fromRow && b.col === fromCol)!;
  const spec = FACILITY_CATALOG[check.facility];
  const cost = demoMode ? 0 : check.cost;

  const nextGrid = reg.grid.map((b) => {
    if (b.row === fromRow && b.col === fromCol) {
      return {
        ...b,
        facility: "none" as const,
        facilityLevel: undefined,
        airportFootprint: undefined,
        appliedMetricBonus: undefined,
        appliedEnvDelta: undefined,
      };
    }
    if (b.row === toRow && b.col === toCol) {
      return {
        ...b,
        facility: fromBlock.facility,
        facilityLevel: fromBlock.facilityLevel ?? 1,
        appliedMetricBonus: fromBlock.appliedMetricBonus,
        appliedEnvDelta: fromBlock.appliedEnvDelta,
      };
    }
    return b;
  });

  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: -cost });
  const entry: ChronicleEntry = {
    id: `chr_move_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Relocated ${spec.label}`,
    chosenStance: `Moved ${spec.label} (L${check.level}) (${fromRow + 1},${fromCol + 1}) -> (${toRow + 1},${toCol + 1})`,
    advisorPushback: "Relocated facility smoothly with existing level, staffing, and civic bonuses preserved.",
    consequenceSummary: `Moved ${spec.label} to (${toRow + 1},${toCol + 1}) (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    pillarDelta: { cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "move",
      summary: `Moved ${spec.label} L${check.level} to (${toRow + 1},${toCol + 1})`,
      detail: `Relocated from (${fromRow + 1},${fromCol + 1}) (${demoMode ? "Demo Free" : `-$${cost}`}).`,
      targetPlot: { row: toRow, col: toCol },
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Moved ${spec.label} (L${check.level}) to (${toRow + 1},${toCol + 1})${cost > 0 ? ` (-$${cost})` : ""}`,
    cost,
  };
}

export function attemptToggleBusStop(
  save: LivingRealmSave,
  segmentId: string
): TransactionResult & { action?: "add" | "remove" } {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = validateToggleBusStop(reg, segmentId, demoMode);
  if (!check.permitted || check.action === "blocked") {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot modify bus stop on this road segment",
      cost: check.cost,
    };
  }

  const currentStops = new Set(reg.busStopSegmentIds ?? []);
  const cost = check.action === "add" ? (demoMode ? 0 : check.cost) : 0;
  if (check.action === "add") {
    currentStops.add(segmentId);
  } else {
    currentStops.delete(segmentId);
  }
  const nextStops = Array.from(currentStops);
  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: -cost });

  const entry: ChronicleEntry = {
    id: `chr_stop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Bus Route Stop Management",
    chosenStance:
      check.action === "add"
        ? `Placed Bus Stop on ${segmentId}`
        : `Removed Bus Stop on ${segmentId}`,
    advisorPushback:
      check.action === "add"
        ? "Buses will now serve and dwell at this designated transit stop."
        : "Removed roadside bus stop sign from this corridor.",
    consequenceSummary:
      check.action === "add"
        ? `Registered municipal bus stop on ${segmentId} (${demoMode ? "Demo Free" : `-$${cost}`}).`
        : `Removed bus stop on ${segmentId}.`,
    pillarDelta: { cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    busStopSegmentIds: nextStops,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "transit",
      summary: check.action === "add" ? `Placed Bus Stop (${segmentId})` : `Removed Bus Stop (${segmentId})`,
      detail: check.action === "add" ? `Active passenger pickup stop (${demoMode ? "Demo Free" : `-$${cost}`}).` : "Removed roadside stop.",
    }),
  });

  return {
    save: nextSave,
    ok: true,
    action: check.action,
    reason:
      check.action === "add"
        ? `Placed Bus Stop on ${segmentId}${cost > 0 ? ` (-$${cost})` : ""}`
        : `Removed Bus Stop from ${segmentId}`,
    cost,
  };
}

export function attemptCompleteContract(
  save: LivingRealmSave,
  contractId: string
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const contract = reg.contracts.find((c) => c.id === contractId);
  if (!contract) {
    return { save, ok: false, reason: "Contract not found", cost: 0 };
  }
  if (contract.completed) {
    return { save, ok: false, reason: "Contract already completed", cost: 0 };
  }

  const nextContracts = reg.contracts.map((c) =>
    c.id === contractId ? { ...c, completed: true } : c
  );
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: contract.cashReward,
    reputation: contract.reputationReward,
    trust: 1,
  });

  const entry: ChronicleEntry = {
    id: `chr_ctr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Civic Inspection · Parcel (${contract.row + 1},${contract.col + 1})`,
    chosenStance: `Completed: ${contract.title}`,
    advisorPushback: contract.description,
    consequenceSummary: `Awarded +$${contract.cashReward} and +${contract.reputationReward} Reputation.`,
    pillarDelta: {
      cash: contract.cashReward,
      reputation: contract.reputationReward,
      trust: 1,
    },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    contracts: nextContracts,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Completed "${contract.title}" (+$${contract.cashReward}, +${contract.reputationReward} Rep)`,
    cost: 0,
  };
}

export interface RoadPathValidation {
  permitted: boolean;
  reason: string | null;
  cost: number;
  segments: RoadSegmentRecord[];
  newCount: number;
  upgradeCount: number;
}

export function validateRoadPathConstruction(
  region: CityRegionState,
  startNode: RoadNodeCoord,
  endNode: RoadNodeCoord,
  category: RoadCategory,
  demoMode = false
): RoadPathValidation {
  const existingRoads = getRegionRoads(region);
  const built = buildRoadPathSegments(startNode, endNode, category, existingRoads);
  if (built.blockedReason) {
    return {
      permitted: false,
      reason: built.blockedReason,
      cost: 0,
      segments: built.segments,
      newCount: 0,
      upgradeCount: 0,
    };
  }
  if (built.segments.length === 0) {
    return {
      permitted: false,
      reason: "Select two distinct grid intersections to construct a road",
      cost: 0,
      segments: [],
      newCount: 0,
      upgradeCount: 0,
    };
  }

  const airportInteriorEdges = collectOccupiedAirportInteriorEdges(region.grid);
  if (built.segments.some((seg) => airportInteriorEdges.has(seg.id))) {
    return {
      permitted: false,
      reason: "Cannot build road across active Airport runway or apron",
      cost: 0,
      segments: built.segments,
      newCount: 0,
      upgradeCount: 0,
    };
  }

  const existingMap = new Map<string, RoadSegmentRecord>();
  for (const r of existingRoads) existingMap.set(r.id, r);

  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const spec = ROAD_CATEGORY_SPECS[category];
  let totalCost = 0;
  let newCount = 0;
  let upgradeCount = 0;
  const effectiveSegments: RoadSegmentRecord[] = [];

  for (const seg of built.segments) {
    const existing = existingMap.get(seg.id);
    if (!existing) {
      newCount++;
      totalCost += Math.round(spec.cost * strikeMultiplier);
      effectiveSegments.push(seg);
    } else if (ROAD_CATEGORY_RANK[category] > ROAD_CATEGORY_RANK[existing.category]) {
      upgradeCount++;
      const existingSpec = ROAD_CATEGORY_SPECS[existing.category];
      const deltaCost = Math.max(5, spec.cost - existingSpec.cost);
      totalCost += Math.round(deltaCost * strikeMultiplier);
      effectiveSegments.push(seg);
    } else {
      // Never downgrade an existing higher-or-equal tier road segment!
      effectiveSegments.push(existing);
    }
  }

  if (newCount === 0 && upgradeCount === 0) {
    return {
      permitted: false,
      reason: `Selected path already meets or exceeds ${spec.label}`,
      cost: 0,
      segments: effectiveSegments,
      newCount: 0,
      upgradeCount: 0,
    };
  }

  if (!demoMode && region.metrics.cash < totalCost) {
    return {
      permitted: false,
      reason: `Need $${totalCost} to pave ${spec.label} (short $${totalCost - region.metrics.cash})`,
      cost: totalCost,
      segments: effectiveSegments,
      newCount,
      upgradeCount,
    };
  }

  return {
    permitted: true,
    reason: null,
    cost: demoMode ? 0 : totalCost,
    segments: effectiveSegments,
    newCount,
    upgradeCount,
  };
}

export function attemptBuildRoadPath(
  save: LivingRealmSave,
  startNode: RoadNodeCoord,
  endNode: RoadNodeCoord,
  category: RoadCategory
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const validation = validateRoadPathConstruction(reg, startNode, endNode, category, demoMode);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Cannot build road along selected path",
      cost: validation.cost,
    };
  }

  const nextMap = new Map<string, RoadSegmentRecord>();
  for (const r of getRegionRoads(reg)) nextMap.set(r.id, r);
  for (const seg of validation.segments) {
    const prev = nextMap.get(seg.id);
    if (!prev || ROAD_CATEGORY_RANK[seg.category] > ROAD_CATEGORY_RANK[prev.category]) {
      nextMap.set(seg.id, seg);
    }
  }
  const nextRoads = Array.from(nextMap.values());
  const cost = demoMode ? 0 : validation.cost;
  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: -cost });

  const spec = ROAD_CATEGORY_SPECS[category];
  const countText =
    validation.newCount > 0 && validation.upgradeCount > 0
      ? `${validation.newCount} new + ${validation.upgradeCount} upgraded`
      : validation.newCount > 0
        ? `${validation.newCount} segment${validation.newCount === 1 ? "" : "s"}`
        : `${validation.upgradeCount} upgraded`;

  const entry: ChronicleEntry = {
    id: `chr_road_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Municipal Roadworks",
    chosenStance: `Paved ${spec.label} (${countText})`,
    advisorPushback: spec.description,
    consequenceSummary: `Paved ${spec.label} corridor (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    pillarDelta: { cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    roads: nextRoads,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "road",
      summary: `Paved ${spec.label} (${countText})`,
      detail: `Road corridor work (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    }),
  });

  const updatedReg = nextSave.regions[nextSave.activeRegionId];
  const disconn = updatedReg.roadNetwork?.disconnectedSegments ?? 0;
  const suffix =
    disconn > 0 ? ` (${disconn} isolated segment${disconn === 1 ? "" : "s"} not linked to Town Square)` : "";

  return {
    save: nextSave,
    ok: true,
    reason: `Built ${spec.label} · ${countText}${cost > 0 ? ` (-$${cost})` : ""}${suffix}`,
    cost,
  };
}

export interface RoadRemovalValidation {
  permitted: boolean;
  reason: string | null;
  refund: number;
  segmentIds: string[];
}

export function validateRoadRemoval(
  region: CityRegionState,
  startNode: RoadNodeCoord,
  endNode: RoadNodeCoord
): RoadRemovalValidation {
  const path = buildRoadPathSegments(startNode, endNode, "local");
  const existingMap = new Map<string, RoadSegmentRecord>();
  for (const r of getRegionRoads(region)) existingMap.set(r.id, r);

  const matched: RoadSegmentRecord[] = [];
  for (const seg of path.segments) {
    const found = existingMap.get(seg.id);
    if (found) matched.push(found);
  }

  if (matched.length === 0) {
    return {
      permitted: false,
      reason: "No existing road segments along selected path",
      refund: 0,
      segmentIds: [],
    };
  }

  const refund = matched.reduce(
    (sum, seg) => sum + Math.round(ROAD_CATEGORY_SPECS[seg.category].cost * 0.4),
    0
  );

  return {
    permitted: true,
    reason: null,
    refund,
    segmentIds: matched.map((s) => s.id),
  };
}

export function attemptRemoveRoadPath(
  save: LivingRealmSave,
  startNode: RoadNodeCoord,
  endNode: RoadNodeCoord
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const validation = validateRoadRemoval(reg, startNode, endNode);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "No road segments selected for removal",
      cost: 0,
    };
  }

  const removeSet = new Set(validation.segmentIds);
  const nextRoads = getRegionRoads(reg).filter((r) => !removeSet.has(r.id));
  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: validation.refund });

  const entry: ChronicleEntry = {
    id: `chr_rmroad_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Road Demolition",
    chosenStance: `Removed ${validation.segmentIds.length} road segment${validation.segmentIds.length === 1 ? "" : "s"}`,
    advisorPushback: "Disconnected parcels cannot operate or host new buildings until reconnected.",
    consequenceSummary: `Cleared road corridor and recovered $${validation.refund} in materials.`,
    pillarDelta: { cash: validation.refund },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    roads: nextRoads,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Removed ${validation.segmentIds.length} road segment${validation.segmentIds.length === 1 ? "" : "s"} (+$${validation.refund} salvage)`,
    cost: 0,
  };
}

export function attemptRemoveRoadEdge(
  save: LivingRealmSave,
  edgeId: string
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const existing = getRegionRoads(reg).find((r) => r.id === edgeId);
  if (!existing) {
    return { save, ok: false, reason: "Road segment not found", cost: 0 };
  }
  const [a, b] =
    existing.orientation === "h"
      ? [
          { rLine: existing.line, cLine: existing.pos },
          { rLine: existing.line, cLine: existing.pos + 1 },
        ]
      : [
          { rLine: existing.pos, cLine: existing.line },
          { rLine: existing.pos + 1, cLine: existing.line },
        ];
  return attemptRemoveRoadPath(save, a, b);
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

export function getHireStaffCost(region: CityRegionState): number {
  const hired = Math.max(0, region.hiredStaff ?? 0);
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.25 : 1.0;
  return Math.round((75 + hired * 18) * strikeMultiplier);
}

export function validateHireStaff(region: CityRegionState, demoMode = false): {
  permitted: boolean;
  cost: number;
  hiredStaff: number;
  reason: string | null;
} {
  const hiredStaff = Math.max(0, region.hiredStaff ?? 0);
  const rawCost = getHireStaffCost(region);
  const cost = demoMode ? 0 : rawCost;
  if (hiredStaff >= MAX_HIRED_STAFF) {
    return {
      permitted: false,
      cost: 0,
      hiredStaff,
      reason: `Max municipal staff (${MAX_HIRED_STAFF}) hired`,
    };
  }
  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      cost: rawCost,
      hiredStaff,
      reason: `Need $${rawCost} to hire staff (short $${rawCost - region.metrics.cash})`,
    };
  }
  return { permitted: true, cost, hiredStaff, reason: null };
}

export function attemptHireStaff(save: LivingRealmSave): TransactionResult & { hiredStaff?: number } {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = validateHireStaff(reg, demoMode);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot hire staff",
      cost: check.cost,
    };
  }
  const cost = demoMode ? 0 : check.cost;
  const nextHired = check.hiredStaff + 1;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -cost,
    stability: 1,
  });
  const entry: ChronicleEntry = {
    id: `chr_staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Municipal Staffing Expansion",
    chosenStance: `Hired Municipal Staff Unit #${nextHired}`,
    advisorPushback: "Added +3 skilled specialists and +4 total workforce capacity.",
    consequenceSummary: `Hired municipal staff (+3 skilled, $5/day payroll, ${demoMode ? "Demo Free" : `-$${cost}`}).`,
    pillarDelta: { cash: -cost, stability: 1 },
    factionDelta: {},
  };
  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    hiredStaff: nextHired,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "staff",
      summary: `Hired Staff Unit #${nextHired}`,
      detail: `+3 skilled specialists, +4 workers (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    }),
  });
  return {
    save: nextSave,
    ok: true,
    reason: `Hired Staff #${nextHired}${cost > 0 ? ` (-$${cost})` : ""}`,
    cost,
    hiredStaff: nextHired,
  };
}

export function getBuyBusCost(region: CityRegionState): number {
  const buses = Math.max(0, region.purchasedBuses ?? 0);
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.25 : 1.0;
  return Math.round((130 + buses * 35) * strikeMultiplier);
}

export function validateBuyBus(region: CityRegionState, demoMode = false): {
  permitted: boolean;
  cost: number;
  purchasedBuses: number;
  reason: string | null;
} {
  const purchasedBuses = Math.max(0, region.purchasedBuses ?? 0);
  const rawCost = getBuyBusCost(region);
  const cost = demoMode ? 0 : rawCost;
  if (purchasedBuses >= MAX_PURCHASED_BUSES) {
    return {
      permitted: false,
      cost: 0,
      purchasedBuses,
      reason: `Max municipal buses (${MAX_PURCHASED_BUSES}) active`,
    };
  }
  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      cost: rawCost,
      purchasedBuses,
      reason: `Need $${rawCost} to add a bus (short $${rawCost - region.metrics.cash})`,
    };
  }
  return { permitted: true, cost, purchasedBuses, reason: null };
}

export function attemptBuyBus(save: LivingRealmSave): TransactionResult & { purchasedBuses?: number } {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = validateBuyBus(reg, demoMode);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot add bus",
      cost: check.cost,
    };
  }
  const cost = demoMode ? 0 : check.cost;
  const nextBuses = check.purchasedBuses + 1;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -cost,
    momentum: 2,
    reputation: 1,
  });
  const entry: ChronicleEntry = {
    id: `chr_bus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Public Bus Fleet Expansion",
    chosenStance: `Commissioned Municipal Bus #${nextBuses}`,
    advisorPushback: "Dispatched an additional transit bus across connected routes (+24 capacity).",
    consequenceSummary: `Commissioned Municipal Bus #${nextBuses} (+$24/day fare base, -$7/day upkeep, ${demoMode ? "Demo Free" : `-$${cost}`}).`,
    pillarDelta: { cash: -cost, momentum: 2, reputation: 1 },
    factionDelta: {},
  };
  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    purchasedBuses: nextBuses,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "transit",
      summary: `Added Municipal Bus #${nextBuses}`,
      detail: `+24 transit capacity (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    }),
  });
  return {
    save: nextSave,
    ok: true,
    reason: `Added Bus #${nextBuses}${cost > 0 ? ` (-$${cost})` : ""}`,
    cost,
    purchasedBuses: nextBuses,
  };
}

export interface RoadBatchUpgradeValidation {
  permitted: boolean;
  fromCategory: RoadCategory | null;
  toCategory: RoadCategory | null;
  segmentCount: number;
  totalEligibleCount: number;
  cost: number;
  segmentIds: string[];
  reason: string | null;
}

export function getRoadBatchUpgradeValidation(
  region: CityRegionState,
  preferredFrom?: RoadCategory,
  maxSegments = 6,
  demoMode = false
): RoadBatchUpgradeValidation {
  const analysis = getRegionRoadAnalysis(region);
  const roads = getRegionRoads(region);
  const connectedIds = analysis.connectedSegmentIds;
  const candidatesByCat: Record<RoadCategory, RoadSegmentRecord[]> = {
    local: [],
    collector: [],
    boulevard: [],
    transit: [],
  };

  for (const seg of roads) {
    if (!connectedIds.has(seg.id)) continue;
    candidatesByCat[seg.category].push(seg);
  }

  let fromCat: RoadCategory | null = null;
  if (preferredFrom && preferredFrom !== "transit" && candidatesByCat[preferredFrom].length > 0) {
    fromCat = preferredFrom;
  } else {
    for (const cat of ROAD_CATEGORY_ORDER) {
      if (cat === "transit") continue;
      if (candidatesByCat[cat].length > 0) {
        fromCat = cat;
        break;
      }
    }
  }

  if (!fromCat) {
    return {
      permitted: false,
      fromCategory: null,
      toCategory: null,
      segmentCount: 0,
      totalEligibleCount: 0,
      cost: 0,
      segmentIds: [],
      reason: "All connected roads are already upgraded to Transit Corridors",
    };
  }

  const nextIdx = ROAD_CATEGORY_ORDER.indexOf(fromCat) + 1;
  const toCat = ROAD_CATEGORY_ORDER[nextIdx] ?? null;
  if (!toCat) {
    return {
      permitted: false,
      fromCategory: fromCat,
      toCategory: null,
      segmentCount: 0,
      totalEligibleCount: 0,
      cost: 0,
      segmentIds: [],
      reason: "Roads are already at maximum tier",
    };
  }

  // Prioritize segments closest to center Town Square (6, 6)
  const sorted = [...candidatesByCat[fromCat]].sort((a, b) => {
    const da = Math.abs(a.line - 6) + Math.abs(a.pos - 5.5);
    const db = Math.abs(b.line - 6) + Math.abs(b.pos - 5.5);
    return da - db || a.id.localeCompare(b.id);
  });

  const batch = sorted.slice(0, Math.max(1, maxSegments));
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const perSegmentDelta = Math.max(
    5,
    ROAD_CATEGORY_SPECS[toCat].cost - ROAD_CATEGORY_SPECS[fromCat].cost
  );
  const rawCost = batch.length * Math.round(perSegmentDelta * strikeMultiplier);
  const cost = demoMode ? 0 : rawCost;

  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      fromCategory: fromCat,
      toCategory: toCat,
      segmentCount: batch.length,
      totalEligibleCount: sorted.length,
      cost: rawCost,
      segmentIds: batch.map((s) => s.id),
      reason: `Need $${rawCost} to upgrade ${batch.length} ${ROAD_CATEGORY_SPECS[fromCat].label} segments (short $${rawCost - region.metrics.cash})`,
    };
  }

  return {
    permitted: true,
    fromCategory: fromCat,
    toCategory: toCat,
    segmentCount: batch.length,
    totalEligibleCount: sorted.length,
    cost,
    segmentIds: batch.map((s) => s.id),
    reason: null,
  };
}

export function attemptUpgradeRoadBatch(
  save: LivingRealmSave,
  preferredFrom?: RoadCategory,
  maxSegments = 6
): TransactionResult & { upgradedCount?: number; toCategory?: RoadCategory } {
  const reg = save.regions[save.activeRegionId];
  const demoMode = Boolean(save.judgeDemoMode);
  const check = getRoadBatchUpgradeValidation(reg, preferredFrom, maxSegments, demoMode);
  if (!check.permitted || !check.fromCategory || !check.toCategory) {
    return {
      save,
      ok: false,
      reason: check.reason ?? "No eligible roads to upgrade",
      cost: check.cost,
    };
  }

  const targetIds = new Set(check.segmentIds);
  const nextRoads = getRegionRoads(reg).map((seg) =>
    targetIds.has(seg.id) ? { ...seg, category: check.toCategory! } : seg
  );
  const cost = demoMode ? 0 : check.cost;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -cost,
    momentum: 1,
  });

  const fromLabel = ROAD_CATEGORY_SPECS[check.fromCategory].label;
  const toLabel = ROAD_CATEGORY_SPECS[check.toCategory].label;

  const entry: ChronicleEntry = {
    id: `chr_rupg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Corridor Road Modernization",
    chosenStance: `Upgraded ${check.segmentCount} ${fromLabel} -> ${toLabel}`,
    advisorPushback: ROAD_CATEGORY_SPECS[check.toCategory].description,
    consequenceSummary: `Upgraded ${check.segmentCount} road segments to ${toLabel} (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    pillarDelta: { cash: -cost, momentum: 1 },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    roads: nextRoads,
    metrics: nextMetrics,
    chronicle: [entry, ...reg.chronicle],
    townMemory: appendTownMemoryEntry(reg.townMemory, {
      day: reg.dayCount,
      kind: "road",
      summary: `Upgraded ${check.segmentCount} ${fromLabel} -> ${toLabel}`,
      detail: `Corridor capacity boost (${demoMode ? "Demo Free" : `-$${cost}`}).`,
    }),
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Upgraded ${check.segmentCount} ${fromLabel} segments to ${toLabel}${cost > 0 ? ` (-$${cost})` : ""}`,
    cost,
    upgradedCount: check.segmentCount,
    toCategory: check.toCategory,
  };
}

export function computeRegionEconomy(region: CityRegionState): EconomyRateSnapshot {
  const hiredStaff = Math.max(0, region.hiredStaff ?? region.workforce?.hiredStaff ?? 0);
  const purchasedBuses = Math.max(0, region.purchasedBuses ?? region.transit?.purchasedBuses ?? 0);
  const { services, workforce } = computeRegionServicesAndWorkforce(
    region.grid,
    region.population.total,
    region.upgrades,
    hiredStaff
  );
  const roadAnalysis = getRegionRoadAnalysis(region);
  const roadSummary = roadAnalysis.summary;
  const transit = computeTransitFromState(
    region.grid,
    region.upgrades.transit,
    region.environment.weather,
    region.factions.commons.resistance,
    workforce.workerEfficiency,
    roadSummary,
    purchasedBuses
  );

  const powerSurplus = services.powerSupply - services.powerDemand;
  const powerShortage = powerSurplus < 0;

  const eduProductivityMult = services.educationCoverage >= 75 ? 1.15 : 1.0;
  const hiredProductivityMult = 1 + Math.min(0.28, hiredStaff * 0.025);
  const staffRevenueMult =
    (0.65 + (workforce.workerEfficiency / 100) * 0.35) * hiredProductivityMult;
  const brownoutMult = powerShortage ? 0.72 : 1.0;

  let grossPerDay =
    45 +
    Math.round(
      region.population.employed * 1.6 * eduProductivityMult * staffRevenueMult * brownoutMult
    );

  const expansionRoadUpkeep =
    roadSummary.transitCorridorSegments * 2 +
    Math.max(0, Math.floor((roadSummary.totalSegments - 84) * 0.5));
  const staffWageUpkeepPerDay = hiredStaff * 5;
  const busUpkeepPerDay = purchasedBuses * 7;
  let upkeepPerDay =
    20 +
    region.upgrades.infrastructure * 8 +
    transit.dailyTransitUpkeep +
    expansionRoadUpkeep +
    staffWageUpkeepPerDay;

  for (const b of region.grid) {
    if (!isCountableFacilityBlock(b)) continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    const roadAccess = roadAnalysis.parcelAccess.get(`${b.row},${b.col}`);
    const roadAccessMult = roadAccess && !roadAccess.isConnectedToNetwork ? 0.35 : 1.0;
    grossPerDay += Math.round(
      stats.dailyRevenue * staffRevenueMult * brownoutMult * roadAccessMult
    );
    upkeepPerDay += stats.dailyUpkeep;
  }

  grossPerDay += region.upgrades.workers * 18 + transit.dailyTransitRevenue;
  if (region.factions.directorate.resistance === "maintenance_decay") {
    upkeepPerDay += 60;
  }

  const debtInterestPerDay =
    region.metrics.cash < 0
      ? Math.max(5, Math.round(Math.abs(region.metrics.cash) * 0.05))
      : 0;
  upkeepPerDay += debtInterestPerDay;

  const netPerDay = grossPerDay - upkeepPerDay;
  const busFareRevenuePerDay = Math.round(purchasedBuses * 24 * (transit.reliability / 100));

  return {
    grossPerDay,
    upkeepPerDay,
    netPerDay,
    grossPerSec: Number((grossPerDay / SECONDS_PER_GAME_DAY).toFixed(2)),
    upkeepPerSec: Number((upkeepPerDay / SECONDS_PER_GAME_DAY).toFixed(2)),
    netPerSec: Number((netPerDay / SECONDS_PER_GAME_DAY).toFixed(2)),
    staffRevenueMult: Number(staffRevenueMult.toFixed(3)),
    brownoutMult,
    staffWageUpkeepPerDay,
    busFareRevenuePerDay,
    busUpkeepPerDay,
    roadUpkeepPerDay: expansionRoadUpkeep,
    debtInterestPerDay,
  };
}

function simulateRegionLifecycleDay(
  reg: CityRegionState,
  includeLumpSumCash: boolean
): CityRegionState {
  const nextDay = reg.dayCount + 1;
  const hiredStaff = Math.max(0, reg.hiredStaff ?? reg.workforce?.hiredStaff ?? 0);
  const purchasedBuses = Math.max(
    0,
    reg.purchasedBuses ?? reg.transit?.purchasedBuses ?? 0
  );
  const { services, workforce } = computeRegionServicesAndWorkforce(
    reg.grid,
    reg.population.total,
    reg.upgrades,
    hiredStaff
  );
  const roadAnalysis = getRegionRoadAnalysis(reg);
  const roadSummary = roadAnalysis.summary;
  const transit = computeTransitFromState(
    reg.grid,
    reg.upgrades.transit,
    reg.environment.weather,
    reg.factions.commons.resistance,
    workforce.workerEfficiency,
    roadSummary,
    purchasedBuses
  );
  const economy = computeRegionEconomy(reg);

  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const waterShortage = waterSurplus < 0;
  const powerShortage = powerSurplus < 0;
  const utilityShortfall = waterShortage || powerShortage;

  let dailyPollution = 1 - transit.emissionsReduction;
  let dailyGreenery = 0;
  let dailyCleanliness = -1;

  for (const b of reg.grid) {
    if (!isCountableFacilityBlock(b)) continue;
    const level = b.facilityLevel ?? 1;
    if (b.facility === "workshop" || b.facility === "market" || b.facility === "airport") {
      dailyPollution +=
        b.facility === "workshop"
          ? 2 + level
          : b.facility === "airport"
            ? 2 + level * 2
            : level;
    }
    if (b.facility === "park") {
      dailyPollution -= 1 + level;
      dailyGreenery += 1;
    }
    if (b.facility === "recycling") {
      dailyPollution -= 2 + level;
      dailyCleanliness += 2 + level;
    }
    if (b.facility === "solar_array") {
      dailyPollution -= 1;
    }
  }

  const netCash = includeLumpSumCash ? economy.netPerDay : 0;

  const nextPollution = clamp(
    reg.environment.pollution + dailyPollution - reg.upgrades.infrastructure
  );
  const nextGreenery = clamp(reg.environment.greenery + dailyGreenery);
  const nextCleanliness = clamp(reg.environment.cleanliness + dailyCleanliness);

  const waterSecurityDelta = waterShortage
    ? -(4 + Math.min(10, Math.ceil(Math.abs(waterSurplus) / 4)))
    : waterSurplus >= 12
      ? reg.id === "arid_oasis"
        ? 1
        : 3
      : 0;
  const energySecurityDelta = powerShortage
    ? -(4 + Math.min(10, Math.ceil(Math.abs(powerSurplus) / 4)))
    : powerSurplus >= 12
      ? 3
      : 0;

  const nextWaterSecurity = clamp(
    reg.environment.waterSecurity +
      waterSecurityDelta -
      (reg.environment.weather === "heatwave" ? 2 : 0)
  );
  const nextEnergySecurity = clamp(reg.environment.energySecurity + energySecurityDelta);

  let healthDelta = 0;
  if (nextPollution >= 60) healthDelta -= 4;
  else if (nextPollution <= 30) healthDelta += 2;
  if (nextWaterSecurity < 45 || waterShortage) healthDelta -= 4;
  else if (nextWaterSecurity >= 65) healthDelta += 1;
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
    waterSecurity: nextWaterSecurity,
    energySecurity: nextEnergySecurity,
    greenery: nextGreenery,
    cleanliness: nextCleanliness,
    publicHealth: nextHealth,
    floodRisk: nextFloodRisk,
  };
  draftEnv.weather = deriveWeatherFromState(reg.id, draftEnv);

  let popGrowth = 0;
  if (
    reg.population.total < reg.population.housingCapacity &&
    nextHealth >= 55 &&
    reg.metrics.trust >= 45 &&
    !waterShortage
  ) {
    popGrowth = 3;
  } else if (nextHealth < 40 || nextWaterSecurity < 35) {
    popGrowth = -3;
  }

  const nextPopTotal = clamp(
    reg.population.total + popGrowth,
    18,
    Math.max(18, reg.population.housingCapacity)
  );
  const unemployment = Math.max(0, nextPopTotal - reg.population.jobsAvailable);

  const inDebtAfter = reg.metrics.cash + netCash < 0;
  const metricDrift: Partial<CoreMetrics> = {
    cash: netCash,
    stability:
      (unemployment > 18 ? -3 : nextHealth < 45 ? -2 : 1) +
      (services.educationCoverage >= 75 ? 1 : services.educationCoverage < 40 ? -1 : 0) +
      (utilityShortfall ? -3 : 0) +
      (inDebtAfter ? -2 : 0),
    trust:
      (nextPollution >= 65 ? -3 : nextHealth >= 68 ? 1 : 0) +
      (services.educationCoverage >= 75 ? 1 : 0) +
      (waterShortage ? -2 : 0),
    momentum:
      (draftEnv.weather === "storm" || draftEnv.weather === "flooding" ? -3 : 1) +
      (powerShortage ? -3 : 0),
  };

  const nextMetrics = applyMetricDeltas(reg.metrics, metricDrift, true);
  const nextFactions = inDebtAfter
    ? applyFactionDeltas(reg.factions, { directorate: -3 })
    : reg.factions;
  const nextPop = computePopulationFromGrid(reg.grid, draftEnv, nextMetrics, nextPopTotal);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(reg.grid, nextPop.total, reg.upgrades, hiredStaff);

  const hasOpenContract = reg.contracts.some((c) => !c.completed);
  const nextContracts = hasOpenContract
    ? reg.contracts
    : [...createDailyContracts(reg.id, nextDay), ...reg.contracts.slice(0, 3)];

  const alerts: string[] = [];
  if (waterShortage) alerts.push(`Water deficit (${waterSurplus} W)`);
  if (powerShortage) alerts.push(`Power brownout (${powerSurplus} P, -28% rev)`);
  if (inDebtAfter) alerts.push(`Treasury deficit ($${nextMetrics.cash})`);
  if (nextWorkforce.workerEfficiency < 90) {
    alerts.push(`Understaffed (${nextWorkforce.workerEfficiency}%)`);
  }
  if (roadSummary.unconnectedBuiltBuildings > 0) {
    alerts.push(`${roadSummary.unconnectedBuiltBuildings} building(s) lack connected road`);
  }

  const summaryEntry: ChronicleEntry = {
    id: `chr_day_${nextDay}_${Date.now()}`,
    day: nextDay,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "day_summary",
    question: `Cycle ${reg.dayCount} Civic Report`,
    chosenStance: `Cycle ${nextDay} · Weather: ${draftEnv.weather}`,
    advisorPushback: `Rate +$${economy.grossPerDay}/cycle (${economy.grossPerSec >= 0 ? "+" : ""}$${economy.grossPerSec}/s), Upkeep -$${economy.upkeepPerDay}/cycle (Net ${economy.netPerSec >= 0 ? "+" : ""}$${economy.netPerSec}/s).`,
    consequenceSummary: `Pop ${nextPop.total} (${nextPop.employed} emp), Health ${nextHealth}%, WaterSec ${nextWaterSecurity}%, EnergySec ${nextEnergySecurity}%${alerts.length > 0 ? ` · Alerts: ${alerts.join(", ")}` : ""}.`,
    pillarDelta: metricDrift,
    factionDelta: inDebtAfter ? { directorate: -3 } : {},
  };

  return {
    ...reg,
    dayCount: nextDay,
    metrics: nextMetrics,
    environment: draftEnv,
    factions: nextFactions,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    contracts: nextContracts,
    chronicle: [summaryEntry, ...reg.chronicle.slice(0, 60)],
  };
}

export function advanceDay(save: LivingRealmSave): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const updated = simulateRegionLifecycleDay(reg, true);
  return finalizeRegionUpdate(save, updated);
}

export function tickRegionEconomySecond(
  save: LivingRealmSave,
  elapsedSeconds = 1
): LivingRealmSave {
  const safeSeconds = Math.max(0, Math.floor(elapsedSeconds));
  if (safeSeconds <= 0) return save;

  let workingReg = save.regions[save.activeRegionId];
  const prevTotalSeconds = Math.max(0, Math.round(workingReg.realTimeSeconds ?? 0));
  const econ = computeRegionEconomy(workingReg);

  const accruedRaw = (workingReg.cashRemainder ?? 0) + econ.netPerSec * safeSeconds;
  const wholeDollars =
    accruedRaw >= 0 ? Math.floor(accruedRaw + 1e-9) : Math.ceil(accruedRaw - 1e-9);
  let nextRemainder = Number((accruedRaw - wholeDollars).toFixed(6));
  const uncappedCash = workingReg.metrics.cash + wholeDollars;
  const nextCash = Math.max(MIN_TREASURY_FLOOR, uncappedCash);
  if (uncappedCash < MIN_TREASURY_FLOOR) {
    nextRemainder = 0;
  }

  const nextTotalSeconds = prevTotalSeconds + safeSeconds;
  workingReg = {
    ...workingReg,
    realTimeSeconds: nextTotalSeconds,
    cashRemainder: nextRemainder,
    metrics: {
      ...workingReg.metrics,
      cash: nextCash,
    },
  };

  const prevCycle = Math.floor(prevTotalSeconds / SECONDS_PER_GAME_DAY);
  const nextCycle = Math.floor(nextTotalSeconds / SECONDS_PER_GAME_DAY);
  const crossedCycles = Math.max(0, nextCycle - prevCycle);

  for (let c = 0; c < crossedCycles; c++) {
    workingReg = simulateRegionLifecycleDay(workingReg, false);
  }

  return finalizeRegionUpdate(save, workingReg);
}

export function applyWorldCommands(
  save: LivingRealmSave,
  commands: WorldCommand[],
  sourceQuestion?: string
): LivingRealmSave {
  let workingSave = save;
  let reg = workingSave.regions[workingSave.activeRegionId];

  for (const cmd of commands) {
    switch (cmd.type) {
      case "ADJUST_METRICS": {
        reg = {
          ...reg,
          metrics: applyMetricDeltas(
            reg.metrics,
            {
              cash: clamp(cmd.delta.cash ?? 0, -600, 600),
              reputation: clamp(cmd.delta.reputation ?? 0, -30, 30),
              momentum: clamp(cmd.delta.momentum ?? 0, -25, 25),
              stability: clamp(cmd.delta.stability ?? 0, -25, 25),
              trust: clamp(cmd.delta.trust ?? 0, -25, 25),
            },
            false
          ),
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
          const syncedSave = finalizeRegionUpdate(workingSave, reg);
          const syncedReg = syncedSave.regions[syncedSave.activeRegionId];
          const targetCell =
            typeof cmd.row === "number" && typeof cmd.col === "number"
              ? syncedReg.grid.find((b) => b.row === cmd.row && b.col === cmd.col)
              : syncedReg.grid.find(
                  (b) =>
                    b.unlocked &&
                    b.quarter !== "civic_square" &&
                    b.facility === "none" &&
                    (!cmd.quarter || b.quarter === cmd.quarter)
                ) ??
                syncedReg.grid.find(
                  (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
                );

          if (targetCell) {
            const tx = attemptConstructFacility(
              syncedSave,
              targetCell.row,
              targetCell.col,
              cmd.facility
            );
            workingSave = tx.save;
            reg = workingSave.regions[workingSave.activeRegionId];
            if (!tx.ok) {
              reg = {
                ...reg,
                chronicle: [
                  {
                    id: `chr_ai_rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    day: reg.dayCount,
                    timestamp: Date.now(),
                    regionId: reg.id,
                    kind: "construction",
                    question: sourceQuestion || "World Director Build Order",
                    chosenStance: `Deferred ${FACILITY_CATALOG[cmd.facility].label}`,
                    advisorPushback: tx.reason,
                    consequenceSummary: `Director build order skipped: ${tx.reason}.`,
                    pillarDelta: {},
                    factionDelta: {},
                  },
                  ...reg.chronicle,
                ],
              };
            }
          }
        }
        break;
      }
      case "UPGRADE_FACILITY": {
        const syncedSave = finalizeRegionUpdate(workingSave, reg);
        const tx = attemptUpgradeFacility(syncedSave, cmd.row, cmd.col);
        workingSave = tx.save;
        reg = workingSave.regions[workingSave.activeRegionId];
        break;
      }
      case "ERECT_MONUMENT": {
        const r =
          typeof cmd.row === "number" && Number.isFinite(cmd.row)
            ? Math.max(0, Math.min(11, Math.round(cmd.row)))
            : 5;
        const c =
          typeof cmd.col === "number" && Number.isFinite(cmd.col)
            ? Math.max(0, Math.min(11, Math.round(cmd.col)))
            : 5;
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

  return finalizeRegionUpdate(workingSave, reg);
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

export function appendCouncilHistory(
  save: LivingRealmSave,
  records: CouncilTurnRecord[]
): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const nextHistory = [...(reg.councilHistory ?? []), ...records].slice(-12);
  return {
    ...save,
    regions: {
      ...save.regions,
      [reg.id]: {
        ...reg,
        councilHistory: nextHistory,
      },
    },
    lastSavedAt: Date.now(),
  };
}

export function getDistrictUpgradeValidation(
  region: CityRegionState,
  category: UpgradeCategory,
  demoMode = false
): {
  permitted: boolean;
  level: number;
  cost: number;
  requiredInfraLevel: number;
  reason: string | null;
} {
  const level = region.upgrades[category];
  const rawCost = getUpgradeCost(region, category);
  const cost = demoMode ? 0 : rawCost;
  if (level >= MAX_UPGRADE_LEVEL) {
    return {
      permitted: false,
      level,
      cost: 0,
      requiredInfraLevel: 0,
      reason: `Max Level ${MAX_UPGRADE_LEVEL}`,
    };
  }

  const nextLevel = level + 1;
  const requiredInfraLevel =
    category === "transit" ? getTransitUpgradeRequiredInfra(nextLevel) : 0;
  if (requiredInfraLevel > region.upgrades.infrastructure) {
    return {
      permitted: false,
      level,
      cost,
      requiredInfraLevel,
      reason: `Requires Infrastructure Level ${requiredInfraLevel}`,
    };
  }

  if (!demoMode && region.metrics.cash < rawCost) {
    return {
      permitted: false,
      level,
      cost: rawCost,
      requiredInfraLevel,
      reason: `Need $${rawCost} (short $${rawCost - region.metrics.cash})`,
    };
  }
  return { permitted: true, level, cost, requiredInfraLevel, reason: null };
}

export function simulateWhatIfAction(
  region: CityRegionState,
  action: WhatIfAction,
  demoMode = false
): WhatIfResult {
  const dummySave: LivingRealmSave = {
    version: 2,
    activeRegionId: region.id,
    governor: { name: "Preview", title: "Advisor", principle: "pragmatic_strategist", createdAt: 0 },
    quota: { dateKey: getTodayDateKey(), questionsUsed: 0, maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS },
    judgeDemoMode: demoMode,
    regions: {
      sunlit_valley: region,
      coastal_harbor: region,
      alpine_hub: region,
      arid_oasis: region,
    },
    lastSavedAt: 0,
  };

  let tx: TransactionResult;
  let actionLabel = "";
  const nearbyContext: string[] = [];

  if (action.kind === "build_facility") {
    const spec = FACILITY_CATALOG[action.facility];
    actionLabel = `Build ${spec.label} at (${action.row + 1},${action.col + 1})`;
    const blk = region.grid.find((b) => b.row === action.row && b.col === action.col);
    if (blk) {
      const infra = evaluateParcelInfrastructure(region, blk);
      nearbyContext.push(`Parcel Road: ${infra.roadTier}`);
      nearbyContext.push(...infra.synergyNotes.slice(0, 3));
    }
    tx = attemptConstructFacility(dummySave, action.row, action.col, action.facility);
  } else if (action.kind === "upgrade_facility") {
    const blk = region.grid.find((b) => b.row === action.row && b.col === action.col);
    const label = blk && blk.facility !== "none" ? FACILITY_CATALOG[blk.facility].label : "Building";
    actionLabel = `Upgrade ${label} at (${action.row + 1},${action.col + 1})`;
    tx = attemptUpgradeFacility(dummySave, action.row, action.col);
  } else if (action.kind === "hire_staff") {
    actionLabel = "Hire Municipal Staff Unit";
    tx = attemptHireStaff(dummySave);
  } else if (action.kind === "buy_bus") {
    actionLabel = "Add Municipal Bus";
    tx = attemptBuyBus(dummySave);
  } else if (action.kind === "upgrade_road_batch") {
    actionLabel = "Upgrade Connected Road Batch (up to 6)";
    tx = attemptUpgradeRoadBatch(dummySave);
  } else {
    actionLabel = `Upgrade District ${action.category}`;
    tx = attemptUpgradeDistrict(dummySave, action.category);
  }

  const afterReg = tx.save.regions[region.id];
  const beforeEcon = region.economy ?? computeRegionEconomy(region);
  const afterEcon = afterReg.economy ?? computeRegionEconomy(afterReg);
  const beforeWater = (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0);
  const afterWater = (afterReg.services?.waterSupply ?? 0) - (afterReg.services?.waterDemand ?? 0);
  const beforePower = (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0);
  const afterPower = (afterReg.services?.powerSupply ?? 0) - (afterReg.services?.powerDemand ?? 0);

  const fmtDelta = (val: number, unit = "", invertPositive = false): { delta: string; positive: boolean | null } => {
    const rounded = Number(val.toFixed(2));
    if (rounded === 0) return { delta: "No change", positive: null };
    const sign = rounded > 0 ? "+" : "";
    const pos = invertPositive ? rounded < 0 : rounded > 0;
    return { delta: `${sign}${rounded}${unit}`, positive: pos };
  };

  const netDiff = fmtDelta(afterEcon.netPerSec - beforeEcon.netPerSec, "/s");
  const waterDiff = fmtDelta(afterWater - beforeWater, " W");
  const powerDiff = fmtDelta(afterPower - beforePower, " P");
  const effDiff = fmtDelta((afterReg.workforce?.workerEfficiency ?? 100) - (region.workforce?.workerEfficiency ?? 100), "%");
  const capDiff = fmtDelta(afterReg.population.housingCapacity - region.population.housingCapacity, " cap");
  const jobDiff = fmtDelta(afterReg.population.jobsAvailable - region.population.jobsAvailable, " jobs");
  const pollDiff = fmtDelta(afterReg.environment.pollution - region.environment.pollution, "%", true);

  const metrics: WhatIfDeltaMetric[] = [
    {
      label: "Live Cashflow",
      before: `${beforeEcon.netPerSec >= 0 ? "+" : ""}$${beforeEcon.netPerSec.toFixed(2)}/s`,
      after: `${afterEcon.netPerSec >= 0 ? "+" : ""}$${afterEcon.netPerSec.toFixed(2)}/s`,
      delta: netDiff.delta,
      positive: netDiff.positive,
    },
    {
      label: "Water Surplus",
      before: `${beforeWater} W`,
      after: `${afterWater} W`,
      delta: waterDiff.delta,
      positive: waterDiff.positive,
    },
    {
      label: "Power Surplus",
      before: `${beforePower} P`,
      after: `${afterPower} P`,
      delta: powerDiff.delta,
      positive: powerDiff.positive,
    },
    {
      label: "Workforce Efficiency",
      before: `${region.workforce?.workerEfficiency ?? 100}%`,
      after: `${afterReg.workforce?.workerEfficiency ?? 100}%`,
      delta: effDiff.delta,
      positive: effDiff.positive,
    },
    {
      label: "Housing · Jobs",
      before: `${region.population.housingCapacity} / ${region.population.jobsAvailable}`,
      after: `${afterReg.population.housingCapacity} / ${afterReg.population.jobsAvailable}`,
      delta: `${capDiff.delta === "No change" ? "0 cap" : capDiff.delta} · ${jobDiff.delta === "No change" ? "0 jobs" : jobDiff.delta}`,
      positive:
        afterReg.population.housingCapacity > region.population.housingCapacity ||
        afterReg.population.jobsAvailable > region.population.jobsAvailable
          ? true
          : null,
    },
    {
      label: "Air Pollution",
      before: `${region.environment.pollution}%`,
      after: `${afterReg.environment.pollution}%`,
      delta: pollDiff.delta,
      positive: pollDiff.positive,
    },
  ];

  return {
    actionLabel,
    permitted: tx.ok,
    reason: tx.ok ? null : tx.reason,
    cost: tx.cost,
    metrics,
    nearbyContext,
    summary: tx.ok
      ? `Feasible for $${tx.cost}. Net cashflow becomes ${afterEcon.netPerSec >= 0 ? "+" : ""}$${afterEcon.netPerSec.toFixed(2)}/s.`
      : `Blocked: ${tx.reason}`,
  };
}

export function findUpgradeableFacilityCandidate(
  region: CityRegionState,
  demoMode = false
): {
  block: CityBlock;
  validation: BuildingUpgradeValidation;
} | null {
  const candidates: Array<{ block: CityBlock; validation: BuildingUpgradeValidation }> = [];
  for (const b of region.grid) {
    if (!b.unlocked || b.quarter === "civic_square" || b.facility === "none") continue;
    if (b.facility === "airport" && b.airportFootprint) {
      if (b.row !== b.airportFootprint.anchorRow || b.col !== b.airportFootprint.anchorCol) {
        continue;
      }
    }
    const validation = validateFacilityUpgrade(region, b, demoMode);
    if (validation.nextLevel !== null) {
      candidates.push({ block: b, validation });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.validation.permitted !== b.validation.permitted) {
      return a.validation.permitted ? -1 : 1;
    }
    return a.validation.cost - b.validation.cost;
  });
  return candidates[0] ?? null;
}

export function loadRealmSave(): LivingRealmSave {
  try {
    if (typeof localStorage === "undefined") return createDefaultRealmSave();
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
    if (typeof localStorage === "undefined") return;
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
