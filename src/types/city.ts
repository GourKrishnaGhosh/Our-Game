export type CityTier = 1 | 2 | 3 | 4;
export type TownPresetTierId = 1 | 2 | 3 | 4;

export type RegionId =
  | "sunlit_valley"
  | "coastal_harbor"
  | "alpine_hub"
  | "arid_oasis";

export type QuarterId =
  | "civic_square"
  | "commercial_nw"
  | "residential_ne"
  | "waterfront_sw"
  | "transit_se"
  | "outskirts";

export type UpgradeCategory = "infrastructure" | "transit" | "workers" | "schools";

export type WeatherType =
  | "clear"
  | "cloudy"
  | "rain"
  | "storm"
  | "heatwave"
  | "smog"
  | "flooding";

export type FacilityType =
  | "none"
  | "housing"
  | "market"
  | "clinic"
  | "school"
  | "water_plant"
  | "solar_array"
  | "park"
  | "recycling"
  | "workshop"
  | "transit_hub"
  | "road"
  | "airport";

export type FacilityCategory = "civic" | "utilities" | "economy" | "housing";

export interface CoreMetrics {
  cash: number;
  reputation: number;
  momentum: number;
  stability: number;
  trust: number;
}

export interface EnvironmentState {
  pollution: number;
  waterSecurity: number;
  energySecurity: number;
  greenery: number;
  cleanliness: number;
  floodRisk: number;
  publicHealth: number;
  weather: WeatherType;
}

export interface PopulationState {
  total: number;
  housingCapacity: number;
  employed: number;
  jobsAvailable: number;
  satisfaction: number;
}

export interface CityServicesState {
  healthcareCapacity: number;
  healthcareDemand: number;
  healthcareCoverage: number;
  educationCapacity: number;
  educationDemand: number;
  educationCoverage: number;
  waterSupply: number;
  waterDemand: number;
  powerSupply: number;
  powerDemand: number;
}

export type BuildingLevel = 1 | 2 | 3;

export interface WorkforceState {
  totalWorkers: number;
  skilledWorkers: number;
  unskilledWorkers: number;
  requiredWorkers: number;
  requiredSkilledWorkers: number;
  workerEfficiency: number;
  trainingLevel: number;
}

export interface TransitState {
  level: number;
  hubCount: number;
  fleetVehicles: number;
  passengerCapacity: number;
  reliability: number;
  dailyTransitRevenue: number;
  dailyTransitUpkeep: number;
  emissionsReduction: number;
  tierLabel: string;
}

export type RoadCategory = "local" | "collector" | "boulevard" | "transit";

export interface RoadSegmentRecord {
  id: string;
  orientation: "h" | "v";
  line: number;
  pos: number;
  category: RoadCategory;
  hasTramTrack?: boolean;
  hasProtest?: boolean;
  monumentId?: string;
  isStarter?: boolean;
}

export interface RoadNetworkSummary {
  totalSegments: number;
  connectedSegments: number;
  disconnectedSegments: number;
  intersectionCount: number;
  tJunctionCount: number;
  fourWayCount: number;
  transitCorridorSegments: number;
  totalCapacity: number;
  connectedCapacity: number;
  transitBonus: number;
  dailyRoadUpkeep: number;
  connectedBuiltBuildings: number;
  unconnectedBuiltBuildings: number;
  disconnectedRoadBuildings: number;
}

export interface AirportFootprint {
  anchorRow: number;
  anchorCol: number;
  spanRows: number;
  spanCols: number;
  rotationQuarter: 0 | 1 | 2 | 3;
}

export interface AviationSummary {
  airportCount: number;
  regionalCount: number;
  internationalCount: number;
  activeAircraft: number;
  activeHelicopters: number;
  dailyAviationRevenue: number;
  passengerCapacity: number;
}

