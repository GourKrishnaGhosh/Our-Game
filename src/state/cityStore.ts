import type {
  AppliedSimulationChange,
  BuildingLevel,
  ChronicleEntry,
  ChronicleTransactionRecord,
  CityBlock,
  CityEconomySummary,
  CityRegionState,
  CityServicesState,
  CityTier,
  CivicContract,
  CoreFourMeters,
  CoreMeterKey,
  CoreMetrics,
  CouncilAdvisorId,
  CouncilDeliberationPackage,
  CouncilOption,
  CouncilSelectionInput,
  CouncilTurnRecord,
  DailyQuotaState,
  DeliberationResolutionResult,
  DisasterEvaluationResult,
  DisasterRiskRoll,
  EnvironmentState,
  FacilityCategory,
  FacilityType,
  FactionId,
  FactionStanding,
  GovernorProfile,
  JudgeShowcaseTierId,
  LivingRealmSave,
  MeterResolutionResult,
  MissionState,
  PlayerRewardBreakdown,
  PlayerWalletState,
  PopulationState,
  QuarterId,
  RegionId,
  ResistanceKind,
  RewardLedgerEntry,
  SynergyEvaluationResult,
  TransitState,
  UpgradeCategory,
  WeatherCatalogEntry,
  WeatherType,
  WorkforceState,
  WorldCommand,
} from "../types/city.ts";
import {
  calculatePlayerReward,
  deriveDeterministicSeed,
  fnv1a32,
  mulberry32,
} from "./rewardRules.ts";

export const REALM_SAVE_KEY = "the_war_room_realm_save_v3";
export const CORE_METER_DEFAULT = 50;
export const CORE_METER_KEYS: readonly CoreMeterKey[] = [
  "environment",
  "publicHealth",
  "prosperity",
  "order",
] as const;

export function createDefaultCoreMeters(): CoreFourMeters {
  return {
    environment: CORE_METER_DEFAULT,
    publicHealth: CORE_METER_DEFAULT,
    prosperity: CORE_METER_DEFAULT,
    order: CORE_METER_DEFAULT,
  };
}

export function createDefaultPlayerWallet(): PlayerWalletState {
  return {
    balance: 0,
    totalEarned: 0,
    completedDeliberationIds: [],
    ledger: [],
  };
}

export function deriveDefaultSimSeed(regionId: RegionId, createdAt: number): number {
  return fnv1a32(`${regionId}:${Math.trunc(createdAt)}`);
}

export const MAX_DAILY_AI_QUESTIONS = 3;
export const MAX_BUILDING_LEVEL: BuildingLevel = 3;
export const MAX_UPGRADE_LEVEL = 4;
export const MIN_TREASURY_FLOOR = -1000;

export const WEATHER_CATALOG: Record<WeatherType, WeatherCatalogEntry> = {
  clear: {
    id: "clear",
    label: "Clear Skies",
    polarity: "good",
    summary: "Bright sun and clean air keep streets and power grids moving smoothly.",
    effectsLabel: "Full road speed · Normal water & power demand",
    trafficSpeedMult: 1.0,
    pedestrianSpeedMult: 1.0,
  },
  cloudy: {
    id: "cloudy",
    label: "Overcast",
    polarity: "neutral",
    summary: "Mild industrial haze blankets the skyline with minimal disruption.",
    effectsLabel: "96% road speed · Watch air pollution",
    trafficSpeedMult: 0.96,
    pedestrianSpeedMult: 0.95,
  },
  rain: {
    id: "rain",
    label: "Steady Rain",
    polarity: "neutral",
    summary: "Rain refills catchment basins but slows down road commutes.",
    effectsLabel: "78% road speed · Slight commuter delay",
    trafficSpeedMult: 0.78,
    pedestrianSpeedMult: 0.82,
  },
  storm: {
    id: "storm",
    label: "Severe Storm",
    polarity: "bad",
    summary: "High winds and downpours slow transit and strain town morale.",
    effectsLabel: "50% road speed · -14% transit reliability · -3 momentum/day",
    trafficSpeedMult: 0.5,
    pedestrianSpeedMult: 0.35,
  },
  heatwave: {
    id: "heatwave",
    label: "Heatwave",
    polarity: "bad",
    summary: "Dry heat drains water reserves and stresses neighborhoods.",
    effectsLabel: "-2 Water Security/day · 92% daytime foot traffic",
    trafficSpeedMult: 0.92,
    pedestrianSpeedMult: 0.8,
  },
  smog: {
    id: "smog",
    label: "Urban Smog",
    polarity: "bad",
    summary: "Heavy emissions cloud streets, harming Public Health and Citizen Trust.",
    effectsLabel: "82% road speed · -4 Health/day · -3 Trust/day",
    trafficSpeedMult: 0.82,
    pedestrianSpeedMult: 0.78,
  },
  flooding: {
    id: "flooding",
    label: "Urban Flooding",
    polarity: "bad",
    summary: "Rising floodwater submerges low roads until drainage and parks recover.",
    effectsLabel: "45% road speed · -14% transit reliability · -3 momentum/day",
    trafficSpeedMult: 0.45,
    pedestrianSpeedMult: 0.3,
  },
};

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
};

