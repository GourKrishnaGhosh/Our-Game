import type {
  BuildingLevel,
  CityRegionState,
  CityTier,
  CoreFourMeters,
  CoreMetrics,
  EnvironmentState,
  FacilityType,
  QuarterId,
  RegionId,
} from "./city";

export type FacilityOperationalStatus =
  | "operational"
  | "damaged"
  | "understaffed"
  | "brownout"
  | "water_shortage"
  | "protest_disrupted"
  | "offline";

export type BuildingConstructionStatus =
  | "vacant"
  | "built"
  | "locked"
  | "protected";

export interface Vector3Contract {
  x: number;
  y: number;
  z: number;
}

export interface GraphicsBuildingEntity {
  instanceId: string;
  parcelId: string;
  row: number;
  col: number;
  quarter: QuarterId;
  facilityType: FacilityType;
  position: Vector3Contract;
  rotationY: number;
  currentLevel: BuildingLevel | 0;
  constructionStatus: BuildingConstructionStatus;
  operationalStatus: FacilityOperationalStatus;
  efficiencyPct: number;
  damaged: boolean;
  buildingCondition: "healthy" | "damaged";
  hasSolarRoof: boolean;
  monumentId?: string;
  /** Semantic asset key decoupled from specific model filenames */
  assetId: string;
}

export type VehicleKindContract = "scooter" | "pickup" | "bus" | "tram";

export interface GraphicsVehicleEntity {
  instanceId: string;
  vehicleType: VehicleKindContract;
  tier: number;
  position: Vector3Contract;
  route: {
    axis: "x" | "z";
    laneCoord: number;
    direction: 1 | -1;
    roadExtent: number;
    speed: number;
    corridor: "boulevard" | "collector";
  };
  operationalState:
    | "active"
    | "delayed_weather"
    | "delayed_protest"
    | "paused_brownout";
  passengerCapacity: number;
  assetId: string;
}

export type CitizenRoleContract =
  | "resident"
  | "commuter"
  | "skilled_specialist"
  | "general_worker"
  | "protester";

export interface GraphicsWorkerCitizenEntity {
  agentId: string;
  role: CitizenRoleContract;
  skillLevel: "skilled" | "unskilled";
  workplaceParcelId: string | null;
  pathIndex: number;
  progress: number;
  speed: number;
  operationalState: "active" | "sheltered_weather" | "protesting";
  assetId: string;
}

export interface GraphicsInfrastructureNode {
  category: "infrastructure" | "transit" | "workers" | "schools" | "water" | "power";
  label: string;
  currentLevel: number;
  maxLevel: number;
  capacity: number;
  demand: number;
  operationalState: "sufficient" | "strained" | "deficit";
  upgradeInfo: {
    nextLevel: number | null;
    cost: number;
    permitted: boolean;
    reason: string | null;
    unlocksLabel: string;
  };
  assetId: string;
}

export interface GraphicsWorldContractSnapshot {
  contractVersion: "1.0";
  regionId: RegionId;
  tier: CityTier;
  dayCount: number;
  environment: EnvironmentState;
  metrics: CoreMetrics;
  coreMeters: CoreFourMeters;
  skyState: "clear" | "hazy" | "smog" | "storm" | "crisis";
  foliageHealth: "thriving" | "stressed" | "wilted";
  activeDisaster: "none" | "ecological" | "health" | "civic" | "compound_collapse";
  recoveryActive: boolean;
  pollution: number;
  buildings: GraphicsBuildingEntity[];
  vehicles: GraphicsVehicleEntity[];
  citizens: GraphicsWorkerCitizenEntity[];
  infrastructure: GraphicsInfrastructureNode[];
  populationSummary: CityRegionState["population"];
}
