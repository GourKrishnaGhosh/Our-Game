import type { CityRegionState, CityTier } from "../types/city";
import type {
  BuildingConstructionStatus,
  CitizenRoleContract,
  GraphicsBuildingEntity,
  GraphicsInfrastructureNode,
  GraphicsVehicleEntity,
  GraphicsWorkerCitizenEntity,
  GraphicsWorldContractSnapshot,
} from "../types/graphics";
import {
  computeServicesFromGrid,
  createDefaultCoreMeters,
  getDistrictUpgradeValidation,
  getFacilityOperationalReport,
  MAX_UPGRADE_LEVEL,
  VEHICLE_TIER_CATALOG,
} from "../state/cityStore";
import { gridCellCenter, PROVISIONAL_CELL_SIZE } from "./StreetNetwork";

function halfSpanIdxForTier(tier: CityTier): number {
  return tier === 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
}

function buildBuildingContract(
  region: CityRegionState
): GraphicsBuildingEntity[] {
  return region.grid.map((block) => {
    const { x, z } = gridCellCenter(block.row, block.col, PROVISIONAL_CELL_SIZE);
    const parcelId = `parcel_${block.row}_${block.col}`;
    const instanceId = `${region.id}:${parcelId}`;
    const isPlaza = block.quarter === "civic_square";
    const isBuilt = block.unlocked && !isPlaza && block.facility !== "none";
    const level = isBuilt ? (block.facilityLevel ?? 1) : 0;

    const constructionStatus: BuildingConstructionStatus = isPlaza
      ? "protected"
      : !block.unlocked
        ? "locked"
        : isBuilt
          ? "built"
          : "vacant";

    const opReport = getFacilityOperationalReport(region, block);

    const assetId = isPlaza
      ? block.monumentId
        ? "civic.plaza.monument"
        : "civic.plaza"
      : !block.unlocked
        ? "parcel.locked"
        : isBuilt
          ? `facility.${block.facility}.l${level}`
          : "parcel.vacant";

    const damaged = Boolean(block.damaged);
    return {
      instanceId,
      parcelId,
      row: block.row,
      col: block.col,
      quarter: block.quarter,
      facilityType: block.facility,
      position: { x, y: isBuilt ? 0.05 : 0, z },
      rotationY: ((block.row + block.col) % 4) * (Math.PI / 2),
      currentLevel: level,
      constructionStatus,
      operationalStatus: opReport.operationalStatus,
      efficiencyPct: opReport.efficiencyPct,
      damaged,
      buildingCondition: damaged ? "damaged" : "healthy",
      hasSolarRoof: block.hasSolarRoof,
      monumentId: block.monumentId,
      assetId,
    };
  });
}