export interface CityBlock {
  row: number;
  col: number;
  quarter: QuarterId;
  unlocked: boolean;
  blockTier: CityTier;
  kind: "plaza" | "commercial" | "residential" | "park" | "transit" | "outskirts";
  facility: FacilityType;
  facilityLevel?: BuildingLevel;
  appliedMetricBonus?: Partial<CoreMetrics>;
  appliedEnvDelta?: Partial<Omit<EnvironmentState, "weather">>;
  hasSolarRoof: boolean;
  hasBusLane: boolean;
  hasTramTrack: boolean;
  damaged?: boolean;
  monumentId?: string;
  airportFootprint?: AirportFootprint;
}

export type MissionCategory =
  | "healthcare"
  | "housing"
  | "education"
  | "environment"
  | "water"
  | "energy"
  | "transit"
  | "economy";

export type MissionConditionType =
  | "build_facility"
  | "env_at_least"
  | "env_at_most"
  | "metric_at_least"
  | "upgrade_at_least";

export interface MissionObjective {
  type: MissionConditionType;
  label: string;
  facility?: FacilityType;
  quarter?: QuarterId;
  envKey?: keyof Omit<EnvironmentState, "weather">;
  metricKey?: keyof CoreMetrics;
  upgradeKey?: UpgradeCategory;
  targetValue: number;
}

export interface MissionState {
  id: string;
  title: string;
  category: MissionCategory;
  summary: string;
  context: string;
  objective: MissionObjective;
  targetRow?: number;
  targetCol?: number;
  rewardMetrics: Partial<CoreMetrics>;
  rewardEnv: Partial<Omit<EnvironmentState, "weather">>;
  penaltyMetrics: Partial<CoreMetrics>;
  startDay: number;
  deadlineDay: number;
  status: "active" | "completed" | "failed";
}

export interface ChronicleEntry {
  id: string;
  day: number;
  timestamp: number;
  regionId: RegionId;
  kind:
    | "construction"
    | "mission_completed"
    | "mission_failed"
    | "request_completed"
    | "level_up"
    | "grant"
    | "environment"
    | "day_summary";
  title: string;
  summary: string;
  detail?: string;
  cashDelta?: number;
  erectedMonument?: {
    id: string;
    title: string;
    inscription: string;
    row: number;
    col: number;
  };
}

export interface CivicContract {
  id: string;
  title: string;
  quarter: QuarterId;
  description: string;
  cashReward: number;
  reputationReward: number;
  row: number;
  col: number;
  completed: boolean;
}

export interface DistrictUpgrades {
  infrastructure: number;
  transit: number;
  workers: number;
  schools?: number;
}

export interface CityRegionState {
  id: RegionId;
  name: string;
  subtitle: string;
  unlocked: boolean;
  tier: CityTier;
  dayCount: number;
  metrics: CoreMetrics;
  environment: EnvironmentState;
  population: PopulationState;
  services: CityServicesState;
  workforce: WorkforceState;
  transit: TransitState;
  upgrades: DistrictUpgrades;
  hiredWorkers?: number;
  extraVehicles?: number;
  roads?: RoadSegmentRecord[];
  roadNetwork?: RoadNetworkSummary;
  aviation?: AviationSummary;
  grid: CityBlock[];
  missions: MissionState[];
  contracts: CivicContract[];
  chronicle: ChronicleEntry[];
  simSeed: number;
  simDayProgress?: number;
  cashAccumulator?: number;
}

export type SimSpeed = 0 | 1 | 2;

export interface CityEconomySummary {
  dailyRevenue: number;
  dailyUpkeep: number;
  netDailyIncome: number;
  incomePerSec: number;
  expensesPerSec: number;
  wagesPerSec: number;
  upkeepPerSec: number;
  netPerSec: number;
  economicHealthPct: number;
  employmentPct: number;
  payrollUpkeep: number;
  transitNet: number;
}

export type WeatherImpactPolarity = "good" | "neutral" | "bad";

export interface WeatherCatalogEntry {
  id: WeatherType;
  label: string;
  polarity: WeatherImpactPolarity;
  summary: string;
  effectsLabel: string;
  trafficSpeedMult: number;
  pedestrianSpeedMult: number;
}

export interface MayorProfile {
  name: string;
  title: string;
  createdAt: number;
}

