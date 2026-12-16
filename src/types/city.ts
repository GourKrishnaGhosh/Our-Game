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
  | "transit_hub";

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

export interface CouncilTurnRecord {
  role: "governor" | "director";
  focusAdvisor?: FactionId | "all";
  message: string;
  day: number;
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
  damaged?: boolean;
  monumentId?: string;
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

export interface DailyQuotaState {
  dateKey: string;
  questionsUsed: number;
  maxQuestionsPerDay: number;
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
  factions: Record<FactionId, FactionStanding>;
  upgrades: DistrictUpgrades;
  hiredWorkers?: number;
  extraVehicles?: number;
  grid: CityBlock[];
  missions: MissionState[];
  contracts: CivicContract[];
  chronicle: ChronicleEntry[];
  councilHistory?: CouncilTurnRecord[];
  coreMeters: CoreFourMeters;
  recoveryTurnRequired: boolean;
  simSeed: number;
}

export interface CityEconomySummary {
  dailyRevenue: number;
  dailyUpkeep: number;
  netDailyIncome: number;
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

export type JudgeShowcaseTierId = 1 | 2 | 3 | 4;

export interface GovernorProfile {
  name: string;
  title: string;
  principle: "people_first" | "pragmatic_strategist" | "relentless_innovator";
  createdAt: number;
}

export interface LivingRealmSave {
  version: 2 | 3;
  activeRegionId: RegionId;
  governor: GovernorProfile;
  quota: DailyQuotaState;
  judgeDemoMode: boolean;
  regions: Record<RegionId, CityRegionState>;
  playerWallet: PlayerWalletState;
  lastSavedAt: number;
}

// ============================================================================
// Stage 2: Three-Advisor Single-Call Deliberation Contract
// ============================================================================

export type CoreMeterKey = "environment" | "publicHealth" | "prosperity" | "order";

export interface CoreFourMeters {
  environment: number;
  publicHealth: number;
  prosperity: number;
  order: number;
}

export type CouncilAdvisorId = "guild" | "commons" | "directorate";

export type DeliberationSource = "gemini" | "cache" | "offline_fallback";

export type DilemmaCategory =
  | "infrastructure"
  | "healthcare"
  | "environment"
  | "economy"
  | "governance"
  | "water"
  | "energy"
  | "transit"
  | "housing"
  | "security";

export interface CouncilRewardInput {
  category: DilemmaCategory;
  difficulty: 1 | 2 | 3;
  estimatedCost: number;
  recurringUpkeepImpact: number;
}

export interface CouncilSecondaryEffects {
  constructFacility?: FacilityType;
  weatherShift?: WeatherType | "unchanged";
  cashProjectCost?: number;
}

export interface CouncilOption {
  id: string;
  advisorId: CouncilAdvisorId;
  label: string;
  explanation: string;
  chronicleSnippet: string;
  meterDeltas: CoreFourMeters;
  secondaryEffects?: CouncilSecondaryEffects;
  rewardInput: CouncilRewardInput;
}

export interface CouncilAdvisor {
  id: CouncilAdvisorId;
  name: string;
  perspective: string;
  socraticQuestions: string[];
  options: [CouncilOption, CouncilOption, CouncilOption, CouncilOption];
}

export interface BoundedWorldSnapshot {
  regionId: RegionId;
  regionName: string;
  tier: CityTier;
  dayCount: number;
  coreMeters: CoreFourMeters;
  treasuryCash: number;
  populationTotal: number;
  employedTotal: number;
  waterSurplus: number;
  powerSurplus: number;
  pollution: number;
  publicHealthEnv: number;
  floodRisk: number;
  weather: WeatherType;
  upgrades: DistrictUpgrades;
  facilityCounts: Partial<Record<Exclude<FacilityType, "none">, number>>;
  recentChronicle: Array<{
    day: number;
    kind: ChronicleEntry["kind"];
    chosenStance: string;
    consequenceSummary: string;
  }>;
}

export interface CouncilDeliberationPackage {
  deliberationId: string;
  schemaVersion: 2;
  question: string;
  normalizedQuestion: string;
  contextKey: string;
  councilContext: string;
  situationSummary: string;
  chronicleEcho: string | null;
  source: DeliberationSource;
  offlineMode: boolean;
  offlineReason?: string;
  createdAt: number;
  advisors: [CouncilAdvisor, CouncilAdvisor, CouncilAdvisor];
}

// ============================================================================
// Stage 3 Preparation Interfaces (Contracts Only — Not Implemented in Stage 2)
// ============================================================================

export interface CouncilSelectionInput {
  deliberationId: string;
  selections: Record<CouncilAdvisorId, string>;
}

export interface MeterResolutionResult {
  before: CoreFourMeters;
  combinedRawDeltas: CoreFourMeters;
  afterBaseClamp: CoreFourMeters;
  afterSynergy: CoreFourMeters;
  afterDisasters: CoreFourMeters;
}

export interface SynergyEvaluationResult {
  eligible: boolean;
  bonusPerMeter: number;
  netDeltaTotal: number;
  minIndividualDelta: number;
  deltaSpread: number;
  minBaseMeterAfter: number;
  reason: string;
}

export interface DisasterRiskRoll {
  meter: Exclude<CoreMeterKey, "prosperity">;
  meterValue: number;
  probability: number;
  roll: number;
  triggered: boolean;
  disasterKind: "ecological" | "health" | "civic";
}

export interface DisasterEvaluationResult {
  seedUsed: number;
  riskRolls: DisasterRiskRoll[];
  compoundCollapseTriggered: boolean;
  severity: 0 | 1 | 2 | 3;
  damagedParcels: Array<{ row: number; col: number; facility: FacilityType }>;
  recoveryTurnRequired: boolean;
}

export interface PlayerRewardBreakdown {
  baseReward: number;
  difficultyMultiplier: number;
  economicMultiplier: number;
  effortCostComponent: number;
  synergyBonus: number;
  collapsePenaltyMultiplier: number;
  finalReward: number;
  reasonCode:
    | "STANDARD_PAYOUT"
    | "FLOOR_APPLIED"
    | "CAP_APPLIED"
    | "COLLAPSE_REDUCED"
    | "REJECTED_DUPLICATE"
    | "REJECTED_INVALID";
}

export interface RewardLedgerEntry {
  deliberationId: string;
  day: number;
  amount: number;
  reasonCode: PlayerRewardBreakdown["reasonCode"];
  timestamp: number;
}

export interface PlayerWalletState {
  balance: number;
  totalEarned: number;
  completedDeliberationIds: string[];
  ledger: RewardLedgerEntry[];
}

export interface ChronicleTransactionRecord {
  entryId: string;
  deliberationId: string;
  question: string;
  selectedOptionLabels: Record<CouncilAdvisorId, string>;
  meterDeltaSummary: CoreFourMeters;
  synergyTriggered: boolean;
  disasterSummary: string | null;
  playerRewardEarned: number;
  treasuryCashDelta: number;
}

export interface AppliedSimulationChange {
  kind:
    | "meter"
    | "treasury"
    | "wallet"
    | "facility_built"
    | "facility_damaged"
    | "weather"
    | "synergy"
    | "crisis"
    | "collapse"
    | "recovery"
    | "legacy_metric"
    | "deferred";
  label: string;
  detail: string;
  deltaText?: string;
  tone: "positive" | "negative" | "neutral" | "warning";
}

export type CouncilSpeakerRole = "player" | CouncilAdvisorId;

export interface CouncilConversationTurn {
  id: string;
  turnIndex: number;
  speaker: CouncilSpeakerRole;
  speakerName: string;
  message: string;
  followUpQuestion?: string;
  suggestedReplies?: string[];
  selectedReplyLabel?: string;
  source: DeliberationSource;
  createdAt: number;
}

export type CouncilSessionPhase = "question" | "dialogue" | "options" | "resolved";

export interface CouncilBudgetState {
  targetCalls: number;
  maxCalls: number;
  geminiCallsUsed: number;
  offlineFallbackCount: number;
  budgetExhausted: boolean;
}

export interface CouncilResolutionNarrative {
  source: "gemini" | "local_fallback";
  recommendation: string;
  summary: string;
  nextStep: string;
  offlineDisclosure?: string;
  generatedAt: number;
}

export interface CouncilActiveSession {
  sessionId: string;
  regionId: RegionId;
  phase: CouncilSessionPhase;
  question: string;
  activeAdvisorIndex: number;
  turns: CouncilConversationTurn[];
  budget: CouncilBudgetState;
  offlineMode: boolean;
  offlineReason?: string;
  deliberationPackage: CouncilDeliberationPackage | null;
  selections: Partial<Record<CouncilAdvisorId, string>>;
  resolutionResult: DeliberationResolutionResult | null;
  narrative: CouncilResolutionNarrative | null;
  updatedAt: number;
}

export interface DeliberationResolutionResult {
  ok: boolean;
  error?: string;
  save: LivingRealmSave;
  meters?: MeterResolutionResult;
  synergy?: SynergyEvaluationResult;
  disasters?: DisasterEvaluationResult;
  reward?: PlayerRewardBreakdown;
  chronicleRecord?: ChronicleTransactionRecord;
  appliedChanges?: AppliedSimulationChange[];
  narrative?: CouncilResolutionNarrative;
}

export interface Stage3SaveMigrationSpec {
  targetVersion: 3;
  defaultCoreMeters: CoreFourMeters;
  defaultPlayerWallet: PlayerWalletState;
  defaultSimSeedDerivation: (regionId: RegionId, createdAt: number) => number;
}

export interface CouncilResolveApiResponse {
  ok: boolean;
  error?: string;
  code?: string;
  deliberationId: string;
  validatedSelections?: Record<CouncilAdvisorId, string>;
  resolution?: DeliberationResolutionResult;
  narrative?: CouncilResolutionNarrative;
  budget?: CouncilBudgetState;
}

export interface CouncilTurnApiResponse {
  ok: boolean;
  error?: string;
  code?: string;
  retryAfterSec?: number;
  sessionId: string;
  advisorId: CouncilAdvisorId;
  advisorName: string;
  statement: string;
  followUpQuestion: string;
  suggestedReplies: string[];
  readyForOptions: boolean;
  source: DeliberationSource;
  offlineMode: boolean;
  offlineReason?: string;
  budget: CouncilBudgetState;
}

export interface CouncilNarrateApiResponse {
  ok: boolean;
  error?: string;
  code?: string;
  deliberationId: string;
  narrative?: CouncilResolutionNarrative;
  budget?: CouncilBudgetState;
}