function buildVehicleContracts(region: CityRegionState): GraphicsVehicleEntity[] {
  const laneOffset = PROVISIONAL_CELL_SIZE;
  const collectorOffset = PROVISIONAL_CELL_SIZE * 2;
  const roadExtent = PROVISIONAL_CELL_SIZE * halfSpanIdxForTier(region.tier);

  const hubLevels = region.grid
    .filter((b) => b.unlocked && b.facility === "transit_hub")
    .reduce((sum, b) => sum + (b.facilityLevel ?? 1), 0);
  const transitPower = region.upgrades.transit + hubLevels;
  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const powerDeficit = services.powerSupply < services.powerDemand;

  const w = region.environment.weather;
  const protestActive = region.factions.commons.resistance === "plaza_protest";

  const baseSpecs: Array<{
    kind: "pickup" | "scooter" | "bus" | "tram";
    axis: "x" | "z";
    laneCoord: number;
    direction: 1 | -1;
    speed: number;
    minTransitLevel: number;
    minTier?: CityTier;
    corridor: "boulevard" | "collector";
    startPos: number;
    capacity: number;
  }> = [
    { kind: "pickup", axis: "x", laneCoord: laneOffset + 1.45, direction: 1, speed: 12, minTransitLevel: 0, corridor: "boulevard", startPos: -40, capacity: 4 },
    { kind: "pickup", axis: "z", laneCoord: laneOffset - 1.45, direction: -1, speed: 11, minTransitLevel: 0, corridor: "boulevard", startPos: 45, capacity: 4 },
    { kind: "scooter", axis: "x", laneCoord: -laneOffset - 1.35, direction: -1, speed: 15, minTransitLevel: 0, corridor: "boulevard", startPos: 28, capacity: 2 },
    { kind: "pickup", axis: "z", laneCoord: -laneOffset + 1.45, direction: 1, speed: 12.5, minTransitLevel: 0, corridor: "boulevard", startPos: -22, capacity: 4 },
    { kind: "bus", axis: "x", laneCoord: laneOffset - 1.5, direction: -1, speed: 14, minTransitLevel: 1, corridor: "boulevard", startPos: 65, capacity: 28 },
    { kind: "bus", axis: "z", laneCoord: laneOffset + 1.5, direction: 1, speed: 13.5, minTransitLevel: 2, corridor: "boulevard", startPos: -50, capacity: 32 },
    { kind: "bus", axis: "x", laneCoord: -collectorOffset + 1.15, direction: 1, speed: 13, minTransitLevel: 2, minTier: 2, corridor: "collector", startPos: -30, capacity: 32 },
    { kind: "tram", axis: "z", laneCoord: -laneOffset, direction: 1, speed: 16, minTransitLevel: 3, corridor: "boulevard", startPos: -55, capacity: 64 },
    { kind: "tram", axis: "x", laneCoord: laneOffset, direction: -1, speed: 16.5, minTransitLevel: 4, corridor: "boulevard", startPos: 42, capacity: 76 },
  ];

  const unlockedBase = baseSpecs.filter((spec) => {
    if (spec.minTier && region.tier < spec.minTier) return false;
    return (
      spec.minTransitLevel === 0 ||
      region.upgrades.transit >= spec.minTransitLevel ||
      transitPower >= spec.minTransitLevel + 1
    );
  });

  // Expand live fleet up to region.transit.fleetVehicles (capped cleanly at 24 for smooth 3D rendering)
  const targetFleetCount = Math.min(24, Math.max(unlockedBase.length, region.transit?.fleetVehicles ?? unlockedBase.length));
  const extraCorridors: Array<{
    kind: "pickup" | "scooter" | "bus";
    axis: "x" | "z";
    laneCoord: number;
    direction: 1 | -1;
    speed: number;
    corridor: "boulevard" | "collector";
    capacity: number;
  }> = [
    { kind: "scooter", axis: "z", laneCoord: -laneOffset - 1.35, direction: -1, speed: 14.5, corridor: "boulevard", capacity: 2 },
    { kind: "pickup", axis: "x", laneCoord: -laneOffset + 1.45, direction: 1, speed: 12.2, corridor: "boulevard", capacity: 4 },
    { kind: region.upgrades.transit >= 1 ? "bus" : "pickup", axis: "x", laneCoord: laneOffset + 1.45, direction: 1, speed: 12.8, corridor: "boulevard", capacity: region.upgrades.transit >= 1 ? 28 : 4 },
    { kind: "scooter", axis: "z", laneCoord: laneOffset - 1.45, direction: -1, speed: 15.2, corridor: "boulevard", capacity: 2 },
    ...(region.tier >= 2
      ? [
          { kind: "pickup" as const, axis: "z" as const, laneCoord: collectorOffset - 1.15, direction: -1 as const, speed: 12.4, corridor: "collector" as const, capacity: 4 },
          { kind: "scooter" as const, axis: "x" as const, laneCoord: collectorOffset + 1.15, direction: 1 as const, speed: 14.2, corridor: "collector" as const, capacity: 2 },
        ]
      : []),
  ];

  const activeSpecs: typeof baseSpecs = [...unlockedBase];
  let extraIdx = 0;
  while (activeSpecs.length < targetFleetCount) {
    const template = extraCorridors[extraIdx % extraCorridors.length];
    const lapRing = Math.floor(extraIdx / extraCorridors.length) + 1;
    const laneMatches = activeSpecs.filter(
      (s) =>
        s.axis === template.axis &&
        Math.abs(s.laneCoord - template.laneCoord) < 0.05 &&
        s.direction === template.direction
    ).length;
    const span = Math.max(40, roadExtent * 1.6);
    const startPos = -span * 0.45 + ((laneMatches * 29 + lapRing * 17) % Math.round(span * 0.9));
    activeSpecs.push({
      ...template,
      minTransitLevel: 0,
      startPos,
    });
    extraIdx++;
  }

  return activeSpecs.map((spec, idx) => {
    const operationalState: GraphicsVehicleEntity["operationalState"] =
      spec.kind === "tram" && powerDeficit
        ? "paused_brownout"
        : protestActive
          ? "delayed_protest"
          : w === "storm" || w === "flooding" || w === "rain"
            ? "delayed_weather"
            : "active";

    return {
      instanceId: `${region.id}:vehicle:${idx}`,
      vehicleType: spec.kind,
      tier: region.upgrades.transit,
      position:
        spec.axis === "x"
          ? { x: spec.startPos, y: 0.1, z: spec.laneCoord }
          : { x: spec.laneCoord, y: 0.1, z: spec.startPos },
      route: {
        axis: spec.axis,
        laneCoord: spec.laneCoord,
        direction: spec.direction,
        roadExtent,
        speed: spec.speed,
        corridor: spec.corridor,
      },
      operationalState,
      passengerCapacity: spec.capacity,
      assetId: `vehicle.${spec.kind}.t${region.upgrades.transit}`,
    };
  });
}

