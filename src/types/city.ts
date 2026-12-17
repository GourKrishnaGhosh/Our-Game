export type CityTier = 1 | 2 | 3 | 4;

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

export type FactionId = "guild" | "commons" | "directorate";

export type ResistanceKind =
  | "none"
  | "construction_strike"
  | "plaza_protest"
  | "maintenance_decay";

export type UpgradeCategory = "infrastructure" | "transit" | "workers";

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
  | "airport";

export interface AirportFootprint {
  anchorRow: number;
  anchorCol: number;
  spanRows: number;
  spanCols: number;
  rotationQuarter: 0 | 1 | 2 | 3;
}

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

export interface FactionStanding {
  id: FactionId;
  name: string;
  role: string;
  loyalty: number;
  resistance: ResistanceKind;
  grievance: string;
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
  hiredStaff?: number;
}

export interface TransitState {
  level: number;
  hubCount: number;
  fleetVehicles: number;
  purchasedBuses?: number;
  passengerCapacity: number;
  reliability: number;
  dailyTransitRevenue: number;
  dailyTransitUpkeep: number;
  emissionsReduction: number;
  tierLabel: string;
}

export interface EconomyRateSnapshot {
  grossPerDay: number;
  upkeepPerDay: number;
  netPerDay: number;
  grossPerSec: number;
  upkeepPerSec: number;
  netPerSec: number;
  staffRevenueMult: number;
  brownoutMult: number;
  staffWageUpkeepPerDay: number;
  busFareRevenuePerDay: number;
  busUpkeepPerDay: number;
  roadUpkeepPerDay: number;
  debtInterestPerDay: number;
}

export interface CouncilTurnRecord {
  role: "governor" | "director";
  focusAdvisor?: FactionId | "all";
  message: string;
  day: number;
}

export type RoadCategory = "local" | "collector" | "boulevard" | "transit";

export interface RoadSegmentRecord {
  id: string;
  orientation: "h" | "v";
  /** Grid line index 0..12. For 'h', row line index; for 'v', column line index. */
  line: number;
  /** Edge span index 0..11 along the perpendicular axis. */
  pos: number;
  category: RoadCategory;
}

export interface RoadNetworkSummary {
  totalSegments: number;
  connectedSegments: number;
  disconnectedSegments: number;
  intersectionCount: number;
  tJunctionCount: number;
  fourWayCount: number;
  transitCorridorSegments: number;
  dailyRoadUpkeep: number;
  connectedBuiltBuildings: number;
  unconnectedBuiltBuildings: number;
  disconnectedRoadBuildings: number;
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
  hasProtest: boolean;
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
  | "economy"
  | "governance"
  | "crisis";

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
  sourceQuestion?: string;
  objective: MissionObjective;
  targetRow?: number;
  targetCol?: number;
  rewardMetrics: Partial<CoreMetrics>;
  rewardEnv: Partial<Omit<EnvironmentState, "weather">>;
  rewardFactions: Partial<Record<FactionId, number>>;
  penaltyMetrics: Partial<CoreMetrics>;
  penaltyFactions: Partial<Record<FactionId, number>>;
  startDay: number;
  deadlineDay: number;
  status: "active" | "completed" | "failed";
  followUpTopic?: string;
}

export type WorldCommand =
  | { type: "ADJUST_METRICS"; delta: Partial<CoreMetrics> }
  | { type: "ADJUST_ENVIRONMENT"; delta: Partial<Omit<EnvironmentState, "weather">> }
  | { type: "ADJUST_FACTIONS"; delta: Partial<Record<FactionId, number>> }
  | { type: "SET_WEATHER"; weather: WeatherType }
  | {
      type: "START_MISSION";
      mission: Omit<MissionState, "id" | "startDay" | "deadlineDay" | "status"> & {
        durationDays: number;
      };
    }
  | {
      type: "CONSTRUCT_FACILITY";
      facility: FacilityType;
      row?: number;
      col?: number;
      quarter?: QuarterId;
      cost?: number;
    }
  | {
      type: "UPGRADE_FACILITY";
      row: number;
      col: number;
    }
  | {
      type: "ERECT_MONUMENT";
      title: string;
      inscription: string;
      row?: number;
      col?: number;
    };

