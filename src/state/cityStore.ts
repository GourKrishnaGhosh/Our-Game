import type {
  AirportFootprint,
  BuildingLevel,
  AviationSummary,
  ChronicleEntry,
  CityBlock,
  CityEconomySummary,
  CityRegionState,
  CityServicesState,
  CityTier,
  CivicContract,
  CoreMetrics,
  EnvironmentState,
  FacilityCategory,
  FacilityType,
  LivingRealmSave,
  MayorProfile,
  MissionState,
  PopulationState,
  QuarterId,
  RoadCategory,
  RoadSegmentRecord,
  RegionId,
  TownPresetTierId,
  TransitState,
  UpgradeCategory,
  WeatherCatalogEntry,
  WeatherType,
  WorkforceState,
} from "../types/city.ts";
import { createStarterRequestsForRegion } from "./communityRequests.ts";
import {
  analyzeRoadNetwork,
  collectOccupiedAirportInteriorEdges,
  generateStarterRoadsForTier,
  getAirportFootprintDimensions,
  getAirportFootprintParcels,
  getAirportInteriorEdgeIds,
  getAirportPerimeterEdgeIds,
  isAirportAnchorBlock,
  normalizeRoadSegments,
  ROAD_CATEGORY_RANK,
  ROAD_CATEGORY_SPECS,
  buildRoadPathSegments,
  type RoadNodeCoord,
} from "./roadNetwork.ts";

export const REALM_SAVE_KEY = "newleaf_town_save_v4";
export const LEGACY_REALM_SAVE_KEY = "the_war_room_realm_save_v3";

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deriveDefaultSimSeed(regionId: RegionId, createdAt: number): number {
  return fnv1a32(`${regionId}:${Math.trunc(createdAt)}`);
}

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
  road: {
    id: "road",
    label: "Road Connector",
    category: "utilities",
    cost: 75,
    dailyUpkeep: 2,
    dailyRevenue: 5,
    housingBonus: 0,
    jobsBonus: 2,
    healthcareCapacity: 0,
    educationCapacity: 0,
    waterSupply: 0,
    waterDemand: 1,
    powerSupply: 0,
    powerDemand: 1,
    requiredWorkers: 2,
    requiredSkilledWorkers: 0,
    minTier: 1,
    envDelta: { pollution: 1, greenery: -1 },
    metricBonus: { momentum: 2 },
    purpose: "Extends paved road networks and pedestrian walkways to connect new development blocks.",
    benefits: ["+2 Transit Flow", "+$5/day ticket fees", "+2 Momentum"],
    requirementsLabel: "Unlocked parcel · Connects adjacent roads",
    summary: "Extends road network and improves transport flow",
  },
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
    minTier: 2,
    envDelta: { pollution: 6 },
    metricBonus: { momentum: 8, reputation: 8 },
    purpose: "Multi-parcel aviation hub linking regional aircraft to your town.",
    benefits: ["+24 Jobs · +$95/day aviation income", "+8 Momentum · +8 Reputation"],
    requirementsLabel: "2×2 clear unlocked parcels · Connected perimeter road · 6 Water · 10 Power",
    summary: "2×2 regional aviation hub with air-traffic income and jobs",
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
  road: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.4, revMult: 1.75, housingMult: 1, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.2, powerDemMult: 1.2, workerMult: 1.2, skilledMin: 0, note: "Paved boulevard expansion with shade trees" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.85, revMult: 2.5, housingMult: 1, jobsMult: 2.0, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.4, powerDemMult: 1.4, workerMult: 1.5, skilledMin: 0, note: "Grand cobblestone avenue with streetlamps" },
  },
  housing: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.4, revMult: 1.72, housingMult: 1.7, jobsMult: 1.5, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.4, powerDemMult: 1.4, workerMult: 1.5, skilledMin: 1, note: "Low-rise residential homes (+44 housing)" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.9, revMult: 2.55, housingMult: 2.6, jobsMult: 2.0, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.85, powerDemMult: 1.85, workerMult: 2.0, skilledMin: 2, note: "Compact low-rise neighborhood (+68 housing)" },
  },
  market: {
    l2: { costMult: 0.75, requiredInfra: 1, upkeepMult: 1.45, revMult: 1.75, housingMult: 1, jobsMult: 1.6, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.4, workerMult: 1.45, skilledMin: 3, note: "Covered arcade & trade exchange (+$3.9/sec)" },
    l3: { costMult: 1.15, requiredInfra: 2, upkeepMult: 1.95, revMult: 2.55, housingMult: 1, jobsMult: 2.3, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.75, powerDemMult: 1.8, workerMult: 1.9, skilledMin: 6, note: "Grand regional marketplace (+$5.6/sec)" },
  },
  workshop: {
    l2: { costMult: 0.8, requiredInfra: 1, upkeepMult: 1.5, revMult: 1.78, housingMult: 1, jobsMult: 1.7, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.45, powerDemMult: 1.55, workerMult: 1.5, skilledMin: 6, note: "Mechanized tooling bay (+34 jobs, +$5.2/sec)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 2.05, revMult: 2.68, housingMult: 1, jobsMult: 2.4, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.95, powerDemMult: 2.1, workerMult: 2.0, skilledMin: 10, note: "Precision engineering works (+48 jobs, +$7.8/sec)" },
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
    l2: { costMult: 0.78, requiredInfra: 1, upkeepMult: 1.45, revMult: 1.8, housingMult: 1, jobsMult: 1.6, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.35, powerDemMult: 1.45, workerMult: 1.45, skilledMin: 4, note: "Multi-bay commuter interchange (+$1.8/sec)" },
    l3: { costMult: 1.2, requiredInfra: 3, upkeepMult: 1.95, revMult: 2.75, housingMult: 1, jobsMult: 2.4, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 1.75, powerDemMult: 1.9, workerMult: 1.95, skilledMin: 7, note: "Central rail & bus concourse (+$2.8/sec)" },
  },
  airport: {
    l2: { costMult: 2.2, requiredInfra: 1, upkeepMult: 2.05, revMult: 2.26, housingMult: 1, jobsMult: 2.25, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 2, powerDemMult: 2, workerMult: 2.12, skilledMin: 12, note: "International Airport (3×2) with expanded terminal, cargo and helicopter operations" },
    l3: { costMult: 2.2, requiredInfra: 1, upkeepMult: 2.05, revMult: 2.26, housingMult: 1, jobsMult: 2.25, careMult: 1, eduMult: 1, waterSupMult: 1, powerSupMult: 1, waterDemMult: 2, powerDemMult: 2, workerMult: 2.12, skilledMin: 12, note: "International Airport (maximum level)" },
  },
};

export function getFacilityMaxLevel(facility: Exclude<FacilityType, "none">): BuildingLevel {
  return facility === "airport" ? 2 : MAX_BUILDING_LEVEL;
}