function buildCitizenContracts(
  region: CityRegionState
): GraphicsWorkerCitizenEntity[] {
  const targetCount = Math.min(18, Math.max(4, Math.floor(region.population.total / 10)));
  const builtWorkplaces = region.grid
    .filter((b) => b.unlocked && b.facility !== "none" && b.quarter !== "civic_square")
    .map((b) => `parcel_${b.row}_${b.col}`);

  const wf = region.workforce;
  const skilledShare =
    wf && wf.totalWorkers > 0 ? wf.skilledWorkers / wf.totalWorkers : 0.3;
  const protestActive = region.factions.commons.resistance === "plaza_protest";
  const severeWeather =
    region.environment.weather === "storm" ||
    region.environment.weather === "flooding";

  const citizens: GraphicsWorkerCitizenEntity[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pathIndex = i % 4;
    const isSkilled = i / Math.max(1, targetCount) < skilledShare;
    const isProtester = protestActive && i % 4 === 0;
    const role: CitizenRoleContract = isProtester
      ? "protester"
      : builtWorkplaces.length > 0 && i % 3 !== 2
        ? isSkilled
          ? "skilled_specialist"
          : "general_worker"
        : pathIndex <= 1
          ? "resident"
          : "commuter";

    const operationalState: GraphicsWorkerCitizenEntity["operationalState"] =
      isProtester
        ? "protesting"
        : severeWeather
          ? "sheltered_weather"
          : "active";

    citizens.push({
      agentId: `${region.id}:citizen:${i}`,
      role,
      skillLevel: isSkilled ? "skilled" : "unskilled",
      workplaceParcelId:
        builtWorkplaces.length > 0 ? builtWorkplaces[i % builtWorkplaces.length] : null,
      pathIndex,
      progress: (i / 18 + pathIndex * 0.17) % 1,
      speed: (pathIndex <= 1 ? 0.036 : 0.022) + (i % 4) * 0.004,
      operationalState,
      assetId: `citizen.${role}`,
    });
  }
  return citizens;
}