// ============================================================================
// Community Requests (Gemini + Deterministic Validation)
// ============================================================================

export type CommunityRequestObjectiveType =
  | "build_facility"
  | "upgrade_facility"
  | "reach_residents"
  | "reach_daily_income"
  | "reach_homes_available"
  | "upgrade_infrastructure"
  | "upgrade_schools"
  | "reach_greenery"
  | "resolve_utility_shortage";

export type CommunityRequestSource = "gemini" | "built_in";

export interface CommunityRequest {
  id: string;
  residentName: string;
  residentRole: string;
  title: string;
  story: string;
  reason: string;
  objectiveType: CommunityRequestObjectiveType;
  facility?: Exclude<FacilityType, "none" | "airport">;
  targetValue: number;
  rewardCash: number;
  source: CommunityRequestSource;
  createdDay: number;
  status: "active" | "completed";
  completedDay?: number;
}

export interface CommunityRequestState {
  active: CommunityRequest[];
  completed: CommunityRequest[];
  completedIds: string[];
  lastGeneratedAt: number;
  lastSource: CommunityRequestSource;
  aiConfigured: boolean;
  fallbackReason?: string;
}

export interface BoundedTownSnapshot {
  regionId: RegionId;
  regionName: string;
  townLevel: CityTier;
  dayCount: number;
  money: number;
  dailyIncome: number;
  residents: number;
  housingCapacity: number;
  homesAvailable: number;
  waterSurplus: number;
  powerSurplus: number;
  greenery: number;
  pollution: number;
  publicHealth: number;
  educationCoverage: number;
  workerEfficiency: number;
  infrastructureLevel: number;
  schoolsLevel: number;
  facilityCounts: Partial<Record<Exclude<FacilityType, "none">, number>>;
  upgradedBuildingsCount: number;
  activeRequestTitles: string[];
  completedRequestIds: string[];
}

export interface CommunityRequestsStatusResponse {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
  cooldownSec: number;
}

export interface CommunityRequestsGenerateResponse {
  ok: boolean;
  source: CommunityRequestSource;
  aiConfigured: boolean;
  fallbackReason?: string;
  requests: CommunityRequest[];
  retryAfterSec?: number;
  error?: string;
}

export type TownPlannerSource = "gemini" | "built_in";

export interface TownPlannerSnapshot {
  regionId: RegionId;
  regionName: string;
  townLevel: CityTier;
  dayCount: number;
  money: number;
  incomePerSec: number;
  expensesPerSec: number;
  wagesPerSec: number;
  netPerSec: number;
  residents: number;
  housingCapacity: number;
  employed: number;
  jobsAvailable: number;
  workerEfficiency: number;
  hiredWorkers: number;
  requiredWorkers: number;
  requiredSkilledWorkers: number;
  skilledWorkers: number;
  waterSurplus: number;
  powerSurplus: number;
  greenery: number;
  pollution: number;
  publicHealth: number;
  educationCoverage: number;
  infrastructureLevel: number;
  schoolsLevel: number;
  transitLevel: number;
  workersLevel: number;
  weather: WeatherType;
  damagedCount: number;
  facilityCounts: Partial<Record<Exclude<FacilityType, "none">, number>>;
}

export interface TownPlannerRecommendation {
  title: string;
  action: string;
  expectedBenefit: string;
  costEstimate: string;
  tradeOff: string;
}

export interface TownPlannerStatusResponse {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
  cooldownSec: number;
}

export interface TownPlannerAskResponse {
  ok: boolean;
  source: TownPlannerSource;
  aiConfigured: boolean;
  fallbackBanner?: string;
  diagnosis: string;
  recommendations: TownPlannerRecommendation[];
  retryAfterSec?: number;
  error?: string;
}

export interface LivingRealmSave {
  version: 4;
  activeRegionId: RegionId;
  governor: MayorProfile;
  showcaseMode: boolean;
  regions: Record<RegionId, CityRegionState>;
  requests: CommunityRequestState;
  lastSavedAt: number;
}