export interface ChronicleEntry {
  id: string;
  day: number;
  timestamp: number;
  regionId: RegionId;
  kind:
    | "decree"
    | "mission_completed"
    | "mission_failed"
    | "construction"
    | "environment"
    | "day_summary";
  question: string;
  chosenStance: string;
  advisorPushback: string;
  consequenceSummary: string;
  pillarDelta: Partial<CoreMetrics>;
  factionDelta: Partial<Record<FactionId, number>>;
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

export interface CommunityRequest {
  id: string;
  title: string;
  quarter: QuarterId;
  category:
    | "housing"
    | "parks"
    | "health"
    | "education"
    | "cleanliness"
    | "transit"
    | "power"
    | "roads";
  requesterGroup: string;
  description: string;
  targetDescription: string;
  cashReward: number;
  reputationReward: number;
  satisfactionBonus: number;
  completed: boolean;
  claimed: boolean;
  targetParcel?: { row: number; col: number };
}

export interface DailyQuotaState {
  dateKey: string;
  questionsUsed: number;
  maxQuestionsPerDay: number;
}

export interface DistrictUpgrades {
  infrastructure: number;
  transit: number;
  workers: number;
}

export interface CityRegionState {
  id: RegionId;
  name: string;
  subtitle: string;
  unlocked: boolean;
  tier: CityTier;
  dayCount: number;
  realTimeSeconds?: number;
  cashRemainder?: number;
  hiredStaff?: number;
  purchasedBuses?: number;
  busStopSegmentIds?: string[];
  economy?: EconomyRateSnapshot;
  metrics: CoreMetrics;
  environment: EnvironmentState;
  population: PopulationState;
  services: CityServicesState;
  workforce: WorkforceState;
  transit: TransitState;
  factions: Record<FactionId, FactionStanding>;
  upgrades: DistrictUpgrades;
  grid: CityBlock[];
  roads?: RoadSegmentRecord[];
  roadNetwork?: RoadNetworkSummary;
  aviation?: AviationSummary;
  missions: MissionState[];
  contracts: CivicContract[];
  communityRequests?: CommunityRequest[];
  chronicle: ChronicleEntry[];
  councilHistory?: CouncilTurnRecord[];
  townProjects?: TownProject[];
  townMemory?: TownMemoryEntry[];
  askTownHistory?: AskTownConversationItem[];
}

export interface AskTownConversationItem {
  id: string;
  timestamp: number;
  question: string;
  response: any | null;
  source: "gemini" | "deterministic";
  errorNote?: string;
}

export type TownPulseStatus = "healthy" | "watch" | "critical";

export interface TownPulseCategory {
  id:
    | "economy"
    | "utilities"
    | "roads_transit"
    | "housing_jobs"
    | "workforce"
    | "services"
    | "expansion";
  label: string;
  status: TownPulseStatus;
  metricLabel: string;
  detail: string;
  focusPlot?: { row: number; col: number };
}

export type TownProjectStepKind =
  | "build_facility"
  | "upgrade_facility"
  | "hire_staff"
  | "buy_bus"
  | "upgrade_roads"
  | "place_bus_stop"
  | "upgrade_district";

export interface TownProjectStep {
  id: string;
  title: string;
  detail: string;
  status: "pending" | "completed" | "invalidated";
  kind: TownProjectStepKind;
  targetPlot?: { row: number; col: number };
  facility?: Exclude<FacilityType, "none">;
  upgradeCategory?: UpgradeCategory;
  targetValue?: number;
  invalidationReason?: string;
}

export interface TownProject {
  id: string;
  title: string;
  summary: string;
  category: string;
  status: "active" | "completed" | "abandoned";
  createdAt: number;
  steps: TownProjectStep[];
}

export interface TownMemoryEntry {
  id: string;
  timestamp: number;
  day: number;
  kind: "build" | "upgrade" | "move" | "road" | "transit" | "staff" | "project" | "advice";
  summary: string;
  detail: string;
  targetPlot?: { row: number; col: number };
}

export type WhatIfAction =
  | {
      kind: "build_facility";
      facility: Exclude<FacilityType, "none">;
      row: number;
      col: number;
    }
  | { kind: "upgrade_facility"; row: number; col: number }
  | { kind: "hire_staff" }
  | { kind: "buy_bus" }
  | { kind: "upgrade_road_batch" }
  | { kind: "upgrade_district"; category: UpgradeCategory };

export interface WhatIfDeltaMetric {
  label: string;
  before: string;
  after: string;
  delta: string;
  positive: boolean | null;
}

export interface WhatIfResult {
  actionLabel: string;
  permitted: boolean;
  reason: string | null;
  cost: number;
  metrics: WhatIfDeltaMetric[];
  nearbyContext: string[];
  summary: string;
}

export interface TutorialState {
  stepIndex: number;
  completed: boolean;
  dismissed: boolean;
  skippedSteps: string[];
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

export interface GovernorProfile {
  name: string;
  title: string;
  principle: "people_first" | "pragmatic_strategist" | "relentless_innovator";
  createdAt: number;
}

export interface LivingRealmSave {
  version: 2;
  activeRegionId: RegionId;
  governor: GovernorProfile;
  quota: DailyQuotaState;
  judgeDemoMode: boolean;
  tutorialState?: TutorialState;
  regions: Record<RegionId, CityRegionState>;
  lastSavedAt: number;
}