export function getFacilityLevelStats(
  facility: Exclude<FacilityType, "none">,
  level: BuildingLevel = 1,
  strikeMultiplier = 1.0
): FacilityLevelStats {
  const base = FACILITY_CATALOG[facility];
  if (level <= 1) {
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
    level === 2
      ? FACILITY_UPGRADE_PROFILES[facility].l2
      : FACILITY_UPGRADE_PROFILES[facility].l3;

  return {
    level,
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
  if (row === 4 && col === 7) return "housing";
  if (row === 4 && col === 8) return "housing";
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
        pollution: 34,
        waterSecurity: 58,
        energySecurity: 50,
        greenery: 50,
        cleanliness: 52,
        floodRisk: 48,
        publicHealth: 56,
        weather: "cloudy",
      };
    case "alpine_hub":
      return {
        pollution: 26,
        waterSecurity: 66,
        energySecurity: 58,
        greenery: 62,
        cleanliness: 60,
        floodRisk: 28,
        publicHealth: 62,
        weather: "clear",
      };
    case "arid_oasis":
      return {
        pollution: 34,
        waterSecurity: 36,
        energySecurity: 60,
        greenery: 32,
        cleanliness: 52,
        floodRisk: 14,
        publicHealth: 52,
        weather: "heatwave",
      };
    case "sunlit_valley":
    default:
      return {
        pollution: 40,
        waterSecurity: 50,
        energySecurity: 48,
        greenery: 48,
        cleanliness: 48,
        floodRisk: 32,
        publicHealth: 52,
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
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    const mult = b.damaged ? 0.5 : 1;
    housingCapacity += Math.round(stats.housingBonus * mult);
    jobsAvailable += Math.round(stats.jobsBonus * mult);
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
  schoolsLevel = 0,
  hiredWorkers = 0
): WorkforceState {
  let requiredWorkers = 0;
  let requiredSkilledWorkers = 0;

  for (const b of grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    requiredWorkers += stats.requiredWorkers;
    requiredSkilledWorkers += stats.requiredSkilledWorkers;
  }

  const totalWorkers = popTotal + Math.max(0, Math.round(hiredWorkers));
  const skilledSharePct = Math.min(
    95,
    Math.max(
      15,
      Math.round(20 + workerUpgradeLevel * 15 + schoolsLevel * 8 + educationCoverage * 0.35)
    )
  );
  const skilledWorkers = Math.round(totalWorkers * (skilledSharePct / 100));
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
  };
}

export function computeServicesFromGrid(
  grid: CityBlock[],
  popTotal: number,
  infrastructureLevel: number,
  workerEfficiency = 100,
  schoolsLevel = 0
): CityServicesState {
  let rawHealthcareCapacity = 20;
  let rawEducationCapacity = 16 + schoolsLevel * 28;
  let rawWaterSupply = 45 + infrastructureLevel * 18;
  let waterDemand = 4; // Civic plaza & municipal core
  let rawPowerSupply = 75 + infrastructureLevel * 18;
  let powerDemand = 6; // Civic plaza & street lighting

  for (const b of grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    const mult = b.damaged ? 0.5 : 1;
    rawHealthcareCapacity += Math.round(stats.healthcareCapacity * mult);
    rawEducationCapacity += Math.round(stats.educationCapacity * mult * (1 + schoolsLevel * 0.12));
    rawWaterSupply += Math.round(stats.waterSupply * mult);
    waterDemand += stats.waterDemand;
    rawPowerSupply += Math.round(stats.powerSupply * mult);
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
  upgrades: { infrastructure: number; workers: number; schools?: number },
  hiredWorkers = 0
): { services: CityServicesState; workforce: WorkforceState } {
  const schoolsLevel = upgrades.schools ?? 0;
  // Two-pass convergence so education coverage informs skilled worker count,
  // and worker efficiency scales effective service capacity without oscillation.
  const baseServices = computeServicesFromGrid(
    grid,
    popTotal,
    upgrades.infrastructure,
    100,
    schoolsLevel
  );
  const workforce = computeWorkforceFromGrid(
    grid,
    popTotal,
    baseServices.educationCoverage,
    upgrades.workers,
    schoolsLevel,
    hiredWorkers
  );
  const services = computeServicesFromGrid(
    grid,
    popTotal,
    upgrades.infrastructure,
    workforce.workerEfficiency,
    schoolsLevel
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
  extraVehicles = 0
): TransitState {
  let hubCount = 0;
  for (const b of grid) {
    if (b.unlocked && b.facility === "transit_hub") {
      hubCount += b.facilityLevel ?? 1;
    }
  }

  const clampedLevel = Math.min(4, Math.max(0, Math.round(transitLevel)));
  const safeExtra = Math.max(0, Math.round(extraVehicles));
  const tierSpec = VEHICLE_TIER_CATALOG[clampedLevel];
  const fleetVehicles = tierSpec.baseFleetCount + hubCount + safeExtra;
  const passengerCapacity =
    tierSpec.baseFleetCount * tierSpec.capacityPerUnit +
    hubCount * 35 +
    safeExtra * Math.max(10, tierSpec.capacityPerUnit);
  const weatherReliabilityPenalty =
    weather === "storm" || weather === "flooding"
      ? 14
      : weather === "rain" || weather === "smog"
        ? 5
        : 0;
  const reliability = clamp(
    tierSpec.reliabilityBase +
      Math.min(18, hubCount * 6) +
      Math.min(8, Math.floor(safeExtra / 2) * 2) +
      Math.round((workerEfficiency - 70) * 0.25) -
      (commonsResistance === "plaza_protest" ? 18 : 0) -
      weatherReliabilityPenalty,
    25,
    100
  );
  const dailyTransitRevenue = Math.round(
    (tierSpec.revenuePerLevel +
      hubCount * 10 +
      safeExtra * (3.5 + clampedLevel * 1.2)) *
      (reliability / 100)
  );
  const dailyTransitUpkeep = tierSpec.dailyUpkeep + safeExtra * 2;
  const emissionsReduction =
    tierSpec.emissionsReduction +
    Math.min(3, Math.floor((hubCount + Math.floor(safeExtra / 2)) / 2));

  return {
    level: clampedLevel,
    hubCount,
    fleetVehicles,
    passengerCapacity,
    reliability,
    dailyTransitRevenue,
    dailyTransitUpkeep,
    emissionsReduction,
    tierLabel: tierSpec.label,
  };
}

export interface FacilityOperationalReport {
  operationalStatus:
    | "operational"
    | "damaged"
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

  if (block.damaged) {
    const repairCost = getFacilityRepairCost(block.facility);
    shortfallNotes.push(`Damaged (50% output) — repair for $${repairCost}`);
    efficiency = Math.min(efficiency, 50);
    status = "damaged";
  }

  const hasProtest =
    region.factions.commons.resistance === "plaza_protest" &&
    (block.facility === "transit_hub" ||
      block.facility === "market" ||
      block.facility === "workshop");
  if (hasProtest) {
    shortfallNotes.push("Commons protest slows operations");
    efficiency = Math.min(efficiency, 72);
    if (status === "operational") status = "protest_disrupted";
  }

  const powerDeficit =
    powerSurplus < 0 && block.facility !== "solar_array" && stats.powerDemand > 0;
  if (powerDeficit) {
    shortfallNotes.push(`Power brownout (${powerSurplus} P grid deficit)`);
    efficiency = Math.min(efficiency, 72);
    if (status === "operational") status = "brownout";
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
  damaged: number;
  understaffed: number;
  brownout: number;
  waterShortage: number;
  protestDisrupted: number;
} {
  let totalBuilt = 0;
  let operational = 0;
  let damaged = 0;
  let understaffed = 0;
  let brownout = 0;
  let waterShortage = 0;
  let protestDisrupted = 0;

  for (const b of region.grid) {
    if (!b.unlocked || b.quarter === "civic_square" || b.facility === "none") continue;
    totalBuilt++;
    const report = getFacilityOperationalReport(region, b);
    if (report.operationalStatus === "operational") operational++;
    else if (report.operationalStatus === "damaged") damaged++;
    else if (report.operationalStatus === "understaffed") understaffed++;
    else if (report.operationalStatus === "brownout") brownout++;
    else if (report.operationalStatus === "water_shortage") waterShortage++;
    else if (report.operationalStatus === "protest_disrupted") protestDisrupted++;
  }

  return {
    totalBuilt,
    operational,
    damaged,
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
  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
      cost,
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

export function validateFacilityUpgrade(
  region: CityRegionState,
  block: CityBlock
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

  const currentLevel: BuildingLevel = block.facilityLevel ?? 1;
  if (currentLevel >= MAX_BUILDING_LEVEL) {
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
      reason: "Fully Upgraded (Level 3 Max)",
    };
  }

  const nextLevel = (currentLevel + 1) as BuildingLevel;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const currStats = getFacilityLevelStats(block.facility, currentLevel, strikeMultiplier);
  const nextStats = getFacilityLevelStats(block.facility, nextLevel, strikeMultiplier);
  const cost = nextStats.upgradeCost;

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

  if (region.metrics.cash < cost) {
    return {
      status: "blocked_cash",
      permitted: false,
      currentLevel,
      nextLevel,
      cost,
      requiredInfraLevel: nextStats.requiredInfraLevel,
      requiredWorkers: nextStats.requiredWorkers,
      requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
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
  unlocked: boolean,
  createdAt = Date.now()
): CityRegionState {
  const grid = generate12x12Grid();
  const environment = createInitialEnvironment(id);
  const metrics: CoreMetrics = {
    cash: unlocked ? 480 : 400,
    reputation: unlocked ? 12 : 0,
    momentum: 46,
    stability: 48,
    trust: 46,
  };
  const upgrades = {
    infrastructure: 0,
    transit: 0,
    workers: 0,
    schools: 0,
  };
  const hiredWorkers = 0;
  const extraVehicles = 0;
  const factions = createInitialFactions(id);
  const population = computePopulationFromGrid(grid, environment, metrics, 54);
  const { services, workforce } = computeRegionServicesAndWorkforce(
    grid,
    population.total,
    upgrades,
    hiredWorkers
  );
  const transit = computeTransitFromState(
    grid,
    upgrades.transit,
    environment.weather,
    factions.commons.resistance,
    workforce.workerEfficiency,
    extraVehicles
  );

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
    workforce,
    transit,
    factions,
    upgrades,
    hiredWorkers,
    extraVehicles,
    grid,
    missions: createInitialMissions(id),
    contracts: createDailyContracts(id, 1),
    chronicle: [],
    councilHistory: [],
    coreMeters: unlocked
      ? { environment: 46, publicHealth: 46, prosperity: 45, order: 46 }
      : createDefaultCoreMeters(),
    recoveryTurnRequired: false,
    simSeed: deriveDefaultSimSeed(id, createdAt),
  };
}

export function createDefaultRealmSave(
  governor?: Partial<GovernorProfile>
): LivingRealmSave {
  const createdAt = Date.now();
  return {
    version: 3,
    activeRegionId: "sunlit_valley",
    governor: {
      name: governor?.name?.trim() || "Governor",
      title: governor?.title?.trim() || "Steward of the Realm",
      principle: governor?.principle ?? "pragmatic_strategist",
      createdAt,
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
        true,
        createdAt
      ),
      coastal_harbor: createRegionState(
        "coastal_harbor",
        "Coastal Harbor Port",
        "Maritime Trade & Storm-Resilient Docks",
        false,
        createdAt
      ),
      alpine_hub: createRegionState(
        "alpine_hub",
        "Highland Alpine Tech Hub",
        "Terraced Innovation & Clean Hydro Grid",
        false,
        createdAt
      ),
      arid_oasis: createRegionState(
        "arid_oasis",
        "Arid Oasis Outpost",
        "Solar Engineering & Water Logistics",
        false,
        createdAt
      ),
    },
    playerWallet: createDefaultPlayerWallet(),
    lastSavedAt: createdAt,
  };
}

function hydrateCoreMeters(raw?: Partial<CoreFourMeters> | null): CoreFourMeters {
  const defaults = createDefaultCoreMeters();
  if (!raw || typeof raw !== "object") return defaults;
  return {
    environment:
      typeof raw.environment === "number" && Number.isFinite(raw.environment)
        ? clamp(raw.environment)
        : defaults.environment,
    publicHealth:
      typeof raw.publicHealth === "number" && Number.isFinite(raw.publicHealth)
        ? clamp(raw.publicHealth)
        : defaults.publicHealth,
    prosperity:
      typeof raw.prosperity === "number" && Number.isFinite(raw.prosperity)
        ? clamp(raw.prosperity)
        : defaults.prosperity,
    order:
      typeof raw.order === "number" && Number.isFinite(raw.order)
        ? clamp(raw.order)
        : defaults.order,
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
    schools: reg.upgrades?.schools ?? 0,
  };
  const hiredWorkers =
    typeof reg.hiredWorkers === "number" && Number.isFinite(reg.hiredWorkers)
      ? Math.max(0, Math.round(reg.hiredWorkers))
      : 0;
  const extraVehicles =
    typeof reg.extraVehicles === "number" && Number.isFinite(reg.extraVehicles)
      ? Math.max(0, Math.round(reg.extraVehicles))
      : 0;
  const factions = evaluateFactionResistance(reg.factions ?? createInitialFactions(reg.id));
  const grid = (reg.grid && reg.grid.length === 144 ? reg.grid : generate12x12Grid()).map(
    (b) => {
      const facility = b.facility ?? (b.unlocked ? starterFacilityForBlock(b.row, b.col, b.kind) : "none");
      return {
        ...b,
        facility,
        facilityLevel: facility !== "none" ? (b.facilityLevel ?? 1) : undefined,
        damaged: facility !== "none" ? Boolean(b.damaged) : false,
      };
    }
  );
  const population = reg.population
    ? {
        ...computePopulationFromGrid(grid, environment, reg.metrics, reg.population.total),
        ...reg.population,
      }
    : computePopulationFromGrid(grid, environment, reg.metrics, 54);
  const { services, workforce } = computeRegionServicesAndWorkforce(
    grid,
    population.total,
    upgrades,
    hiredWorkers
  );
  const transit = computeTransitFromState(
    grid,
    upgrades.transit,
    environment.weather,
    factions.commons.resistance,
    workforce.workerEfficiency,
    extraVehicles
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

  const coreMeters = hydrateCoreMeters(reg.coreMeters);
  const recoveryTurnRequired = Boolean(reg.recoveryTurnRequired);
  const simSeed =
    typeof reg.simSeed === "number" && Number.isFinite(reg.simSeed)
      ? (reg.simSeed >>> 0) || 1
      : deriveDefaultSimSeed(reg.id, 1);

  return {
    ...reg,
    upgrades,
    hiredWorkers,
    extraVehicles,
    factions,
    environment,
    population,
    services,
    workforce,
    transit,
    grid,
    missions,
    contracts,
    chronicle,
    councilHistory,
    coreMeters,
    recoveryTurnRequired,
    simSeed,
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
  const currentLevel = region.upgrades[category] ?? 0;
  const baseCost =
    category === "schools" ? 260 + currentLevel * 240 : 320 + currentLevel * 280;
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
    region.upgrades.workers +
    Math.min(2, region.upgrades.schools ?? 0);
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
      const val = obj.upgradeKey ? (region.upgrades[obj.upgradeKey] ?? 0) : 0;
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
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(
      nextGrid,
      nextPop.total,
      drafted.upgrades,
      drafted.hiredWorkers ?? 0
    );
  const nextTransit = computeTransitFromState(
    nextGrid,
    drafted.upgrades.transit,
    nextEnv.weather,
    nextFactions.commons.resistance,
    nextWorkforce.workerEfficiency,
    drafted.extraVehicles ?? 0
  );

  return {
    ...drafted,
    tier: nextTier,
    grid: nextGrid,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    transit: nextTransit,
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
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(
      nextGrid,
      nextPopulation.total,
      evaluated.upgrades,
      evaluated.hiredWorkers ?? 0
    );
  const nextTransit = computeTransitFromState(
    nextGrid,
    evaluated.upgrades.transit,
    evaluated.environment.weather,
    evaluated.factions.commons.resistance,
    nextWorkforce.workerEfficiency,
    evaluated.extraVehicles ?? 0
  );

  const finalizedRegion: CityRegionState = {
    ...evaluated,
    tier: nextTier,
    grid: nextGrid,
    population: nextPopulation,
    services: nextServices,
    workforce: nextWorkforce,
    transit: nextTransit,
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
  const validation = validateFacilityConstruction(reg, block, facility);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Construction requirements not met",
      cost: validation.cost,
    };
  }

  const spec = FACILITY_CATALOG[facility];
  const cost = validation.cost;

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
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades);

  const entry: ChronicleEntry = {
    id: `chr_bld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Development at Parcel (${row + 1},${col + 1})`,
    chosenStance: `Built ${spec.label} (L1)`,
    advisorPushback: spec.purpose,
    consequenceSummary: `Spent $${cost} constructing ${spec.label} in ${block.quarter.replace("_", " ")} (Upkeep $${spec.dailyUpkeep}/day).`,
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
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Built ${spec.label} at (${row + 1},${col + 1}) for $${cost}`,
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

export function attemptUpgradeFacility(
  save: LivingRealmSave,
  row: number,
  col: number
): TransactionResult & { newLevel?: BuildingLevel } {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  const block = reg.grid[blockIdx];
  const check = validateFacilityUpgrade(reg, block);
  if (!check.permitted || !check.nextLevel || block.facility === "none") {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Upgrade requirements not met",
      cost: check.cost,
    };
  }

  const spec = FACILITY_CATALOG[block.facility];
  const cost = check.cost;
  const nextLevel = check.nextLevel;

  const upgradeMetricBonus: Partial<CoreMetrics> = {
    reputation: 2,
    stability: block.facility === "school" || block.facility === "housing" || block.facility === "water_plant" ? 2 : 0,
    momentum: block.facility === "market" || block.facility === "workshop" || block.facility === "transit_hub" ? 2 : 0,
    trust: block.facility === "clinic" || block.facility === "park" ? 2 : 0,
  };
  const upgradeEnvDelta: Partial<Omit<EnvironmentState, "weather">> =
    block.facility === "workshop"
      ? { pollution: 2 }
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

  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx
      ? {
          ...b,
          facilityLevel: nextLevel,
          appliedMetricBonus: mergePartialDiffs(b.appliedMetricBonus, actualMetricDiff),
          appliedEnvDelta: mergePartialDiffs(b.appliedEnvDelta, actualEnvDiff),
        }
      : b
  );

  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades);

  const entry: ChronicleEntry = {
    id: `chr_upg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Facility Expansion at Parcel (${row + 1},${col + 1})`,
    chosenStance: `Upgraded ${spec.label} to Level ${nextLevel}`,
    advisorPushback: `Expanded ${spec.label} using Infrastructure Level ${reg.upgrades.infrastructure}.`,
    consequenceSummary: `Invested $${cost} upgrading ${spec.label} to Level ${nextLevel} (${check.requiredSkilledWorkers} skilled workers required).`,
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
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Upgraded ${spec.label} to Level ${nextLevel} ($${cost})`,
    cost,
    newLevel: nextLevel,
  };
}

export function attemptUpgradeDistrict(
  save: LivingRealmSave,
  category: UpgradeCategory
): TransactionResult & { newLevel?: number } {
  const reg = save.regions[save.activeRegionId];
  const check = getDistrictUpgradeValidation(reg, category);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? `Cannot upgrade ${category}`,
      cost: check.cost,
    };
  }
  const currentLevel = check.level;
  const cost = check.cost;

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
    trust: category === "schools" ? 2 : 1,
  });
  const baseMeters = reg.coreMeters ?? createDefaultCoreMeters();
  const nextCoreMeters: CoreFourMeters = {
    ...baseMeters,
    prosperity: clamp(baseMeters.prosperity + 2),
    publicHealth:
      category === "schools" ? clamp(baseMeters.publicHealth + 1) : baseMeters.publicHealth,
    order: category === "schools" ? clamp(baseMeters.order + 1) : baseMeters.order,
  };

  const labelMap: Record<UpgradeCategory, string> = {
    infrastructure: "Infrastructure",
    transit: "Transit",
    workers: "Workforce Training",
    schools: "Schools & Education",
  };
  const summaryMap: Record<UpgradeCategory, string> = {
    infrastructure: "Expanded water/power mains and unlocked higher building density.",
    transit: "Expanded transit fleet and corridors across the quarters.",
    workers: "Expanded vocational training, increasing skilled worker share.",
    schools: "Upgraded school classrooms and curriculum, boosting education seats and skilled workers.",
  };

  const entry: ChronicleEntry = {
    id: `chr_dupg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Municipal ${labelMap[category]} modernization`,
    chosenStance: `Upgraded ${labelMap[category]} to Level ${nextLevel}`,
    advisorPushback: summaryMap[category],
    consequenceSummary: `Spent $${cost} raising ${labelMap[category]} to Level ${nextLevel}.`,
    pillarDelta: {
      cash: -cost,
      momentum: 4,
      stability: 4,
      reputation: 3,
      trust: category === "schools" ? 2 : 1,
    },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    upgrades: nextUpgrades,
    metrics: nextMetrics,
    coreMeters: nextCoreMeters,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Upgraded ${labelMap[category]} to Level ${nextLevel}`,
    cost,
    newLevel: nextLevel,
  };
}

export function getHireWorkersValidation(region: CityRegionState): {
  permitted: boolean;
  batchSize: number;
  cost: number;
  currentHired: number;
  maxHired: number;
  dailyPayrollDelta: number;
  reason: string | null;
} {
  const batchSize = 6;
  const currentHired = region.hiredWorkers ?? 0;
  const schoolsLevel = region.upgrades.schools ?? 0;
  const maxHired =
    12 +
    Math.floor(region.population.housingCapacity * 0.35) +
    (region.upgrades.workers + schoolsLevel) * 6;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const cost = Math.round(140 * strikeMultiplier);
  const dailyPayrollDelta = batchSize * 2;

  if (currentHired + batchSize > maxHired) {
    return {
      permitted: false,
      batchSize,
      cost,
      currentHired,
      maxHired,
      dailyPayrollDelta,
      reason: `Housing & training limit reached (${currentHired}/${maxHired}) — build Housing or upgrade Schools`,
    };
  }

  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      batchSize,
      cost,
      currentHired,
      maxHired,
      dailyPayrollDelta,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
    };
  }

  return {
    permitted: true,
    batchSize,
    cost,
    currentHired,
    maxHired,
    dailyPayrollDelta,
    reason: null,
  };
}

export function attemptHireWorkers(save: LivingRealmSave): TransactionResult & {
  hiredCount?: number;
} {
  const reg = save.regions[save.activeRegionId];
  const check = getHireWorkersValidation(reg);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot hire workers",
      cost: check.cost,
    };
  }

  const nextHired = check.currentHired + check.batchSize;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -check.cost,
    momentum: 2,
    stability: 1,
  });
  const baseMeters = reg.coreMeters ?? createDefaultCoreMeters();
  const nextCoreMeters: CoreFourMeters = {
    ...baseMeters,
    prosperity: clamp(baseMeters.prosperity + 2),
  };

  const entry: ChronicleEntry = {
    id: `chr_hire_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Municipal Workforce Expansion",
    chosenStance: `Hired +${check.batchSize} Municipal Workers`,
    advisorPushback: `Added ${check.batchSize} active workers to lift facility efficiency (+$${check.dailyPayrollDelta}/day payroll).`,
    consequenceSummary: `Spent $${check.cost} recruiting +${check.batchSize} workers (Total hired: ${nextHired}).`,
    pillarDelta: { cash: -check.cost, momentum: 2, stability: 1 },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    hiredWorkers: nextHired,
    metrics: nextMetrics,
    coreMeters: nextCoreMeters,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Hired +${check.batchSize} workers ($${check.cost})`,
    cost: check.cost,
    hiredCount: nextHired,
  };
}

export function getAddVehiclesValidation(region: CityRegionState): {
  permitted: boolean;
  batchSize: number;
  cost: number;
  currentExtra: number;
  maxExtra: number;
  reason: string | null;
} {
  const batchSize = 2;
  const currentExtra = region.extraVehicles ?? 0;
  const hubCount = region.grid.filter(
    (b) => b.unlocked && b.facility === "transit_hub"
  ).length;
  const maxExtra = (region.upgrades.infrastructure + 1) * 4 + hubCount * 2;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.35 : 1.0;
  const cost = Math.round((165 + currentExtra * 18) * strikeMultiplier);

  if (currentExtra + batchSize > maxExtra) {
    return {
      permitted: false,
      batchSize,
      cost,
      currentExtra,
      maxExtra,
      reason: `Road fleet cap reached (${currentExtra}/${maxExtra}) — upgrade Infrastructure or build a Transit Stop`,
    };
  }

  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      batchSize,
      cost,
      currentExtra,
      maxExtra,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
    };
  }

  return {
    permitted: true,
    batchSize,
    cost,
    currentExtra,
    maxExtra,
    reason: null,
  };
}

export function attemptAddVehicles(save: LivingRealmSave): TransactionResult & {
  fleetTotal?: number;
} {
  const reg = save.regions[save.activeRegionId];
  const check = getAddVehiclesValidation(reg);
  if (!check.permitted) {
    return {
      save,
      ok: false,
      reason: check.reason ?? "Cannot add transit vehicles",
      cost: check.cost,
    };
  }

  const nextExtra = check.currentExtra + check.batchSize;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -check.cost,
    momentum: 2,
    reputation: 1,
  });
  const baseMeters = reg.coreMeters ?? createDefaultCoreMeters();
  const nextCoreMeters: CoreFourMeters = {
    ...baseMeters,
    prosperity: clamp(baseMeters.prosperity + 2),
  };

  const entry: ChronicleEntry = {
    id: `chr_veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: "Municipal Fleet Expansion",
    chosenStance: `Added +${check.batchSize} Fleet Vehicles`,
    advisorPushback: `Expanded passenger transit routes (+$${check.batchSize * 2}/day maintenance, higher fare income).`,
    consequenceSummary: `Spent $${check.cost} adding +${check.batchSize} active vehicles to city corridors.`,
    pillarDelta: { cash: -check.cost, momentum: 2, reputation: 1 },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    extraVehicles: nextExtra,
    metrics: nextMetrics,
    coreMeters: nextCoreMeters,
    chronicle: [entry, ...reg.chronicle],
  });

  const nextReg = nextSave.regions[nextSave.activeRegionId];
  return {
    save: nextSave,
    ok: true,
    reason: `Added +${check.batchSize} vehicles (${nextReg.transit.fleetVehicles} total)`,
    cost: check.cost,
    fleetTotal: nextReg.transit.fleetVehicles,
  };
}

export function attemptDemolishFacility(
  save: LivingRealmSave,
  row: number,
  col: number
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  const block = reg.grid[blockIdx];
  if (!block.unlocked || block.quarter === "civic_square" || block.facility === "none") {
    return { save, ok: false, reason: "Parcel has no demolishable facility", cost: 0 };
  }

  const prevSpec = FACILITY_CATALOG[block.facility];
  const level = block.facilityLevel ?? 1;
  const totalInvested =
    prevSpec.cost +
    (level >= 2 ? Math.round(prevSpec.cost * 0.75) : 0) +
    (level >= 3 ? Math.round(prevSpec.cost * 1.15) : 0);
  const salvage = Math.round(totalInvested * 0.35);

  const reversedMetrics = negatePartialNumeric(block.appliedMetricBonus);
  const reversedEnv = negatePartialNumeric(block.appliedEnvDelta);

  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx
      ? {
          ...b,
          facility: "none" as const,
          facilityLevel: undefined,
          damaged: false,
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
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades);

  const entry: ChronicleEntry = {
    id: `chr_dem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Parcel Redevelopment at (${row + 1},${col + 1})`,
    chosenStance: `Cleared ${prevSpec.label} (L${level})`,
    advisorPushback: "Parcel cleared, structural bonuses reversed, and land returned to buildable inventory.",
    consequenceSummary: `Decommissioned ${prevSpec.label} on Parcel (${row + 1},${col + 1}), recovering $${salvage} salvage.`,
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
    reason: `Cleared ${prevSpec.label} (+$${salvage} salvage)`,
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

export function getFacilityRepairCost(facility: Exclude<FacilityType, "none">): number {
  return Math.round(0.35 * FACILITY_CATALOG[facility].cost);
}

export function attemptRepairFacility(
  save: LivingRealmSave,
  row: number,
  col: number
): TransactionResult {
  const reg = save.regions[save.activeRegionId];
  const blockIdx = reg.grid.findIndex((b) => b.row === row && b.col === col);
  if (blockIdx === -1) {
    return { save, ok: false, reason: "Invalid parcel coordinates", cost: 0 };
  }
  const block = reg.grid[blockIdx];
  if (!block.unlocked || block.quarter === "civic_square" || block.facility === "none") {
    return { save, ok: false, reason: "Parcel has no repairable facility", cost: 0 };
  }
  if (!block.damaged) {
    return { save, ok: false, reason: "Facility is already undamaged", cost: 0 };
  }

  const spec = FACILITY_CATALOG[block.facility];
  const cost = getFacilityRepairCost(block.facility);
  if (reg.metrics.cash < cost) {
    return {
      save,
      ok: false,
      reason: `Need $${cost} to repair ${spec.label} (short $${cost - reg.metrics.cash})`,
      cost,
    };
  }

  const nextMetrics = applyMetricDeltas(reg.metrics, { cash: -cost });
  const nextGrid = reg.grid.map((b, i) =>
    i === blockIdx ? { ...b, damaged: false } : b
  );
  const nextPop = computePopulationFromGrid(nextGrid, reg.environment, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades);

  const entry: ChronicleEntry = {
    id: `chr_rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    question: `Emergency Repair at Parcel (${row + 1},${col + 1})`,
    chosenStance: `Repaired ${spec.label}`,
    advisorPushback: `Restored ${spec.label} to 100% operating output.`,
    consequenceSummary: `Spent $${cost} from municipal treasury repairing ${spec.label} at (${row + 1},${col + 1}).`,
    pillarDelta: { cash: -cost },
    factionDelta: {},
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    metrics: nextMetrics,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    chronicle: [entry, ...reg.chronicle],
  });

  return {
    save: nextSave,
    ok: true,
    reason: `Repaired ${spec.label} at (${row + 1},${col + 1}) for $${cost}`,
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

function deriveWeatherFromState(regionId: RegionId, env: EnvironmentState): WeatherType {
  if (env.pollution >= 68) return "smog";
  if (env.floodRisk >= 74) return "flooding";
  if (regionId === "coastal_harbor" && env.floodRisk >= 52) return "storm";
  if (regionId === "arid_oasis" && env.waterSecurity <= 45) return "heatwave";
  if (env.floodRisk >= 45 && env.greenery < 50) return "rain";
  if (env.pollution >= 48) return "cloudy";
  return "clear";
}

export function computeCityEconomySummary(region: CityRegionState): CityEconomySummary {
  const { services, workforce } = computeRegionServicesAndWorkforce(
    region.grid,
    region.population.total,
    region.upgrades,
    region.hiredWorkers ?? 0
  );
  const transit = computeTransitFromState(
    region.grid,
    region.upgrades.transit,
    region.environment.weather,
    region.factions.commons.resistance,
    workforce.workerEfficiency,
    region.extraVehicles ?? 0
  );

  const powerDeficit = services.powerSupply < services.powerDemand;
  const eduProductivityMult =
    services.educationCoverage >= 75 ? 1.15 : 1 + (region.upgrades.schools ?? 0) * 0.03;
  const staffRevenueMult = 0.65 + (workforce.workerEfficiency / 100) * 0.35;
  const brownoutMult = powerDeficit ? 0.72 : 1.0;

  const effectiveLabor = Math.min(
    region.population.employed + Math.round((region.hiredWorkers ?? 0) * 0.65),
    region.population.jobsAvailable + Math.round((region.hiredWorkers ?? 0) * 0.35)
  );
  let grossRevenue =
    45 +
    Math.round(
      effectiveLabor * 1.6 * eduProductivityMult * staffRevenueMult * brownoutMult
    );
  const payrollUpkeep = (region.hiredWorkers ?? 0) * 2;
  let totalUpkeep =
    20 +
    region.upgrades.infrastructure * 8 +
    (region.upgrades.schools ?? 0) * 6 +
    transit.dailyTransitUpkeep +
    payrollUpkeep;

  for (const b of region.grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    const dmgMult = b.damaged ? 0.5 : 1.0;
    grossRevenue += Math.round(stats.dailyRevenue * staffRevenueMult * brownoutMult * dmgMult);
    totalUpkeep += stats.dailyUpkeep;
  }

  grossRevenue += region.upgrades.workers * 18 + transit.dailyTransitRevenue;
  if (region.factions.directorate.resistance === "maintenance_decay") {
    totalUpkeep += 60;
  }

  const debtInterest =
    region.metrics.cash < 0
      ? Math.max(5, Math.round(Math.abs(region.metrics.cash) * 0.05))
      : 0;
  totalUpkeep += debtInterest;

  const netDailyIncome = grossRevenue - totalUpkeep;
  const employmentPct = clamp(
    Math.round(
      (region.population.employed / Math.max(1, region.population.total)) * 100
    )
  );
  const marginScore = clamp(Math.round(50 + netDailyIncome * 0.45), 10, 100);
  const economicHealthPct = clamp(
    Math.round(marginScore * 0.55 + employmentPct * 0.25 + workforce.workerEfficiency * 0.2)
  );

  return {
    dailyRevenue: grossRevenue,
    dailyUpkeep: totalUpkeep,
    netDailyIncome,
    economicHealthPct,
    employmentPct,
    payrollUpkeep,
    transitNet: transit.dailyTransitRevenue - transit.dailyTransitUpkeep,
  };
}

export function advanceDay(save: LivingRealmSave): LivingRealmSave {
  const reg = save.regions[save.activeRegionId];
  const nextDay = reg.dayCount + 1;
  const { services, workforce } = computeRegionServicesAndWorkforce(
    reg.grid,
    reg.population.total,
    reg.upgrades,
    reg.hiredWorkers ?? 0
  );
  const transit = computeTransitFromState(
    reg.grid,
    reg.upgrades.transit,
    reg.environment.weather,
    reg.factions.commons.resistance,
    workforce.workerEfficiency,
    reg.extraVehicles ?? 0
  );
  const economy = computeCityEconomySummary(reg);

  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const waterShortage = waterSurplus < 0;
  const powerShortage = powerSurplus < 0;
  const utilityShortfall = waterShortage || powerShortage;

  const grossRevenue = economy.dailyRevenue;
  const totalUpkeep = economy.dailyUpkeep;
  let dailyPollution = 1 - transit.emissionsReduction;
  let dailyGreenery = 0;
  let dailyCleanliness = -1;

  for (const b of reg.grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const level = b.facilityLevel ?? 1;
    const dmgMult = b.damaged ? 0.5 : 1.0;
    // Damaged facilities provide only half of their environmental output.
    if (b.facility === "workshop" || b.facility === "market") {
      dailyPollution += (b.facility === "workshop" ? 2 + level : level) * dmgMult;
    }
    if (b.facility === "park") {
      dailyPollution -= (1 + level) * dmgMult;
      dailyGreenery += dmgMult;
    }
    if (b.facility === "recycling") {
      dailyPollution -= (2 + level) * dmgMult;
      dailyCleanliness += (2 + level) * dmgMult;
    }
    if (b.facility === "solar_array") {
      dailyPollution -= dmgMult;
    }
  }

  const netCash = economy.netDailyIncome;

  // Environmental, Water Security, Energy Security & Service Capacity dynamics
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

  // Population growth / decline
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
    computeRegionServicesAndWorkforce(
      reg.grid,
      nextPop.total,
      reg.upgrades,
      reg.hiredWorkers ?? 0
    );

  // Refresh completed daily contracts on day advance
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

  const summaryEntry: ChronicleEntry = {
    id: `chr_day_${nextDay}_${Date.now()}`,
    day: nextDay,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "day_summary",
    question: `End of Day ${reg.dayCount} Ledger`,
    chosenStance: `Day ${nextDay} · Weather: ${draftEnv.weather}`,
    advisorPushback: `Revenue +$${grossRevenue}, Upkeep -$${totalUpkeep} (Net ${netCash >= 0 ? "+" : ""}$${netCash}).`,
    consequenceSummary: `Pop ${nextPop.total} (${nextPop.employed} emp), Health ${nextHealth}%, WaterSec ${nextWaterSecurity}%, EnergySec ${nextEnergySecurity}%${alerts.length > 0 ? ` · Alerts: ${alerts.join(", ")}` : ""}.`,
    pillarDelta: metricDrift,
    factionDelta: inDebtAfter ? { directorate: -3 } : {},
  };

  const currentMeters = reg.coreMeters ?? createDefaultCoreMeters();
  const prosperityNudge = netCash >= 35 ? 1 : netCash < 0 ? -1 : 0;
  const nextCoreMeters: CoreFourMeters = {
    ...currentMeters,
    prosperity: clamp(currentMeters.prosperity + prosperityNudge),
  };
  const metersBelow25 = CORE_METER_KEYS.filter((m) => nextCoreMeters[m] < 25).length;
  const nextRecoveryTurnRequired = reg.recoveryTurnRequired ? metersBelow25 >= 2 : false;

  return finalizeRegionUpdate(save, {
    ...reg,
    dayCount: nextDay,
    metrics: nextMetrics,
    environment: draftEnv,
    factions: nextFactions,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    contracts: nextContracts,
    coreMeters: nextCoreMeters,
    recoveryTurnRequired: nextRecoveryTurnRequired,
    chronicle: [summaryEntry, ...reg.chronicle],
  });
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

export function evaluateSynergy(
  combinedRawDeltas: CoreFourMeters,
  afterBaseClamp: CoreFourMeters,
  recoveryTurnRequired: boolean
): SynergyEvaluationResult {
  const deltaValues = CORE_METER_KEYS.map((m) => combinedRawDeltas[m]);
  const netDeltaTotal = deltaValues.reduce((sum, v) => sum + v, 0);
  const positiveCount = deltaValues.filter((v) => v > 0).length;
  const minIndividualDelta = Math.min(...deltaValues);
  const maxIndividualDelta = Math.max(...deltaValues);
  const deltaSpread = maxIndividualDelta - minIndividualDelta;
  const minBaseMeterAfter = Math.min(...CORE_METER_KEYS.map((m) => afterBaseClamp[m]));

  if (recoveryTurnRequired) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: "Recovery turn active after Compound Collapse — Thriving Synergy blocked.",
    };
  }
  if (netDeltaTotal < 12) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: `Net meter delta (${netDeltaTotal}) is below +12 threshold.`,
    };
  }
  if (positiveCount < 3) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: `Only ${positiveCount}/4 meters gained positively (need at least 3).`,
    };
  }
  if (minIndividualDelta < -2) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: `Minimum meter delta (${minIndividualDelta}) is below -2 floor.`,
    };
  }
  if (deltaSpread > 18) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: `Meter delta spread (${deltaSpread}) exceeds 18 max.`,
    };
  }
  if (minBaseMeterAfter <= 45) {
    return {
      eligible: false,
      bonusPerMeter: 0,
      netDeltaTotal,
      minIndividualDelta,
      deltaSpread,
      minBaseMeterAfter,
      reason: `Lowest meter after base resolution (${minBaseMeterAfter}) must exceed 45.`,
    };
  }

  return {
    eligible: true,
    bonusPerMeter: 3,
    netDeltaTotal,
    minIndividualDelta,
    deltaSpread,
    minBaseMeterAfter,
    reason: "Balanced multi-meter consensus achieved (+3 all meters, +$15 stipend).",
  };
}

export function resolveCouncilDeliberation(
  save: LivingRealmSave,
  pkg: CouncilDeliberationPackage,
  selectionInput: CouncilSelectionInput
): DeliberationResolutionResult {
  const safeSave = hydrateRealmSave(save) ?? save;
  const wallet = safeSave.playerWallet ?? createDefaultPlayerWallet();

  if (selectionInput.deliberationId !== pkg.deliberationId) {
    return {
      ok: false,
      error: "Deliberation ID mismatch.",
      save,
      reward: {
        baseReward: 60,
        difficultyMultiplier: 1,
        economicMultiplier: 1,
        effortCostComponent: 0,
        synergyBonus: 0,
        collapsePenaltyMultiplier: 1,
        finalReward: 0,
        reasonCode: "REJECTED_INVALID",
      },
    };
  }

  if (wallet.completedDeliberationIds.includes(pkg.deliberationId)) {
    return {
      ok: false,
      error: "This council deliberation has already been resolved.",
      save,
      reward: {
        baseReward: 60,
        difficultyMultiplier: 1,
        economicMultiplier: 1,
        effortCostComponent: 0,
        synergyBonus: 0,
        collapsePenaltyMultiplier: 1,
        finalReward: 0,
        reasonCode: "REJECTED_DUPLICATE",
      },
    };
  }

  const rawSelections = selectionInput.selections as Record<string, unknown> | undefined;
  if (!rawSelections || typeof rawSelections !== "object") {
    return {
      ok: false,
      error: "Missing advisor selections.",
      save,
      reward: {
        baseReward: 60,
        difficultyMultiplier: 1,
        economicMultiplier: 1,
        effortCostComponent: 0,
        synergyBonus: 0,
        collapsePenaltyMultiplier: 1,
        finalReward: 0,
        reasonCode: "REJECTED_INVALID",
      },
    };
  }

  const expectedKeys: readonly CouncilAdvisorId[] = ["guild", "commons", "directorate"];
  const providedKeys = Object.keys(rawSelections);
  if (
    providedKeys.length !== 3 ||
    expectedKeys.some((k) => typeof rawSelections[k] !== "string" || !rawSelections[k])
  ) {
    return {
      ok: false,
      error: "Exactly one option must be selected for Guild, Commons, and Directorate.",
      save,
      reward: {
        baseReward: 60,
        difficultyMultiplier: 1,
        economicMultiplier: 1,
        effortCostComponent: 0,
        synergyBonus: 0,
        collapsePenaltyMultiplier: 1,
        finalReward: 0,
        reasonCode: "REJECTED_INVALID",
      },
    };
  }

  const resolvedOptions: CouncilOption[] = [];
  const seenOptionIds = new Set<string>();
  for (const advId of expectedKeys) {
    const advisor = pkg.advisors.find((a) => a.id === advId);
    if (!advisor) {
      return {
        ok: false,
        error: `Deliberation package missing advisor ${advId}.`,
        save,
        reward: {
          baseReward: 60,
          difficultyMultiplier: 1,
          economicMultiplier: 1,
          effortCostComponent: 0,
          synergyBonus: 0,
          collapsePenaltyMultiplier: 1,
          finalReward: 0,
          reasonCode: "REJECTED_INVALID",
        },
      };
    }
    const chosenId = rawSelections[advId] as string;
    const option = advisor.options.find((o) => o.id === chosenId);
    if (!option || option.advisorId !== advId || seenOptionIds.has(option.id)) {
      return {
        ok: false,
        error: `Invalid option "${chosenId}" for advisor ${advId}.`,
        save,
        reward: {
          baseReward: 60,
          difficultyMultiplier: 1,
          economicMultiplier: 1,
          effortCostComponent: 0,
          synergyBonus: 0,
          collapsePenaltyMultiplier: 1,
          finalReward: 0,
          reasonCode: "REJECTED_INVALID",
        },
      };
    }
    seenOptionIds.add(option.id);
    resolvedOptions.push(option);
  }

  const selectedTuple = resolvedOptions as [CouncilOption, CouncilOption, CouncilOption];
  let workingSave = structuredClone(safeSave);
  let reg = workingSave.regions[workingSave.activeRegionId];
  const regBeforeCash = reg.metrics.cash;
  const regBeforeWeather = reg.environment.weather;
  const regBeforeMetrics = { ...reg.metrics };
  const regBeforeEnv = { ...reg.environment };
  const regBeforeTier = reg.tier;
  const walletBeforeBalance = wallet.balance;
  const recoveryBefore = Boolean(reg.recoveryTurnRequired);

  // Apply secondary municipal effects cleanly (never debits playerWallet)
  let validatedProjectCost = 0;
  const secondaryNotes: string[] = [];
  const appliedChanges: AppliedSimulationChange[] = [];

  for (const opt of selectedTuple) {
    const fx = opt.secondaryEffects;
    if (!fx) continue;

    if (typeof fx.cashProjectCost === "number" && fx.cashProjectCost > 0) {
      const boundedCost = Math.min(1000, Math.round(fx.cashProjectCost));
      if (reg.metrics.cash >= boundedCost) {
        reg = {
          ...reg,
          metrics: applyMetricDeltas(reg.metrics, { cash: -boundedCost }),
        };
        workingSave = {
          ...workingSave,
          regions: { ...workingSave.regions, [reg.id]: reg },
        };
        validatedProjectCost += boundedCost;
        secondaryNotes.push(`-$${boundedCost} project outlay`);
        appliedChanges.push({
          kind: "treasury",
          label: `${opt.label} outlay`,
          detail: `Invested $${boundedCost} from municipal treasury.`,
          deltaText: `-$${boundedCost}`,
          tone: "neutral",
        });
      } else {
        secondaryNotes.push(`${opt.label}: deferred $${boundedCost} outlay (low cash)`);
        appliedChanges.push({
          kind: "deferred",
          label: `${opt.label} deferred`,
          detail: `Deferred $${boundedCost} project outlay because municipal cash ($${reg.metrics.cash}) was too low.`,
          deltaText: "$0",
          tone: "warning",
        });
      }
    }

    if (fx.constructFacility && fx.constructFacility !== "none") {
      const openParcel = reg.grid.find(
        (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
      );
      if (openParcel) {
        const tx = attemptConstructFacility(
          workingSave,
          openParcel.row,
          openParcel.col,
          fx.constructFacility
        );
        if (tx.ok) {
          workingSave = tx.save;
          reg = workingSave.regions[workingSave.activeRegionId];
          validatedProjectCost += tx.cost;
          secondaryNotes.push(
            `Built ${FACILITY_CATALOG[fx.constructFacility].label} (-$${tx.cost})`
          );
          appliedChanges.push({
            kind: "facility_built",
            label: `${FACILITY_CATALOG[fx.constructFacility].label} Built`,
            detail: `Constructed at parcel (${openParcel.row + 1},${openParcel.col + 1}) for $${tx.cost}.`,
            deltaText: `-$${tx.cost}`,
            tone: "positive",
          });
        } else {
          appliedChanges.push({
            kind: "deferred",
            label: `${FACILITY_CATALOG[fx.constructFacility].label} Deferred`,
            detail: `Could not construct facility (${tx.reason}).`,
            tone: "warning",
          });
        }
      } else {
        appliedChanges.push({
          kind: "deferred",
          label: `${FACILITY_CATALOG[fx.constructFacility].label} Deferred`,
          detail: "No open unlocked buildable parcel available at current tier.",
          tone: "warning",
        });
      }
    }

    if (fx.weatherShift && fx.weatherShift !== "unchanged") {
      const prevWeather = reg.environment.weather;
      reg = {
        ...reg,
        environment: { ...reg.environment, weather: fx.weatherShift },
      };
      workingSave = {
        ...workingSave,
        regions: { ...workingSave.regions, [reg.id]: reg },
      };
      secondaryNotes.push(`Weather -> ${fx.weatherShift}`);
      if (fx.weatherShift !== prevWeather) {
        appliedChanges.push({
          kind: "weather",
          label: "Weather Shifted",
          detail: `Regional weather shifted from ${regBeforeWeather} to ${fx.weatherShift}.`,
          deltaText: fx.weatherShift,
          tone:
            fx.weatherShift === "storm" ||
            fx.weatherShift === "flooding" ||
            fx.weatherShift === "smog" ||
            fx.weatherShift === "heatwave"
              ? "warning"
              : "neutral",
        });
      }
    }
  }

  // Step 1 & 2: Sum raw meter deltas across all 3 advisors BEFORE clamping
  const before: CoreFourMeters = { ...(reg.coreMeters ?? createDefaultCoreMeters()) };
  const combinedRawDeltas: CoreFourMeters = {
    environment:
      selectedTuple[0].meterDeltas.environment +
      selectedTuple[1].meterDeltas.environment +
      selectedTuple[2].meterDeltas.environment,
    publicHealth:
      selectedTuple[0].meterDeltas.publicHealth +
      selectedTuple[1].meterDeltas.publicHealth +
      selectedTuple[2].meterDeltas.publicHealth,
    prosperity:
      selectedTuple[0].meterDeltas.prosperity +
      selectedTuple[1].meterDeltas.prosperity +
      selectedTuple[2].meterDeltas.prosperity,
    order:
      selectedTuple[0].meterDeltas.order +
      selectedTuple[1].meterDeltas.order +
      selectedTuple[2].meterDeltas.order,
  };

  const afterBaseClamp: CoreFourMeters = {
    environment: clamp(before.environment + combinedRawDeltas.environment),
    publicHealth: clamp(before.publicHealth + combinedRawDeltas.publicHealth),
    prosperity: clamp(before.prosperity + combinedRawDeltas.prosperity),
    order: clamp(before.order + combinedRawDeltas.order),
  };

  // Step 3: Evaluate Thriving Synergy (all 6 conditions)
  const synergy = evaluateSynergy(
    combinedRawDeltas,
    afterBaseClamp,
    Boolean(reg.recoveryTurnRequired)
  );
  const afterSynergy: CoreFourMeters = synergy.eligible
    ? {
        environment: clamp(afterBaseClamp.environment + synergy.bonusPerMeter),
        publicHealth: clamp(afterBaseClamp.publicHealth + synergy.bonusPerMeter),
        prosperity: clamp(afterBaseClamp.prosperity + synergy.bonusPerMeter),
        order: clamp(afterBaseClamp.order + synergy.bonusPerMeter),
      }
    : { ...afterBaseClamp };

  // Step 4: Deterministic seeded crisis & Compound Collapse evaluation
  const simSeed = reg.simSeed || deriveDefaultSimSeed(reg.id, 1);
  const seedUsed = deriveDeterministicSeed(
    simSeed,
    reg.dayCount,
    pkg.deliberationId,
    "disaster"
  );
  const rng = mulberry32(seedUsed);

  const countLt25 = CORE_METER_KEYS.filter((m) => afterSynergy[m] < 25).length;
  const minAfterSynergy = Math.min(...CORE_METER_KEYS.map((m) => afterSynergy[m]));
  const compoundCollapseTriggered = countLt25 >= 2;

  const afterDisasters: CoreFourMeters = { ...afterSynergy };
  let nextEnv = { ...reg.environment };
  let nextMetrics = { ...reg.metrics };
  let nextGrid = reg.grid;

  const singleMeterDefs: Array<{
    meter: Exclude<CoreMeterKey, "prosperity">;
    disasterKind: DisasterRiskRoll["disasterKind"];
  }> = [
    { meter: "environment", disasterKind: "ecological" },
    { meter: "publicHealth", disasterKind: "health" },
    { meter: "order", disasterKind: "civic" },
  ];

  const riskRolls: DisasterRiskRoll[] = singleMeterDefs.map(({ meter, disasterKind }) => {
    const meterValue = afterSynergy[meter];
    const probability =
      meterValue >= 30
        ? 0
        : Math.max(0.35, Math.min(1.0, 0.35 + ((30 - meterValue) / 30) * 0.65));
    const roll = rng();
    const triggered = !compoundCollapseTriggered && probability > 0 && roll < probability;
    return {
      meter,
      meterValue,
      probability: Number(probability.toFixed(6)),
      roll: Number(roll.toFixed(6)),
      triggered,
      disasterKind,
    };
  });

  const disasterSummaryParts: string[] = [];
  let severity: 0 | 1 | 2 | 3 = 0;
  const damagedParcels: Array<{ row: number; col: number; facility: FacilityType }> = [];
  let nextRecoveryTurnRequired = Boolean(reg.recoveryTurnRequired);

  if (compoundCollapseTriggered) {
    severity =
      countLt25 >= 3 || minAfterSynergy < 15
        ? 3
        : minAfterSynergy < 20
          ? 2
          : 1;
    nextRecoveryTurnRequired = true;

    const parcelRng = mulberry32(
      deriveDeterministicSeed(simSeed, reg.dayCount, pkg.deliberationId, "collapse_parcels")
    );
    const candidates = reg.grid
      .filter(
        (b) =>
          b.unlocked &&
          b.quarter !== "civic_square" &&
          b.facility !== "none" &&
          !b.damaged
      )
      .slice();

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(parcelRng() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    const victims = candidates.slice(0, severity);
    if (victims.length > 0) {
      const victimKeys = new Set(victims.map((v) => `${v.row}:${v.col}`));
      nextGrid = reg.grid.map((b) =>
        victimKeys.has(`${b.row}:${b.col}`) ? { ...b, damaged: true } : b
      );
      for (const v of victims) {
        damagedParcels.push({ row: v.row, col: v.col, facility: v.facility });
      }
    }

    nextMetrics = applyMetricDeltas(nextMetrics, {
      stability: -(3 * severity),
      trust: -(3 * severity),
    });
    disasterSummaryParts.push(
      `Compound Collapse (Severity ${severity}, ${damagedParcels.length} damaged)`
    );
  } else {
    // Clear recoveryTurnRequired once fewer than 2 meters remain < 25
    if (nextRecoveryTurnRequired && countLt25 < 2) {
      nextRecoveryTurnRequired = false;
    }

    for (const r of riskRolls) {
      if (!r.triggered) continue;
      if (r.disasterKind === "ecological") {
        afterDisasters.environment = clamp(afterDisasters.environment - 4);
        nextEnv = applyEnvDeltas(nextEnv, { pollution: 8, greenery: -5 });
        disasterSummaryParts.push("Ecological Crisis (smog spike)");
      } else if (r.disasterKind === "health") {
        afterDisasters.publicHealth = clamp(afterDisasters.publicHealth - 4);
        nextEnv = applyEnvDeltas(nextEnv, { publicHealth: -6 });
        disasterSummaryParts.push("Public Health Surge");
      } else {
        afterDisasters.order = clamp(afterDisasters.order - 4);
        nextMetrics = applyMetricDeltas(nextMetrics, { stability: -5, trust: -5 });
        disasterSummaryParts.push("Civic Unrest");
      }
    }
  }

  // Gentle coherence sync from core meter changes to legacy city indicators (never alters coreMeters or cash)
  nextEnv = applyEnvDeltas(nextEnv, {
    pollution: Math.round(-(afterDisasters.environment - before.environment) * 0.4),
    publicHealth: Math.round((afterDisasters.publicHealth - before.publicHealth) * 0.5),
  });
  nextMetrics = applyMetricDeltas(nextMetrics, {
    momentum: Math.round((afterDisasters.prosperity - before.prosperity) * 0.4),
    stability: Math.round((afterDisasters.order - before.order) * 0.4),
    trust: Math.round(
      ((afterDisasters.publicHealth - before.publicHealth) +
        (afterDisasters.order - before.order)) *
        0.25
    ),
    reputation: synergy.eligible ? 4 : compoundCollapseTriggered ? -3 : 2,
  });

  const disasters: DisasterEvaluationResult = {
    seedUsed,
    riskRolls,
    compoundCollapseTriggered,
    severity,
    damagedParcels,
    recoveryTurnRequired: nextRecoveryTurnRequired,
  };

  // Step 5: Compute personal playerWallet payout (strictly separate from municipal treasury)
  const reward: PlayerRewardBreakdown = calculatePlayerReward({
    selectedOptions: selectedTuple,
    prosperityAfterDisasters: afterDisasters.prosperity,
    validatedProjectCost,
    synergyEligible: synergy.eligible,
    compoundCollapseTriggered,
  });

  const nowMs = Date.now();
  const ledgerEntry: RewardLedgerEntry = {
    deliberationId: pkg.deliberationId,
    day: reg.dayCount,
    amount: reward.finalReward,
    reasonCode: reward.reasonCode,
    timestamp: nowMs,
  };

  const nextWallet: PlayerWalletState = {
    balance: wallet.balance + reward.finalReward,
    totalEarned: wallet.totalEarned + reward.finalReward,
    completedDeliberationIds: [...wallet.completedDeliberationIds, pkg.deliberationId].slice(-200),
    ledger: [ledgerEntry, ...wallet.ledger].slice(0, 50),
  };

  const meterDiffSummary: CoreFourMeters = {
    environment: afterDisasters.environment - before.environment,
    publicHealth: afterDisasters.publicHealth - before.publicHealth,
    prosperity: afterDisasters.prosperity - before.prosperity,
    order: afterDisasters.order - before.order,
  };

  const formatSigned = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const disasterSummary =
    disasterSummaryParts.length > 0 ? disasterSummaryParts.join("; ") : null;

  const entryId = `chr_council_${nowMs}_${fnv1a32(pkg.deliberationId).toString(36).slice(0, 5)}`;
  const chosenStance = selectedTuple.map((o) => o.label).join(" · ");
  const advisorPushback = selectedTuple
    .map((o) => `${o.advisorId.toUpperCase()}: ${o.chronicleSnippet}`)
    .join(" | ");
  const consequenceSummary = [
    `Meters: Env ${formatSigned(meterDiffSummary.environment)}, Health ${formatSigned(meterDiffSummary.publicHealth)}, Pros ${formatSigned(meterDiffSummary.prosperity)}, Order ${formatSigned(meterDiffSummary.order)}`,
    synergy.eligible ? "Thriving Synergy (+3 all)" : null,
    disasterSummary,
    ...secondaryNotes,
    `Stipend: +$${reward.finalReward} (${reward.reasonCode})`,
  ]
    .filter(Boolean)
    .join(" · ");

  const chronicleEntry: ChronicleEntry = {
    id: entryId,
    day: reg.dayCount,
    timestamp: nowMs,
    regionId: reg.id,
    kind: "decree",
    question: pkg.question,
    chosenStance,
    advisorPushback,
    consequenceSummary,
    pillarDelta: {
      cash: -validatedProjectCost,
      reputation: nextMetrics.reputation - reg.metrics.reputation,
      momentum: nextMetrics.momentum - reg.metrics.momentum,
      stability: nextMetrics.stability - reg.metrics.stability,
      trust: nextMetrics.trust - reg.metrics.trust,
    },
    factionDelta: {},
  };

  const updatedReg: CityRegionState = {
    ...reg,
    metrics: nextMetrics,
    environment: nextEnv,
    grid: nextGrid,
    coreMeters: afterDisasters,
    recoveryTurnRequired: nextRecoveryTurnRequired,
    chronicle: [chronicleEntry, ...reg.chronicle],
  };

  const finalizedSave = finalizeRegionUpdate(workingSave, updatedReg);
  const quota = refreshDailyQuota(finalizedSave.quota);

  const finalSave: LivingRealmSave = {
    ...finalizedSave,
    version: 3,
    quota: finalizedSave.judgeDemoMode
      ? quota
      : { ...quota, questionsUsed: quota.questionsUsed + 1 },
    playerWallet: nextWallet,
    lastSavedAt: nowMs,
  };

  const meters: MeterResolutionResult = {
    before,
    combinedRawDeltas,
    afterBaseClamp,
    afterSynergy,
    afterDisasters,
  };

  const chronicleRecord: ChronicleTransactionRecord = {
    entryId,
    deliberationId: pkg.deliberationId,
    question: pkg.question,
    selectedOptionLabels: {
      guild: selectedTuple[0].label,
      commons: selectedTuple[1].label,
      directorate: selectedTuple[2].label,
    },
    meterDeltaSummary: meterDiffSummary,
    synergyTriggered: synergy.eligible,
    disasterSummary,
    playerRewardEarned: reward.finalReward,
    treasuryCashDelta: -validatedProjectCost,
  };

  const meterLabels: Record<CoreMeterKey, string> = {
    environment: "Environment",
    publicHealth: "Public Health",
    prosperity: "Prosperity",
    order: "Order",
  };
  for (const key of CORE_METER_KEYS) {
    const diff = afterDisasters[key] - before[key];
    appliedChanges.push({
      kind: "meter",
      label: meterLabels[key],
      detail: `${meterLabels[key]} moved from ${before[key]} to ${afterDisasters[key]} (${formatSigned(diff)}).`,
      deltaText: formatSigned(diff),
      tone: diff > 0 ? "positive" : diff < 0 ? "negative" : "neutral",
    });
  }

  if (synergy.eligible) {
    appliedChanges.push({
      kind: "synergy",
      label: "Thriving Synergy",
      detail: synergy.reason,
      deltaText: "+3 all",
      tone: "positive",
    });
  }

  for (const r of riskRolls) {
    if (!r.triggered) continue;
    const crisisTitle =
      r.disasterKind === "ecological"
        ? "Ecological Crisis"
        : r.disasterKind === "health"
          ? "Public Health Surge"
          : "Civic Unrest";
    appliedChanges.push({
      kind: "crisis",
      label: crisisTitle,
      detail: `${crisisTitle} triggered (${r.meter} at ${r.meterValue} before penalty).`,
      deltaText: `-4 ${meterLabels[r.meter]}`,
      tone: "negative",
    });
  }

  if (compoundCollapseTriggered) {
    appliedChanges.push({
      kind: "collapse",
      label: `Compound Collapse (Severity ${severity})`,
      detail:
        damagedParcels.length > 0
          ? `Multiple meters fell below 25. Damaged ${damagedParcels
              .map((p) => `${FACILITY_CATALOG[p.facility as Exclude<FacilityType, "none">]?.label ?? p.facility} (${p.row + 1},${p.col + 1})`)
              .join(", ")} (50% output until repaired).`
          : "Multiple meters fell below 25, reducing Stability & Trust and triggering Recovery Turn.",
      deltaText: `Severity ${severity}`,
      tone: "negative",
    });
  } else if (recoveryBefore && !nextRecoveryTurnRequired) {
    appliedChanges.push({
      kind: "recovery",
      label: "Recovery Completed",
      detail: "Recovery Turn requirement cleared as fewer than two Core Meters remain below 25.",
      tone: "positive",
    });
  }

  const finalReg = finalizedSave.regions[finalizedSave.activeRegionId];
  const totalTreasuryDelta = finalReg.metrics.cash - regBeforeCash;
  appliedChanges.push({
    kind: "treasury",
    label: "Municipal Treasury",
    detail:
      totalTreasuryDelta === 0
        ? `Municipal Treasury held steady at $${finalReg.metrics.cash}.`
        : `Municipal Treasury shifted from $${regBeforeCash} to $${finalReg.metrics.cash}.`,
    deltaText: totalTreasuryDelta >= 0 ? `+$${totalTreasuryDelta}` : `-$${Math.abs(totalTreasuryDelta)}`,
    tone: totalTreasuryDelta > 0 ? "positive" : totalTreasuryDelta < 0 ? "warning" : "neutral",
  });

  appliedChanges.push({
    kind: "wallet",
    label: "Council Performance Bonus",
    detail: `Civic council bonus updated from $${walletBeforeBalance} to $${nextWallet.balance} (${reward.reasonCode}).`,
    deltaText: `+$${reward.finalReward}`,
    tone: "positive",
  });

  const legacyDiffs: string[] = [];
  const pollDiff = finalReg.environment.pollution - regBeforeEnv.pollution;
  const legHealthDiff = finalReg.environment.publicHealth - regBeforeEnv.publicHealth;
  const momDiff = finalReg.metrics.momentum - regBeforeMetrics.momentum;
  const stabDiff = finalReg.metrics.stability - regBeforeMetrics.stability;
  const trustDiff = finalReg.metrics.trust - regBeforeMetrics.trust;
  const repDiff = finalReg.metrics.reputation - regBeforeMetrics.reputation;
  if (pollDiff !== 0) legacyDiffs.push(`Smog ${formatSigned(pollDiff)}%`);
  if (legHealthDiff !== 0) legacyDiffs.push(`Env Health ${formatSigned(legHealthDiff)}%`);
  if (momDiff !== 0) legacyDiffs.push(`Momentum ${formatSigned(momDiff)}`);
  if (stabDiff !== 0) legacyDiffs.push(`Stability ${formatSigned(stabDiff)}`);
  if (trustDiff !== 0) legacyDiffs.push(`Trust ${formatSigned(trustDiff)}`);
  if (repDiff !== 0) legacyDiffs.push(`Reputation ${formatSigned(repDiff)}`);
  if (finalReg.tier !== regBeforeTier) legacyDiffs.push(`City Tier ${regBeforeTier} -> ${finalReg.tier}`);

  if (legacyDiffs.length > 0) {
    appliedChanges.push({
      kind: "legacy_metric",
      label: "City Indicators",
      detail: legacyDiffs.join(" · "),
      tone: "neutral",
    });
  }

  return {
    ok: true,
    save: finalSave,
    meters,
    synergy,
    disasters,
    reward,
    chronicleRecord,
    appliedChanges,
  };
}

export function getDistrictUpgradeValidation(
  region: CityRegionState,
  category: UpgradeCategory
): {
  permitted: boolean;
  level: number;
  cost: number;
  requiredInfraLevel: number;
  reason: string | null;
} {
  const level = region.upgrades[category] ?? 0;
  const cost = getUpgradeCost(region, category);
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
    category === "transit"
      ? getTransitUpgradeRequiredInfra(nextLevel)
      : category === "schools" && nextLevel >= 3
        ? 1
        : 0;
  if (requiredInfraLevel > region.upgrades.infrastructure) {
    return {
      permitted: false,
      level,
      cost,
      requiredInfraLevel,
      reason: `Requires Infrastructure Level ${requiredInfraLevel}`,
    };
  }

  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      level,
      cost,
      requiredInfraLevel,
      reason: `Need $${cost} (short $${cost - region.metrics.cash})`,
    };
  }
  return { permitted: true, level, cost, requiredInfraLevel, reason: null };
}

export function buildJudgePresetSave(tier: JudgeShowcaseTierId): LivingRealmSave {
  let save = {
    ...createDefaultRealmSave({
      name: "Judge Showcase",
      title: `Tier ${tier} Preview`,
      principle: "pragmatic_strategist",
    }),
    judgeDemoMode: true,
  };

  if (tier === 1) {
    return save;
  }

  const applyFacilityBuildList = (
    builds: Array<{ row: number; col: number; facility: Exclude<FacilityType, "none">; level?: BuildingLevel }>
  ) => {
    const reg = save.regions[save.activeRegionId];
    const nextGrid = reg.grid.map((b) => {
      const match = builds.find((item) => item.row === b.row && item.col === b.col);
      if (!match) return b;
      return {
        ...b,
        facility: match.facility,
        facilityLevel: match.level ?? (1 as BuildingLevel),
      };
    });
    save = finalizeRegionUpdate(save, { ...reg, grid: nextGrid });
  };

  if (tier === 2) {
    const reg = save.regions[save.activeRegionId];
    save = finalizeRegionUpdate(save, {
      ...reg,
      dayCount: 6,
      metrics: { cash: 920, reputation: 48, momentum: 60, stability: 62, trust: 61 },
      coreMeters: { environment: 58, publicHealth: 64, prosperity: 62, order: 60 },
      environment: { ...reg.environment, pollution: 26, publicHealth: 66, greenery: 58, waterSecurity: 68, energySecurity: 66 },
      upgrades: { infrastructure: 1, transit: 1, workers: 1, schools: 1 },
      hiredWorkers: 12,
      extraVehicles: 4,
      population: { ...reg.population, total: 96 },
    });
    applyFacilityBuildList([
      { row: 3, col: 4, facility: "market", level: 2 },
      { row: 3, col: 5, facility: "solar_array", level: 1 },
      { row: 3, col: 7, facility: "housing", level: 2 },
      { row: 4, col: 7, facility: "housing", level: 2 },
      { row: 6, col: 4, facility: "clinic", level: 1 },
      { row: 7, col: 6, facility: "school", level: 1 },
      { row: 8, col: 4, facility: "recycling", level: 1 },
    ]);
    return save;
  }

  if (tier === 3) {
    const reg = save.regions[save.activeRegionId];
    save = finalizeRegionUpdate(save, {
      ...reg,
      dayCount: 14,
      metrics: { cash: 1850, reputation: 88, momentum: 72, stability: 71, trust: 74 },
      coreMeters: { environment: 70, publicHealth: 76, prosperity: 75, order: 72 },
      environment: { ...reg.environment, pollution: 22, publicHealth: 76, greenery: 68, waterSecurity: 78, energySecurity: 76 },
      upgrades: { infrastructure: 2, transit: 3, workers: 2, schools: 2 },
      hiredWorkers: 24,
      extraVehicles: 8,
      population: { ...reg.population, total: 148 },
    });
    applyFacilityBuildList([
      { row: 3, col: 4, facility: "market", level: 2 },
      { row: 3, col: 5, facility: "solar_array", level: 2 },
      { row: 4, col: 4, facility: "market", level: 3 },
      { row: 4, col: 5, facility: "workshop", level: 2 },
      { row: 3, col: 7, facility: "housing", level: 2 },
      { row: 4, col: 7, facility: "housing", level: 3 },
      { row: 4, col: 8, facility: "housing", level: 2 },
      { row: 6, col: 4, facility: "clinic", level: 2 },
      { row: 7, col: 6, facility: "school", level: 2 },
      { row: 7, col: 3, facility: "water_plant", level: 2 },
      { row: 7, col: 4, facility: "park", level: 2 },
      { row: 7, col: 7, facility: "transit_hub", level: 2 },
      { row: 8, col: 4, facility: "recycling", level: 2 },
      { row: 8, col: 5, facility: "park", level: 2 },
      { row: 2, col: 4, facility: "solar_array", level: 2 },
      { row: 2, col: 7, facility: "housing", level: 2 },
      { row: 6, col: 9, facility: "transit_hub", level: 2 },
      { row: 9, col: 4, facility: "park", level: 1 },
      { row: 9, col: 7, facility: "market", level: 2 },
    ]);
    return save;
  }

  // Tier 4 — Max Progression Town
  const reg = save.regions[save.activeRegionId];
  save = finalizeRegionUpdate(save, {
    ...reg,
    dayCount: 24,
    metrics: { cash: 4200, reputation: 155, momentum: 86, stability: 84, trust: 88 },
    coreMeters: { environment: 84, publicHealth: 88, prosperity: 90, order: 86 },
    environment: { ...reg.environment, pollution: 15, publicHealth: 88, greenery: 82, waterSecurity: 90, energySecurity: 92, floodRisk: 14 },
    upgrades: { infrastructure: 4, transit: 4, workers: 4, schools: 4 },
    hiredWorkers: 42,
    extraVehicles: 12,
    population: { ...reg.population, total: 240 },
  });
  applyFacilityBuildList([
    { row: 3, col: 4, facility: "market", level: 3 },
    { row: 3, col: 5, facility: "solar_array", level: 3 },
    { row: 4, col: 4, facility: "market", level: 3 },
    { row: 4, col: 5, facility: "workshop", level: 3 },
    { row: 3, col: 7, facility: "housing", level: 3 },
    { row: 4, col: 7, facility: "housing", level: 3 },
    { row: 4, col: 8, facility: "housing", level: 3 },
    { row: 6, col: 4, facility: "clinic", level: 3 },
    { row: 7, col: 6, facility: "school", level: 3 },
    { row: 7, col: 3, facility: "water_plant", level: 3 },
    { row: 7, col: 4, facility: "park", level: 3 },
    { row: 7, col: 7, facility: "transit_hub", level: 3 },
    { row: 8, col: 4, facility: "recycling", level: 3 },
    { row: 8, col: 5, facility: "park", level: 3 },
    { row: 8, col: 7, facility: "workshop", level: 3 },
    { row: 2, col: 4, facility: "solar_array", level: 3 },
    { row: 2, col: 7, facility: "housing", level: 3 },
    { row: 2, col: 8, facility: "housing", level: 3 },
    { row: 6, col: 9, facility: "transit_hub", level: 3 },
    { row: 9, col: 4, facility: "park", level: 3 },
    { row: 9, col: 7, facility: "market", level: 3 },
    { row: 1, col: 3, facility: "solar_array", level: 2 },
    { row: 1, col: 8, facility: "housing", level: 3 },
    { row: 8, col: 2, facility: "water_plant", level: 3 },
    { row: 9, col: 8, facility: "school", level: 3 },
    { row: 4, col: 2, facility: "clinic", level: 2 },
    { row: 10, col: 5, facility: "park", level: 2 },
    { row: 10, col: 7, facility: "transit_hub", level: 2 },
  ]);
  return save;
}

export function buildPowerCrisisDemoSave(): LivingRealmSave {
  const base = createDefaultRealmSave({
    name: "Triage Mayor",
    title: "Crisis Intervention Demo",
    principle: "pragmatic_strategist",
  });
  const reg = base.regions[base.activeRegionId];
  // Configure workshops so power demand exceeds 75 supply -> -10 P deficit!
  const nextGrid = reg.grid.map((b) => {
    if (b.row === 4 && b.col === 5) {
      return { ...b, facility: "workshop" as FacilityType, facilityLevel: 2 as BuildingLevel };
    }
    if (b.row === 8 && b.col === 7) {
      return { ...b, facility: "workshop" as FacilityType, facilityLevel: 2 as BuildingLevel };
    }
    if (b.row === 3 && b.col === 5) {
      return { ...b, facility: "workshop" as FacilityType, facilityLevel: 1 as BuildingLevel };
    }
    if (b.row === 3 && b.col === 4) {
      return { ...b, facility: "workshop" as FacilityType, facilityLevel: 1 as BuildingLevel };
    }
    return b;
  });
  const { services, workforce } = computeRegionServicesAndWorkforce(
    nextGrid,
    reg.population.total,
    reg.upgrades,
    reg.hiredWorkers ?? 0
  );
  return finalizeRegionUpdate(base, {
    ...reg,
    dayCount: 3,
    metrics: { ...reg.metrics, cash: 520 },
    grid: nextGrid,
    services,
    workforce,
  });
}

function hydratePlayerWallet(raw?: Partial<PlayerWalletState> | null): PlayerWalletState {
  if (!raw || typeof raw !== "object") {
    return createDefaultPlayerWallet();
  }
  const balance =
    typeof raw.balance === "number" && Number.isFinite(raw.balance)
      ? Math.max(0, Math.round(raw.balance))
      : 0;
  const totalEarned =
    typeof raw.totalEarned === "number" && Number.isFinite(raw.totalEarned)
      ? Math.max(balance, Math.round(raw.totalEarned))
      : balance;
  const completedDeliberationIds = Array.isArray(raw.completedDeliberationIds)
    ? raw.completedDeliberationIds.filter((id): id is string => typeof id === "string")
    : [];
  const ledger = Array.isArray(raw.ledger)
    ? raw.ledger.filter(
        (item): item is RewardLedgerEntry =>
          Boolean(item) &&
          typeof item.deliberationId === "string" &&
          typeof item.amount === "number" &&
          Number.isFinite(item.amount)
      )
    : [];
  return {
    balance,
    totalEarned,
    completedDeliberationIds,
    ledger,
  };
}

export function hydrateRealmSave(raw: unknown): LivingRealmSave | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<LivingRealmSave>;
  if ((parsed.version !== 2 && parsed.version !== 3) || !parsed.regions?.sunlit_valley) {
    return null;
  }

  const createdAt =
    typeof parsed.governor?.createdAt === "number" && Number.isFinite(parsed.governor.createdAt)
      ? parsed.governor.createdAt
      : Date.now();
  const baseDefaults = createDefaultRealmSave(parsed.governor);

  const regions = {
    sunlit_valley: hydrateRegion(parsed.regions.sunlit_valley),
    coastal_harbor: hydrateRegion(
      parsed.regions.coastal_harbor ?? baseDefaults.regions.coastal_harbor
    ),
    alpine_hub: hydrateRegion(
      parsed.regions.alpine_hub ?? baseDefaults.regions.alpine_hub
    ),
    arid_oasis: hydrateRegion(
      parsed.regions.arid_oasis ?? baseDefaults.regions.arid_oasis
    ),
  } satisfies Record<RegionId, CityRegionState>;

  const requestedRegionId = parsed.activeRegionId;
  const supportedRegionIds: readonly RegionId[] = [
    "sunlit_valley",
    "coastal_harbor",
    "alpine_hub",
    "arid_oasis",
  ];
  const activeRegionId =
    typeof requestedRegionId === "string" &&
    supportedRegionIds.includes(requestedRegionId as RegionId) &&
    regions[requestedRegionId as RegionId].unlocked
      ? (requestedRegionId as RegionId)
      : "sunlit_valley";

  return {
    version: 3,
    activeRegionId,
    governor: parsed.governor
      ? {
          name: parsed.governor.name || "Governor",
          title: parsed.governor.title || "Steward of the Realm",
          principle: parsed.governor.principle ?? "pragmatic_strategist",
          createdAt,
        }
      : baseDefaults.governor,
    quota: parsed.quota ? refreshDailyQuota(parsed.quota) : baseDefaults.quota,
    judgeDemoMode: Boolean(parsed.judgeDemoMode),
    regions,
    playerWallet: hydratePlayerWallet(parsed.playerWallet),
    lastSavedAt:
      typeof parsed.lastSavedAt === "number" && Number.isFinite(parsed.lastSavedAt)
        ? parsed.lastSavedAt
        : Date.now(),
  };
}

export function loadRealmSave(): LivingRealmSave {
  try {
    if (typeof localStorage === "undefined") return createDefaultRealmSave();
    const raw = localStorage.getItem(REALM_SAVE_KEY);
    if (!raw) return createDefaultRealmSave();
    const parsed = JSON.parse(raw) as unknown;
    return hydrateRealmSave(parsed) ?? createDefaultRealmSave();
  } catch {
    return createDefaultRealmSave();
  }
}

export function persistRealmSave(save: LivingRealmSave): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      REALM_SAVE_KEY,
      JSON.stringify({ ...save, version: 3, lastSavedAt: Date.now() })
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
    const parsed = JSON.parse(rawJson) as unknown;
    const hydrated = hydrateRealmSave(parsed);
    if (!hydrated) return null;
    const stamped: LivingRealmSave = { ...hydrated, lastSavedAt: Date.now() };
    persistRealmSave(stamped);
    return stamped;
  } catch {
    return null;
  }
}
