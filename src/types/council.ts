export type DistrictId = "neighborhood" | "midtown" | "skyline";

export type WeatherKind =
  | "clear_zenith"
  | "diagonal_rain"
  | "amber_smog"
  | "ember_drift"
  | "ion_storm"
  | "aurora_mist";

export type DisasterKind =
  | "none"
  | "grid_blackout"
  | "flooded_streets"
  | "traffic_gridlock"
  | "seismic_tremor"
  | "surge_overload";

export interface DynamicPalette {
  baseGround: string;
  shadowTone: string;
  balancedAccent: string;
  tensionAccent: string;
  hazardColor: string;
  skylineGlow: string;
  fogColor: string;
}

export interface CityPillars {
  momentum: number;
  trust: number;
  stability: number;
  hiddenCost: number;
}

export interface ClueNode {
  id: string;
  kind: "verified" | "hype";
  label: string;
  insight: string;
  x: number;
  z: number;
}

export interface AdvisorChoice {
  id: "A" | "B";
  label: string;
  stanceTag: string;
  pillarDelta: Partial<CityPillars>;
  weather: WeatherKind;
  disaster: DisasterKind;
  skepticPushback: string;
  flashbackEcho: string;
}

export interface DistrictStage {
  id: DistrictId;
  order: 1 | 2 | 3;
  districtName: string;
  advisorName: string;
  advisorRole: string;
  promptQuestion: string;
  clues: ClueNode[];
  choices: [AdvisorChoice, AdvisorChoice];
  position: { x: number; z: number };
}

export interface ScenarioBlueprint {
  id: string;
  dilemma: string;
  palette: DynamicPalette;
  districts: [DistrictStage, DistrictStage, DistrictStage];
  finalSynthesis: {
    holdingConclusion: string;
    hiddenTradeOff: string;
    nextStep: string;
  };
  source: "gemini" | "cache" | "fallback";
}

export interface WalkBackRecord {
  fromDistrict: DistrictId;
  toDistrict: DistrictId;
  previousChoiceId: "A" | "B";
  newChoiceId: "A" | "B";
}

export interface CompletedDistrictRecord {
  districtIndex: number;
  dilemma: string;
  palette: DynamicPalette;
  finalPillars: CityPillars;
  walkBacks: number;
  verdictHeadline: string;
  timestamp: number;
}

export interface TycoonSaveState {
  reputation: number;
  completedRuns: CompletedDistrictRecord[];
  upgrades: {
    truthRadar: boolean;
    floodStabilizer: boolean;
    archiveAccess: boolean;
  };
}