function buildInfrastructureNodes(
  region: CityRegionState
): GraphicsInfrastructureNode[] {
  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const infraCheck = getDistrictUpgradeValidation(region, "infrastructure");
  const transitCheck = getDistrictUpgradeValidation(region, "transit");
  const workersCheck = getDistrictUpgradeValidation(region, "workers");
  const schoolsCheck = getDistrictUpgradeValidation(region, "schools");
  const schoolsLevel = region.upgrades.schools ?? 0;

  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const transitTier =
    VEHICLE_TIER_CATALOG[Math.min(4, Math.max(0, region.upgrades.transit))];

  return [
    {
      category: "infrastructure",
      label: `District Infrastructure L${region.upgrades.infrastructure}`,
      currentLevel: region.upgrades.infrastructure,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: region.upgrades.infrastructure * 18,
      demand: 0,
      operationalState:
        waterSurplus < 0 || powerSurplus < 0 ? "strained" : "sufficient",
      upgradeInfo: {
        nextLevel:
          region.upgrades.infrastructure < MAX_UPGRADE_LEVEL
            ? region.upgrades.infrastructure + 1
            : null,
        cost: infraCheck.cost,
        permitted: infraCheck.permitted,
        reason: infraCheck.reason,
        unlocksLabel: "Unlocks higher L2/L3 buildings & advanced transit",
      },
      assetId: `infra.district.l${region.upgrades.infrastructure}`,
    },
    {
      category: "schools",
      label: `Public Schools L${schoolsLevel}`,
      currentLevel: schoolsLevel,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: region.services?.educationCapacity ?? 0,
      demand: region.services?.educationDemand ?? 0,
      operationalState:
        (region.services?.educationCapacity ?? 0) < (region.services?.educationDemand ?? 0)
          ? "strained"
          : "sufficient",
      upgradeInfo: {
        nextLevel:
          schoolsLevel < MAX_UPGRADE_LEVEL
            ? schoolsLevel + 1
            : null,
        cost: schoolsCheck.cost,
        permitted: schoolsCheck.permitted,
        reason: schoolsCheck.reason,
        unlocksLabel: "Expands education seats & skilled workforce",
      },
      assetId: `infra.schools.l${schoolsLevel}`,
    },
    {
      category: "transit",
      label: transitTier.label,
      currentLevel: region.upgrades.transit,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: region.transit?.passengerCapacity ?? 30,
      demand: region.population.total,
      operationalState:
        (region.transit?.passengerCapacity ?? 30) < region.population.total
          ? "strained"
          : "sufficient",
      upgradeInfo: {
        nextLevel:
          region.upgrades.transit < MAX_UPGRADE_LEVEL
            ? region.upgrades.transit + 1
            : null,
        cost: transitCheck.cost,
        permitted: transitCheck.permitted,
        reason: transitCheck.reason,
        unlocksLabel:
          VEHICLE_TIER_CATALOG[Math.min(4, region.upgrades.transit + 1)]?.label ??
          "Max Transit",
      },
      assetId: `infra.transit.l${region.upgrades.transit}`,
    },
    {
      category: "workers",
      label: `Workforce Training L${region.upgrades.workers}`,
      currentLevel: region.upgrades.workers,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: region.workforce?.skilledWorkers ?? 0,
      demand: region.workforce?.requiredSkilledWorkers ?? 0,
      operationalState:
        (region.workforce?.workerEfficiency ?? 100) < 90
          ? "deficit"
          : "sufficient",
      upgradeInfo: {
        nextLevel:
          region.upgrades.workers < MAX_UPGRADE_LEVEL
            ? region.upgrades.workers + 1
            : null,
        cost: workersCheck.cost,
        permitted: workersCheck.permitted,
        reason: workersCheck.reason,
        unlocksLabel: "Raises skilled worker share & operational efficiency",
      },
      assetId: `infra.workers.l${region.upgrades.workers}`,
    },
    {
      category: "water",
      label: "Municipal Water Grid",
      currentLevel: region.upgrades.infrastructure,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: services.waterSupply,
      demand: services.waterDemand,
      operationalState:
        waterSurplus < 0 ? "deficit" : waterSurplus < 8 ? "strained" : "sufficient",
      upgradeInfo: {
        nextLevel: null,
        cost: 0,
        permitted: false,
        reason: "Expand via Water Stations or District Infrastructure",
        unlocksLabel: "Water supply capacity",
      },
      assetId: "infra.water_grid",
    },
    {
      category: "power",
      label: "Municipal Power Grid",
      currentLevel: region.upgrades.infrastructure,
      maxLevel: MAX_UPGRADE_LEVEL,
      capacity: services.powerSupply,
      demand: services.powerDemand,
      operationalState:
        powerSurplus < 0 ? "deficit" : powerSurplus < 8 ? "strained" : "sufficient",
      upgradeInfo: {
        nextLevel: null,
        cost: 0,
        permitted: false,
        reason: "Expand via Solar Microgrids or District Infrastructure",
        unlocksLabel: "Power supply capacity",
      },
      assetId: "infra.power_grid",
    },
  ];
}

export function buildGraphicsWorldSnapshot(
  region: CityRegionState
): GraphicsWorldContractSnapshot {
  const coreMeters = region.coreMeters ?? createDefaultCoreMeters();
  const recoveryActive = Boolean(region.recoveryTurnRequired);
  const w = region.environment.weather;
  const pollution = region.environment.pollution;

  const skyState: GraphicsWorldContractSnapshot["skyState"] = recoveryActive
    ? "crisis"
    : w === "storm" || w === "flooding"
      ? "storm"
      : w === "smog" || coreMeters.environment < 35 || pollution >= 60
        ? "smog"
        : w === "cloudy" || w === "rain" || coreMeters.environment < 50
          ? "hazy"
          : "clear";

  const foliageHealth: GraphicsWorldContractSnapshot["foliageHealth"] =
    coreMeters.environment >= 60 && region.environment.greenery >= 50
      ? "thriving"
      : coreMeters.environment < 35 || region.environment.greenery < 38
        ? "wilted"
        : "stressed";

  const activeDisaster: GraphicsWorldContractSnapshot["activeDisaster"] = recoveryActive
    ? "compound_collapse"
    : coreMeters.environment < 30 || w === "smog"
      ? "ecological"
      : coreMeters.publicHealth < 30
        ? "health"
        : coreMeters.order < 30 || region.factions.commons.resistance === "plaza_protest"
          ? "civic"
          : "none";

  return {
    contractVersion: "1.0",
    regionId: region.id,
    tier: region.tier,
    dayCount: region.dayCount,
    environment: region.environment,
    metrics: region.metrics,
    coreMeters,
    skyState,
    foliageHealth,
    activeDisaster,
    recoveryActive,
    pollution,
    buildings: buildBuildingContract(region),
    vehicles: buildVehicleContracts(region),
    citizens: buildCitizenContracts(region),
    infrastructure: buildInfrastructureNodes(region),
    populationSummary: region.population,
  };
}
