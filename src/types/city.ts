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

export interface CoreMetrics {
  cash: number;
  reputation: number;
  momentum: number;
  stability: number;
  trust: number;
}

export interface FactionStanding {
  id: FactionId;
  name: string;
  role: string;
  loyalty: number;
  resistance: ResistanceKind;
  grievance: string;
}

export interface CityBlock {
  row: number;
  col: number;
  quarter: QuarterId;
  unlocked: boolean;
  blockTier: CityTier;
  kind: "plaza" | "commercial" | "residential" | "park" | "transit" | "outskirts";
  hasSolarRoof: boolean;
  hasBusLane: boolean;
  hasTramTrack: boolean;
  hasProtest: boolean;
  monumentId?: string;
}

export type CityWeather = "clear" | "cloudy" | "rain" | "storm" | "heatwave" | "smog";

export interface CityEnvironment {
  weather: CityWeather;
  weatherDaysRemaining: number;
  pollution: number;
  waterSecurity: number;
  greenery: number;
  cleanliness: number;
  energySecurity: number;
  floodRisk: number;
  publicHealth: number;
}

export interface WorldEffectDelta {
  weather?: CityWeather;
  weatherDays?: number;
  pollution?: number;
  waterSecurity?: number;
  greenery?: number;
  cleanliness?: number;
  energySecurity?: number;
  floodRisk?: number;
  publicHealth?: number;
}

export interface ChronicleEntry {
  id: string;
  day: number;
  timestamp: number;
  regionId: RegionId;
  question: string;
  chosenStance: string;
  advisorPushback: string;
  consequenceSummary: string;
  pillarDelta: Partial<CoreMetrics>;
  factionDelta: Partial<Record<FactionId, number>>;\n  worldEffects?: WorldEffectDelta;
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
  metrics: CoreMetrics;
  factions: Record<FactionId, FactionStanding>;
  upgrades: DistrictUpgrades;
  grid: CityBlock[];
  contracts: CivicContract[];
  chronicle: ChronicleEntry[];\n  environment?: CityEnvironment;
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
  regions: Record<RegionId, CityRegionState>;
  lastSavedAt: number;
  /** One-time test-build starting-cash grant. */
  testStartingCashApplied?: boolean;
}