export function getFacilityLevelStats(
  facility: Exclude<FacilityType, "none">,
  level: BuildingLevel = 1
): FacilityLevelStats {
  const base = FACILITY_CATALOG[facility];
  if (level <= 1) {
    return {
      level: 1,
      upgradeCost: base.cost,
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
    upgradeCost: Math.round(base.cost * profile.costMult),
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

function getAviationSummary(grid: CityBlock[]): AviationSummary {
  const airports = grid.filter((block) => isAirportAnchorBlock(block));
  const regionalCount = airports.filter((block) => (block.facilityLevel ?? 1) === 1).length;
  const internationalCount = airports.length - regionalCount;
  return {
    airportCount: airports.length,
    regionalCount,
    internationalCount,
    activeAircraft: regionalCount * 2 + internationalCount * 3,
    activeHelicopters: 0,
    dailyAviationRevenue: airports.reduce(
      (sum, block) =>
        sum + getFacilityLevelStats("airport", block.facilityLevel ?? 1).dailyRevenue,
      0
    ),
    passengerCapacity: regionalCount * 90 + internationalCount * 260,
  };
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
    label: "Local Scooters, Pickups & Buses",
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
  workerEfficiency: number,
  extraVehicles = 0,
  roadNetwork?: CityRegionState["roadNetwork"]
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
    safeExtra * 28 +
    Math.min(240, Math.floor((roadNetwork?.connectedCapacity ?? 0) / 35));
  const roadReliabilityBonus = Math.min(10, Math.floor((roadNetwork?.transitBonus ?? 0) / 45));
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
      roadReliabilityBonus +
      Math.round((workerEfficiency - 70) * 0.25) -
      weatherReliabilityPenalty,
    25,
    100
  );
  const dailyTransitRevenue = Math.round(
    (tierSpec.revenuePerLevel +
      hubCount * 10 +
      Math.floor((roadNetwork?.transitBonus ?? 0) / 20) +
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
    shortfallNotes.push(`Needs repairs (running at 50%) — fix for $${repairCost}`);
    efficiency = Math.min(efficiency, 50);
    status = "damaged";
  }

  const powerDeficit =
    powerSurplus < 0 && block.facility !== "solar_array" && stats.powerDemand > 0;
  if (powerDeficit) {
    shortfallNotes.push(`Low town power (${Math.abs(powerSurplus)} short)`);
    efficiency = Math.min(efficiency, 72);
    if (status === "operational") status = "brownout";
  }

  const waterDeficit =
    waterSurplus < 0 && block.facility !== "water_plant" && stats.waterDemand > 0;
  if (waterDeficit) {
    shortfallNotes.push(`Low town water (${Math.abs(waterSurplus)} short)`);
    efficiency = Math.min(efficiency, 76);
    if (status === "operational") status = "water_shortage";
  }

  const skilledShortfall =
    wf &&
    (wf.workerEfficiency < 90 ||
      (stats.requiredSkilledWorkers > 0 && wf.skilledWorkers < stats.requiredSkilledWorkers));
  if (skilledShortfall && wf) {
    shortfallNotes.push(
      `Needs more trained workers (${wf.skilledWorkers}/${wf.requiredSkilledWorkers} skilled)`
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
} {
  let totalBuilt = 0;
  let operational = 0;
  let damaged = 0;
  let understaffed = 0;
  let brownout = 0;
  let waterShortage = 0;

  for (const b of region.grid) {
    if (!b.unlocked || b.quarter === "civic_square" || b.facility === "none") continue;
    totalBuilt++;
    const report = getFacilityOperationalReport(region, b);
    if (report.operationalStatus === "operational") operational++;
    else if (report.operationalStatus === "damaged") damaged++;
    else if (report.operationalStatus === "understaffed") understaffed++;
    else if (report.operationalStatus === "brownout") brownout++;
    else if (report.operationalStatus === "water_shortage") waterShortage++;
  }

  return {
    totalBuilt,
    operational,
    damaged,
    understaffed,
    brownout,
    waterShortage,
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

  const parcelRoadAccess = analyzeRoadNetwork(region.grid, region.roads).parcelAccess.get(
    `${block.row},${block.col}`
  );
  const highestRoadCategory = parcelRoadAccess?.highestCategory;
  const roadTier: ParcelInfrastructureReport["roadTier"] =
    !block.unlocked || !parcelRoadAccess?.isConnectedToNetwork
      ? "Unpaved Outskirts"
      : highestRoadCategory === "boulevard" || highestRoadCategory === "transit"
        ? "Civic Boulevard"
        : highestRoadCategory === "collector"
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
  if (parcelRoadAccess?.isConnectedToNetwork && synergyNotes.length === 0) {
    synergyNotes.push("Connected to municipal street grid");
  }

  return {
    roadTier,
    hasRoadAccess: parcelRoadAccess?.isConnectedToNetwork ?? false,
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
      reason: `Outer meadow — reach Town Level ${getBlockUnlockTier(block.row, block.col)} to unlock`,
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
  if (block.airportFootprint || facility === "airport") {
    return {
      permitted: false,
      reason: "Airport parcels are multi-cell developments; use the Airport placement tool",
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
      reason: `Requires Town Level ${spec.minTier}`,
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

  const roadAccess = analyzeRoadNetwork(region.grid, region.roads).parcelAccess.get(
    `${block.row},${block.col}`
  );
  if (roadAccess && !roadAccess.isConnectedToNetwork) {
    return {
      permitted: false,
      reason: "Requires a connected road at the parcel edge",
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
  const maxLevel = getFacilityMaxLevel(block.facility);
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
      reason: `Fully Upgraded (Level ${maxLevel} Max)`,
    };
  }

  const nextLevel = (currentLevel + 1) as BuildingLevel;
  const currStats = getFacilityLevelStats(block.facility, currentLevel);
  const nextStats = getFacilityLevelStats(block.facility, nextLevel);
  const cost = nextStats.upgradeCost;
  if (block.facility === "airport" && nextLevel === 2) {
    const currentFootprint = block.airportFootprint ?? {
      anchorRow: block.row,
      anchorCol: block.col,
      ...getAirportFootprintDimensions(1),
      rotationQuarter: 0 as const,
    };
    const nextFootprint: AirportFootprint = {
      anchorRow: block.row,
      anchorCol: block.col,
      ...getAirportFootprintDimensions(2, currentFootprint.rotationQuarter),
      rotationQuarter: currentFootprint.rotationQuarter,
    };
    const currentKeys = new Set(
      getAirportFootprintParcels(currentFootprint).map(({ row, col }) => `${row},${col}`)
    );
    const expandedParcels = getAirportFootprintParcels(nextFootprint);
    if (
      expandedParcels.some(
        ({ row, col }) =>
          row < 0 ||
          row >= 12 ||
          col < 0 ||
          col >= 12 ||
          (() => {
            const parcel = region.grid.find((item) => item.row === row && item.col === col);
            return (
              !parcel ||
              !parcel.unlocked ||
              parcel.quarter === "civic_square" ||
              (!currentKeys.has(`${row},${col}`) &&
                (parcel.facility !== "none" || Boolean(parcel.airportFootprint)))
            );
          })()
      )
    ) {
      return {
        status: "locked_prereq",
        permitted: false,
        currentLevel,
        nextLevel,
        cost,
        requiredInfraLevel: nextStats.requiredInfraLevel,
        requiredWorkers: nextStats.requiredWorkers,
        requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
        reason: "International upgrade needs a clear, unlocked 3×2 extension",
      };
    }
    const roadAnalysis = analyzeRoadNetwork(region.grid, region.roads);
    const connectedPerimeter = getAirportPerimeterEdgeIds(nextFootprint).filter((id) =>
      roadAnalysis.connectedSegmentIds.has(id)
    );
    if (connectedPerimeter.length < 2) {
      return {
        status: "locked_prereq",
        permitted: false,
        currentLevel,
        nextLevel,
        cost,
        requiredInfraLevel: nextStats.requiredInfraLevel,
        requiredWorkers: nextStats.requiredWorkers,
        requiredSkilledWorkers: nextStats.requiredSkilledWorkers,
        reason: "International upgrade requires connected perimeter roads and a clear runway",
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

export function createInitialMissions(regionId: RegionId): MissionState[] {
  return [
    {
      id: `${regionId}_m_clinic`,
      title: "Open a Neighborhood Clinic",
      category: "healthcare",
      summary: "Build a Civic Clinic on any open plot so residents stay healthy.",
      context:
        "New families moving into Newleaf need a nearby clinic for checkups and care.",
      objective: {
        type: "build_facility",
        label: "Build 1 Civic Clinic",
        facility: "clinic",
        targetValue: 1,
      },
      rewardMetrics: { cash: 180, reputation: 12, trust: 6 },
      rewardEnv: { publicHealth: 4 },
      penaltyMetrics: { trust: -4, stability: -3 },
      startDay: 1,
      deadlineDay: 6,
      status: "active",
    },
    {
      id: `${regionId}_m_clean`,
      title: "Keep Air & Streets Clean",
      category: "environment",
      summary: "Lower town pollution to 28% or less by adding parks or recycling.",
      context:
        "Workshops keep jobs flowing, and green parks keep the breeze fresh for everyone.",
      objective: {
        type: "env_at_most",
        label: "Bring Pollution to 28% or lower",
        envKey: "pollution",
        targetValue: 28,
      },
      rewardMetrics: { cash: 150, reputation: 10, stability: 5 },
      rewardEnv: { publicHealth: 5, greenery: 3 },
      penaltyMetrics: { reputation: -4, trust: -3 },
      startDay: 1,
      deadlineDay: 7,
      status: "active",
    },
  ];
}

export function createDailyContracts(regionId: RegionId, day = 1): CivicContract[] {
  if (day <= 1) {
    return [
      {
        id: `${regionId}_c1`,
        title: "Check Central Fountain & Plaza Benches",
        quarter: "civic_square",
        description: "Inspect stonework and fountain water flow in the town square.",
        cashReward: 120,
        reputationReward: 6,
        row: 5,
        col: 5,
        completed: false,
      },
      {
        id: `${regionId}_c2`,
        title: "Check Water Station Pressure",
        quarter: "waterfront_sw",
        description: "Test the water valves at Plot (8,4) before more homes are built.",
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
      title: "Market Canopy & Safety Walk",
      quarter: "commercial_nw" as QuarterId,
      description: "Check market stalls and walkways in Northwest Shops.",
      cashReward: 115,
      reputationReward: 5,
      row: 4,
      col: 4,
    },
    {
      title: "Transit Stop Lighting Check",
      quarter: "transit_se" as QuarterId,
      description: "Make sure timetable signs and shelter lights shine bright.",
      cashReward: 125,
      reputationReward: 6,
      row: 7,
      col: 7,
    },
    {
      title: "Neighborhood Hydrant Check",
      quarter: "residential_ne" as QuarterId,
      description: "Test street water pressure in Northeast Homes.",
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
  const roads = generateStarterRoadsForTier(1);
  const roadNetwork = analyzeRoadNetwork(grid, roads).summary;
  const environment = createInitialEnvironment(id);
  const metrics: CoreMetrics = {
    cash: unlocked ? 480 : 400,
    reputation: unlocked ? 12 : 0,
    momentum: 48,
    stability: 50,
    trust: 50,
  };
  const upgrades = {
    infrastructure: 0,
    transit: 0,
    workers: 0,
    schools: 0,
  };
  const hiredWorkers = 0;
  const extraVehicles = 0;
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
    workforce.workerEfficiency,
    extraVehicles,
    roadNetwork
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
    upgrades,
    hiredWorkers,
    extraVehicles,
    roads,
    roadNetwork,
    aviation: getAviationSummary(grid),
    grid,
    missions: createInitialMissions(id),
    contracts: createDailyContracts(id, 1),
    chronicle: [],
    simSeed: deriveDefaultSimSeed(id, createdAt),
    simDayProgress: 0,
    cashAccumulator: 0,
  };
}

export function createDefaultRealmSave(
  governor?: Partial<MayorProfile>
): LivingRealmSave {
  const createdAt = Date.now();
  const sunlitValley = createRegionState(
    "sunlit_valley",
    "Sunlit Valley",
    "A Little Town, A Big Future",
    true,
    createdAt
  );
  return {
    version: 4,
    activeRegionId: "sunlit_valley",
    governor: {
      name: governor?.name?.trim() || "Mayor",
      title: governor?.title?.trim() || "Town Mayor",
      createdAt,
    },
    showcaseMode: false,
    regions: {
      sunlit_valley: sunlitValley,
      coastal_harbor: createRegionState(
        "coastal_harbor",
        "Coastal Harbor",
        "Breezy Seaside Docks & Trade",
        false,
        createdAt
      ),
      alpine_hub: createRegionState(
        "alpine_hub",
        "Highland Village",
        "Mountain Views & Clean Energy",
        false,
        createdAt
      ),
      arid_oasis: createRegionState(
        "arid_oasis",
        "Sunstone Oasis",
        "Solar Fields & Desert Gardens",
        false,
        createdAt
      ),
    },
    requests: createStarterRequestsForRegion(sunlitValley, false),
    lastSavedAt: createdAt,
  };
}

function hydrateChronicleEntry(raw: Record<string, unknown>, fallbackRegionId: RegionId): ChronicleEntry {
  const rawKind = typeof raw.kind === "string" ? raw.kind : "construction";
  const validKinds = new Set<ChronicleEntry["kind"]>([
    "construction",
    "mission_completed",
    "mission_failed",
    "request_completed",
    "level_up",
    "grant",
    "environment",
    "day_summary",
  ]);
  const kind: ChronicleEntry["kind"] = validKinds.has(rawKind as ChronicleEntry["kind"])
    ? (rawKind as ChronicleEntry["kind"])
    : "construction";
  const pillarCash =
    raw.pillarDelta && typeof raw.pillarDelta === "object"
      ? (raw.pillarDelta as Record<string, unknown>).cash
      : undefined;
  return {
    id: typeof raw.id === "string" ? raw.id : `chr_${Date.now()}`,
    day: typeof raw.day === "number" ? raw.day : 1,
    timestamp: typeof raw.timestamp === "number" ? raw.timestamp : Date.now(),
    regionId: (typeof raw.regionId === "string" ? raw.regionId : fallbackRegionId) as RegionId,
    kind,
    title:
      typeof raw.title === "string"
        ? raw.title
        : typeof raw.chosenStance === "string"
          ? raw.chosenStance
          : "Town Event",
    summary:
      typeof raw.summary === "string"
        ? raw.summary
        : typeof raw.consequenceSummary === "string"
          ? raw.consequenceSummary
          : "",
    detail:
      typeof raw.detail === "string"
        ? raw.detail
        : typeof raw.advisorPushback === "string"
          ? raw.advisorPushback
          : undefined,
    cashDelta:
      typeof raw.cashDelta === "number"
        ? raw.cashDelta
        : typeof pillarCash === "number"
          ? pillarCash
          : undefined,
    erectedMonument:
      raw.erectedMonument && typeof raw.erectedMonument === "object"
        ? (raw.erectedMonument as ChronicleEntry["erectedMonument"])
        : undefined,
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
  const grid = (reg.grid && reg.grid.length === 144 ? reg.grid : generate12x12Grid()).map(
    (b) => {
      const facility = b.facility ?? (b.unlocked ? starterFacilityForBlock(b.row, b.col, b.kind) : "none");
      return {
        row: b.row,
        col: b.col,
        quarter: b.quarter,
        unlocked: b.unlocked,
        blockTier: b.blockTier,
        kind: b.kind,
        facility,
        facilityLevel: facility !== "none" ? (b.facilityLevel ?? 1) : undefined,
        appliedMetricBonus: b.appliedMetricBonus,
        appliedEnvDelta: b.appliedEnvDelta,
        hasSolarRoof: Boolean(b.hasSolarRoof),
        hasBusLane: Boolean(b.hasBusLane),
        hasTramTrack: Boolean(b.hasTramTrack),
        damaged: facility !== "none" ? Boolean(b.damaged) : false,
        monumentId: b.monumentId,
        airportFootprint: b.airportFootprint,
      };
    }
  );
  const occupiedAirportEdges = collectOccupiedAirportInteriorEdges(grid);
  const roads = normalizeRoadSegments(
    Array.isArray(reg.roads) ? reg.roads : generateStarterRoadsForTier(reg.tier)
  ).filter((road) => !occupiedAirportEdges.has(road.id));
  const roadNetwork = analyzeRoadNetwork(grid, roads).summary;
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
    workforce.workerEfficiency,
    extraVehicles,
    roadNetwork
  );

  const missions = Array.isArray(reg.missions) ? reg.missions : createInitialMissions(reg.id);
  const contracts =
    Array.isArray(reg.contracts) && reg.contracts.length > 0
      ? reg.contracts
      : createDailyContracts(reg.id, reg.dayCount ?? 1);
  const chronicle = (reg.chronicle ?? []).map((entry) =>
    hydrateChronicleEntry(entry as unknown as Record<string, unknown>, reg.id)
  );

  const simSeed =
    typeof reg.simSeed === "number" && Number.isFinite(reg.simSeed)
      ? (reg.simSeed >>> 0) || 1
      : deriveDefaultSimSeed(reg.id, 1);

  const simDayProgress =
    typeof reg.simDayProgress === "number" && Number.isFinite(reg.simDayProgress)
      ? Math.max(0, Math.min(20, reg.simDayProgress))
      : 0;
  const cashAccumulator =
    typeof reg.cashAccumulator === "number" && Number.isFinite(reg.cashAccumulator)
      ? Math.max(-5, Math.min(5, reg.cashAccumulator))
      : 0;

  return {
    id: reg.id,
    name: reg.name,
    subtitle: reg.subtitle,
    unlocked: reg.unlocked,
    tier: reg.tier,
    dayCount: reg.dayCount,
    metrics: reg.metrics,
    environment,
    population,
    services,
    workforce,
    transit,
    upgrades,
    hiredWorkers,
    extraVehicles,
    roads,
    roadNetwork,
    aviation: getAviationSummary(grid),
    grid,
    missions,
    contracts,
    chronicle,
    simSeed,
    simDayProgress,
    cashAccumulator,
  };
}

export function getUpgradeCost(
  region: CityRegionState,
  category: UpgradeCategory
): number {
  const currentLevel = region.upgrades[category] ?? 0;
  return category === "schools" ? 260 + currentLevel * 240 : 320 + currentLevel * 280;
}

export function getFacilityCost(
  _region: CityRegionState,
  facility: Exclude<FacilityType, "none">
): number {
  return FACILITY_CATALOG[facility].cost;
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
  region: CityRegionState,
  forcedTier?: CityTier
): CityBlock[] {
  const tier = forcedTier ?? computeCityTier(region);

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
  const newEntries: ChronicleEntry[] = [];

  const updatedMissions = region.missions.map((m) => {
    if (m.status !== "active") return m;
    const progress = getMissionProgress(region, m);
    if (progress.met) {
      nextMetrics = applyMetricDeltas(nextMetrics, m.rewardMetrics);
      nextEnv = applyEnvDeltas(nextEnv, m.rewardEnv);
      newEntries.push({
        id: `chr_mc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        day: region.dayCount,
        timestamp: Date.now(),
        regionId: region.id,
        kind: "mission_completed",
        title: `Goal Complete: ${m.title}`,
        summary: `${m.objective.label} (+$${m.rewardMetrics.cash ?? 0} bonus).`,
        detail: m.context,
        cashDelta: m.rewardMetrics.cash,
      });
      return { ...m, status: "completed" as const };
    }
    if (region.dayCount > m.deadlineDay) {
      nextMetrics = applyMetricDeltas(nextMetrics, m.penaltyMetrics);
      newEntries.push({
        id: `chr_mf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        day: region.dayCount,
        timestamp: Date.now(),
        regionId: region.id,
        kind: "mission_failed",
        title: `Goal Missed: ${m.title}`,
        summary: `Finished Day ${m.deadlineDay} at ${progress.progressText}.`,
        detail: m.context,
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
    nextWorkforce.workerEfficiency,
    drafted.extraVehicles ?? 0,
    drafted.roadNetwork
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

export function finalizeRegionUpdate(
  save: LivingRealmSave,
  updatedRegion: CityRegionState
): LivingRealmSave {
  const prevTier = updatedRegion.tier;
  const evaluated = evaluateMissions(updatedRegion);
  const nextTier = computeCityTier(evaluated);
  const nextGrid = applyTierAndUpgradesToGrid({ ...evaluated, tier: nextTier });
  const occupiedAirportEdges = collectOccupiedAirportInteriorEdges(nextGrid);
  const roadMap = new Map(
    normalizeRoadSegments(evaluated.roads ?? generateStarterRoadsForTier(nextTier))
      .filter((segment) => !occupiedAirportEdges.has(segment.id))
      .map((segment) => [segment.id, segment])
  );
  if (nextTier > prevTier) {
    for (const segment of generateStarterRoadsForTier(nextTier)) {
      if (!occupiedAirportEdges.has(segment.id) && !roadMap.has(segment.id)) {
        roadMap.set(segment.id, segment);
      }
    }
  }
  const nextRoads = Array.from(roadMap.values());
  const nextRoadNetwork = analyzeRoadNetwork(nextGrid, nextRoads).summary;
  const nextAviation = getAviationSummary(nextGrid);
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
    nextWorkforce.workerEfficiency,
    evaluated.extraVehicles ?? 0,
    nextRoadNetwork
  );

  const nextChronicle =
    nextTier > prevTier
      ? [
          {
            id: `chr_lvl_${nextTier}_${Date.now()}`,
            day: evaluated.dayCount,
            timestamp: Date.now(),
            regionId: evaluated.id,
            kind: "level_up" as const,
            title: `Town Reached Level ${nextTier}!`,
            summary: `Newleaf grew to Level ${nextTier}, unlocking fresh outer plots for new buildings.`,
          },
          ...evaluated.chronicle,
        ]
      : evaluated.chronicle;

  const finalizedRegion: CityRegionState = {
    ...evaluated,
    tier: nextTier,
    grid: nextGrid,
    population: nextPopulation,
    services: nextServices,
    workforce: nextWorkforce,
    transit: nextTransit,
    roads: nextRoads,
    roadNetwork: nextRoadNetwork,
    aviation: nextAviation,
    chronicle: nextChronicle,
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
  start: RoadNodeCoord,
  end: RoadNodeCoord,
  category: RoadCategory
): RoadPathValidation {
  const path = buildRoadPathSegments(start, end, category);
  if (path.blockedReason) {
    return {
      permitted: false,
      reason: path.blockedReason,
      cost: 0,
      segments: path.segments,
      newCount: 0,
      upgradeCount: 0,
    };
  }
  if (path.segments.length === 0) {
    return {
      permitted: false,
      reason: "Choose two different road intersections",
      cost: 0,
      segments: [],
      newCount: 0,
      upgradeCount: 0,
    };
  }

  const roads = normalizeRoadSegments(region.roads);
  const roadMap = new Map(roads.map((segment) => [segment.id, segment]));
  const occupiedInterior = collectOccupiedAirportInteriorEdges(region.grid);
  const categorySpec = ROAD_CATEGORY_SPECS[category];
  let cost = 0;
  let newCount = 0;
  let upgradeCount = 0;

  for (const candidate of path.segments) {
    if (occupiedInterior.has(candidate.id)) {
      return {
        permitted: false,
        reason: "Road cannot cross an airport runway or terminal",
        cost: 0,
        segments: path.segments,
        newCount: 0,
        upgradeCount: 0,
      };
    }

    const existing = roadMap.get(candidate.id);
    if (!existing) {
      newCount++;
      cost += categorySpec.cost;
      roadMap.set(candidate.id, { ...candidate, isStarter: false });
      continue;
    }
    if (existing.category === category) continue;

    upgradeCount++;
    const existingSpec = ROAD_CATEGORY_SPECS[existing.category];
    cost += ROAD_CATEGORY_RANK[category] > ROAD_CATEGORY_RANK[existing.category]
      ? Math.max(5, categorySpec.cost - existingSpec.cost)
      : 8;
    roadMap.set(candidate.id, { ...existing, category, isStarter: false });
  }

  if (newCount === 0 && upgradeCount === 0) {
    return {
      permitted: false,
      reason: `The selected path is already paved as ${categorySpec.label}`,
      cost: 0,
      segments: path.segments,
      newCount,
      upgradeCount,
    };
  }
  if (region.metrics.cash < cost) {
    return {
      permitted: false,
      reason: `Need $${cost} to build or change this road path`,
      cost,
      segments: path.segments,
      newCount,
      upgradeCount,
    };
  }

  const nextRoads = Array.from(roadMap.values());
  const analysis = analyzeRoadNetwork(region.grid, nextRoads);
  const changedIds = path.segments
    .filter((segment) => {
      const existing = roads.find((road) => road.id === segment.id);
      return !existing || existing.category !== category;
    })
    .map((segment) => segment.id);
  if (changedIds.some((id) => !analysis.connectedSegmentIds.has(id))) {
    return {
      permitted: false,
      reason: "Roads must connect to the existing town network",
      cost,
      segments: path.segments,
      newCount,
      upgradeCount,
    };
  }

  return {
    permitted: true,
    reason: null,
    cost,
    segments: path.segments,
    newCount,
    upgradeCount,
  };
}

export function attemptBuildRoadPath(
  save: LivingRealmSave,
  start: RoadNodeCoord,
  end: RoadNodeCoord,
  category: RoadCategory
): TransactionResult {
  const region = save.regions[save.activeRegionId];
  const validation = validateRoadPathConstruction(region, start, end, category);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Cannot build the selected road path",
      cost: validation.cost,
    };
  }

  const roadMap = new Map(normalizeRoadSegments(region.roads).map((road) => [road.id, road]));
  for (const segment of validation.segments) {
    const existing = roadMap.get(segment.id);
    if (!existing || existing.category !== category) {
      roadMap.set(segment.id, { ...segment, category, isStarter: false });
    }
  }

  const changedCount = validation.newCount + validation.upgradeCount;
  const nextMetrics = applyMetricDeltas(region.metrics, { cash: -validation.cost });
  const entry: ChronicleEntry = {
    id: `chr_road_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
    kind: "construction",
    title: "Expanded Road Network",
    summary: `Built or changed ${changedCount} connected road segment${changedCount === 1 ? "" : "s"} for $${validation.cost}.`,
    detail: `${ROAD_CATEGORY_SPECS[category].label} improves capacity and transit access.`,
    cashDelta: -validation.cost,
  };
  const nextSave = finalizeRegionUpdate(save, {
    ...region,
    roads: Array.from(roadMap.values()),
    metrics: nextMetrics,
    chronicle: [entry, ...region.chronicle],
  });
  return {
    save: nextSave,
    ok: true,
    reason: `Built or changed ${changedCount} connected road segment${changedCount === 1 ? "" : "s"} ($${validation.cost})`,
    cost: validation.cost,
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
  start: RoadNodeCoord,
  end: RoadNodeCoord
): RoadRemovalValidation {
  const path = buildRoadPathSegments(start, end, "local");
  if (path.blockedReason) {
    return { permitted: false, reason: path.blockedReason, refund: 0, segmentIds: [] };
  }
  const roads = normalizeRoadSegments(region.roads);
  const roadMap = new Map(roads.map((road) => [road.id, road]));
  const matched = path.segments
    .map((segment) => roadMap.get(segment.id))
    .filter((segment): segment is RoadSegmentRecord => Boolean(segment));
  if (matched.length === 0) {
    return {
      permitted: false,
      reason: "No existing road segments along the selected path",
      refund: 0,
      segmentIds: [],
    };
  }

  const nextRoads = roads.filter((road) => !matched.some((segment) => segment.id === road.id));
  const before = analyzeRoadNetwork(region.grid, roads).summary;
  const after = analyzeRoadNetwork(region.grid, nextRoads).summary;
  if (after.connectedBuiltBuildings < before.connectedBuiltBuildings) {
    return {
      permitted: false,
      reason: "This path provides access to a building; add an alternate connection first",
      refund: 0,
      segmentIds: matched.map((segment) => segment.id),
    };
  }

  const refund = matched.reduce(
    (sum, segment) => sum + Math.round(ROAD_CATEGORY_SPECS[segment.category].cost * 0.4),
    0
  );
  return {
    permitted: true,
    reason: null,
    refund,
    segmentIds: matched.map((segment) => segment.id),
  };
}

export function attemptRemoveRoadPath(
  save: LivingRealmSave,
  start: RoadNodeCoord,
  end: RoadNodeCoord
): TransactionResult {
  const region = save.regions[save.activeRegionId];
  const validation = validateRoadRemoval(region, start, end);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Cannot remove the selected road path",
      cost: 0,
    };
  }

  const removeIds = new Set(validation.segmentIds);
  const roads = normalizeRoadSegments(region.roads).filter((road) => !removeIds.has(road.id));
  const nextMetrics = applyMetricDeltas(region.metrics, { cash: validation.refund });
  const entry: ChronicleEntry = {
    id: `chr_rmroad_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
    kind: "construction",
    title: "Road Salvage",
    summary: `Removed ${validation.segmentIds.length} road segment${validation.segmentIds.length === 1 ? "" : "s"} and recovered $${validation.refund}.`,
    detail: "Building access is protected; add an alternate connection before removing access roads.",
    cashDelta: validation.refund,
  };
  const nextSave = finalizeRegionUpdate(save, {
    ...region,
    roads,
    metrics: nextMetrics,
    chronicle: [entry, ...region.chronicle],
  });
  return {
    save: nextSave,
    ok: true,
    reason: `Removed ${validation.segmentIds.length} road segment${validation.segmentIds.length === 1 ? "" : "s"} (+$${validation.refund} salvage)`,
    cost: -validation.refund,
  };
}

export function attemptDemolishRoad(save: LivingRealmSave, segmentId: string): TransactionResult {
  const region = save.regions[save.activeRegionId];
  const segment = normalizeRoadSegments(region.roads).find((road) => road.id === segmentId);
  if (!segment) {
    return { save, ok: false, reason: "Road segment not found", cost: 0 };
  }
  const start = segment.orientation === "h"
    ? { rLine: segment.line, cLine: segment.pos }
    : { rLine: segment.pos, cLine: segment.line };
  const end = segment.orientation === "h"
    ? { rLine: segment.line, cLine: segment.pos + 1 }
    : { rLine: segment.pos + 1, cLine: segment.line };
  return attemptRemoveRoadPath(save, start, end);
}

export function validateAirportPlacement(
  region: CityRegionState,
  anchorRow: number,
  anchorCol: number,
  rotationQuarter: 0 | 1 | 2 | 3 = 0
): ConstructionValidation {
  const cost = FACILITY_CATALOG.airport.cost;
  const dimensions = getAirportFootprintDimensions(1, rotationQuarter);
  const footprint: AirportFootprint = {
    anchorRow,
    anchorCol,
    ...dimensions,
    rotationQuarter,
  };
  const parcels = getAirportFootprintParcels(footprint);
  if (
    parcels.length !== dimensions.spanRows * dimensions.spanCols ||
    parcels.some(({ row, col }) => row < 0 || row >= 12 || col < 0 || col >= 12)
  ) {
    return { permitted: false, reason: "Airport footprint extends beyond the town map", cost };
  }
  if (region.tier < FACILITY_CATALOG.airport.minTier) {
    return { permitted: false, reason: `Requires Town Level ${FACILITY_CATALOG.airport.minTier}`, cost };
  }
  const blocks = parcels.map(({ row, col }) =>
    region.grid.find((block) => block.row === row && block.col === col)
  );
  if (
    blocks.some(
      (block) =>
        !block ||
        !block.unlocked ||
        block.quarter === "civic_square" ||
        block.facility !== "none" ||
        Boolean(block.airportFootprint)
    )
  ) {
    return { permitted: false, reason: "Airport needs a clear, unlocked 2×2 parcel footprint", cost };
  }
  if (region.metrics.cash < cost) {
    return { permitted: false, reason: `Need $${cost} to build the Regional Airport`, cost };
  }
  const services = region.services;
  if (services.waterSupply - services.waterDemand < FACILITY_CATALOG.airport.waterDemand) {
    return { permitted: false, reason: "Insufficient spare water for airport operations", cost };
  }
  if (services.powerSupply - services.powerDemand < FACILITY_CATALOG.airport.powerDemand) {
    return { permitted: false, reason: "Insufficient spare power for airport operations", cost };
  }
  const analysis = analyzeRoadNetwork(region.grid, region.roads);
  const perimeterIds = getAirportPerimeterEdgeIds(footprint);
  const connectedPerimeter = perimeterIds.filter((id) =>
    analysis.connectedSegmentIds.has(id)
  );
  if (connectedPerimeter.length < 2) {
    return {
      permitted: false,
      reason: "Airport requires at least two connected perimeter-road segments",
      cost,
    };
  }
  return { permitted: true, reason: null, cost };
}

export function attemptConstructAirport(
  save: LivingRealmSave,
  anchorRow: number,
  anchorCol: number,
  rotationQuarter: 0 | 1 | 2 | 3 = 0
): TransactionResult {
  const region = save.regions[save.activeRegionId];
  const validation = validateAirportPlacement(region, anchorRow, anchorCol, rotationQuarter);
  if (!validation.permitted) {
    return {
      save,
      ok: false,
      reason: validation.reason ?? "Airport requirements not met",
      cost: validation.cost,
    };
  }
  const dimensions = getAirportFootprintDimensions(1, rotationQuarter);
  const footprint: AirportFootprint = {
    anchorRow,
    anchorCol,
    ...dimensions,
    rotationQuarter,
  };
  const footprintKeys = new Set(
    getAirportFootprintParcels(footprint).map(({ row, col }) => `${row},${col}`)
  );
  const interiorIds = new Set(getAirportInteriorEdgeIds(footprint));
  const nextRoads = normalizeRoadSegments(region.roads).filter(
    (road) => !interiorIds.has(road.id)
  );
  const airportSpec = FACILITY_CATALOG.airport;
  const metrics = applyMetricDeltas(region.metrics, {
    ...airportSpec.metricBonus,
    cash: -validation.cost,
  });
  const environment = applyEnvDeltas(region.environment, airportSpec.envDelta);
  const nextGrid = region.grid.map((block) => {
    if (!footprintKeys.has(`${block.row},${block.col}`)) return block;
    const isAnchor = block.row === anchorRow && block.col === anchorCol;
    return {
      ...block,
      facility: isAnchor ? ("airport" as const) : ("none" as const),
      facilityLevel: isAnchor ? (1 as const) : undefined,
      airportFootprint: footprint,
      appliedMetricBonus: isAnchor
        ? computeActualMetricDiff(region.metrics, metrics)
        : undefined,
      appliedEnvDelta: isAnchor
        ? computeActualEnvDiff(region.environment, environment)
        : undefined,
    };
  });
  const entry: ChronicleEntry = {
    id: `chr_airport_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
    kind: "construction",
    title: "Opened Regional Airport",
    summary: `Built a 2×2 Regional Airport at (${anchorRow + 1},${anchorCol + 1}) for $${validation.cost}.`,
    detail: "The airport creates aviation jobs and income and serves as a connected transport gateway.",
    cashDelta: -validation.cost,
  };
  return {
    save: finalizeRegionUpdate(save, {
      ...region,
      grid: nextGrid,
      roads: nextRoads,
      metrics,
      environment,
      chronicle: [entry, ...region.chronicle],
    }),
    ok: true,
    reason: `Regional Airport built at (${anchorRow + 1},${anchorCol + 1}) for $${validation.cost}`,
    cost: validation.cost,
  };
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
    title: `Built ${spec.label}`,
    summary: `Built ${spec.label} on Plot (${row + 1},${col + 1}) for $${cost}.`,
    detail: spec.summary,
    cashDelta: -cost,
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

  const upgradedAirportFootprint =
    block.facility === "airport"
      ? {
          anchorRow: block.row,
          anchorCol: block.col,
          ...getAirportFootprintDimensions(
            nextLevel === 2 ? 2 : 1,
            block.airportFootprint?.rotationQuarter ?? 0
          ),
          rotationQuarter: block.airportFootprint?.rotationQuarter ?? 0,
        }
      : null;
  const upgradedAirportInteriorIds = upgradedAirportFootprint
      ? new Set(getAirportInteriorEdgeIds(upgradedAirportFootprint))
      : null;
  const upgradedRoads = upgradedAirportInteriorIds
      ? normalizeRoadSegments(reg.roads).filter(
          (road) => !upgradedAirportInteriorIds.has(road.id)
        )
      : reg.roads;
  const upgradedAirportKeys = upgradedAirportFootprint
    ? new Set(
        getAirportFootprintParcels(upgradedAirportFootprint).map(
          ({ row: parcelRow, col: parcelCol }) => `${parcelRow},${parcelCol}`
        )
      )
    : null;
  const nextGrid = reg.grid.map((b, i) => {
    if (upgradedAirportFootprint && upgradedAirportKeys?.has(`${b.row},${b.col}`)) {
      const isAnchor = b.row === block.row && b.col === block.col;
      return {
        ...b,
        facility: isAnchor ? ("airport" as const) : ("none" as const),
        facilityLevel: isAnchor ? nextLevel : undefined,
        airportFootprint: upgradedAirportFootprint,
        appliedMetricBonus: isAnchor
          ? mergePartialDiffs(b.appliedMetricBonus, actualMetricDiff)
          : undefined,
        appliedEnvDelta: isAnchor
          ? mergePartialDiffs(b.appliedEnvDelta, actualEnvDiff)
          : undefined,
      };
    }
    return i === blockIdx
      ? {
          ...b,
          facilityLevel: nextLevel,
          appliedMetricBonus: mergePartialDiffs(b.appliedMetricBonus, actualMetricDiff),
          appliedEnvDelta: mergePartialDiffs(b.appliedEnvDelta, actualEnvDiff),
        }
      : b;
  });

  const nextPop = computePopulationFromGrid(nextGrid, nextEnv, nextMetrics, reg.population.total);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(nextGrid, nextPop.total, reg.upgrades);

  const entry: ChronicleEntry = {
    id: `chr_upg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    title: `Upgraded ${spec.label} to Level ${nextLevel}`,
    summary: `Expanded ${spec.label} at Plot (${row + 1},${col + 1}) for $${cost}.`,
    detail: getFacilityLevelStats(block.facility, nextLevel).upgradeNote,
    cashDelta: -cost,
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    grid: nextGrid,
    roads: upgradedRoads,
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

  const labelMap: Record<UpgradeCategory, string> = {
    infrastructure: "Pipes & Power Grid",
    transit: "Town Buses & Transit",
    workers: "Job Training",
    schools: "Town Schools",
  };
  const summaryMap: Record<UpgradeCategory, string> = {
    infrastructure: "Added more water/power capacity and unlocked larger building upgrades.",
    transit: "Added more town buses and routes for faster commutes.",
    workers: "Trained more skilled local workers for shops and services.",
    schools: "Expanded school classrooms and boosted town skill.",
  };

  const entry: ChronicleEntry = {
    id: `chr_dupg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    title: `Upgraded ${labelMap[category]} (Level ${nextLevel})`,
    summary: `Spent $${cost} upgrading ${labelMap[category]} to Level ${nextLevel}.`,
    detail: summaryMap[category],
    cashDelta: -cost,
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    upgrades: nextUpgrades,
    metrics: nextMetrics,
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
  const cost = 140;
  const dailyPayrollDelta = batchSize * 3;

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

  const entry: ChronicleEntry = {
    id: `chr_hire_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    title: `Hired +${check.batchSize} Town Workers`,
    summary: `Spent $${check.cost} hiring ${check.batchSize} workers (${nextHired} hired total).`,
    detail: `Helps shops and services run smoothly (+$${check.dailyPayrollDelta}/day payroll).`,
    cashDelta: -check.cost,
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    hiredWorkers: nextHired,
    metrics: nextMetrics,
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
  const roadConnectorCount = region.grid.filter(
    (b) => b.unlocked && b.facility === "road"
  ).length;
  const maxExtra =
    (region.upgrades.infrastructure + 1) * 4 +
    hubCount * 2 +
    roadConnectorCount * 2;
  const cost = Math.round(165 + currentExtra * 18);

  if (currentExtra + batchSize > maxExtra) {
    return {
      permitted: false,
      batchSize,
      cost,
      currentExtra,
      maxExtra,
      reason: `Road fleet cap reached (${currentExtra}/${maxExtra}) — build Road Connectors or Transit Stops, or upgrade Pipes & Power`,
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
      reason: check.reason ?? "Cannot add vehicles",
      cost: check.cost,
    };
  }

  const nextExtra = check.currentExtra + check.batchSize;
  const nextMetrics = applyMetricDeltas(reg.metrics, {
    cash: -check.cost,
    momentum: 2,
    reputation: 1,
  });

  const entry: ChronicleEntry = {
    id: `chr_veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: reg.dayCount,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "construction",
    title: `Added +${check.batchSize} Town Vehicles`,
    summary: `Spent $${check.cost} adding +${check.batchSize} vehicles to town roads.`,
    detail: `More rides for residents (+$${check.batchSize * 2}/day upkeep).`,
    cashDelta: -check.cost,
  };

  const nextSave = finalizeRegionUpdate(save, {
    ...reg,
    extraVehicles: nextExtra,
    metrics: nextMetrics,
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
  const airportFootprintKeys =
    block.facility === "airport" && block.airportFootprint
      ? new Set(
          getAirportFootprintParcels(block.airportFootprint).map(
            ({ row: parcelRow, col: parcelCol }) => `${parcelRow},${parcelCol}`
          )
        )
      : null;

  const nextGrid = reg.grid.map((b, i) => {
    if (airportFootprintKeys?.has(`${b.row},${b.col}`)) {
      return {
        ...b,
        facility: "none" as const,
        facilityLevel: undefined,
        damaged: false,
        appliedMetricBonus: undefined,
        appliedEnvDelta: undefined,
        airportFootprint: undefined,
      };
    }
    return i === blockIdx
      ? {
          ...b,
          facility: "none" as const,
          facilityLevel: undefined,
          damaged: false,
          appliedMetricBonus: undefined,
          appliedEnvDelta: undefined,
        }
      : b;
  });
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
    title: `Cleared ${prevSpec.label}`,
    summary: `Cleared ${prevSpec.label} on Plot (${row + 1},${col + 1}) and recovered $${salvage}.`,
    detail: "The plot is open and ready for a new building.",
    cashDelta: salvage,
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
    title: `Repaired ${spec.label}`,
    summary: `Spent $${cost} fixing ${spec.label} at Plot (${row + 1},${col + 1}).`,
    detail: `${spec.label} is back at full speed.`,
    cashDelta: -cost,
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
    title: `Spot Check: ${contract.title}`,
    summary: `Earned +$${contract.cashReward} for inspecting Plot (${contract.row + 1},${contract.col + 1}).`,
    detail: contract.description,
    cashDelta: contract.cashReward,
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
    reason: `Completed "${contract.title}" (+$${contract.cashReward})`,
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

export const TOWN_DAY_DURATION_SEC = 20;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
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
    workforce.workerEfficiency,
    region.extraVehicles ?? 0,
    region.roadNetwork
  );

  const powerDeficit = services.powerSupply < services.powerDemand;
  const eduProductivityMult =
    services.educationCoverage >= 75 ? 1.15 : 1 + (region.upgrades.schools ?? 0) * 0.03;
  // Understaffed businesses earn significantly less; 100% staffed hits full output.
  const staffRevenueMult = Math.pow(workforce.workerEfficiency / 100, 1.35);
  const brownoutMult = powerDeficit ? 0.72 : 1.0;

  // Count active commercial markets so spamming markets without residents lowers customer flow per shop.
  let marketCount = 0;
  for (const b of region.grid) {
    if (b.unlocked && b.facility === "market") {
      marketCount += 1;
    }
  }
  const customerFlowMult =
    marketCount <= 0
      ? 1.0
      : Math.min(
          1.2,
          Math.max(0.55, 0.55 + (region.population.total / Math.max(24, marketCount * 42)) * 0.65)
        );

  const hired = region.hiredWorkers ?? 0;
  // Anti-exploit: extra hired workers beyond open jobs/facility demand do not generate free revenue.
  const openJobSlots = Math.max(0, region.population.jobsAvailable - region.population.employed);
  const productiveHired = Math.min(hired, openJobSlots);
  const effectiveLabor = Math.min(
    region.population.employed + productiveHired,
    region.population.jobsAvailable
  );

  let grossRevenue =
    45 +
    Math.round(
      effectiveLabor * 1.55 * eduProductivityMult * staffRevenueMult * brownoutMult
    );
  const payrollUpkeep = hired * 3;
  let totalUpkeep =
    20 +
    region.upgrades.infrastructure * 8 +
    (region.upgrades.schools ?? 0) * 6 +
    transit.dailyTransitUpkeep +
    (region.roadNetwork?.dailyRoadUpkeep ?? 0) +
    payrollUpkeep;

  for (const b of region.grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const stats = getFacilityLevelStats(b.facility, b.facilityLevel ?? 1);
    const dmgMult = b.damaged ? 0.5 : 1.0;
    const demandMult = b.facility === "market" ? customerFlowMult : 1.0;
    grossRevenue += Math.round(
      stats.dailyRevenue * staffRevenueMult * brownoutMult * dmgMult * demandMult
    );
    totalUpkeep += stats.dailyUpkeep;
  }

  grossRevenue += transit.dailyTransitRevenue;

  const debtInterest =
    region.metrics.cash < 0
      ? Math.max(5, Math.round(Math.abs(region.metrics.cash) * 0.05))
      : 0;
  totalUpkeep += debtInterest;

  const netDailyIncome = grossRevenue - totalUpkeep;
  const incomePerSec = round1(grossRevenue / TOWN_DAY_DURATION_SEC);
  const expensesPerSec = round1(totalUpkeep / TOWN_DAY_DURATION_SEC);
  const wagesPerSec = round1(payrollUpkeep / TOWN_DAY_DURATION_SEC);
  const upkeepPerSec = round1(Math.max(0, totalUpkeep - payrollUpkeep) / TOWN_DAY_DURATION_SEC);
  const netPerSec = round1(netDailyIncome / TOWN_DAY_DURATION_SEC);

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
    incomePerSec,
    expensesPerSec,
    wagesPerSec,
    upkeepPerSec,
    netPerSec,
    economicHealthPct,
    employmentPct,
    payrollUpkeep,
    transitNet: transit.dailyTransitRevenue - transit.dailyTransitUpkeep,
  };
}

export function advanceDayLifecycle(
  save: LivingRealmSave,
  options?: { applyCash?: boolean }
): LivingRealmSave {
  const applyCash = options?.applyCash ?? true;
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
    workforce.workerEfficiency,
    reg.extraVehicles ?? 0,
    reg.roadNetwork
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
  const cashChangeThisTick = applyCash ? netCash : 0;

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

  const openHomes = Math.max(0, reg.population.housingCapacity - reg.population.total);
  let popGrowth = 0;
  if (
    openHomes > 0 &&
    nextHealth >= 50 &&
    reg.metrics.trust >= 42 &&
    !waterShortage
  ) {
    const bonus = nextHealth >= 68 && !powerShortage ? 2 : 0;
    popGrowth = Math.min(openHomes, Math.max(3, Math.min(6, Math.ceil(openHomes * 0.25) + 2 + bonus)));
  } else if (nextHealth < 35 || nextWaterSecurity < 30) {
    popGrowth = -3;
  }

  const nextPopTotal = clamp(
    reg.population.total + popGrowth,
    18,
    Math.max(18, reg.population.housingCapacity)
  );
  const unemployment = Math.max(0, nextPopTotal - reg.population.jobsAvailable);

  const inDebtAfter = reg.metrics.cash + cashChangeThisTick < 0;
  const metricDrift: Partial<CoreMetrics> = {
    cash: cashChangeThisTick,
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

  let nextMetrics = applyMetricDeltas(reg.metrics, metricDrift, true);
  const extraChronicle: ChronicleEntry[] = [];

  if (nextMetrics.cash < 100 && netCash <= 0) {
    const grantAmount = 250;
    nextMetrics = applyMetricDeltas(nextMetrics, { cash: grantAmount }, true);
    extraChronicle.push({
      id: `chr_grant_${nextDay}_${Date.now()}`,
      day: nextDay,
      timestamp: Date.now(),
      regionId: reg.id,
      kind: "grant",
      title: "Newleaf Town Assistance Grant",
      summary: `Received +$${grantAmount} regional grant to help keep the town growing.`,
      detail: "Build a Market, Craft Workshop, or Housing Block to lift income per second.",
      cashDelta: grantAmount,
    });
  }

  const nextPop = computePopulationFromGrid(reg.grid, draftEnv, nextMetrics, nextPopTotal);
  const { services: nextServices, workforce: nextWorkforce } =
    computeRegionServicesAndWorkforce(
      reg.grid,
      nextPop.total,
      reg.upgrades,
      reg.hiredWorkers ?? 0
    );

  const hasOpenContract = reg.contracts.some((c) => !c.completed);
  const nextContracts = hasOpenContract
    ? reg.contracts
    : [...createDailyContracts(reg.id, nextDay), ...reg.contracts.slice(0, 3)];

  const alerts: string[] = [];
  if (waterShortage) alerts.push(`Water low (${Math.abs(waterSurplus)} short)`);
  if (powerShortage) alerts.push(`Power low (${Math.abs(powerSurplus)} short)`);
  if (inDebtAfter) alerts.push(`Low funds ($${nextMetrics.cash})`);
  if (nextWorkforce.workerEfficiency < 90) {
    alerts.push(`Needs staff (${nextWorkforce.workerEfficiency}%)`);
  }

  const summaryEntry: ChronicleEntry = {
    id: `chr_day_${nextDay}_${Date.now()}`,
    day: nextDay,
    timestamp: Date.now(),
    regionId: reg.id,
    kind: "day_summary",
    title: `Day ${nextDay} Report`,
    summary: `Earned +$${grossRevenue}/day (${economy.incomePerSec}/s), Costs -$${totalUpkeep}/day (${economy.expensesPerSec}/s).`,
    detail: `${nextPop.total} residents${popGrowth > 0 ? ` (+${popGrowth} moved in)` : ""}, Weather: ${WEATHER_CATALOG[draftEnv.weather].label}${alerts.length > 0 ? ` · Notes: ${alerts.join(", ")}` : ""}.`,
    cashDelta: netCash,
  };

  return finalizeRegionUpdate(save, {
    ...reg,
    dayCount: nextDay,
    metrics: nextMetrics,
    environment: draftEnv,
    population: nextPop,
    services: nextServices,
    workforce: nextWorkforce,
    contracts: nextContracts,
    chronicle: [summaryEntry, ...extraChronicle, ...reg.chronicle].slice(0, 40),
  });
}

export function advanceDay(save: LivingRealmSave): LivingRealmSave {
  return advanceDayLifecycle(save, { applyCash: true });
}

export function tickTownSimulation(
  save: LivingRealmSave,
  deltaRealSeconds: number,
  speedMultiplier: number
): LivingRealmSave {
  if (speedMultiplier <= 0 || deltaRealSeconds <= 0) {
    return save;
  }

  const dtSim = Math.min(2.0, deltaRealSeconds) * speedMultiplier;
  let working = save;
  let reg = working.regions[working.activeRegionId];
  const economy = computeCityEconomySummary(reg);

  // Smooth continuous cash accumulation from per-second net income
  const nextAccumTotal = (reg.cashAccumulator ?? 0) + economy.netPerSec * dtSim;
  const wholeCashDelta =
    nextAccumTotal >= 0 ? Math.floor(nextAccumTotal) : Math.ceil(nextAccumTotal);
  const nextRemainder = nextAccumTotal - wholeCashDelta;
  const nextCash =
    wholeCashDelta !== 0
      ? Math.max(MIN_TREASURY_FLOOR, reg.metrics.cash + wholeCashDelta)
      : reg.metrics.cash;

  let nextProgress = (reg.simDayProgress ?? 0) + dtSim;

  if (nextCash !== reg.metrics.cash || nextRemainder !== reg.cashAccumulator || nextProgress !== reg.simDayProgress) {
    reg = {
      ...reg,
      metrics: nextCash !== reg.metrics.cash ? { ...reg.metrics, cash: nextCash } : reg.metrics,
      cashAccumulator: nextRemainder,
      simDayProgress: nextProgress,
    };
    working = {
      ...working,
      regions: {
        ...working.regions,
        [reg.id]: reg,
      },
    };
  }

  // Automatic town day lifecycle (population move-ins, weather, goals) without double-counting cash
  while (nextProgress >= TOWN_DAY_DURATION_SEC) {
    nextProgress -= TOWN_DAY_DURATION_SEC;
    working = advanceDayLifecycle(working, { applyCash: false });
    const updatedReg = working.regions[working.activeRegionId];
    working = {
      ...working,
      regions: {
        ...working.regions,
        [updatedReg.id]: {
          ...updatedReg,
          simDayProgress: nextProgress,
        },
      },
    };
  }

  return working;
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

export function buildTownPresetSave(tier: TownPresetTierId): LivingRealmSave {
  const titleByTier: Record<TownPresetTierId, string> = {
    1: "Level 1 — Cozy Town",
    2: "Level 2 — Growing Town",
    3: "Level 3 — Bustling City",
    4: "Level 4 — Metropolis",
  };
  let save: LivingRealmSave = {
    ...createDefaultRealmSave({
      name: "Mayor",
      title: titleByTier[tier],
    }),
    showcaseMode: true,
  };

  if (tier === 1) {
    const reg = save.regions[save.activeRegionId];
    save = {
      ...save,
      regions: {
        ...save.regions,
        [reg.id]: {
          ...reg,
          subtitle: "Cozy Town",
        },
      },
    };
    return save;
  }

  const applyShowcaseLayout = (
    targetTier: CityTier,
    subtitle: string,
    builds: Array<{ row: number; col: number; facility: Exclude<FacilityType, "none">; level: BuildingLevel }>,
    overrides: Partial<CityRegionState>
  ) => {
    const reg = save.regions[save.activeRegionId];
    const buildMap = new Map<string, { facility: Exclude<FacilityType, "none">; level: BuildingLevel }>();
    for (const item of builds) {
      buildMap.set(`${item.row},${item.col}`, { facility: item.facility, level: item.level });
    }
    const presetGrid = reg.grid.map((b) => {
      if (b.quarter === "civic_square") return b;
      const match = buildMap.get(`${b.row},${b.col}`);
      if (!match) {
        return { ...b, facility: "none" as const, facilityLevel: undefined };
      }
      return {
        ...b,
        facility: match.facility,
        facilityLevel: match.level,
      };
    });
    const presetRoads = generateStarterRoadsForTier(targetTier);
    const baseUpdated: CityRegionState = {
      ...reg,
      tier: targetTier,
      subtitle,
      ...overrides,
      grid: presetGrid,
      roads: presetRoads,
      roadNetwork: analyzeRoadNetwork(presetGrid, presetRoads).summary,
    };
    save = finalizeRegionUpdate(save, baseUpdated);
    const finReg = save.regions[save.activeRegionId];
    const pinnedGrid = applyTierAndUpgradesToGrid(finReg, targetTier);
    const { services: pinnedServices, workforce: pinnedWorkforce } =
      computeRegionServicesAndWorkforce(
        pinnedGrid,
        finReg.population.total,
        finReg.upgrades,
        finReg.hiredWorkers ?? 0
      );
    const pinnedTransit = computeTransitFromState(
      pinnedGrid,
      finReg.upgrades.transit,
      finReg.environment.weather,
      pinnedWorkforce.workerEfficiency,
      finReg.extraVehicles ?? 0,
      finReg.roadNetwork
    );
    save = {
      ...save,
      regions: {
        ...save.regions,
        [finReg.id]: {
          ...finReg,
          tier: targetTier,
          grid: pinnedGrid,
          services: pinnedServices,
          workforce: pinnedWorkforce,
          transit: pinnedTransit,
        },
      },
    };
  };

  if (tier === 2) {
    // Level 2 — Growing Town (rows 2..9, cols 2..9 unlocked, distinct walkable suburban layout)
    const growingLayout: Array<{
      row: number;
      col: number;
      facility: Exclude<FacilityType, "none">;
      level: BuildingLevel;
    }> = [
      // Commercial NW & Market Avenue
      { row: 2, col: 3, facility: "market", level: 2 },
      { row: 2, col: 4, facility: "solar_array", level: 1 },
      { row: 3, col: 3, facility: "housing", level: 1 },
      { row: 3, col: 4, facility: "market", level: 2 },
      { row: 3, col: 5, facility: "clinic", level: 1 },
      { row: 4, col: 3, facility: "park", level: 1 },
      { row: 4, col: 4, facility: "market", level: 2 },
      { row: 4, col: 5, facility: "workshop", level: 2 },
      { row: 5, col: 4, facility: "school", level: 1 },
      // Residential NE neighborhoods
      { row: 2, col: 7, facility: "housing", level: 2 },
      { row: 2, col: 8, facility: "park", level: 1 },
      { row: 3, col: 6, facility: "housing", level: 2 },
      { row: 3, col: 7, facility: "housing", level: 2 },
      { row: 3, col: 8, facility: "housing", level: 1 },
      { row: 4, col: 7, facility: "housing", level: 2 },
      { row: 4, col: 8, facility: "housing", level: 2 },
      { row: 5, col: 7, facility: "market", level: 1 },
      { row: 5, col: 8, facility: "park", level: 1 },
      // Greenbelt & Civic SW
      { row: 6, col: 3, facility: "water_plant", level: 2 },
      { row: 6, col: 4, facility: "clinic", level: 2 },
      { row: 7, col: 3, facility: "water_plant", level: 1 },
      { row: 7, col: 4, facility: "park", level: 2 },
      { row: 8, col: 3, facility: "park", level: 1 },
      { row: 8, col: 4, facility: "recycling", level: 1 },
      { row: 8, col: 5, facility: "school", level: 2 },
      // Craft & Transit SE
      { row: 6, col: 7, facility: "transit_hub", level: 2 },
      { row: 6, col: 8, facility: "market", level: 1 },
      { row: 7, col: 6, facility: "school", level: 1 },
      { row: 7, col: 7, facility: "transit_hub", level: 2 },
      { row: 7, col: 8, facility: "housing", level: 2 },
      { row: 8, col: 6, facility: "solar_array", level: 2 },
      { row: 8, col: 7, facility: "workshop", level: 2 },
      { row: 9, col: 7, facility: "housing", level: 1 },
    ];
    applyShowcaseLayout(2, "Growing Town", growingLayout, {
      dayCount: 8,
      metrics: { cash: 1350, reputation: 52, momentum: 64, stability: 66, trust: 65 },
      environment: {
        pollution: 24,
        publicHealth: 70,
        greenery: 62,
        waterSecurity: 74,
        energySecurity: 72,
        cleanliness: 66,
        floodRisk: 24,
        weather: "clear",
      },
      upgrades: { infrastructure: 1, transit: 1, workers: 1, schools: 1 },
      hiredWorkers: 14,
      extraVehicles: 4,
      population: {
        total: 185,
        housingCapacity: 240,
        employed: 185,
        jobsAvailable: 210,
        satisfaction: 74,
      },
    });
  } else if (tier === 3) {
    // Level 3 — Bustling City (rows 1..10, cols 1..10 unlocked, distinct bustling urban districts)
    const bustlingLayout: Array<{
      row: number;
      col: number;
      facility: Exclude<FacilityType, "none">;
      level: BuildingLevel;
    }> = [];
    for (let r = 1; r <= 10; r++) {
      for (let c = 1; c <= 10; c++) {
        if ((r === 5 || r === 6) && (c === 5 || c === 6)) continue;
        // Leave curated breathing pockets only at extreme outer corners
        if ((r === 1 || r === 10) && (c === 1 || c === 10)) continue;
        let facility: Exclude<FacilityType, "none"> = "housing";
        let level: BuildingLevel = (r >= 3 && r <= 8 && c >= 3 && c <= 8) ? 3 : 2;
        if (r === 1 || c === 1 || r === 10 || c === 10) {
          level = (r + c) % 3 === 0 ? 2 : 1;
        }
        if (r <= 5 && c <= 5) {
          // NW Commerce & Civic Core
          if ((r + c) % 5 === 0) facility = "park";
          else if ((r === 2 && c === 3) || (r === 1 && c === 4)) {
            facility = "solar_array";
            level = 3;
          } else if (r === 5 && c === 3) facility = "clinic";
          else if (r === 3 && c === 2) facility = "school";
          else if (r === 4 && c === 1) {
            facility = "water_plant";
            level = 3;
          } else if ((r + c) % 3 === 0) facility = "workshop";
          else facility = "market";
        } else if (r <= 5 && c >= 6) {
          // NE Midtown Apartments & Villas
          if (r === 2 && c === 9) facility = "park";
          else if (r === 4 && c === 9) facility = "school";
          else if (r === 5 && c === 7) facility = "market";
          else if (r === 3 && c === 6) facility = "clinic";
          else if (r === 1 && c === 8) {
            facility = "solar_array";
            level = 3;
          } else if ((r === 1 && c === 7) || (r === 2 && c === 8)) facility = "park";
          else facility = "housing";
        } else if (r >= 6 && c <= 5) {
          // SW Green Waterfront & Utilities
          if ((c === 2 && (r === 7 || r === 9)) || (c === 1 && (r === 6 || r === 8))) {
            facility = "water_plant";
            level = 3;
          } else if (c === 3 && r === 8) facility = "recycling";
          else if (r === 6 && c === 4) facility = "clinic";
          else if (r === 7 && c === 5) facility = "school";
          else if (r === 10 && c === 4) {
            facility = "solar_array";
            level = 3;
          } else if ((r + c) % 2 === 0) facility = "park";
          else facility = "housing";
        } else {
          // SE Transit, Industry & Energy
          if ((r === 7 && c === 7) || (r === 6 && c === 9) || (r === 9 && c === 8)) facility = "transit_hub";
          else if ((r === 8 && c === 6) || (r === 10 && c === 7) || (r === 6 && c === 10) || (r === 9 && c === 10)) {
            facility = "solar_array";
            level = 3;
          } else if (r === 8 && c === 8) facility = "recycling";
          else if ((r + c) % 3 === 0) facility = "workshop";
          else if (r === 9 && c === 7) facility = "market";
          else facility = "housing";
        }
        bustlingLayout.push({ row: r, col: c, facility, level });
      }
    }

    applyShowcaseLayout(3, "Bustling City", bustlingLayout, {
      dayCount: 16,
      metrics: { cash: 2400, reputation: 94, momentum: 78, stability: 76, trust: 79 },
      environment: {
        pollution: 21,
        publicHealth: 80,
        greenery: 72,
        waterSecurity: 84,
        energySecurity: 84,
        cleanliness: 78,
        floodRisk: 18,
        weather: "clear",
      },
      upgrades: { infrastructure: 2, transit: 3, workers: 2, schools: 2 },
      hiredWorkers: 34,
      extraVehicles: 8,
      population: {
        total: 420,
        housingCapacity: 480,
        employed: 420,
        jobsAvailable: 460,
        satisfaction: 82,
      },
    });
  } else {
    // Level 4 — Metropolis (12x12 compact town: 136 built blocks, minimal open space)
    const metropolisLayout: Array<{
      row: number;
      col: number;
      facility: Exclude<FacilityType, "none">;
      level: BuildingLevel;
    }> = [];
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 12; c++) {
        if ((r === 5 || r === 6) && (c === 5 || c === 6)) continue;
        // Leave only 4 tiny waterfront/corner greenspaces as deliberate corner lawns
        if ((r === 0 && c === 0) || (r === 0 && c === 11) || (r === 11 && c === 0) || (r === 11 && c === 11)) {
          metropolisLayout.push({ row: r, col: c, facility: "park", level: 3 });
          continue;
        }

        const isInner = r >= 2 && r <= 9 && c >= 2 && c <= 9;
        let level: BuildingLevel = isInner || (r + c) % 2 === 0 ? 3 : 2;
        let facility: Exclude<FacilityType, "none"> = "housing";

        if (r <= 5 && c <= 5) {
          // Dense commercial and civic district (NW)
          if ((r === 5 && c === 4) || (r === 4 && c === 5)) facility = "market";
          else if (r === 3 && c === 3) facility = "clinic";
          else if (r === 2 && c === 4) facility = "school";
          else if ((r === 1 && c === 2) || (r === 0 && c === 2)) {
            facility = "solar_array";
            level = 3;
          } else if ((r === 0 && c === 4) || (r === 2 && c === 0)) {
            facility = "water_plant";
            level = 3;
          } else if (r === 4 && c === 2) facility = "park";
          else if (r === 1 && c === 5) facility = "transit_hub";
          else if (r === 0 || c === 0) facility = c % 2 === 0 ? "workshop" : "housing";
          else facility = "market";
        } else if (r <= 5 && c >= 6) {
          // Low-rise residential neighborhood and civic campus (NE)
          if (r === 5 && c === 7) facility = "market";
          else if (r === 3 && c === 8) facility = "clinic";
          else if (r === 2 && c === 7) facility = "school";
          else if (r === 4 && c === 9) facility = "park";
          else if ((r === 1 && c === 10) || (r === 0 && c === 9)) {
            facility = "solar_array";
            level = 3;
          } else if (r === 0 && c === 7) {
            facility = "water_plant";
            level = 3;
          } else if (r === 0 && c === 8) facility = "transit_hub";
          else if (r === 5 && c === 10) facility = "market";
          else facility = "housing";
        } else if (r >= 6 && c <= 5) {
          // Green Civic Boulevard, Medical & Clean Utilities (SW)
          if ((r === 7 && c === 3) || (r === 9 && c === 1) || (r === 10 && c === 3) || (r === 11 && c === 2)) {
            facility = "water_plant";
            level = 3;
          } else if ((r === 8 && c === 4) || (r === 10 && c === 1)) facility = "recycling";
          else if (r === 6 && c === 4) facility = "clinic";
          else if ((r === 7 && c === 5) || (r === 9 && c === 4)) facility = "school";
          else if ((r === 6 && c === 2) || (r === 8 && c === 2) || (r === 10 && c === 5)) facility = "park";
          else if ((r === 9 && c === 2) || (r === 11 && c === 4)) {
            facility = "solar_array";
            level = 3;
          } else facility = "housing";
        } else {
          // Metro Transit, Clean Tech & Commerce (SE)
          if ((r === 7 && c === 7) || (r === 6 && c === 9) || (r === 9 && c === 9) || (r === 10 && c === 7)) {
            facility = "transit_hub";
          } else if ((r === 8 && c === 6) || (r === 11 && c === 8) || (r === 7 && c === 11) || (r === 9 && c === 11) || (r === 11 && c === 10)) {
            facility = "solar_array";
            level = 3;
          } else if (r === 11 && c === 7) {
            facility = "water_plant";
            level = 3;
          } else if ((r === 8 && c === 8) || (r === 10 && c === 10)) {
            facility = "recycling";
          } else if ((r === 9 && c === 7) || (r === 6 && c === 8)) {
            facility = "market";
          } else if (r === 9 && c === 8) {
            facility = "school";
          } else if (r === 10 && c === 6) {
            facility = "park";
          } else if (c === 11 || r === 11 || (r === 8 && c === 7)) {
            facility = "workshop";
          } else {
            facility = "housing";
          }
        }
        metropolisLayout.push({ row: r, col: c, facility, level });
      }
    }

    applyShowcaseLayout(4, "Metropolis", metropolisLayout, {
      dayCount: 30,
      metrics: { cash: 6400, reputation: 220, momentum: 90, stability: 88, trust: 92 },
      environment: {
        pollution: 14,
        publicHealth: 92,
        greenery: 85,
        waterSecurity: 94,
        energySecurity: 95,
        cleanliness: 88,
        floodRisk: 12,
        weather: "clear",
      },
      upgrades: { infrastructure: 4, transit: 4, workers: 4, schools: 4 },
      hiredWorkers: 72,
      extraVehicles: 14,
      population: {
        total: 1280,
        housingCapacity: 1450,
        employed: 1280,
        jobsAvailable: 1400,
        satisfaction: 92,
      },
    });
  }

  return {
    ...save,
    requests: createStarterRequestsForRegion(save.regions[save.activeRegionId], false),
  };
}

export function hydrateRealmSave(raw: unknown): LivingRealmSave | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<Omit<LivingRealmSave, "version">> & {
    version?: unknown;
    judgeDemoMode?: boolean;
  };
  if (
    (parsed.version !== 2 && parsed.version !== 3 && parsed.version !== 4) ||
    !parsed.regions?.sunlit_valley
  ) {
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

  const activeReg = regions[activeRegionId];
  const fallbackRequests = createStarterRequestsForRegion(activeReg, false);
  const rawRequests = parsed.requests;
  const requests =
    rawRequests &&
    typeof rawRequests === "object" &&
    Array.isArray(rawRequests.active) &&
    Array.isArray(rawRequests.completed)
      ? {
          active: rawRequests.active.slice(0, 3),
          completed: rawRequests.completed.slice(0, 30),
          completedIds: Array.isArray(rawRequests.completedIds) ? rawRequests.completedIds : [],
          lastGeneratedAt:
            typeof rawRequests.lastGeneratedAt === "number" ? rawRequests.lastGeneratedAt : 0,
          lastSource: rawRequests.lastSource === "gemini" ? ("gemini" as const) : ("built_in" as const),
          aiConfigured: Boolean(rawRequests.aiConfigured),
          fallbackReason:
            typeof rawRequests.fallbackReason === "string" ? rawRequests.fallbackReason : undefined,
        }
      : fallbackRequests;

  return {
    version: 4,
    activeRegionId,
    governor: parsed.governor
      ? {
          name: parsed.governor.name || "Mayor",
          title: parsed.governor.title || "Town Mayor",
          createdAt,
        }
      : baseDefaults.governor,
    showcaseMode: Boolean(parsed.showcaseMode ?? parsed.judgeDemoMode),
    regions,
    requests,
    lastSavedAt:
      typeof parsed.lastSavedAt === "number" && Number.isFinite(parsed.lastSavedAt)
        ? parsed.lastSavedAt
        : Date.now(),
  };
}

export function loadRealmSave(): LivingRealmSave {
  try {
    if (typeof localStorage === "undefined") return createDefaultRealmSave();
    const raw =
      localStorage.getItem(REALM_SAVE_KEY) ?? localStorage.getItem(LEGACY_REALM_SAVE_KEY);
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
      JSON.stringify({ ...save, version: 4, lastSavedAt: Date.now() })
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
