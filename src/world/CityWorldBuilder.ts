import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { CityRegionState, CityTier, RegionId, RoadCategory, WeatherType } from "../types/city";
import type { GraphicsWorldContractSnapshot } from "../types/graphics";
import {
  analyzeRoadNetwork,
  buildRoadPathSegments,
  isAirportAnchorBlock,
  makeRoadNodeKey,
  ROAD_CATEGORY_SPECS,
  roadNodeToWorld,
  worldToNearestRoadNode,
  type RoadNetworkAnalysis,
  type RoadNodeCoord,
} from "../state/roadNetwork";
import {
  getRegionRoads,
  validateFacilityMove,
  validateMultiParcelAirportPlacement,
  validateRoadPathConstruction,
  validateRoadRemoval,
  validateToggleBusStop,
} from "../state/cityStore";
import {
  createAirportMaterialSet,
  buildAirportFacility,
  type AirportMaterialSet,
} from "./AirportAssets";
import {
  createAviationSystem,
  type BuiltAirportInstance,
} from "./AirportSystem";
import {
  BLOCK_SIZE,
  buildFacilityBuilding,
  buildMonumentObelisk,
  buildParkBench,
  buildPedestrian,
  buildShrubCluster,
  buildStoneFountain,
  buildStreetLamp,
  buildStylizedTree,
  buildVehicle,
  getSharedBoxGeo,
  getSharedCylinderGeo,
  getSharedGrassMidGeo,
  getSharedGrassNearGeo,
  getSharedGroundPlantGeo,
  getSharedSoilPatchGeo,
  makeSharedMesh,
  releaseSharedAssetPools,
  retainSharedAssetPools,
  seededRand,
  updatePedestrianAnimation,
  type PedestrianRig,
  type TreeBatchMeta,
} from "./AssetFactory";
import { createStylizedMaterialSet, type StylizedMaterialSet } from "./MaterialLibrary";
import { buildSpatialPrototype, type SpatialPrototypeResult } from "./SpatialPrototype";
import type { PreviewTierOption } from "./PrototypePreviewControl";
import { buildGraphicsWorldSnapshot } from "./graphicsContract";
import { gridCellCenter } from "./StreetNetwork";
import {
  createTrafficSimulation,
  getIntersectionLightState,
  stepTrafficSimulation,
  syncTrafficNetworkAndFleet,
  type TrafficSimulationState,
  type VehicleKind,
} from "./trafficSimulation";

function computeStructuralWorldSignature(region: CityRegionState): string {
  const roads = (region.roads ?? [])
    .map((s) => `${s.id}:${s.category}`)
    .sort()
    .join("|");
  const stops = (region.busStopSegmentIds ?? []).slice().sort().join(",");
  const blocks = region.grid
    .map((b) =>
      b.unlocked || b.monumentId || b.facility !== "none"
        ? `${b.row},${b.col},${b.unlocked ? 1 : 0},${b.facility},${b.facilityLevel ?? 1},${b.monumentId ?? ""},${b.hasSolarRoof ? 1 : 0},${b.hasProtest ? 1 : 0},${b.airportFootprint ? `${b.airportFootprint.anchorRow},${b.airportFootprint.anchorCol},${b.airportFootprint.rotationQuarter}` : ""}`
        : `${b.row},${b.col},0`
    )
    .join(";");
  return [
    region.id,
    region.tier,
    region.upgrades.infrastructure,
    region.upgrades.transit,
    region.purchasedBuses ?? 0,
    region.factions.commons.resistance,
    roads,
    stops,
    blocks,
  ].join("#");
}

export function getCameraBoundsForTier(tier: CityTier): { panHalf: number; maxZoom: number } {
  switch (tier) {
    case 1:
      return { panHalf: 84, maxZoom: 138 };
    case 2:
      return { panHalf: 112, maxZoom: 168 };
    case 3:
      return { panHalf: 140, maxZoom: 200 };
    case 4:
    default:
      return { panHalf: 162, maxZoom: 230 };
  }
}

export type WorldInteractionMode =
  | { type: "inspect" }
  | { type: "build_road"; category: RoadCategory }
  | { type: "remove_road" }
  | { type: "toggle_bus_stop" }
  | { type: "move_building"; fromRow: number; fromCol: number }
  | { type: "build_airport"; level: 1 | 2; rotation: 0 | 1 | 2 | 3 };

export interface RoadPreviewFeedback {
  mode: "build_road" | "remove_road";
  category?: RoadCategory;
  startNode: RoadNodeCoord | null;
  hoverNode: RoadNodeCoord;
  segmentCount: number;
  cost: number;
  refund: number;
  permitted: boolean;
  reason: string | null;
}

export interface MovePreviewFeedback {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  cost: number;
  permitted: boolean;
  reason: string | null;
}

export interface BusStopPreviewFeedback {
  segmentId: string;
  action: "add" | "remove" | "blocked";
  cost: number;
  permitted: boolean;
  reason: string | null;
}

export interface AirportPreviewFeedback {
  level: 1 | 2;
  rotation: 0 | 1 | 2 | 3;
  anchorRow: number;
  anchorCol: number;
  spanRows: number;
  spanCols: number;
  cost: number;
  permitted: boolean;
  reason: string | null;
}

export type GraphicsQualityMode = "auto" | "low" | "medium" | "high";
export type EffectiveGraphicsQuality = "low" | "medium" | "high";

export interface GraphicsQualityProfile {
  id: EffectiveGraphicsQuality;
  maxDpr: number;
  shadowMapSize: 512 | 1024 | 2048;
  softShadows: boolean;
  shadowRadius: number;
  treeCastShadow: boolean;
  grassDensity: number;
  vegNearDist: number;
  vegPlantDist: number;
  vegMidDist: number;
  treeFarDist: number;
  pedFarDist: number;
}

export const GRAPHICS_QUALITY_STORAGE_KEY = "newleaf_graphics_quality";

const GRAPHICS_PROFILES: Record<EffectiveGraphicsQuality, GraphicsQualityProfile> = {
  high: {
    id: "high",
    maxDpr: 2,
    shadowMapSize: 2048,
    softShadows: true,
    shadowRadius: 2.4,
    treeCastShadow: true,
    grassDensity: 1.0,
    vegNearDist: 128,
    vegPlantDist: 116,
    vegMidDist: 205,
    treeFarDist: 142,
    pedFarDist: 140,
  },
  medium: {
    id: "medium",
    maxDpr: 1.25,
    shadowMapSize: 1024,
    softShadows: false,
    shadowRadius: 1.2,
    treeCastShadow: true,
    grassDensity: 0.55,
    vegNearDist: 92,
    vegPlantDist: 82,
    vegMidDist: 150,
    treeFarDist: 105,
    pedFarDist: 85,
  },
  low: {
    id: "low",
    maxDpr: 1,
    shadowMapSize: 512,
    softShadows: false,
    shadowRadius: 1.0,
    treeCastShadow: false,
    grassDensity: 0.22,
    vegNearDist: 62,
    vegPlantDist: 54,
    vegMidDist: 110,
    treeFarDist: 72,
    pedFarDist: 50,
  },
};

export function getGraphicsQualityProfile(
  quality: EffectiveGraphicsQuality
): GraphicsQualityProfile {
  return GRAPHICS_PROFILES[quality];
}

export function resolveInitialAutoQuality(
  isSoftwareGl: boolean,
  hw?: { hardwareConcurrency?: number; deviceMemory?: number }
): EffectiveGraphicsQuality {
  if (isSoftwareGl) return "low";
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as { hardwareConcurrency?: number; deviceMemory?: number })
      : undefined;
  const cores = hw?.hardwareConcurrency ?? nav?.hardwareConcurrency;
  const mem = hw?.deviceMemory ?? nav?.deviceMemory;
  if ((typeof cores === "number" && cores > 0 && cores <= 4) || (typeof mem === "number" && mem > 0 && mem <= 4)) {
    return "medium";
  }
  return "high";
}

export function loadGraphicsQualitySetting(): GraphicsQualityMode {
  try {
    if (typeof localStorage === "undefined") return "auto";
    const raw = localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (raw === "auto" || raw === "low" || raw === "medium" || raw === "high") {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return "auto";
}

export function saveGraphicsQualitySetting(mode: GraphicsQualityMode): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}

export interface CityWorldCallbacks {
  onSelectBlock?: (row: number, col: number) => void;
  onBuildRoadPath?: (start: RoadNodeCoord, end: RoadNodeCoord, category: RoadCategory) => void;
  onRemoveRoadPath?: (start: RoadNodeCoord, end: RoadNodeCoord) => void;
  onHoverRoadPreview?: (preview: RoadPreviewFeedback | null) => void;
  onToggleBusStop?: (segmentId: string) => void;
  onHoverBusStopPreview?: (preview: BusStopPreviewFeedback | null) => void;
  onMoveFacility?: (fromRow: number, fromCol: number, toRow: number, toCol: number) => void;
  onHoverMovePreview?: (preview: MovePreviewFeedback | null) => void;
  onBuildAirport?: (
    anchorRow: number,
    anchorCol: number,
    level: 1 | 2,
    rotation: 0 | 1 | 2 | 3
  ) => void;
  onHoverAirportPreview?: (preview: AirportPreviewFeedback | null) => void;
  initialGraphicsQuality?: GraphicsQualityMode;
  onGraphicsQualityChange?: (
    mode: GraphicsQualityMode,
    effective: EffectiveGraphicsQuality
  ) => void;
}

export interface CityWorldController {
  updateRegion: (region: CityRegionState) => void;
  getGraphicsSnapshot: () => GraphicsWorldContractSnapshot;
  setSelectedBlock: (row: number, col: number) => void;
  focusBlock: (row: number, col: number) => void;
  setZoningOverlay: (enabled: boolean) => void;
  setInteractionMode: (mode: WorldInteractionMode) => void;
  cancelRoadDraft: () => void;
  setMoveInput: (dx: number, dz: number, boost: boolean) => void;
  adjustZoom: (delta: number) => void;
  setPreviewTier?: (tier: PreviewTierOption) => void;
  setGraphicsQuality?: (mode: GraphicsQualityMode) => void;
  resetCamera?: () => void;
  dispose: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function getAtmosphereForRegion(
  regionId: RegionId,
  tier: 1 | 2 | 3 | 4,
  weather: WeatherType,
  pollution: number
): {
  skyHex: string;
  sunHex: string;
  sunIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
} {
  let skyHex = "#DFD5C0";
  let sunHex = "#FFEAD0";
  let sunIntensity = 1.68 + tier * 0.03;
  let hemiIntensity = 1.1;
  let fogDensity = 0.0019;

  if (regionId === "coastal_harbor") {
    skyHex = "#C6D8E4";
    sunHex = "#FFF4E3";
  } else if (regionId === "alpine_hub") {
    skyHex = "#CDE0ED";
    sunHex = "#FFF9EE";
  } else if (regionId === "arid_oasis") {
    skyHex = "#EDD4AE";
    sunHex = "#FFE2AA";
  }

  if (weather === "smog" || pollution >= 62) {
    skyHex = "#B8A58B";
    sunHex = "#FFD2A0";
    sunIntensity = 1.3;
    fogDensity = 0.0044;
  } else if (weather === "storm" || weather === "flooding") {
    skyHex = "#7A8D9E";
    sunHex = "#D2E2F2";
    sunIntensity = 1.05;
    hemiIntensity = 0.92;
    fogDensity = 0.0036;
  } else if (weather === "rain" || weather === "cloudy") {
    skyHex = "#A7B5C2";
    sunHex = "#E7EEF5";
    sunIntensity = 1.25;
    fogDensity = 0.0029;
  } else if (weather === "heatwave") {
    skyHex = "#F0CA95";
    sunHex = "#FFD89B";
    sunIntensity = 1.92;
    fogDensity = 0.0026;
  }

  return { skyHex, sunHex, sunIntensity, hemiIntensity, fogDensity };
}

export const BOULEVARD_ROAD_HALF_WIDTH = 3.1;
export const BOULEVARD_SIDEWALK_MID_OFFSET = 3.85;

export function getHalfSpanIdxForTier(tier: CityTier): number {
  return tier === 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
}

export interface WalkPoint {
  x: number;
  z: number;
}

export function buildValidatedPedestrianPaths(): WalkPoint[][] {
  const sqLoop = (half: number): WalkPoint[] => [
    { x: -half, z: -half },
    { x: half, z: -half },
    { x: half, z: half },
    { x: -half, z: half },
  ];
  return [
    sqLoop(11.2), // Inner plaza stone ring around fountain
    sqLoop(18.6), // Outer civic plaza promenade
    sqLoop(BLOCK_SIZE - BOULEVARD_SIDEWALK_MID_OFFSET), // Inner boulevard sidewalk ring (24.15)
    sqLoop(BLOCK_SIZE + BOULEVARD_SIDEWALK_MID_OFFSET), // Outer boulevard sidewalk ring (31.85)
  ];
}

export function sampleClosedWalkPath(
  points: WalkPoint[],
  progress01: number
): { x: number; z: number; dx: number; dz: number } {
  const n = points.length;
  const wrapped = ((progress01 % 1) + 1) % 1;
  const scaled = wrapped * n;
  const idx = Math.floor(scaled) % n;
  const nextIdx = (idx + 1) % n;
  const t = scaled - Math.floor(scaled);
  const a = points[idx];
  const b = points[nextIdx];
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    dx: b.x - a.x,
    dz: b.z - a.z,
  };
}

function disposeObjectGeometries(root: THREE.Object3D) {
  root.traverse((child) => {
    child.userData.disposed = true;
    if (child.userData.isSharedGlb || child.userData.isSharedGeometry) return;
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry?.dispose();
    }
  });
}

export function createCityWorld(
  container: HTMLElement,
  initialRegion: CityRegionState,
  callbacks: CityWorldCallbacks = {}
): CityWorldController {
  const retainPools = retainSharedAssetPools();
  void retainPools;
  const isSoftwareGl = detectSoftwareWebGL();
  let qualityMode: GraphicsQualityMode =
    callbacks.initialGraphicsQuality ?? loadGraphicsQualitySetting();
  let effectiveQuality: EffectiveGraphicsQuality =
    qualityMode === "auto" ? resolveInitialAutoQuality(isSoftwareGl) : qualityMode;
  let activeProfile: GraphicsQualityProfile = getGraphicsQualityProfile(effectiveQuality);
  callbacks.onGraphicsQualityChange?.(qualityMode, effectiveQuality);

  const mats: StylizedMaterialSet = createStylizedMaterialSet();
  const airMats: AirportMaterialSet = createAirportMaterialSet();

  const initAtmo = getAtmosphereForRegion(
    initialRegion.id,
    initialRegion.tier,
    initialRegion.environment.weather,
    initialRegion.environment.pollution
  );
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(initAtmo.skyHex);
  scene.fog = new THREE.FogExp2(initAtmo.skyHex, initAtmo.fogDensity);

  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const camera = new THREE.PerspectiveCamera(38, width / height, 0.5, 1100);
  let zoomDistance = 104;
  camera.position.set(zoomDistance * 0.72, zoomDistance * 0.65, zoomDistance * 0.84);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: "high-performance",
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, activeProfile.maxDpr)
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = activeProfile.softShadows
    ? THREE.PCFSoftShadowMap
    : THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight("#FFF6E8", "#74845C", initAtmo.hemiIntensity);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight("#CBE0F5", 0.36);
  fillLight.position.set(-105, 85, -120);
  scene.add(fillLight);

  const sunLight = new THREE.DirectionalLight(initAtmo.sunHex, initAtmo.sunIntensity);
  sunLight.position.set(125, 185, 105);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(activeProfile.shadowMapSize, activeProfile.shadowMapSize);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 600;
  const bound = 230;
  sunLight.shadow.camera.left = -bound;
  sunLight.shadow.camera.right = bound;
  sunLight.shadow.camera.top = bound;
  sunLight.shadow.camera.bottom = -bound;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.radius = activeProfile.shadowRadius;
  scene.add(sunLight);

  const worldSpan = BLOCK_SIZE * 12;
  const groundGeo = new THREE.BoxGeometry(worldSpan + 900, 6, worldSpan + 900);
  const groundMesh = new THREE.Mesh(groundGeo, mats.groundGrass);
  groundMesh.position.y = -3.01;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Floodwater plane (activates visually when floodRisk is high or weather === "flooding")
  const floodMat = new THREE.MeshStandardMaterial({
    color: "#3A88A8",
    transparent: true,
    opacity: 0.0,
    roughness: 0.14,
    metalness: 0.25,
  });
  const floodGeo = new THREE.BoxGeometry(worldSpan + 90, 0.4, worldSpan + 90);
  const floodPlane = new THREE.Mesh(floodGeo, floodMat);
  floodPlane.position.y = -0.45;
  scene.add(floodPlane);

  // Weather particle system (rain / smog / heatwave shimmer)
  const particleCount = 240;
  const pPositions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    pPositions[i * 3] = (Math.random() - 0.5) * 280;
    pPositions[i * 3 + 1] = Math.random() * 68 + 2;
    pPositions[i * 3 + 2] = (Math.random() - 0.5) * 280;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
  const pMat = new THREE.PointsMaterial({
    color: "#D8ECFF",
    size: 0.9,
    transparent: true,
    opacity: 0.0,
  });
  const weatherParticles = new THREE.Points(pGeo, pMat);
  scene.add(weatherParticles);

  // Surrounding rolling countryside hills framing the horizon strictly outside the 12x12 city limits (±168m)
  const ridgeGeos: THREE.BufferGeometry[] = [];
  const ridgePositions: Array<[number, number, number, number]> = [
    [-245, -365, 165, 19],
    [0, -375, 180, 22],
    [235, -360, 165, 18],
    [-400, -55, 145, 15],
    [400, -55, 145, 15],
    [-320, 345, 145, 13],
    [320, 345, 145, 14],
  ];
  ridgePositions.forEach(([rx, rz, rr, rh]) => {
    const rGeo = new THREE.CylinderGeometry(rr * 0.45, rr, rh, 24, 1, false);
    ridgeGeos.push(rGeo);
    const ridge = new THREE.Mesh(rGeo, mats.outskirtsSoil);
    ridge.scale.set(1.05, 1, 0.52);
    ridge.position.set(rx, rh / 2 - 0.4, rz);
    ridge.receiveShadow = true;
    scene.add(ridge);
  });

  // Selection beacon & hover parcel bracket
  const selRingGeo = new THREE.EdgesGeometry(
    new THREE.BoxGeometry(BLOCK_SIZE - 5.2, 0.9, BLOCK_SIZE - 5.2)
  );
  const selRingMat = new THREE.LineBasicMaterial({ color: "#FBBF24" });
  const selectionRing = new THREE.LineSegments(selRingGeo, selRingMat);
  selectionRing.position.set(0, 0.52, 0);
  scene.add(selectionRing);

  const hoverRingGeo = new THREE.EdgesGeometry(
    new THREE.BoxGeometry(BLOCK_SIZE - 5.6, 0.5, BLOCK_SIZE - 5.6)
  );
  const hoverRingMat = new THREE.LineBasicMaterial({
    color: "#E0F2FE",
    transparent: true,
    opacity: 0.85,
  });
  const hoverRing = new THREE.LineSegments(hoverRingGeo, hoverRingMat);
  hoverRing.visible = false;
  scene.add(hoverRing);

  const parcelPadSize = BLOCK_SIZE - 6.6;
  const zoneWireBox = new THREE.BoxGeometry(parcelPadSize + 0.7, 0.22, parcelPadSize + 0.7);
  const zoneWireGeo = new THREE.EdgesGeometry(zoneWireBox);
  zoneWireBox.dispose();
  const unlockedWireMat = new THREE.LineBasicMaterial({ color: "#86EFAC" });
  const lockedWireMat = new THREE.LineBasicMaterial({
    color: "#94A3B8",
    transparent: true,
    opacity: 0.45,
  });
  const warnDisconnectedWireMat = new THREE.LineBasicMaterial({ color: "#FB923C" });
  const warnNoRoadWireMat = new THREE.LineBasicMaterial({ color: "#EF4444" });

  const townGroup = new THREE.Group();
  scene.add(townGroup);

  const zoningOverlayGroup = new THREE.Group();
  zoningOverlayGroup.visible = false;
  scene.add(zoningOverlayGroup);

  const blockHitMeshes: THREE.Object3D[] = [];
  const townHitMeshes: THREE.Object3D[] = [];
  const prototypeHitMeshes: THREE.Object3D[] = [];

  const prototypeGroup = new THREE.Group();
  prototypeGroup.visible = false;
  scene.add(prototypeGroup);

  // Interactive Road Build / Remove Preview Group (reusable pooled meshes, zero per-frame allocations)
  const roadPreviewGroup = new THREE.Group();
  scene.add(roadPreviewGroup);

  const previewValidMat = new THREE.MeshBasicMaterial({
    color: "#34D399",
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const previewInvalidMat = new THREE.MeshBasicMaterial({
    color: "#F87171",
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const previewRemoveMat = new THREE.MeshBasicMaterial({
    color: "#FB923C",
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const previewUnitBox = getSharedBoxGeo(1, 1, 1);
  const previewPool: THREE.Mesh[] = [];
  for (let i = 0; i < 32; i++) {
    const pm = new THREE.Mesh(previewUnitBox, previewValidMat);
    pm.userData.isSharedGeometry = true;
    pm.visible = false;
    roadPreviewGroup.add(pm);
    previewPool.push(pm);
  }

  const roadCursorGeo = new THREE.RingGeometry(1.45, 2.35, 24);
  roadCursorGeo.rotateX(-Math.PI / 2);
  const roadCursorMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const roadCursorMesh = new THREE.Mesh(roadCursorGeo, roadCursorMat);
  roadCursorMesh.position.y = 0.24;
  roadCursorMesh.visible = false;
  scene.add(roadCursorMesh);

  const roadAnchorGeo = new THREE.CylinderGeometry(1.1, 1.35, 0.45, 16);
  const roadAnchorMat = new THREE.MeshBasicMaterial({
    color: "#FBBF24",
    transparent: true,
    opacity: 0.9,
  });
  const roadAnchorMesh = new THREE.Mesh(roadAnchorGeo, roadAnchorMat);
  roadAnchorMesh.position.y = 0.26;
  roadAnchorMesh.visible = false;
  scene.add(roadAnchorMesh);

  let currentRegionState: CityRegionState = initialRegion;
  let currentRoadAnalysis: RoadNetworkAnalysis = analyzeRoadNetwork(
    initialRegion.grid,
    getRegionRoads(initialRegion)
  );
  let graphicsSnapshot: GraphicsWorldContractSnapshot = buildGraphicsWorldSnapshot(initialRegion);
  let previewTierOverride: CityTier | null = null;
  let activePrototype: SpatialPrototypeResult | null = null;
  let selectedCell = { row: 4, col: 6 };
  let hoveredCell: { row: number; col: number } | null = null;
  let zoningOverlayEnabled = false;
  let interactionMode: WorldInteractionMode = { type: "inspect" };
  let roadDraftStart: RoadNodeCoord | null = null;
  let roadHoverNode: RoadNodeCoord | null = null;
  let airportHoverCell: { row: number; col: number } | null = null;
  let moveHoverCell: { row: number; col: number } | null = null;
  let busStopHoverSegId: string | null = null;

  const updateSelectionRingPos = () => {
    const blk = currentRegionState.grid[selectedCell.row * 12 + selectedCell.col];
    if (blk?.facility === "airport" && blk.airportFootprint) {
      const fp = blk.airportFootprint;
      const cx = (fp.anchorCol + (fp.spanCols - 1) * 0.5 - 5.5) * BLOCK_SIZE;
      const cz = (fp.anchorRow + (fp.spanRows - 1) * 0.5 - 5.5) * BLOCK_SIZE;
      const padUnit = BLOCK_SIZE - 5.2;
      selectionRing.position.set(cx, 0.52, cz);
      selectionRing.scale.set(
        (fp.spanCols * BLOCK_SIZE - 4.8) / padUnit,
        1,
        (fp.spanRows * BLOCK_SIZE - 4.8) / padUnit
      );
    } else {
      const { x, z } = gridCellCenter(selectedCell.row, selectedCell.col, BLOCK_SIZE);
      selectionRing.position.set(x, 0.52, z);
      selectionRing.scale.set(1, 1, 1);
    }
    selectionRing.visible = previewTierOverride === null && interactionMode.type === "inspect";
  };
  updateSelectionRingPos();

  let lastStructuralSignature: string = computeStructuralWorldSignature(initialRegion);
  const computeSnapshotStateKey = (reg: CityRegionState, structSig: string): string =>
    `${structSig}|${reg.dayCount}|${reg.population.total}|${reg.environment.weather}|${reg.environment.pollution}|${reg.metrics.reputation}|${reg.metrics.stability}|${reg.metrics.trust}|${reg.metrics.momentum}|${reg.upgrades.workers}|${reg.metrics.cash < 0 ? 1 : 0}`;
  const computeAtmoKey = (reg: CityRegionState): string =>
    `${reg.id}|${reg.tier}|${reg.environment.weather}|${reg.environment.pollution}|${reg.environment.floodRisk}`;
  let lastSnapshotStateKey: string = computeSnapshotStateKey(initialRegion, lastStructuralSignature);
  let lastAtmoKey: string = "";

  interface PedestrianActor {
    mesh: THREE.Group;
    pathIndex: number;
    progress: number;
    speed: number;
    walkPhase: number;
    heightScale: number;
    prevX: number;
    prevZ: number;
    yaw: number;
    hasPos: boolean;
    isFarLod: boolean;
  }

  let trafficSim: TrafficSimulationState = createTrafficSimulation(
    initialRegion,
    currentRoadAnalysis
  );
  const trafficMeshes = new Map<string, { mesh: THREE.Group; kind: VehicleKind }>();

  // 4 phase material pairs shared across all intersection signal poles (zero per-frame allocations)
  const signalPhaseMats = Array.from({ length: 4 }, () => ({
    ns: new THREE.MeshStandardMaterial({
      color: "#22C55E",
      emissive: "#22C55E",
      emissiveIntensity: 1.1,
      roughness: 0.35,
    }),
    ew: new THREE.MeshStandardMaterial({
      color: "#EF4444",
      emissive: "#EF4444",
      emissiveIntensity: 1.1,
      roughness: 0.35,
    }),
  }));
  const busStopBannerMat = new THREE.MeshStandardMaterial({
    color: "#0EA5E9",
    emissive: "#0369A1",
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });

  const syncTrafficMeshes = () => {
    const activeIds = new Set(trafficSim.vehicles.map((v) => v.id));
    trafficMeshes.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        scene.remove(entry.mesh);
        disposeObjectGeometries(entry.mesh);
        trafficMeshes.delete(id);
      }
    });
    for (const v of trafficSim.vehicles) {
      if (!trafficMeshes.has(v.id)) {
        const mesh = buildVehicle(mats, v.kind);
        mesh.position.set(v.x, 0.1, v.z);
        mesh.rotation.y = v.yaw;
        scene.add(mesh);
        trafficMeshes.set(v.id, { mesh, kind: v.kind });
      }
    }
  };

  const pedestrianActors: PedestrianActor[] = [];
  const pedestrianPaths = buildValidatedPedestrianPaths();

  interface VegChunk {
    cx: number;
    cz: number;
    nearMeshes: THREE.InstancedMesh[];
    midMeshes: THREE.InstancedMesh[];
    plantMeshes: THREE.InstancedMesh[];
    isNear: boolean;
    isMid: boolean;
    isPlant: boolean;
  }

  interface TreeBatchInstance {
    matrix: THREE.Matrix4;
    color: THREE.Color;
    x: number;
    z: number;
    isFar: boolean;
  }

  interface TreeBatchGroup {
    nearBark: THREE.InstancedMesh;
    nearFoliage: THREE.InstancedMesh;
    farBark: THREE.InstancedMesh;
    farFoliage: THREE.InstancedMesh;
    instances: TreeBatchInstance[];
  }

  let vegChunks: VegChunk[] = [];
  let treeBatchGroups: TreeBatchGroup[] = [];
  let lastTreeLodCamX = Number.NaN;
  let lastTreeLodCamZ = Number.NaN;
  let lastVegLodCamX = Number.NaN;
  let lastVegLodCamZ = Number.NaN;

  const syncActiveHitMeshes = () => {
    blockHitMeshes.length = 0;
    if (previewTierOverride !== null) {
      blockHitMeshes.push(...prototypeHitMeshes);
    } else {
      blockHitMeshes.push(...townHitMeshes);
    }
  };

  const applyPreviewModeVisibility = () => {
    const inPreviewMode = previewTierOverride !== null;
    townGroup.visible = !inPreviewMode;
    zoningOverlayGroup.visible = !inPreviewMode && zoningOverlayEnabled;
    prototypeGroup.visible = inPreviewMode;
    selectionRing.visible = !inPreviewMode && interactionMode.type === "inspect";
    hoverRing.visible =
      !inPreviewMode && interactionMode.type === "inspect" && hoveredCell !== null;
    roadPreviewGroup.visible = !inPreviewMode && interactionMode.type !== "inspect";
    for (const v of trafficSim.vehicles) {
      const entry = trafficMeshes.get(v.id);
      if (entry) {
        entry.mesh.visible = !inPreviewMode && v.active;
      }
    }
    const targetActivePeds = Math.min(
      pedestrianActors.length,
      graphicsSnapshot.citizens.length
    );
    pedestrianActors.forEach((p, idx) => {
      p.mesh.visible = !inPreviewMode && idx < targetActivePeds;
    });
    syncActiveHitMeshes();
  };

  const disposePrototypeInstance = () => {
    while (prototypeGroup.children.length > 0) {
      prototypeGroup.remove(prototypeGroup.children[0]);
    }
    prototypeHitMeshes.length = 0;
    if (activePrototype) {
      activePrototype.dispose();
      activePrototype = null;
    }
  };

  const rebuildPrototype = (region: CityRegionState) => {
    disposePrototypeInstance();
    if (previewTierOverride === null) {
      syncActiveHitMeshes();
      return;
    }

    const proto = buildSpatialPrototype(region, mats, previewTierOverride);
    activePrototype = proto;
    prototypeGroup.add(proto.group);
    prototypeHitMeshes.push(...proto.hitMeshes);
    syncActiveHitMeshes();
  };

  interface RoadInstanceBatch {
    asphalt: THREE.Matrix4[];
    sidewalks: THREE.Matrix4[];
    curbs: THREE.Matrix4[];
    busLanes: THREE.Matrix4[];
    brassLines: THREE.Matrix4[];
    trackBeds: THREE.Matrix4[];
    rails: THREE.Matrix4[];
    joints: THREE.Matrix4[];
    stripes: THREE.Matrix4[];
    sleepers: THREE.Matrix4[];
    drains: THREE.Matrix4[];
    manholes: THREE.Matrix4[];
    disconnectedMarkers: THREE.Matrix4[];
  }
  const _batchDummy = new THREE.Object3D();
  const pushBatchItem = (
    list: THREE.Matrix4[],
    segPosX: number,
    segPosZ: number,
    segYaw: number,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    const cosY = Math.cos(segYaw);
    const sinY = Math.sin(segYaw);
    _batchDummy.position.set(
      segPosX + lx * cosY + lz * sinY,
      ly,
      segPosZ - lx * sinY + lz * cosY
    );
    _batchDummy.rotation.set(0, segYaw, 0);
    _batchDummy.scale.set(sx, sy, sz);
    _batchDummy.updateMatrix();
    list.push(_batchDummy.matrix.clone());
  };

  const addRoadSpan = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    roadWidth: number,
    sidewalkWidth: number,
    kind: "boulevard" | "collector" | "lane" | "transit",
    withBusLane: boolean,
    withTramTrack: boolean,
    crossStart: boolean,
    crossEnd: boolean,
    decorateSidewalk: boolean,
    isDisconnected: boolean,
    batch: RoadInstanceBatch
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;

    const segX = (x1 + x2) * 0.5;
    const segZ = (z1 + z2) * 0.5;
    const segYaw = Math.atan2(dx, dz);

    const halfRoad = roadWidth * 0.5;
    const curbWidth = Math.min(0.24, Math.max(0.16, sidewalkWidth * 0.18));
    const walkWidth = Math.max(0.6, sidewalkWidth - curbWidth);
    const walkCenter = halfRoad + curbWidth + walkWidth * 0.5;

    // Continuous dark asphalt carriageway (top = 0.100)
    pushBatchItem(batch.asphalt, segX, segZ, segYaw, 0, 0.05, 0, roadWidth, 0.1, len);

    const edgeTrim = (crossStart ? 1.65 : 0.15) + (crossEnd ? 1.65 : 0.15);
    const edgeLen = len - edgeTrim;
    const edgeOffset = ((crossStart ? 1.65 : 0.15) - (crossEnd ? 1.65 : 0.15)) * 0.5;

    ([-1, 1] as const).forEach((side) => {
      pushBatchItem(batch.sidewalks, segX, segZ, segYaw, side * walkCenter, 0.095, 0, walkWidth, 0.14, len);
      pushBatchItem(batch.curbs, segX, segZ, segYaw, side * (halfRoad + curbWidth * 0.5), 0.105, 0, curbWidth, 0.19, len);

      for (let jointZ = -len * 0.5 + 2.4; jointZ <= len * 0.5 - 2.0; jointZ += 2.8) {
        pushBatchItem(batch.joints, segX, segZ, segYaw, side * walkCenter, 0.167, jointZ, walkWidth - 0.06, 0.012, 0.045);
      }

      if (edgeLen > 1.2) {
        pushBatchItem(batch.stripes, segX, segZ, segYaw, side * (halfRoad - 0.22), 0.104, edgeOffset, 0.085, 0.014, edgeLen);
      }

      if (len > 10) {
        const drainZ = side > 0 ? len * 0.5 - 2.65 : -len * 0.5 + 2.65;
        pushBatchItem(batch.drains, segX, segZ, segYaw, side * (halfRoad - 0.18), 0.103, drainZ, 0.32, 0.016, 0.62);
      }
    });

    const startClear = crossStart ? 2.15 : 0.2;
    const endClear = crossEnd ? 2.15 : 0.2;
    const markingLen = len - startClear - endClear;
    const markingCenterZ = (startClear - endClear) * 0.5;

    if (markingLen > 1.0) {
      if ((kind === "boulevard" || kind === "transit") && !withTramTrack) {
        [-0.095, 0.095].forEach((cx) => {
          pushBatchItem(batch.brassLines, segX, segZ, segYaw, cx, 0.105, markingCenterZ, 0.075, 0.014, markingLen);
        });
      } else if (kind === "collector" || kind === "lane") {
        const pitch = kind === "collector" ? 3.8 : 4.6;
        const dashLen = kind === "collector" ? 1.7 : 1.35;
        const zMin = -len * 0.5 + startClear + dashLen * 0.5;
        const zMax = len * 0.5 - endClear - dashLen * 0.5;
        for (let dzPos = zMin; dzPos <= zMax; dzPos += pitch) {
          pushBatchItem(batch.stripes, segX, segZ, segYaw, 0, 0.105, dzPos, 0.11, 0.014, dashLen);
        }
      }

      if (withBusLane && (kind === "boulevard" || kind === "transit")) {
        pushBatchItem(batch.busLanes, segX, segZ, segYaw, roadWidth * 0.31, 0.1025, markingCenterZ, 0.96, 0.012, markingLen);
        pushBatchItem(batch.stripes, segX, segZ, segYaw, roadWidth * 0.31 - 0.54, 0.105, markingCenterZ, 0.085, 0.014, markingLen);
      }
    }

    if (isDisconnected) {
      for (let dzPos = -len * 0.5 + 3.2; dzPos <= len * 0.5 - 3.2; dzPos += 5.2) {
        pushBatchItem(batch.disconnectedMarkers, segX, segZ, segYaw, -(halfRoad + curbWidth + 0.15), 0.25, dzPos, 0.24, 0.24, 0.24);
        pushBatchItem(batch.disconnectedMarkers, segX, segZ, segYaw, halfRoad + curbWidth + 0.15, 0.25, dzPos, 0.24, 0.24, 0.24);
      }
    }

    if (withTramTrack && (kind === "boulevard" || kind === "transit")) {
      pushBatchItem(batch.trackBeds, segX, segZ, segYaw, 0, 0.078, 0, 1.48, 0.05, len);
      [-0.52, 0.52].forEach((rx) => {
        pushBatchItem(batch.rails, segX, segZ, segYaw, rx, 0.09, 0, 0.09, 0.075, len);
      });

      const sleeperStart = -len * 0.5 + (crossStart ? 2.1 : 1.0);
      const sleeperEnd = len * 0.5 - (crossEnd ? 2.1 : 1.0);
      for (let sz = sleeperStart; sz <= sleeperEnd; sz += 1.9) {
        pushBatchItem(batch.sleepers, segX, segZ, segYaw, 0, 0.086, sz, 1.32, 0.045, 0.22);
      }
    }

    const addApproachCrosswalk = (zSign: -1 | 1) => {
      const zebraZ = zSign * (len * 0.5 - 0.88);
      const stopZ = zSign * (len * 0.5 - 1.92);
      const usableW = roadWidth - 0.8;
      const stripeCount = Math.max(3, Math.floor(usableW / 0.68));
      const step = usableW / Math.max(1, stripeCount - 1);
      for (let i = 0; i < stripeCount; i++) {
        const sx = -usableW * 0.5 + i * step;
        pushBatchItem(batch.stripes, segX, segZ, segYaw, sx, 0.106, zebraZ, 0.32, 0.015, 1.15);
      }
      pushBatchItem(batch.stripes, segX, segZ, segYaw, -zSign * (halfRoad * 0.5 - 0.06), 0.106, stopZ, halfRoad - 0.42, 0.015, 0.2);
    };

    if (crossStart && len > 6) addApproachCrosswalk(-1);
    if (crossEnd && len > 6) addApproachCrosswalk(1);

    if (len > 12) {
      pushBatchItem(batch.manholes, segX, segZ, segYaw, halfRoad * 0.36, 0.103, 0, 0.6, 0.014, 0.6);
    }

    if (decorateSidewalk && len > 16) {
      const cosY = Math.cos(segYaw);
      const sinY = Math.sin(segYaw);
      const lamp = buildStreetLamp(mats);
      const lx = halfRoad + curbWidth + 0.42;
      lamp.position.set(segX + lx * cosY, 0.165, segZ - lx * sinY);
      lamp.rotation.y = segYaw + Math.PI;
      townGroup.add(lamp);

      if (kind === "boulevard" || kind === "transit") {
        const streetTree = buildStylizedTree(
          mats,
          "starter",
          0.64,
          Math.round(Math.abs(x1 * 13 + z1 * 17))
        );
        const tx = -(halfRoad + curbWidth + walkWidth * 0.54);
        streetTree.position.set(segX + tx * cosY, 0.165, segZ - tx * sinY);
        townGroup.add(streetTree);
      }
    }
  };

  const addIntersectionJunction = (
    cx: number,
    rz: number,
    wV: number,
    wH: number,
    swV: number,
    swH: number,
    arms: {
      west: { width: number; sw: number; kind: RoadCategory } | null;
      east: { width: number; sw: number; kind: RoadCategory } | null;
      north: { width: number; sw: number; kind: RoadCategory } | null;
      south: { width: number; sw: number; kind: RoadCategory } | null;
    },
    tramH: boolean,
    tramV: boolean,
    busH: boolean,
    busV: boolean,
    straightStyle: { axis: "h" | "v"; kind: RoadCategory } | null,
    withCornerLamp: boolean,
    batch: RoadInstanceBatch
  ) => {
    const hwV = wV * 0.5;
    const hwH = wH * 0.5;
    const curbV = Math.min(0.24, Math.max(0.16, swV * 0.18));
    const curbH = Math.min(0.24, Math.max(0.16, swH * 0.18));
    const walkV = Math.max(0.6, swV - curbV);
    const walkH = Math.max(0.6, swH - curbH);

    // Pure unbroken dark asphalt junction pad (top = 0.100)
    pushBatchItem(batch.asphalt, cx, rz, 0, 0, 0.05, 0, wV, 0.1, wH);

    if (tramH) {
      pushBatchItem(batch.trackBeds, cx, rz, 0, 0, 0.078, 0, wV, 0.05, 1.48);
      [-0.52, 0.52].forEach((offZ) => {
        pushBatchItem(batch.rails, cx, rz, 0, 0, 0.09, offZ, wV, 0.075, 0.09);
      });
    }
    if (tramV) {
      const yOffset = tramH ? -0.0008 : 0;
      pushBatchItem(batch.trackBeds, cx, rz, 0, 0, 0.078 + yOffset, 0, 1.48, 0.05, wH);
      [-0.52, 0.52].forEach((offX) => {
        pushBatchItem(batch.rails, cx, rz, 0, offX, 0.09 + yOffset, 0, 0.09, 0.075, wH);
      });
    }

    if (straightStyle) {
      if (straightStyle.axis === "h") {
        if (busH) {
          pushBatchItem(batch.busLanes, cx, rz, 0, 0, 0.1025, wH * 0.31, wV, 0.012, 0.96);
          pushBatchItem(batch.stripes, cx, rz, 0, 0, 0.105, wH * 0.31 - 0.54, wV, 0.014, 0.085);
        }
        if ((straightStyle.kind === "boulevard" || straightStyle.kind === "transit") && !tramH) {
          [-0.095, 0.095].forEach((cz) => {
            pushBatchItem(batch.brassLines, cx, rz, 0, 0, 0.105, cz, wV, 0.014, 0.075);
          });
        } else if (straightStyle.kind === "collector" || straightStyle.kind === "local") {
          pushBatchItem(batch.stripes, cx, rz, 0, 0, 0.105, 0, Math.min(1.6, wV * 0.55), 0.014, 0.11);
        }
        [-1, 1].forEach((sz) => {
          pushBatchItem(batch.stripes, cx, rz, 0, 0, 0.104, sz * (hwH - 0.22), wV, 0.014, 0.085);
        });
      } else {
        if (busV) {
          pushBatchItem(batch.busLanes, cx, rz, 0, wV * 0.31, 0.1025, 0, 0.96, 0.012, wH);
          pushBatchItem(batch.stripes, cx, rz, 0, wV * 0.31 - 0.54, 0.105, 0, 0.085, 0.014, wH);
        }
        if ((straightStyle.kind === "boulevard" || straightStyle.kind === "transit") && !tramV) {
          [-0.095, 0.095].forEach((cxOff) => {
            pushBatchItem(batch.brassLines, cx, rz, 0, cxOff, 0.105, 0, 0.075, 0.014, wH);
          });
        } else if (straightStyle.kind === "collector" || straightStyle.kind === "local") {
          pushBatchItem(batch.stripes, cx, rz, 0, 0, 0.105, 0, 0.11, 0.014, Math.min(1.6, wH * 0.55));
        }
        [-1, 1].forEach((sx) => {
          pushBatchItem(batch.stripes, cx, rz, 0, sx * (hwV - 0.22), 0.104, 0, 0.085, 0.014, wH);
        });
      }
    }

    ([-1, 1] as const).forEach((sx) => {
      ([-1, 1] as const).forEach((sz) => {
        pushBatchItem(batch.sidewalks, cx, rz, 0, sx * (hwV + swV * 0.5), 0.095, sz * (hwH + swH * 0.5), swV, 0.14, swH);
        pushBatchItem(batch.curbs, cx, rz, 0, sx * (hwV + swV * 0.5), 0.105, sz * (hwH + curbH * 0.5), swV, 0.19, curbH);
        pushBatchItem(batch.curbs, cx, rz, 0, sx * (hwV + curbV * 0.5), 0.105, sz * (hwH + swH * 0.5), curbV, 0.19, swH);
      });
    });

    if (!arms.north) {
      pushBatchItem(batch.sidewalks, cx, rz, 0, 0, 0.095, -hwH - curbH - walkH * 0.5, wV, 0.14, walkH);
      pushBatchItem(batch.curbs, cx, rz, 0, 0, 0.105, -hwH - curbH * 0.5, wV, 0.19, curbH);
    } else if (arms.north.width < wV - 0.15) {
      const gap = (wV - arms.north.width) * 0.5;
      ([-1, 1] as const).forEach((sx) => {
        pushBatchItem(batch.curbs, cx, rz, 0, sx * (arms.north!.width * 0.5 + gap * 0.5), 0.105, -hwH - curbH * 0.5, gap, 0.19, curbH);
      });
    }
    if (!arms.south) {
      pushBatchItem(batch.sidewalks, cx, rz, 0, 0, 0.095, hwH + curbH + walkH * 0.5, wV, 0.14, walkH);
      pushBatchItem(batch.curbs, cx, rz, 0, 0, 0.105, hwH + curbH * 0.5, wV, 0.19, curbH);
    } else if (arms.south.width < wV - 0.15) {
      const gap = (wV - arms.south.width) * 0.5;
      ([-1, 1] as const).forEach((sx) => {
        pushBatchItem(batch.curbs, cx, rz, 0, sx * (arms.south!.width * 0.5 + gap * 0.5), 0.105, hwH + curbH * 0.5, gap, 0.19, curbH);
      });
    }
    if (!arms.west) {
      pushBatchItem(batch.sidewalks, cx, rz, 0, -hwV - curbV - walkV * 0.5, 0.095, 0, walkV, 0.14, wH);
      pushBatchItem(batch.curbs, cx, rz, 0, -hwV - curbV * 0.5, 0.105, 0, curbV, 0.19, wH);
    } else if (arms.west.width < wH - 0.15) {
      const gap = (wH - arms.west.width) * 0.5;
      ([-1, 1] as const).forEach((sz) => {
        pushBatchItem(batch.curbs, cx, rz, 0, -hwV - curbV * 0.5, 0.105, sz * (arms.west!.width * 0.5 + gap * 0.5), curbV, 0.19, gap);
      });
    }
    if (!arms.east) {
      pushBatchItem(batch.sidewalks, cx, rz, 0, hwV + curbV + walkV * 0.5, 0.095, 0, walkV, 0.14, wH);
      pushBatchItem(batch.curbs, cx, rz, 0, hwV + curbV * 0.5, 0.105, 0, curbV, 0.19, wH);
    } else if (arms.east.width < wH - 0.15) {
      const gap = (wH - arms.east.width) * 0.5;
      ([-1, 1] as const).forEach((sz) => {
        pushBatchItem(batch.curbs, cx, rz, 0, hwV + curbV * 0.5, 0.105, sz * (arms.east!.width * 0.5 + gap * 0.5), curbV, 0.19, gap);
      });
    }

    if (withCornerLamp) {
      const lamp = buildStreetLamp(mats);
      lamp.position.set(cx + hwV + curbV + 0.45, 0.165, rz + hwH + curbH + 0.45);
      townGroup.add(lamp);
    }
  };

  const updateTreeLodBatches = (camX: number, camZ: number, force = false) => {
    if (!force && Number.isFinite(lastTreeLodCamX)) {
      const movedSq = (camX - lastTreeLodCamX) ** 2 + (camZ - lastTreeLodCamZ) ** 2;
      if (movedSq < 9) return;
    }
    lastTreeLodCamX = camX;
    lastTreeLodCamZ = camZ;

    const enterFarSq = activeProfile.treeFarDist * activeProfile.treeFarDist;
    const exitFarDist = Math.max(20, activeProfile.treeFarDist - 10);
    const exitFarSq = exitFarDist * exitFarDist;

    for (let g = 0; g < treeBatchGroups.length; g++) {
      const grp = treeBatchGroups[g];
      let dirty = force;
      for (let i = 0; i < grp.instances.length; i++) {
        const inst = grp.instances[i];
        const dx = inst.x - camX;
        const dz = inst.z - camZ;
        const dSq = dx * dx + dz * dz;
        if (!inst.isFar && dSq > enterFarSq) {
          inst.isFar = true;
          dirty = true;
        } else if (inst.isFar && dSq < exitFarSq) {
          inst.isFar = false;
          dirty = true;
        }
      }
      if (!dirty) continue;

      let nearIdx = 0;
      let farIdx = 0;
      for (let i = 0; i < grp.instances.length; i++) {
        const inst = grp.instances[i];
        if (inst.isFar) {
          grp.farBark.setMatrixAt(farIdx, inst.matrix);
          grp.farBark.setColorAt(farIdx, inst.color);
          grp.farFoliage.setMatrixAt(farIdx, inst.matrix);
          grp.farFoliage.setColorAt(farIdx, inst.color);
          farIdx++;
        } else {
          grp.nearBark.setMatrixAt(nearIdx, inst.matrix);
          grp.nearBark.setColorAt(nearIdx, inst.color);
          grp.nearFoliage.setMatrixAt(nearIdx, inst.matrix);
          grp.nearFoliage.setColorAt(nearIdx, inst.color);
          nearIdx++;
        }
      }

      grp.nearBark.count = nearIdx;
      grp.nearFoliage.count = nearIdx;
      grp.farBark.count = farIdx;
      grp.farFoliage.count = farIdx;

      grp.nearBark.visible = nearIdx > 0;
      grp.nearFoliage.visible = nearIdx > 0;
      grp.farBark.visible = farIdx > 0;
      grp.farFoliage.visible = farIdx > 0;

      if (nearIdx > 0) {
        grp.nearBark.instanceMatrix.needsUpdate = true;
        grp.nearFoliage.instanceMatrix.needsUpdate = true;
        if (grp.nearFoliage.instanceColor) grp.nearFoliage.instanceColor.needsUpdate = true;
      }
      if (farIdx > 0) {
        grp.farBark.instanceMatrix.needsUpdate = true;
        grp.farFoliage.instanceMatrix.needsUpdate = true;
        if (grp.farFoliage.instanceColor) grp.farFoliage.instanceColor.needsUpdate = true;
      }
    }
  };

  const updateVegChunkLod = (camX: number, camZ: number, force = false) => {
    if (!force && Number.isFinite(lastVegLodCamX)) {
      const movedSq = (camX - lastVegLodCamX) ** 2 + (camZ - lastVegLodCamZ) ** 2;
      if (movedSq < 9) return;
    }
    lastVegLodCamX = camX;
    lastVegLodCamZ = camZ;

    const nearEnterSq = activeProfile.vegNearDist * activeProfile.vegNearDist;
    const nearExitDist = activeProfile.vegNearDist + 10;
    const nearExitSq = nearExitDist * nearExitDist;
    const plantEnterSq = activeProfile.vegPlantDist * activeProfile.vegPlantDist;
    const plantExitDist = activeProfile.vegPlantDist + 10;
    const plantExitSq = plantExitDist * plantExitDist;
    const midEnterSq = activeProfile.vegMidDist * activeProfile.vegMidDist;
    const midExitDist = activeProfile.vegMidDist + 13;
    const midExitSq = midExitDist * midExitDist;

    for (let i = 0; i < vegChunks.length; i++) {
      const ch = vegChunks[i];
      const dx = ch.cx - camX;
      const dz = ch.cz - camZ;
      const dSq = dx * dx + dz * dz;

      if (!ch.isNear && dSq < nearEnterSq) ch.isNear = true;
      else if (ch.isNear && dSq > nearExitSq) ch.isNear = false;

      if (!ch.isPlant && dSq < plantEnterSq) ch.isPlant = true;
      else if (ch.isPlant && dSq > plantExitSq) ch.isPlant = false;

      if (!ch.isMid && dSq < midEnterSq) ch.isMid = true;
      else if (ch.isMid && dSq > midExitSq) ch.isMid = false;

      for (let m = 0; m < ch.nearMeshes.length; m++) ch.nearMeshes[m].visible = ch.isNear;
      for (let m = 0; m < ch.midMeshes.length; m++) ch.midMeshes[m].visible = ch.isMid;
      for (let m = 0; m < ch.plantMeshes.length; m++) ch.plantMeshes[m].visible = ch.isPlant;
    }
  };

  const rebuildTown = (region: CityRegionState) => {
    disposeObjectGeometries(townGroup);
    disposeObjectGeometries(zoningOverlayGroup);
    while (townGroup.children.length > 0) {
      townGroup.remove(townGroup.children[0]);
    }
    while (zoningOverlayGroup.children.length > 0) {
      zoningOverlayGroup.remove(zoningOverlayGroup.children[0]);
    }
    townHitMeshes.length = 0;
    vegChunks = [];
    treeBatchGroups = [];
    lastTreeLodCamX = Number.NaN;
    lastTreeLodCamZ = Number.NaN;
    lastVegLodCamX = Number.NaN;
    lastVegLodCamZ = Number.NaN;

    const seed =
      region.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      region.tier * 37;
    const rand = seededRand(seed);

    // 1. Central Civic Square tucked cleanly inside inner boulevard sidewalks ([-23.1, +23.1])
    const plazaSpan = (BLOCK_SIZE - BOULEVARD_ROAD_HALF_WIDTH - 1.8) * 2; // 46.2
    const sqWalk = new THREE.Mesh(
      new THREE.BoxGeometry(plazaSpan, 0.14, plazaSpan),
      mats.sidewalkConcrete
    );
    sqWalk.position.set(0, 0.095, 0);
    sqWalk.receiveShadow = true;
    townGroup.add(sqWalk);

    const sqGrassSize = plazaSpan - 4.4; // 42.2
    const sqGrass = new THREE.Mesh(
      new THREE.BoxGeometry(sqGrassSize, 0.16, sqGrassSize),
      region.environment.greenery < 40 ? mats.foliageGold : mats.foliageOlive
    );
    sqGrass.position.set(0, 0.1, 0);
    sqGrass.receiveShadow = true;
    townGroup.add(sqGrass);

    const crossA = new THREE.Mesh(new THREE.BoxGeometry(plazaSpan - 1.2, 0.175, 3.2), mats.plazaStone);
    crossA.position.set(0, 0.105, 0);
    crossA.receiveShadow = true;
    townGroup.add(crossA);

    const crossB = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.175, plazaSpan - 1.2), mats.plazaStone);
    crossB.position.set(0, 0.105, 0);
    crossB.receiveShadow = true;
    townGroup.add(crossB);

    const centralHubStone = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 9.0, 0.19, 28), mats.plazaStone);
    centralHubStone.position.set(0, 0.11, 0);
    centralHubStone.receiveShadow = true;
    townGroup.add(centralHubStone);

    const fountain = buildStoneFountain(mats, region.tier);
    fountain.position.set(0, 0.2, 0);
    townGroup.add(fountain);

    // Plaza corner stone planters, trees, benches & lamps
    const sqTreeOffsets: Array<[number, number, number]> = [
      [-16.8, -16.8, 1.3],
      [16.8, -16.8, 1.2],
      [-16.8, 16.8, 1.25],
      [16.8, 16.8, 1.32],
    ];
    sqTreeOffsets.forEach(([tx, tz, sc], idx) => {
      const tree = buildStylizedTree(
        mats,
        region.environment.greenery < 40 ? "gold" : idx % 2 === 0 ? "starter" : "metro",
        sc,
        seed + 11 + idx * 7
      );
      tree.position.set(tx, 0.18, tz);
      townGroup.add(tree);

      const shrub = buildShrubCluster(mats, seed + 81 + idx * 11);
      shrub.scale.setScalar(0.85);
      shrub.position.set(tx * 0.78, 0.18, tz * 1.12);
      townGroup.add(shrub);

      const bench = buildParkBench(mats);
      bench.position.set(tx * 0.56, 0.19, tz * 0.56);
      bench.rotation.y = Math.atan2(-tx, -tz);
      townGroup.add(bench);

      const lamp = buildStreetLamp(mats);
      lamp.position.set(tx * 0.68, 0.19, tz * 0.42);
      townGroup.add(lamp);
    });

    // 2. Dynamic Graph-Backed Segmented Road Network — distinct categories, clean mixed-width intersections & zero sidewalk bleed
    const regionRoads = getRegionRoads(region);
    const roadAnalysis = analyzeRoadNetwork(region.grid, regionRoads);
    currentRoadAnalysis = roadAnalysis;

    const halfSpanIdx = region.tier === 1 ? 3 : region.tier === 2 ? 4 : region.tier === 3 ? 5 : 6;
    const minLine = 6 - halfSpanIdx;
    const maxLine = 6 + halfSpanIdx;
    const maxCoord = (maxLine - 6) * BLOCK_SIZE;
    const upgradeBusLanes = region.upgrades.transit >= 1;
    const upgradeTramTracks = region.upgrades.transit >= 3;

    const roadBatch: RoadInstanceBatch = {
      asphalt: [],
      sidewalks: [],
      curbs: [],
      busLanes: [],
      brassLines: [],
      trackBeds: [],
      rails: [],
      joints: [],
      stripes: [],
      sleepers: [],
      drains: [],
      manholes: [],
      disconnectedMarkers: [],
    };

    const nodeDims = new Map<string, { wV: number; wH: number; swV: number; swH: number }>();
    roadAnalysis.nodes.forEach((node, key) => {
      const nSpec = node.arms.north ? ROAD_CATEGORY_SPECS[node.arms.north.category] : null;
      const sSpec = node.arms.south ? ROAD_CATEGORY_SPECS[node.arms.south.category] : null;
      const wSpec = node.arms.west ? ROAD_CATEGORY_SPECS[node.arms.west.category] : null;
      const eSpec = node.arms.east ? ROAD_CATEGORY_SPECS[node.arms.east.category] : null;

      const maxV = Math.max(nSpec?.width ?? 0, sSpec?.width ?? 0);
      const maxH = Math.max(wSpec?.width ?? 0, eSpec?.width ?? 0);
      const wV = maxV > 0 ? maxV : maxH;
      const wH = maxH > 0 ? maxH : maxV;

      const maxSwV = Math.max(nSpec?.sidewalkWidth ?? 0, sSpec?.sidewalkWidth ?? 0);
      const maxSwH = Math.max(wSpec?.sidewalkWidth ?? 0, eSpec?.sidewalkWidth ?? 0);
      const swV = maxSwV > 0 ? maxSwV : maxSwH;
      const swH = maxSwH > 0 ? maxSwH : maxSwV;

      nodeDims.set(key, { wV, wH, swV, swH });
    });

    // Regional approach highway connection points on line 7 — dynamically anchored to outermost built line-7 road node so outer player roads never overlap
    let westApproachLine = minLine;
    let eastApproachLine = maxLine;
    let northApproachLine = minLine;
    let southApproachLine = maxLine;
    roadAnalysis.nodes.forEach((n) => {
      if (n.rLine === 7) {
        if (n.cLine < westApproachLine) westApproachLine = n.cLine;
        if (n.cLine > eastApproachLine) eastApproachLine = n.cLine;
      }
      if (n.cLine === 7) {
        if (n.rLine < northApproachLine) northApproachLine = n.rLine;
        if (n.rLine > southApproachLine) southApproachLine = n.rLine;
      }
    });
    const westApproachCoord = (westApproachLine - 6) * BLOCK_SIZE;
    const eastApproachCoord = (eastApproachLine - 6) * BLOCK_SIZE;
    const northApproachCoord = (northApproachLine - 6) * BLOCK_SIZE;
    const southApproachCoord = (southApproachLine - 6) * BLOCK_SIZE;

    const approachReach = Math.max(maxCoord, 6 * BLOCK_SIZE) + 150;
    const hasWestApproach = roadAnalysis.nodes.has(makeRoadNodeKey(7, westApproachLine));
    const hasEastApproach = roadAnalysis.nodes.has(makeRoadNodeKey(7, eastApproachLine));
    const hasNorthApproach = roadAnalysis.nodes.has(makeRoadNodeKey(northApproachLine, 7));
    const hasSouthApproach = roadAnalysis.nodes.has(makeRoadNodeKey(southApproachLine, 7));

    if (hasWestApproach) {
      const nd = nodeDims.get(makeRoadNodeKey(7, westApproachLine))!;
      addRoadSpan(-approachReach, BLOCK_SIZE, westApproachCoord - nd.wV * 0.5, BLOCK_SIZE, 5.8, 1.2, "boulevard", false, false, false, false, false, false, roadBatch);
    }
    if (hasEastApproach) {
      const nd = nodeDims.get(makeRoadNodeKey(7, eastApproachLine))!;
      addRoadSpan(eastApproachCoord + nd.wV * 0.5, BLOCK_SIZE, approachReach, BLOCK_SIZE, 5.8, 1.2, "boulevard", false, false, false, false, false, false, roadBatch);
    }
    if (hasNorthApproach) {
      const nd = nodeDims.get(makeRoadNodeKey(northApproachLine, 7))!;
      addRoadSpan(BLOCK_SIZE, -approachReach, BLOCK_SIZE, northApproachCoord - nd.wH * 0.5, 5.8, 1.2, "boulevard", false, false, false, false, false, false, roadBatch);
    }
    if (hasSouthApproach) {
      const nd = nodeDims.get(makeRoadNodeKey(southApproachLine, 7))!;
      addRoadSpan(BLOCK_SIZE, southApproachCoord + nd.wH * 0.5, BLOCK_SIZE, approachReach, 5.8, 1.2, "boulevard", false, false, false, false, false, false, roadBatch);
    }

    // All built road spans
    roadAnalysis.segmentsById.forEach((seg) => {
      const spec = ROAD_CATEGORY_SPECS[seg.category];
      const kind = seg.category === "local" ? "lane" : seg.category;
      const isDisconnected = roadAnalysis.disconnectedSegmentIds.has(seg.id);
      const hasBus = seg.category === "transit" || (seg.category === "boulevard" && upgradeBusLanes);
      const hasTram = seg.category === "transit" || (seg.category === "boulevard" && upgradeTramTracks);

      if (seg.orientation === "h") {
        const keyA = makeRoadNodeKey(seg.line, seg.pos);
        const keyB = makeRoadNodeKey(seg.line, seg.pos + 1);
        const nodeA = roadAnalysis.nodes.get(keyA);
        const nodeB = roadAnalysis.nodes.get(keyB);
        const dimA = nodeDims.get(keyA)!;
        const dimB = nodeDims.get(keyB)!;
        const posA = roadNodeToWorld(seg.line, seg.pos);
        const posB = roadNodeToWorld(seg.line, seg.pos + 1);

        const crossA = Boolean(nodeA && (nodeA.degree >= 3 || (nodeA.junctionKind === "corner" && seg.category !== "local")));
        const crossB = Boolean(nodeB && (nodeB.degree >= 3 || (nodeB.junctionKind === "corner" && seg.category !== "local")));
        const decorate =
          (seg.category === "boulevard" || seg.category === "transit" || (seg.line + seg.pos) % 2 === 0) &&
          Math.abs(posA.z) <= BLOCK_SIZE * 4;

        addRoadSpan(
          posA.x + dimA.wV * 0.5,
          posA.z,
          posB.x - dimB.wV * 0.5,
          posB.z,
          spec.width,
          spec.sidewalkWidth,
          kind,
          hasBus,
          hasTram,
          crossA,
          crossB,
          decorate,
          isDisconnected,
          roadBatch
        );
      } else {
        const keyA = makeRoadNodeKey(seg.pos, seg.line);
        const keyB = makeRoadNodeKey(seg.pos + 1, seg.line);
        const nodeA = roadAnalysis.nodes.get(keyA);
        const nodeB = roadAnalysis.nodes.get(keyB);
        const dimA = nodeDims.get(keyA)!;
        const dimB = nodeDims.get(keyB)!;
        const posA = roadNodeToWorld(seg.pos, seg.line);
        const posB = roadNodeToWorld(seg.pos + 1, seg.line);

        const crossA = Boolean(nodeA && (nodeA.degree >= 3 || (nodeA.junctionKind === "corner" && seg.category !== "local")));
        const crossB = Boolean(nodeB && (nodeB.degree >= 3 || (nodeB.junctionKind === "corner" && seg.category !== "local")));
        const decorate =
          (seg.category === "boulevard" || seg.category === "transit" || (seg.line + seg.pos) % 2 === 1) &&
          Math.abs(posA.x) <= BLOCK_SIZE * 4;

        addRoadSpan(
          posA.x,
          posA.z + dimA.wH * 0.5,
          posB.x,
          posB.z - dimB.wH * 0.5,
          spec.width,
          spec.sidewalkWidth,
          kind,
          hasBus,
          hasTram,
          crossA,
          crossB,
          decorate,
          isDisconnected,
          roadBatch
        );
      }
    });

    // Clean intersection junctions, corners & dead-end caps (handles mixed road categories!)
    roadAnalysis.nodes.forEach((node, key) => {
      if (node.rLine === 6 && node.cLine === 6) return;
      const { x: cx, z: rz } = roadNodeToWorld(node.rLine, node.cLine);
      const dims = nodeDims.get(key)!;

      const toArmSpec = (seg: { category: RoadCategory } | null) =>
        seg
          ? {
              width: ROAD_CATEGORY_SPECS[seg.category].width,
              sw: ROAD_CATEGORY_SPECS[seg.category].sidewalkWidth,
              kind: seg.category,
            }
          : null;

      const wArm =
        node.arms.west
          ? toArmSpec(node.arms.west)
          : node.rLine === 7 && node.cLine === minLine && hasWestApproach
            ? { width: 5.8, sw: 1.2, kind: "boulevard" as RoadCategory }
            : null;
      const eArm =
        node.arms.east
          ? toArmSpec(node.arms.east)
          : node.rLine === 7 && node.cLine === maxLine && hasEastApproach
            ? { width: 5.8, sw: 1.2, kind: "boulevard" as RoadCategory }
            : null;
      const nArm =
        node.arms.north
          ? toArmSpec(node.arms.north)
          : node.cLine === 7 && node.rLine === minLine && hasNorthApproach
            ? { width: 5.8, sw: 1.2, kind: "boulevard" as RoadCategory }
            : null;
      const sArm =
        node.arms.south
          ? toArmSpec(node.arms.south)
          : node.cLine === 7 && node.rLine === maxLine && hasSouthApproach
            ? { width: 5.8, sw: 1.2, kind: "boulevard" as RoadCategory }
            : null;

      const tramH = Boolean(
        (node.arms.west?.category === "transit" || node.arms.east?.category === "transit") ||
          (upgradeTramTracks &&
            (node.arms.west?.category === "boulevard" || node.arms.east?.category === "boulevard"))
      );
      const tramV = Boolean(
        (node.arms.north?.category === "transit" || node.arms.south?.category === "transit") ||
          (upgradeTramTracks &&
            (node.arms.north?.category === "boulevard" || node.arms.south?.category === "boulevard"))
      );
      const busH = Boolean(
        node.arms.west?.category === "transit" ||
          node.arms.east?.category === "transit" ||
          (upgradeBusLanes &&
            (node.arms.west?.category === "boulevard" || node.arms.east?.category === "boulevard"))
      );
      const busV = Boolean(
        node.arms.north?.category === "transit" ||
          node.arms.south?.category === "transit" ||
          (upgradeBusLanes &&
            (node.arms.north?.category === "boulevard" || node.arms.south?.category === "boulevard"))
      );

      let straightStyle: { axis: "h" | "v"; kind: RoadCategory } | null = null;
      if (node.junctionKind === "straight") {
        if (node.arms.west && node.arms.east) {
          straightStyle = { axis: "h", kind: node.arms.west.category };
        } else if (node.arms.north && node.arms.south) {
          straightStyle = { axis: "v", kind: node.arms.north.category };
        }
      }

      const nearPlaza = Math.abs(cx) === BLOCK_SIZE && Math.abs(rz) === BLOCK_SIZE;
      const withLamp =
        nearPlaza ||
        (node.degree >= 3 && Math.abs(cx) <= BLOCK_SIZE * 3 && Math.abs(rz) <= BLOCK_SIZE * 3 && (node.rLine + node.cLine) % 2 === 0);

      addIntersectionJunction(
        cx,
        rz,
        dims.wV,
        dims.wH,
        dims.swV,
        dims.swH,
        { west: wArm, east: eArm, north: nArm, south: sArm },
        tramH,
        tramV,
        busH,
        busV,
        straightStyle,
        withLamp,
        roadBatch
      );
    });

    // Flush ALL static road spans, junctions & markings (batched InstancedMesh draw calls!)
    const flushBatch = (
      matrices: THREE.Matrix4[],
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      receiveShadow = false
    ) => {
      if (matrices.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, matrices.length);
      im.userData.isSharedGeometry = true;
      im.castShadow = false;
      im.receiveShadow = receiveShadow;
      for (let i = 0; i < matrices.length; i++) {
        im.setMatrixAt(i, matrices[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      townGroup.add(im);
    };

    const unitBox = getSharedBoxGeo(1, 1, 1);
    const unitCyl = getSharedCylinderGeo(0.5, 0.5, 1, 10);
    flushBatch(roadBatch.asphalt, unitBox, mats.asphaltRoad, true);
    flushBatch(roadBatch.sidewalks, unitBox, mats.sidewalkConcrete, true);
    flushBatch(roadBatch.curbs, unitBox, mats.curbStone, true);
    flushBatch(roadBatch.busLanes, unitBox, mats.busLaneTeal, true);
    flushBatch(roadBatch.brassLines, unitBox, mats.monumentBrass, false);
    flushBatch(roadBatch.trackBeds, unitBox, mats.charcoalTrim, true);
    flushBatch(roadBatch.rails, unitBox, mats.metalSteel, true);
    flushBatch(roadBatch.joints, unitBox, mats.curbStone, false);
    flushBatch(roadBatch.stripes, unitBox, mats.crosswalkStripe, false);
    flushBatch(roadBatch.sleepers, unitBox, mats.woodTimber, true);
    flushBatch(roadBatch.drains, unitBox, mats.ironDark, false);
    flushBatch(roadBatch.manholes, unitCyl, mats.ironDark, false);
    flushBatch(roadBatch.disconnectedMarkers, unitBox, mats.protestCrimson, false);

    // 2b. Compact 3D intersection traffic signal posts & bus stop signs
    const poleGeo = getSharedCylinderGeo(0.08, 0.1, 3.2, 6);
    const housingGeo = getSharedBoxGeo(0.36, 0.56, 0.36);
    const bulbGeo = getSharedBoxGeo(0.24, 0.22, 0.42);
    const signalPoleMatrices: THREE.Matrix4[] = [];
    const signalHeadMatrices: THREE.Matrix4[] = [];
    const _sigDummy = new THREE.Object3D();
    trafficSim.graph.signalNodes.forEach((sigNode) => {
      const phaseIdx = (((sigNode.rLine * 3 + sigNode.cLine * 5) % 4) + 4) % 4;
      const pMats = signalPhaseMats[phaseIdx];
      const dims = nodeDims.get(sigNode.nodeKey);
      const offsetX = (dims ? dims.wV * 0.5 : 2.6) + 0.45;
      const offsetZ = (dims ? dims.wH * 0.5 : 2.6) + 0.45;

      _sigDummy.rotation.set(0, 0, 0);
      _sigDummy.scale.set(1, 1, 1);
      _sigDummy.position.set(sigNode.x + offsetX, 1.65, sigNode.z + offsetZ);
      _sigDummy.updateMatrix();
      signalPoleMatrices.push(_sigDummy.matrix.clone());

      _sigDummy.position.set(sigNode.x + offsetX, 3.1, sigNode.z + offsetZ);
      _sigDummy.updateMatrix();
      signalHeadMatrices.push(_sigDummy.matrix.clone());

      const nsBulb = makeSharedMesh(bulbGeo, pMats.ns, false, false);
      nsBulb.position.set(sigNode.x + offsetX, 3.1, sigNode.z + offsetZ);
      townGroup.add(nsBulb);

      const ewBulb = makeSharedMesh(bulbGeo, pMats.ew, false, false);
      ewBulb.rotation.y = Math.PI / 2;
      ewBulb.position.set(sigNode.x + offsetX, 3.1, sigNode.z + offsetZ);
      townGroup.add(ewBulb);
    });
    flushBatch(signalPoleMatrices, poleGeo, mats.ironDark, false);
    flushBatch(signalHeadMatrices, housingGeo, mats.charcoalTrim, false);

    const stopSignPostGeo = getSharedCylinderGeo(0.06, 0.08, 2.3, 6);
    const stopSignBoardGeo = getSharedBoxGeo(0.55, 0.45, 0.14);
    for (const stop of trafficSim.graph.busStops) {
      const post = makeSharedMesh(stopSignPostGeo, mats.metalSteel, false, false);
      post.position.set(stop.curbX, 1.2, stop.curbZ);
      townGroup.add(post);

      const sign = makeSharedMesh(stopSignBoardGeo, busStopBannerMat, false, false);
      sign.position.set(stop.curbX, 2.35, stop.curbZ);
      sign.rotation.y = stop.yaw;
      townGroup.add(sign);
    }

    // 3. Project ALL 144 parcels + conditional Zoning Overlay (instanced ground pads + shared geometries!)
    const padSize = parcelPadSize;
    const hitPadSpan = BLOCK_SIZE - 5.2;
    const zoneOverlayGeo = getSharedBoxGeo(padSize + 0.6, 0.1, padSize + 0.6);

    const parcelWorldBoxes = new Map<string, Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>>();
    const treePositions: Array<{ x: number; z: number; y: number; scale: number }> = [];
    const builtAirports: BuiltAirportInstance[] = [];
    const turfLushMatrices: THREE.Matrix4[] = [];
    const turfOliveMatrices: THREE.Matrix4[] = [];
    const _turfDummy = new THREE.Object3D();

    for (const block of region.grid) {
      const { x, z } = gridCellCenter(block.row, block.col, BLOCK_SIZE);
      const isCenterPlaza = block.quarter === "civic_square";

      if (block.unlocked) {
        _turfDummy.position.set(x, 0.015, z);
        _turfDummy.rotation.set(0, 0, 0);
        _turfDummy.scale.set(hitPadSpan, 0.05, hitPadSpan);
        _turfDummy.updateMatrix();
        if (block.kind === "park") {
          turfLushMatrices.push(_turfDummy.matrix.clone());
        } else {
          turfOliveMatrices.push(_turfDummy.matrix.clone());
        }
      }

      // Conditional Zoning Grid Overlay mesh (only shown when Zoning Grid mode is toggled on)
      if (!isCenterPlaza) {
        const zMat = !block.unlocked
          ? mats.zoneLocked
          : block.quarter === "commercial_nw"
            ? mats.zoneCommercial
            : block.quarter === "residential_ne"
              ? mats.zoneResidential
              : block.quarter === "waterfront_sw"
                ? mats.zonePark
                : mats.zoneTransit;
        const zonePad = makeSharedMesh(zoneOverlayGeo, zMat, false, false);
        zonePad.position.set(x, 0.12, z);
        zoningOverlayGroup.add(zonePad);

        const wire = new THREE.LineSegments(
          zoneWireGeo,
          block.unlocked ? unlockedWireMat : lockedWireMat
        );
        wire.userData.isSharedGeometry = true;
        wire.position.set(x, 0.16, z);
        zoningOverlayGroup.add(wire);
      }

      if (isCenterPlaza) {
        if (block.hasProtest) {
          for (let p = 0; p < 3; p++) {
            const banner = new THREE.Mesh(
              new THREE.BoxGeometry(1.6, 2.2, 0.2),
              mats.protestCrimson
            );
            banner.position.set(x - 3 + p * 3, 1.1, z + 2);
            banner.castShadow = true;
            townGroup.add(banner);
          }
        }
        if (block.monumentId) {
          const mon = buildMonumentObelisk(mats);
          mon.position.set(x, 0.12, z);
          townGroup.add(mon);
        }
        continue;
      }

      if (!block.unlocked) {
        // Organic countryside groves outside the city limits (multi-species clusters)
        if ((block.row * 7 + block.col * 11) % 3 === 0) {
          const wildTree = buildStylizedTree(
            mats,
            region.id === "arid_oasis" ? "gold" : "starter",
            0.92 + rand() * 0.42,
            seed + block.row * 13 + block.col
          );
          const tx = x + (rand() - 0.5) * 10;
          const tz = z + (rand() - 0.5) * 10;
          wildTree.position.set(tx, -0.01, tz);
          townGroup.add(wildTree);
        }
        continue;
      }

      // Unlocked urban parcel (position, rotation, level & assetId synced with Graphics Contract)
      const buildingContract = graphicsSnapshot.buildings[block.row * 12 + block.col];
      if (block.facility === "airport") {
        if (isAirportAnchorBlock(block)) {
          const fp = block.airportFootprint ?? {
            anchorRow: block.row,
            anchorCol: block.col,
            spanRows: 2,
            spanCols: 2,
            rotationQuarter: 0 as const,
          };
          const apLevel: 1 | 2 = (block.facilityLevel ?? 1) >= 2 ? 2 : 1;
          const centerX = (fp.anchorCol + (fp.spanCols - 1) * 0.5 - 5.5) * BLOCK_SIZE;
          const centerZ = (fp.anchorRow + (fp.spanRows - 1) * 0.5 - 5.5) * BLOCK_SIZE;
          const rotY = (fp.rotationQuarter % 4) * (Math.PI / 2);

          const { group: apGroup, anchors } = buildAirportFacility(apLevel, mats, airMats);
          apGroup.position.set(centerX, 0.01, centerZ);
          apGroup.rotation.y = rotY;
          apGroup.userData = {
            ...apGroup.userData,
            instanceId: buildingContract?.instanceId,
            assetId: buildingContract?.assetId,
            operationalStatus: buildingContract?.operationalStatus,
          };
          apGroup.traverse((child) => {
            if (child instanceof THREE.Mesh && !child.userData.noHitTest) {
              child.userData.row = block.row;
              child.userData.col = block.col;
              townHitMeshes.push(child);
            }
          });
          townGroup.add(apGroup);

          builtAirports.push({
            id: `${block.row},${block.col}`,
            level: apLevel,
            centerX,
            centerZ,
            rotationY: rotY,
            anchors,
          });

          const pAccess = roadAnalysis.parcelAccess.get(`${block.row},${block.col}`);
          if (pAccess && !pAccess.isConnectedToNetwork) {
            const warnPost = new THREE.Mesh(
              getSharedBoxGeo(0.75, 1.85, 0.75),
              mats.protestCrimson
            );
            warnPost.userData.isSharedGeometry = true;
            warnPost.position.set(centerX, 1.0, centerZ);
            townGroup.add(warnPost);
          }
        }
      } else if (block.facility && block.facility !== "none") {
        const bGroup = buildFacilityBuilding(
          block.facility,
          mats,
          seed + block.row * 41 + block.col * 17,
          block.blockTier,
          block.hasSolarRoof,
          block.facilityLevel ?? 1
        );
        const by = buildingContract?.position.y ?? 0.05;
        const rotY = buildingContract?.rotationY ?? ((block.row + block.col) % 4) * (Math.PI / 2);
        bGroup.position.set(x, by, z);
        bGroup.rotation.y = rotY;
        bGroup.userData = {
          ...bGroup.userData,
          instanceId: buildingContract?.instanceId,
          assetId: buildingContract?.assetId,
          operationalStatus: buildingContract?.operationalStatus,
        };
        bGroup.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.userData.noHitTest) {
            child.userData.row = block.row;
            child.userData.col = block.col;
            townHitMeshes.push(child);
          }
        });
        townGroup.add(bGroup);

        const pAccess = roadAnalysis.parcelAccess.get(`${block.row},${block.col}`);
        if (pAccess && !pAccess.isConnectedToNetwork) {
          const warnRing = new THREE.LineSegments(
            zoneWireGeo,
            pAccess.accessStatus === "disconnected_road"
              ? warnDisconnectedWireMat
              : warnNoRoadWireMat
          );
          warnRing.userData.isSharedGeometry = true;
          warnRing.position.set(x, 0.28, z);
          townGroup.add(warnRing);

          const warnPost = new THREE.Mesh(
            getSharedBoxGeo(0.55, 1.35, 0.55),
            mats.protestCrimson
          );
          warnPost.userData.isSharedGeometry = true;
          warnPost.position.set(x + padSize * 0.44, 0.8, z + padSize * 0.44);
          townGroup.add(warnPost);
        }

        // Transform parcel local structure footprints into world XZ exclusion AABBs for grass
        const localObs = bGroup.userData.obstructionBoxes as
          | Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>
          | undefined;
        if (localObs && localObs.length > 0) {
          const cosR = Math.cos(rotY);
          const sinR = Math.sin(rotY);
          const worldBoxes = localObs.map((ob) => {
            const c0x = ob.minX * cosR + ob.minZ * sinR;
            const c0z = -ob.minX * sinR + ob.minZ * cosR;
            const c1x = ob.maxX * cosR + ob.minZ * sinR;
            const c1z = -ob.maxX * sinR + ob.minZ * cosR;
            const c2x = ob.minX * cosR + ob.maxZ * sinR;
            const c2z = -ob.minX * sinR + ob.maxZ * cosR;
            const c3x = ob.maxX * cosR + ob.maxZ * sinR;
            const c3z = -ob.maxX * sinR + ob.maxZ * cosR;
            return {
              minX: x + Math.min(c0x, c1x, c2x, c3x),
              maxX: x + Math.max(c0x, c1x, c2x, c3x),
              minZ: z + Math.min(c0z, c1z, c2z, c3z),
              maxZ: z + Math.max(c0z, c1z, c2z, c3z),
            };
          });
          parcelWorldBoxes.set(`${block.row},${block.col}`, worldBoxes);
        }

        // Boulevard edge street trees along inner parcels
        if (Math.abs(x) <= BLOCK_SIZE * 2 && (block.row + block.col) % 2 === 0) {
          const lamp = buildStreetLamp(mats);
          lamp.position.set(x + padSize * 0.48, 0.06, z + padSize * 0.48);
          townGroup.add(lamp);
        }
      } else {
        // Vacant buildable urban parcel: natural grass lot with low shrubs/sapling (no neon grid box!)
        _turfDummy.position.set(x, 0.025, z);
        _turfDummy.rotation.set(0, 0, 0);
        _turfDummy.scale.set(padSize, 0.04, padSize);
        _turfDummy.updateMatrix();
        if (block.kind === "park") {
          turfLushMatrices.push(_turfDummy.matrix.clone());
        } else {
          turfOliveMatrices.push(_turfDummy.matrix.clone());
        }

        const shrubs = buildShrubCluster(mats, seed + block.row * 29 + block.col);
        shrubs.position.set(x - 5.5 + rand() * 3, 0.04, z + 5.0 - rand() * 2);
        townGroup.add(shrubs);

        if ((block.row + block.col) % 2 === 0) {
          const sapling = buildStylizedTree(mats, "starter", 0.72, seed + block.row * 17 + block.col);
          sapling.position.set(x + 5.2, 0.04, z - 5.2);
          townGroup.add(sapling);
        }
      }

      if (block.monumentId) {
        const mon = buildMonumentObelisk(mats);
        mon.position.set(x + 6.5, 0.08, z + 6.5);
        townGroup.add(mon);
      }
    }

    flushBatch(turfLushMatrices, unitBox, mats.foliageLush, true);
    flushBatch(turfOliveMatrices, unitBox, mats.foliageOlive, true);

    // 4. Promote ALL trees across plaza, boulevards, parks, yards, and countryside into Near/Far LOD InstancedMesh batches
    townGroup.updateMatrixWorld(true);
    const treeGroupsToRemove: THREE.Object3D[] = [];
    const groupedTrees = new Map<
      string,
      {
        meta: TreeBatchMeta;
        entries: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; z: number }>;
      }
    >();
    const soilMatrices: THREE.Matrix4[] = [];
    const soilColors: THREE.Color[] = [];
    const _treePos = new THREE.Vector3();
    const _treeQuat = new THREE.Quaternion();
    const _treeScale = new THREE.Vector3();
    const _soilDummy = new THREE.Object3D();

    townGroup.traverse((obj) => {
      if (!obj.userData.isTree) return;
      const meta = obj.userData.treeBatchMeta as TreeBatchMeta | undefined;
      if (!meta) return;
      obj.matrixWorld.decompose(_treePos, _treeQuat, _treeScale);
      const instMat = new THREE.Matrix4().compose(
        _treePos,
        _treeQuat,
        _treeScale.multiplyScalar(meta.scale)
      );
      treePositions.push({ x: _treePos.x, z: _treePos.z, y: _treePos.y, scale: meta.scale });

      const batchKey = `${meta.template.key}|${meta.barkMat.uuid}|${meta.foliageMat.uuid}`;
      let entryGroup = groupedTrees.get(batchKey);
      if (!entryGroup) {
        entryGroup = { meta, entries: [] };
        groupedTrees.set(batchKey, entryGroup);
      }
      entryGroup.entries.push({
        matrix: instMat,
        color: new THREE.Color(meta.tintHex),
        x: _treePos.x,
        z: _treePos.z,
      });

      // Soft soil/moss ground ring beneath each tree trunk
      _soilDummy.position.set(_treePos.x, _treePos.y + 0.008, _treePos.z);
      _soilDummy.rotation.set(0, 0, 0);
      _soilDummy.scale.set(0.88 * meta.scale, 1, 0.88 * meta.scale);
      _soilDummy.updateMatrix();
      soilMatrices.push(_soilDummy.matrix.clone());
      soilColors.push(new THREE.Color(region.id === "arid_oasis" ? 0x6f6041 : 0x45522d));

      treeGroupsToRemove.push(obj);
    });

    treeGroupsToRemove.forEach((node) => node.removeFromParent());

    groupedTrees.forEach(({ meta, entries }) => {
      const maxCount = entries.length;
      if (maxCount === 0) return;

      const nearBark = new THREE.InstancedMesh(meta.template.barkNear, meta.barkMat, maxCount);
      const nearFoliage = new THREE.InstancedMesh(meta.template.foliageNear, meta.foliageMat, maxCount);
      const farBark = new THREE.InstancedMesh(meta.template.barkFar, meta.barkMat, maxCount);
      const farFoliage = new THREE.InstancedMesh(meta.template.foliageFar, meta.foliageMat, maxCount);

      let cx = 0;
      let cz = 0;
      for (let i = 0; i < entries.length; i++) {
        cx += entries[i].x;
        cz += entries[i].z;
      }
      cx /= maxCount;
      cz /= maxCount;
      let maxR = 0;
      for (let i = 0; i < entries.length; i++) {
        const d = Math.hypot(entries[i].x - cx, entries[i].z - cz);
        if (d > maxR) maxR = d;
      }
      const batchSphere = new THREE.Sphere(new THREE.Vector3(cx, 2.5, cz), maxR + 6);

      [nearBark, nearFoliage, farBark, farFoliage].forEach((im, idx) => {
        im.userData.isSharedGeometry = true;
        im.boundingSphere = batchSphere.clone();
        im.frustumCulled = true;
        im.castShadow = idx < 2 && !isSoftwareGl && activeProfile.treeCastShadow;
        im.receiveShadow = true;
        townGroup.add(im);
      });

      const instances: TreeBatchInstance[] = entries.map((e, idx) => {
        nearBark.setMatrixAt(idx, e.matrix);
        nearBark.setColorAt(idx, e.color);
        nearFoliage.setMatrixAt(idx, e.matrix);
        nearFoliage.setColorAt(idx, e.color);
        return { matrix: e.matrix, color: e.color, x: e.x, z: e.z, isFar: false };
      });

      treeBatchGroups.push({
        nearBark,
        nearFoliage,
        farBark,
        farFoliage,
        instances,
      });
    });

    // 5. Spatial Chunked Procedural Grass, Clover/Wildflowers & Soil Transitions
    const isClearOfRoads = (wx: number, wz: number, extraMargin = 0.42): boolean => {
      if (Math.abs(wx) < 23.6 && Math.abs(wz) < 23.6) {
        return (
          Math.abs(wx) > 2.05 &&
          Math.abs(wz) > 2.05 &&
          Math.abs(wx) < 20.3 &&
          Math.abs(wz) < 20.3 &&
          wx * wx + wz * wz > 9.6 * 9.6
        );
      }

      // Check built road spans along grid edges
      let clear = true;
      roadAnalysis.segmentsById.forEach((seg) => {
        if (!clear) return;
        const spec = ROAD_CATEGORY_SPECS[seg.category];
        const hw = spec.width * 0.5 + spec.sidewalkWidth + extraMargin;
        if (seg.orientation === "h") {
          const rz = (seg.line - 6) * BLOCK_SIZE;
          const xMin = (seg.pos - 6) * BLOCK_SIZE - hw;
          const xMax = (seg.pos + 1 - 6) * BLOCK_SIZE + hw;
          if (Math.abs(wz - rz) < hw && wx >= xMin && wx <= xMax) {
            clear = false;
          }
        } else {
          const cx = (seg.line - 6) * BLOCK_SIZE;
          const zMin = (seg.pos - 6) * BLOCK_SIZE - hw;
          const zMax = (seg.pos + 1 - 6) * BLOCK_SIZE + hw;
          if (Math.abs(wx - cx) < hw && wz >= zMin && wz <= zMax) {
            clear = false;
          }
        }
      });
      if (!clear) return false;

      // Check junction corner pads
      nodeDims.forEach((dims, key) => {
        if (!clear) return;
        const node = roadAnalysis.nodes.get(key);
        if (!node) return;
        const { x: cx, z: rz } = roadNodeToWorld(node.rLine, node.cLine);
        if (
          Math.abs(wx - cx) < dims.wV * 0.5 + dims.swV + extraMargin &&
          Math.abs(wz - rz) < dims.wH * 0.5 + dims.swH + extraMargin
        ) {
          clear = false;
        }
      });
      if (!clear) return false;

      // Check 4 outer approach highways if connected
      if (hasWestApproach && Math.abs(wz - BLOCK_SIZE) < 4.7 + extraMargin && wx < westApproachCoord) return false;
      if (hasEastApproach && Math.abs(wz - BLOCK_SIZE) < 4.7 + extraMargin && wx > eastApproachCoord) return false;
      if (hasNorthApproach && Math.abs(wx - BLOCK_SIZE) < 4.7 + extraMargin && wz < northApproachCoord) return false;
      if (hasSouthApproach && Math.abs(wx - BLOCK_SIZE) < 4.7 + extraMargin && wz > southApproachCoord) return false;

      return true;
    };

    const isClearOfTreeTrunks = (wx: number, wz: number): boolean => {
      for (let i = 0; i < treePositions.length; i++) {
        const tp = treePositions[i];
        const dx = wx - tp.x;
        const dz = wz - tp.z;
        const minR = 0.36 * tp.scale;
        if (dx * dx + dz * dz < minR * minR) return false;
      }
      return true;
    };

    const chunkSize = 72;
    const chunkHalf = 3; // 6x6 chunks spanning [-216, +216]
    interface ChunkData {
      cx: number;
      cz: number;
      near0M: THREE.Matrix4[];
      near0C: THREE.Color[];
      near1M: THREE.Matrix4[];
      near1C: THREE.Color[];
      midM: THREE.Matrix4[];
      midC: THREE.Color[];
      plant0M: THREE.Matrix4[];
      plant0C: THREE.Color[];
      plant1M: THREE.Matrix4[];
      plant1C: THREE.Color[];
    }
    const chunkMap = new Map<string, ChunkData>();
    const getChunk = (wx: number, wz: number): ChunkData => {
      const ix = THREE.MathUtils.clamp(Math.floor((wx + chunkHalf * chunkSize) / chunkSize), 0, chunkHalf * 2 - 1);
      const iz = THREE.MathUtils.clamp(Math.floor((wz + chunkHalf * chunkSize) / chunkSize), 0, chunkHalf * 2 - 1);
      const key = `${ix},${iz}`;
      let c = chunkMap.get(key);
      if (!c) {
        c = {
          cx: -chunkHalf * chunkSize + (ix + 0.5) * chunkSize,
          cz: -chunkHalf * chunkSize + (iz + 0.5) * chunkSize,
          near0M: [], near0C: [], near1M: [], near1C: [],
          midM: [], midC: [],
          plant0M: [], plant0C: [], plant1M: [], plant1C: [],
        };
        chunkMap.set(key, c);
      }
      return c;
    };

    const isDryBiome = region.id === "arid_oasis" || region.environment.greenery < 40;
    const isCoolBiome = region.id === "coastal_harbor" || region.id === "alpine_hub";
    const grassPalette = isDryBiome
      ? [0x768b3d, 0x869444, 0x677c36, 0x96994b, 0x5d7031]
      : isCoolBiome
        ? [0x4c7c32, 0x5a8c3c, 0x416c2c, 0x679846, 0x518238]
        : [0x53812f, 0x619138, 0x6e9e41, 0x477328, 0x7aa848, 0x5a8436];
    const fernPalette = isDryBiome ? [0xe8dfa8, 0xd8d094] : [0xffffff, 0xf2f7e4, 0xe4eed6];
    const flowerPalette = isDryBiome
      ? [0xffe9b5, 0xf5d69b, 0xe6e0b8]
      : [0xffffff, 0xfff3d4, 0xffe4b8, 0xeef5d8];

    const vegRand = seededRand(seed + 7919);
    const _vegDummy = new THREE.Object3D();

    const clusterNoise = (x: number, z: number): number =>
      0.5 +
      0.3 * Math.sin(x * 0.21 + z * 0.13) +
      0.2 * Math.cos(x * 0.43 - z * 0.37);

    const pushVeg = (
      wx: number,
      wy: number,
      wz: number,
      sx: number,
      sy: number,
      sz: number,
      kind: "near" | "mid" | "fern" | "flower"
    ) => {
      const ch = getChunk(wx, wz);
      _vegDummy.position.set(wx, wy, wz);
      _vegDummy.rotation.set(0, vegRand() * Math.PI * 2, 0);
      _vegDummy.scale.set(sx, sy, sz);
      _vegDummy.updateMatrix();
      const mat = _vegDummy.matrix.clone();

      if (kind === "near") {
        const col = new THREE.Color(grassPalette[Math.floor(vegRand() * grassPalette.length)]);
        const patchBoost = 0.92 + clusterNoise(wx, wz) * 0.16;
        col.multiplyScalar(patchBoost);
        if (vegRand() > 0.5) {
          ch.near0M.push(mat);
          ch.near0C.push(col);
        } else {
          ch.near1M.push(mat);
          ch.near1C.push(col);
        }
      } else if (kind === "mid") {
        const col = new THREE.Color(grassPalette[Math.floor(vegRand() * grassPalette.length)]);
        ch.midM.push(mat);
        ch.midC.push(col);
      } else if (kind === "fern") {
        const col = new THREE.Color(fernPalette[Math.floor(vegRand() * fernPalette.length)]);
        ch.plant0M.push(mat);
        ch.plant0C.push(col);
      } else {
        const col = new THREE.Color(flowerPalette[Math.floor(vegRand() * flowerPalette.length)]);
        ch.plant1M.push(mat);
        ch.plant1C.push(col);
      }
    };

    // 5a. Civic Plaza 4 lush quadrants (y = 0.18)
    const grassScale = activeProfile.grassDensity;
    const plazaSamples = Math.max(120, Math.round(1100 * grassScale));
    for (let i = 0; i < plazaSamples; i++) {
      const qx = (i % 2 === 0 ? 1 : -1) * (2.4 + vegRand() * 17.5);
      const qz = (i % 4 < 2 ? 1 : -1) * (2.4 + vegRand() * 17.5);
      if (qx * qx + qz * qz < 9.7 * 9.7) continue;
      if (!isClearOfRoads(qx, qz, 0.3) || !isClearOfTreeTrunks(qx, qz)) continue;
      if (clusterNoise(qx, qz) < 0.2 && vegRand() > 0.42) continue;

      const s = 0.9 + vegRand() * 0.42;
      if (i < plazaSamples * 0.745) {
        pushVeg(qx, 0.18, qz, s, s * (0.72 + vegRand() * 0.3), s, "near");
      } else if (i < plazaSamples * 0.909) {
        pushVeg(qx, 0.18, qz, s * 1.3, s * 0.92, s * 1.3, "mid");
      } else {
        pushVeg(qx, 0.18, qz, s * 0.92, s * 0.92, s * 0.92, vegRand() > 0.45 ? "flower" : "fern");
      }
    }

    // 5b. All 144 parcels (parks, green facility yards, vacant lots, countryside groves)
    for (const block of region.grid) {
      if (block.quarter === "civic_square") continue;
      const { x, z } = gridCellCenter(block.row, block.col, BLOCK_SIZE);

      if (!block.unlocked) {
        // Countryside grass clusters & meadow tufts within visible region bounds
        if (Math.abs(x) > 196 || Math.abs(z) > 196) continue;
        const baseCount = Math.abs(x) < 135 && Math.abs(z) < 135 ? 36 : 20;
        const count = Math.max(4, Math.round(baseCount * grassScale));
        for (let i = 0; i < count; i++) {
          const wx = x + (vegRand() - 0.5) * 23;
          const wz = z + (vegRand() - 0.5) * 23;
          if (!isClearOfRoads(wx, wz, 0.65) || !isClearOfTreeTrunks(wx, wz)) continue;
          if (clusterNoise(wx, wz) < 0.3 && vegRand() > 0.35) continue;
          const sc = 1.1 + vegRand() * 0.55;
          if (i < count * 0.45 && Math.abs(wx) < 140 && Math.abs(wz) < 140) {
            pushVeg(wx, -0.01, wz, sc, sc * (0.95 + vegRand() * 0.38), sc, "near");
          } else {
            pushVeg(wx, -0.01, wz, sc * 1.4, sc * 1.1, sc * 1.4, "mid");
          }
        }
        continue;
      }

      if (!block.facility || block.facility === "none") {
        // Vacant urban meadow parcel (y = 0.045)
        const vacantSamples = Math.max(24, Math.round(180 * grassScale));
        for (let i = 0; i < vacantSamples; i++) {
          const lx = (vegRand() - 0.5) * 19.8;
          const lz = (vegRand() - 0.5) * 19.8;
          const wx = x + lx;
          const wz = z + lz;
          if (!isClearOfRoads(wx, wz, 0.45) || !isClearOfTreeTrunks(wx, wz)) continue;
          if (clusterNoise(wx, wz) < 0.22 && vegRand() > 0.42) continue;

          const sc = 0.95 + vegRand() * 0.52;
          if (i < vacantSamples * 0.678) {
            pushVeg(wx, 0.045, wz, sc, sc * (0.92 + vegRand() * 0.42), sc, "near");
          } else if (i < vacantSamples * 0.911) {
            pushVeg(wx, 0.045, wz, sc * 1.35, sc * 1.08, sc * 1.35, "mid");
          } else {
            pushVeg(wx, 0.045, wz, sc * 0.95, sc * 0.95, sc * 0.95, vegRand() > 0.45 ? "flower" : "fern");
          }
        }
      } else if (
        block.facility === "park" ||
        block.facility === "housing" ||
        block.facility === "clinic" ||
        block.facility === "school"
      ) {
        const boxes = parcelWorldBoxes.get(`${block.row},${block.col}`) ?? [];
        const isPark = block.facility === "park";
        const lawnY = isPark ? 0.15 : 0.14;
        const sampleAttempts = Math.max(20, Math.round((isPark ? 360 : 165) * grassScale));

        for (let i = 0; i < sampleAttempts; i++) {
          const lx = (vegRand() - 0.5) * 17.6;
          const lz = (vegRand() - 0.5) * 17.6;
          const wx = x + lx;
          const wz = z + lz;
          if (!isClearOfRoads(wx, wz, 0.4) || !isClearOfTreeTrunks(wx, wz)) continue;

          let blocked = false;
          for (let b = 0; b < boxes.length; b++) {
            const box = boxes[b];
            if (wx >= box.minX && wx <= box.maxX && wz >= box.minZ && wz <= box.maxZ) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          if (isPark && lx * lx + lz * lz < 3.25 * 3.25) continue;

          const sc = (isPark ? 0.92 : 0.85) + vegRand() * 0.42;
          if (i < sampleAttempts * 0.68) {
            pushVeg(wx, lawnY, wz, sc, sc * (0.78 + vegRand() * 0.3), sc, "near");
          } else if (i < sampleAttempts * 0.88) {
            pushVeg(wx, lawnY, wz, sc * 1.3, sc * 0.96, sc * 1.3, "mid");
          } else {
            pushVeg(wx, lawnY, wz, sc * 0.92, sc * 0.92, sc * 0.92, vegRand() > 0.45 ? "flower" : "fern");
          }
        }
      }
    }

    // 5c. Extra lush grass & woodland ferns clustered organically around tree root zones
    const treeRootCount = Math.max(1, Math.round(6 * grassScale));
    for (let i = 0; i < treePositions.length; i++) {
      const tp = treePositions[i];
      for (let k = 0; k < treeRootCount; k++) {
        const ang = vegRand() * Math.PI * 2;
        const rad = (0.48 + vegRand() * 1.15) * tp.scale;
        const gx = tp.x + Math.cos(ang) * rad;
        const gz = tp.z + Math.sin(ang) * rad;
        if (!isClearOfRoads(gx, gz, 0.35)) continue;
        const sc = 0.88 + vegRand() * 0.45;
        pushVeg(gx, tp.y, gz, sc, sc * 1.1, sc, k < Math.ceil(treeRootCount * 0.67) ? "near" : "fern");
      }
    }

    // Flush soil base rings (1 single draw call)
    if (soilMatrices.length > 0) {
      const soilInst = new THREE.InstancedMesh(getSharedSoilPatchGeo(), mats.soilPatchMat, soilMatrices.length);
      soilInst.userData.isSharedGeometry = true;
      soilInst.castShadow = false;
      soilInst.receiveShadow = true;
      for (let i = 0; i < soilMatrices.length; i++) {
        soilInst.setMatrixAt(i, soilMatrices[i]);
        soilInst.setColorAt(i, soilColors[i]);
      }
      soilInst.instanceMatrix.needsUpdate = true;
      if (soilInst.instanceColor) soilInst.instanceColor.needsUpdate = true;
      soilInst.computeBoundingSphere();
      townGroup.add(soilInst);
    }

    // Build chunked InstancedMeshes with hardware frustum culling + LOD visibility
    const nearGeo0 = getSharedGrassNearGeo(0);
    const nearGeo1 = getSharedGrassNearGeo(1);
    const midGeo = getSharedGrassMidGeo();
    const plantGeo0 = getSharedGroundPlantGeo(0);
    const plantGeo1 = getSharedGroundPlantGeo(1);

    const buildChunkMesh = (
      ms: THREE.Matrix4[],
      cs: THREE.Color[],
      geo: THREE.BufferGeometry,
      mat: THREE.Material
    ): THREE.InstancedMesh | null => {
      if (ms.length === 0) return null;
      const im = new THREE.InstancedMesh(geo, mat, ms.length);
      im.userData.isSharedGeometry = true;
      im.castShadow = false;
      im.receiveShadow = false;
      for (let i = 0; i < ms.length; i++) {
        im.setMatrixAt(i, ms[i]);
        im.setColorAt(i, cs[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      townGroup.add(im);
      return im;
    };

    chunkMap.forEach((ch) => {
      const nearMeshes: THREE.InstancedMesh[] = [];
      const midMeshes: THREE.InstancedMesh[] = [];
      const plantMeshes: THREE.InstancedMesh[] = [];

      const n0 = buildChunkMesh(ch.near0M, ch.near0C, nearGeo0, mats.grassBladeMat);
      const n1 = buildChunkMesh(ch.near1M, ch.near1C, nearGeo1, mats.grassBladeMat);
      if (n0) nearMeshes.push(n0);
      if (n1) nearMeshes.push(n1);

      const mid = buildChunkMesh(ch.midM, ch.midC, midGeo, mats.grassBladeMat);
      if (mid) midMeshes.push(mid);

      const p0 = buildChunkMesh(ch.plant0M, ch.plant0C, plantGeo0, mats.groundPlantMat);
      const p1 = buildChunkMesh(ch.plant1M, ch.plant1C, plantGeo1, mats.groundPlantMat);
      if (p0) plantMeshes.push(p0);
      if (p1) plantMeshes.push(p1);

      if (nearMeshes.length || midMeshes.length || plantMeshes.length) {
        vegChunks.push({
          cx: ch.cx,
          cz: ch.cz,
          nearMeshes,
          midMeshes,
          plantMeshes,
          isNear: true,
          isMid: true,
          isPlant: true,
        });
      }
    });

    updateTreeLodBatches(camera.position.x, camera.position.z, true);
    updateVegChunkLod(camera.position.x, camera.position.z, true);
    aviationSystem.syncAirports(builtAirports);

    if (previewTierOverride !== null) {
      rebuildPrototype(region);
    }
    applyPreviewModeVisibility();
  };

  const applyEnvironmentAtmosphere = (region: CityRegionState) => {
    const atmoKey = computeAtmoKey(region);
    if (atmoKey === lastAtmoKey) return;
    lastAtmoKey = atmoKey;

    const atmo = getAtmosphereForRegion(
      region.id,
      region.tier,
      region.environment.weather,
      region.environment.pollution
    );
    if (scene.background instanceof THREE.Color) {
      scene.background.set(atmo.skyHex);
    } else {
      scene.background = new THREE.Color(atmo.skyHex);
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(atmo.skyHex);
      scene.fog.density = atmo.fogDensity;
    } else {
      scene.fog = new THREE.FogExp2(atmo.skyHex, atmo.fogDensity);
    }
    sunLight.color.set(atmo.sunHex);
    sunLight.intensity = atmo.sunIntensity;
    hemiLight.intensity = atmo.hemiIntensity;

    // Distinct regional landscape biome tint for outskirts & horizon hills
    if (region.id === "coastal_harbor") {
      mats.groundGrass.color.set("#C5DED6");
      mats.outskirtsSoil.color.set("#7F9F98");
    } else if (region.id === "alpine_hub") {
      mats.groundGrass.color.set("#BDD6C9");
      mats.outskirtsSoil.color.set("#738C80");
    } else if (region.id === "arid_oasis") {
      mats.groundGrass.color.set("#E2CA96");
      mats.outskirtsSoil.color.set("#C6A369");
    } else {
      mats.groundGrass.color.set("#9EB878");
      mats.outskirtsSoil.color.set("#758A4E");
    }

    const w = region.environment.weather;
    if (w === "rain" || w === "storm" || w === "flooding") {
      pMat.color.set("#CBE7FF");
      pMat.size = w === "storm" ? 1.2 : 0.9;
      pMat.opacity = 0.72;
    } else if (w === "smog" || region.environment.pollution >= 60) {
      pMat.color.set("#D9A86C");
      pMat.size = 1.4;
      pMat.opacity = 0.55;
    } else if (w === "heatwave") {
      pMat.color.set("#FFE2A8");
      pMat.size = 0.8;
      pMat.opacity = 0.35;
    } else {
      pMat.opacity = 0.0;
    }
  };

  const inspector = new THREE.Group();
  inspector.position.set(0, 0, 10);
  scene.add(inspector);

  let cameraFocusTarget: { x: number; z: number } | null = null;

  const spawnActors = () => {
    syncTrafficMeshes();

    for (let i = 0; i < 18; i++) {
      const ped = buildPedestrian(mats, 500 + i * 31);
      scene.add(ped);
      const pathIndex = i % pedestrianPaths.length;
      const speed = (pathIndex <= 1 ? 0.036 : 0.022) + (i % 4) * 0.004;
      const progress = (i / 18 + pathIndex * 0.17) % 1;
      const initSample = sampleClosedWalkPath(pedestrianPaths[pathIndex], progress);
      const initYaw = Math.atan2(initSample.dx, initSample.dz);
      const rig = ped.userData.pedestrianRig as PedestrianRig | undefined;
      ped.position.set(initSample.x, 0.168, initSample.z);
      ped.rotation.y = initYaw;
      pedestrianActors.push({
        mesh: ped,
        pathIndex,
        progress,
        speed,
        walkPhase: rig?.walkPhase ?? i * 0.85,
        heightScale: rig?.heightScale ?? 1.0,
        prevX: initSample.x,
        prevZ: initSample.z,
        yaw: initYaw,
        hasPos: true,
        isFarLod: false,
      });
    }
  };
  const aviationSystem = createAviationSystem(scene, airMats);
  spawnActors();

  applyEnvironmentAtmosphere(initialRegion);
  rebuildTown(initialRegion);
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const setPreviewTierInternal = (opt: PreviewTierOption) => {
    if (!import.meta.env.DEV) {
      previewTierOverride = null;
      disposePrototypeInstance();
      applyPreviewModeVisibility();
      return;
    }

    const nextOverride: CityTier | null = opt === "region" ? null : opt;
    const tierChanged = previewTierOverride !== nextOverride;
    previewTierOverride = nextOverride;

    if (previewTierOverride === null) {
      disposePrototypeInstance();
      applyPreviewModeVisibility();
      return;
    }

    if (tierChanged || activePrototype === null) {
      rebuildPrototype(currentRegionState);
    }
    applyPreviewModeVisibility();
  };

  const keys = new Set<string>();
  let extMove = { dx: 0, dz: 0, boost: false };

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    keys.add(e.key.toLowerCase());
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const roadGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  const _planeHit = new THREE.Vector3();
  const getActiveCameraBounds = () => getCameraBoundsForTier(currentRegionState.tier);

  const updateRoadPreviewVisuals = () => {
    for (let i = 0; i < previewPool.length; i++) {
      previewPool[i].visible = false;
      previewPool[i].rotation.set(0, 0, 0);
    }

    if (interactionMode.type === "inspect" || previewTierOverride !== null) {
      roadCursorMesh.visible = false;
      roadAnchorMesh.visible = false;
      callbacks.onHoverRoadPreview?.(null);
      callbacks.onHoverAirportPreview?.(null);
      callbacks.onHoverMovePreview?.(null);
      callbacks.onHoverBusStopPreview?.(null);
      return;
    }

    if (interactionMode.type === "move_building") {
      roadCursorMesh.visible = false;
      roadAnchorMesh.visible = false;
      callbacks.onHoverRoadPreview?.(null);
      callbacks.onHoverAirportPreview?.(null);
      callbacks.onHoverBusStopPreview?.(null);

      // Highlight origin block in amber
      const originPos = gridCellCenter(interactionMode.fromRow, interactionMode.fromCol, BLOCK_SIZE);
      const originMesh = previewPool[0];
      originMesh.material = previewRemoveMat;
      originMesh.position.set(originPos.x, 0.24, originPos.z);
      originMesh.scale.set(BLOCK_SIZE - 4.4, 0.24, BLOCK_SIZE - 4.4);
      originMesh.visible = true;

      if (!moveHoverCell) {
        callbacks.onHoverMovePreview?.(null);
        return;
      }

      const moveVal = validateFacilityMove(
        currentRegionState,
        interactionMode.fromRow,
        interactionMode.fromCol,
        moveHoverCell.row,
        moveHoverCell.col
      );
      const targetPos = gridCellCenter(moveHoverCell.row, moveHoverCell.col, BLOCK_SIZE);
      const targetMesh = previewPool[1];
      targetMesh.material = moveVal.permitted ? previewValidMat : previewInvalidMat;
      targetMesh.position.set(targetPos.x, 0.26, targetPos.z);
      targetMesh.scale.set(BLOCK_SIZE - 4.4, 0.26, BLOCK_SIZE - 4.4);
      targetMesh.visible = true;

      callbacks.onHoverMovePreview?.({
        fromRow: interactionMode.fromRow,
        fromCol: interactionMode.fromCol,
        toRow: moveHoverCell.row,
        toCol: moveHoverCell.col,
        cost: moveVal.cost,
        permitted: moveVal.permitted,
        reason: moveVal.reason,
      });
      return;
    }

    if (interactionMode.type === "toggle_bus_stop") {
      roadCursorMesh.visible = false;
      roadAnchorMesh.visible = false;
      callbacks.onHoverRoadPreview?.(null);
      callbacks.onHoverAirportPreview?.(null);
      callbacks.onHoverMovePreview?.(null);

      if (!busStopHoverSegId) {
        callbacks.onHoverBusStopPreview?.(null);
        return;
      }

      const stopVal = validateToggleBusStop(currentRegionState, busStopHoverSegId);
      const seg = currentRoadAnalysis.segmentsById.get(busStopHoverSegId);
      if (seg) {
        const mesh = previewPool[0];
        mesh.material =
          stopVal.permitted && stopVal.action === "remove"
            ? previewRemoveMat
            : stopVal.permitted
              ? previewValidMat
              : previewInvalidMat;
        const spec = ROAD_CATEGORY_SPECS[seg.category];
        const wTotal = spec.width + spec.sidewalkWidth * 1.4;
        if (seg.orientation === "h") {
          const pA = roadNodeToWorld(seg.line, seg.pos);
          const pB = roadNodeToWorld(seg.line, seg.pos + 1);
          mesh.position.set((pA.x + pB.x) * 0.5, 0.26, pA.z);
          mesh.scale.set(BLOCK_SIZE * 0.55, 0.22, wTotal);
        } else {
          const pA = roadNodeToWorld(seg.pos, seg.line);
          const pB = roadNodeToWorld(seg.pos + 1, seg.line);
          mesh.position.set(pA.x, 0.26, (pA.z + pB.z) * 0.5);
          mesh.scale.set(wTotal, 0.22, BLOCK_SIZE * 0.55);
        }
        mesh.visible = true;
      }

      callbacks.onHoverBusStopPreview?.({
        segmentId: busStopHoverSegId,
        action: stopVal.action,
        cost: stopVal.cost,
        permitted: stopVal.permitted,
        reason: stopVal.reason,
      });
      return;
    }

    callbacks.onHoverMovePreview?.(null);
    callbacks.onHoverBusStopPreview?.(null);

    if (interactionMode.type === "build_airport") {
      roadCursorMesh.visible = false;
      roadAnchorMesh.visible = false;
      callbacks.onHoverRoadPreview?.(null);

      if (!airportHoverCell) {
        callbacks.onHoverAirportPreview?.(null);
        return;
      }

      const validation = validateMultiParcelAirportPlacement(
        currentRegionState,
        airportHoverCell.row,
        airportHoverCell.col,
        interactionMode.level,
        interactionMode.rotation
      );
      const blockingCellKeys = new Set(
        validation.blockingParcels.map((c) => `${c.row},${c.col}`)
      );

      let poolIdx = 0;
      for (let i = 0; i < validation.parcels.length && poolIdx < previewPool.length; i++) {
        const cell = validation.parcels[i];
        const mesh = previewPool[poolIdx++];
        const { x, z } = gridCellCenter(cell.row, cell.col, BLOCK_SIZE);
        const outOfBounds = cell.row < 0 || cell.col < 0 || cell.row >= 12 || cell.col >= 12;
        const isBlockingCell = outOfBounds || blockingCellKeys.has(`${cell.row},${cell.col}`);
        mesh.material = validation.permitted
          ? previewValidMat
          : isBlockingCell || validation.blockingEdgeIds.length === 0
            ? previewInvalidMat
            : previewRemoveMat;
        mesh.position.set(x, 0.24, z);
        mesh.scale.set(BLOCK_SIZE - 4.4, 0.24, BLOCK_SIZE - 4.4);
        mesh.visible = true;
      }

      // Runway orientation directional indicator bar
      if (poolIdx < previewPool.length) {
        const fp = validation.footprint;
        const cx = (fp.anchorCol + (fp.spanCols - 1) * 0.5 - 5.5) * BLOCK_SIZE;
        const cz = (fp.anchorRow + (fp.spanRows - 1) * 0.5 - 5.5) * BLOCK_SIZE;
        const bar = previewPool[poolIdx++];
        bar.material = validation.permitted ? previewValidMat : previewInvalidMat;
        bar.position.set(cx, 0.44, cz);
        bar.rotation.set(0, interactionMode.rotation * (Math.PI / 2), 0);
        bar.scale.set(interactionMode.level === 2 ? 72 : 44, 0.26, 6.2);
        bar.visible = true;
      }

      // Highlight interior road edges that must be cleared
      for (let i = 0; i < validation.blockingEdgeIds.length && poolIdx < previewPool.length; i++) {
        const parts = validation.blockingEdgeIds[i].split(":");
        const ori = parts[0];
        const line = Number(parts[1]);
        const pos = Number(parts[2]);
        const mesh = previewPool[poolIdx++];
        mesh.material = previewInvalidMat;
        if (ori === "H") {
          const pA = roadNodeToWorld(line, pos);
          const pB = roadNodeToWorld(line, pos + 1);
          mesh.position.set((pA.x + pB.x) * 0.5, 0.42, pA.z);
          mesh.scale.set(BLOCK_SIZE, 0.28, 6.2);
        } else {
          const pA = roadNodeToWorld(pos, line);
          const pB = roadNodeToWorld(pos + 1, line);
          mesh.position.set(pA.x, 0.42, (pA.z + pB.z) * 0.5);
          mesh.scale.set(6.2, 0.28, BLOCK_SIZE);
        }
        mesh.visible = true;
      }

      callbacks.onHoverAirportPreview?.({
        level: interactionMode.level,
        rotation: interactionMode.rotation,
        anchorRow: airportHoverCell.row,
        anchorCol: airportHoverCell.col,
        spanRows: validation.footprint.spanRows,
        spanCols: validation.footprint.spanCols,
        cost: validation.cost,
        permitted: validation.permitted,
        reason: validation.reason,
      });
      return;
    }

    callbacks.onHoverAirportPreview?.(null);

    if (roadDraftStart) {
      const anchorPos = roadNodeToWorld(roadDraftStart.rLine, roadDraftStart.cLine);
      roadAnchorMesh.position.set(anchorPos.x, 0.26, anchorPos.z);
      roadAnchorMesh.visible = true;
    } else {
      roadAnchorMesh.visible = false;
    }

    if (!roadHoverNode) {
      roadCursorMesh.visible = false;
      callbacks.onHoverRoadPreview?.(null);
      return;
    }

    const cursorPos = roadNodeToWorld(roadHoverNode.rLine, roadHoverNode.cLine);
    roadCursorMesh.position.set(cursorPos.x, 0.24, cursorPos.z);
    roadCursorMesh.visible = true;
    roadCursorMat.color.set(interactionMode.type === "remove_road" ? "#FB923C" : "#38BDF8");

    if (!roadDraftStart) {
      callbacks.onHoverRoadPreview?.({
        mode: interactionMode.type,
        category: interactionMode.type === "build_road" ? interactionMode.category : undefined,
        startNode: null,
        hoverNode: roadHoverNode,
        segmentCount: 0,
        cost: 0,
        refund: 0,
        permitted: true,
        reason: null,
      });
      return;
    }

    if (interactionMode.type === "build_road") {
      const validation = validateRoadPathConstruction(
        currentRegionState,
        roadDraftStart,
        roadHoverNode,
        interactionMode.category
      );
      const spec = ROAD_CATEGORY_SPECS[interactionMode.category];
      const mat = validation.permitted ? previewValidMat : previewInvalidMat;

      validation.segments.slice(0, previewPool.length).forEach((seg, idx) => {
        const mesh = previewPool[idx];
        mesh.material = mat;
        const wTotal = spec.width + spec.sidewalkWidth * 2;
        if (seg.orientation === "h") {
          const pA = roadNodeToWorld(seg.line, seg.pos);
          const pB = roadNodeToWorld(seg.line, seg.pos + 1);
          mesh.position.set((pA.x + pB.x) * 0.5, 0.24, pA.z);
          mesh.scale.set(BLOCK_SIZE, 0.16, wTotal);
        } else {
          const pA = roadNodeToWorld(seg.pos, seg.line);
          const pB = roadNodeToWorld(seg.pos + 1, seg.line);
          mesh.position.set(pA.x, 0.24, (pA.z + pB.z) * 0.5);
          mesh.scale.set(wTotal, 0.16, BLOCK_SIZE);
        }
        mesh.visible = true;
      });

      callbacks.onHoverRoadPreview?.({
        mode: "build_road",
        category: interactionMode.category,
        startNode: roadDraftStart,
        hoverNode: roadHoverNode,
        segmentCount: validation.segments.length,
        cost: validation.cost,
        refund: 0,
        permitted: validation.permitted,
        reason: validation.reason,
      });
    } else {
      const path = buildRoadPathSegments(roadDraftStart, roadHoverNode, "local");
      const validation = validateRoadRemoval(currentRegionState, roadDraftStart, roadHoverNode);
      const removeIds = new Set(validation.segmentIds);
      const mat = validation.permitted ? previewRemoveMat : previewInvalidMat;

      path.segments.slice(0, previewPool.length).forEach((seg, idx) => {
        const mesh = previewPool[idx];
        const exists = removeIds.has(seg.id);
        mesh.material = exists ? mat : previewInvalidMat;
        const existingSeg = currentRoadAnalysis.segmentsById.get(seg.id);
        const wTotal = existingSeg
          ? ROAD_CATEGORY_SPECS[existingSeg.category].width +
            ROAD_CATEGORY_SPECS[existingSeg.category].sidewalkWidth * 2
          : 4.8;
        if (seg.orientation === "h") {
          const pA = roadNodeToWorld(seg.line, seg.pos);
          const pB = roadNodeToWorld(seg.line, seg.pos + 1);
          mesh.position.set((pA.x + pB.x) * 0.5, 0.24, pA.z);
          mesh.scale.set(BLOCK_SIZE, 0.16, wTotal);
        } else {
          const pA = roadNodeToWorld(seg.pos, seg.line);
          const pB = roadNodeToWorld(seg.pos + 1, seg.line);
          mesh.position.set(pA.x, 0.24, (pA.z + pB.z) * 0.5);
          mesh.scale.set(wTotal, 0.16, BLOCK_SIZE);
        }
        mesh.visible = true;
      });

      callbacks.onHoverRoadPreview?.({
        mode: "remove_road",
        startNode: roadDraftStart,
        hoverNode: roadHoverNode,
        segmentCount: validation.segmentIds.length,
        cost: 0,
        refund: validation.refund,
        permitted: validation.permitted,
        reason: validation.reason,
      });
    }
  };

  // Click-to-select + drag-to-pan camera support (strictly gated to canvas target)
  let pointerDownPos: { x: number; y: number } | null = null;
  let lastDragPos: { x: number; y: number } | null = null;
  let isDraggingMap = false;
  let startedOnCanvas = false;
  let lastHoverCheck = 0;

  const resetPointerState = () => {
    pointerDownPos = null;
    lastDragPos = null;
    isDraggingMap = false;
    startedOnCanvas = false;
    renderer.domElement.style.cursor = "default";
  };

  const updatePointerNdc = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  };

  const pickRoadNodeFromPointer = (clientX: number, clientY: number): RoadNodeCoord | null => {
    updatePointerNdc(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.ray.intersectPlane(roadGroundPlane, _planeHit);
    if (!hit) return null;
    return worldToNearestRoadNode(hit.x, hit.z);
  };

  const pickParcelFromPointer = (
    clientX: number,
    clientY: number
  ): { row: number; col: number } | null => {
    updatePointerNdc(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.ray.intersectPlane(roadGroundPlane, _planeHit);
    if (!hit) return null;
    const col = Math.max(0, Math.min(11, Math.floor(hit.x / BLOCK_SIZE + 6)));
    const row = Math.max(0, Math.min(11, Math.floor(hit.z / BLOCK_SIZE + 6)));
    return { row, col };
  };

  const pickNearestRoadEdgeFromPointer = (clientX: number, clientY: number): string | null => {
    updatePointerNdc(clientX, clientY);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.ray.intersectPlane(roadGroundPlane, _planeHit);
    if (!hit) return null;
    let bestId: string | null = null;
    let bestDist = 8.5;
    currentRoadAnalysis.segmentsById.forEach((seg) => {
      let mx = 0;
      let mz = 0;
      if (seg.orientation === "h") {
        const pA = roadNodeToWorld(seg.line, seg.pos);
        const pB = roadNodeToWorld(seg.line, seg.pos + 1);
        mx = (pA.x + pB.x) * 0.5;
        mz = pA.z;
      } else {
        const pA = roadNodeToWorld(seg.pos, seg.line);
        const pB = roadNodeToWorld(seg.pos + 1, seg.line);
        mx = pA.x;
        mz = (pA.z + pB.z) * 0.5;
      }
      const d = Math.hypot(hit.x - mx, hit.z - mz);
      if (d < bestDist) {
        bestDist = d;
        bestId = seg.id;
      }
    });
    return bestId;
  };

  const onContextMenu = (e: MouseEvent) => {
    if (interactionMode.type !== "inspect" && roadDraftStart) {
      e.preventDefault();
      roadDraftStart = null;
      updateRoadPreviewVisuals();
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.target !== renderer.domElement) return;
    if (e.button === 2 && interactionMode.type !== "inspect" && roadDraftStart) {
      roadDraftStart = null;
      updateRoadPreviewVisuals();
      return;
    }
    startedOnCanvas = true;
    pointerDownPos = { x: e.clientX, y: e.clientY };
    lastDragPos = { x: e.clientX, y: e.clientY };
    isDraggingMap = false;
  };

  const onPointerMove = (e: PointerEvent) => {
    const { panHalf } = getActiveCameraBounds();
    if (startedOnCanvas && pointerDownPos && lastDragPos) {
      const totalMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (totalMoved > 6) {
        isDraggingMap = true;
        cameraFocusTarget = null;
        const dx = e.clientX - lastDragPos.x;
        const dy = e.clientY - lastDragPos.y;
        const panScale = zoomDistance * 0.0022;
        inspector.position.x = THREE.MathUtils.clamp(
          inspector.position.x - (dx + dy) * panScale * 0.72,
          -panHalf,
          panHalf
        );
        inspector.position.z = THREE.MathUtils.clamp(
          inspector.position.z + (dx - dy) * panScale * 0.72,
          -panHalf,
          panHalf
        );
        lastDragPos = { x: e.clientX, y: e.clientY };
        renderer.domElement.style.cursor = "grabbing";
        return;
      }
    }

    if (e.target !== renderer.domElement) {
      if (
        hoveredCell !== null ||
        hoverRing.visible ||
        roadHoverNode !== null ||
        airportHoverCell !== null ||
        moveHoverCell !== null ||
        busStopHoverSegId !== null
      ) {
        hoveredCell = null;
        hoverRing.visible = false;
        roadHoverNode = null;
        airportHoverCell = null;
        moveHoverCell = null;
        busStopHoverSegId = null;
        updateRoadPreviewVisuals();
        renderer.domElement.style.cursor = "default";
      }
      return;
    }

    if (interactionMode.type === "move_building" && previewTierOverride === null) {
      moveHoverCell = pickParcelFromPointer(e.clientX, e.clientY);
      airportHoverCell = null;
      roadHoverNode = null;
      busStopHoverSegId = null;
      hoverRing.visible = false;
      updateRoadPreviewVisuals();
      renderer.domElement.style.cursor = "pointer";
      return;
    }

    if (interactionMode.type === "toggle_bus_stop" && previewTierOverride === null) {
      busStopHoverSegId = pickNearestRoadEdgeFromPointer(e.clientX, e.clientY);
      airportHoverCell = null;
      roadHoverNode = null;
      moveHoverCell = null;
      hoverRing.visible = false;
      updateRoadPreviewVisuals();
      renderer.domElement.style.cursor = "crosshair";
      return;
    }

    if (interactionMode.type === "build_airport" && previewTierOverride === null) {
      airportHoverCell = pickParcelFromPointer(e.clientX, e.clientY);
      roadHoverNode = null;
      moveHoverCell = null;
      busStopHoverSegId = null;
      hoverRing.visible = false;
      updateRoadPreviewVisuals();
      renderer.domElement.style.cursor = "crosshair";
      return;
    }

    if (interactionMode.type !== "inspect" && previewTierOverride === null) {
      const node = pickRoadNodeFromPointer(e.clientX, e.clientY);
      roadHoverNode = node;
      airportHoverCell = null;
      moveHoverCell = null;
      busStopHoverSegId = null;
      hoverRing.visible = false;
      updateRoadPreviewVisuals();
      renderer.domElement.style.cursor = "crosshair";
      return;
    }

    const now = performance.now();
    if (now - lastHoverCheck < 45) return;
    lastHoverCheck = now;

    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(blockHitMeshes, false);
    let picked: { row: number; col: number } | null = null;
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === "number" && typeof data.col === "number") {
        picked = { row: data.row, col: data.col };
      }
    } else if (previewTierOverride === null) {
      picked = pickParcelFromPointer(e.clientX, e.clientY);
    }
    if (picked) {
      hoveredCell = picked;
      const { x, z } = gridCellCenter(picked.row, picked.col, BLOCK_SIZE);
      hoverRing.position.set(x, 0.35, z);
      hoverRing.visible = previewTierOverride === null;
      renderer.domElement.style.cursor = "pointer";
      return;
    }
    hoveredCell = null;
    hoverRing.visible = false;
    renderer.domElement.style.cursor = "default";
  };

  const onPointerUp = (e: PointerEvent) => {
    const wasDrag = isDraggingMap;
    const wasCanvasOrigin = startedOnCanvas;
    resetPointerState();

    if (wasDrag || !wasCanvasOrigin || e.target !== renderer.domElement || e.button !== 0) {
      return;
    }

    if (interactionMode.type === "move_building" && previewTierOverride === null) {
      const cell = pickParcelFromPointer(e.clientX, e.clientY);
      if (!cell) return;
      moveHoverCell = cell;
      callbacks.onMoveFacility?.(interactionMode.fromRow, interactionMode.fromCol, cell.row, cell.col);
      updateRoadPreviewVisuals();
      return;
    }

    if (interactionMode.type === "toggle_bus_stop" && previewTierOverride === null) {
      const segId = pickNearestRoadEdgeFromPointer(e.clientX, e.clientY);
      if (!segId) return;
      busStopHoverSegId = segId;
      callbacks.onToggleBusStop?.(segId);
      updateRoadPreviewVisuals();
      return;
    }

    if (interactionMode.type === "build_airport" && previewTierOverride === null) {
      const cell = pickParcelFromPointer(e.clientX, e.clientY);
      if (!cell) return;
      airportHoverCell = cell;
      callbacks.onBuildAirport?.(
        cell.row,
        cell.col,
        interactionMode.level,
        interactionMode.rotation
      );
      updateRoadPreviewVisuals();
      return;
    }

    if (interactionMode.type !== "inspect" && previewTierOverride === null) {
      const node = pickRoadNodeFromPointer(e.clientX, e.clientY);
      if (!node) return;
      roadHoverNode = node;

      if (!roadDraftStart) {
        roadDraftStart = node;
        updateRoadPreviewVisuals();
        return;
      }

      if (roadDraftStart.rLine === node.rLine && roadDraftStart.cLine === node.cLine) {
        // Clicking the same intersection cancels anchor cleanly
        roadDraftStart = null;
        updateRoadPreviewVisuals();
        return;
      }

      const start = roadDraftStart;
      roadDraftStart = null;
      if (interactionMode.type === "build_road") {
        callbacks.onBuildRoadPath?.(start, node, interactionMode.category);
      } else {
        callbacks.onRemoveRoadPath?.(start, node);
      }
      updateRoadPreviewVisuals();
      return;
    }

    if (!callbacks.onSelectBlock) return;
    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(blockHitMeshes, false);
    let picked: { row: number; col: number } | null = null;
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === "number" && typeof data.col === "number") {
        picked = { row: data.row, col: data.col };
      }
    } else if (previewTierOverride === null) {
      picked = pickParcelFromPointer(e.clientX, e.clientY);
    }
    if (picked) {
      selectedCell = picked;
      updateSelectionRingPos();
      callbacks.onSelectBlock(picked.row, picked.col);
    }
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("contextmenu", onContextMenu);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", resetPointerState);
  window.addEventListener("blur", resetPointerState);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const { maxZoom } = getActiveCameraBounds();
    zoomDistance = Math.max(28, Math.min(maxZoom, zoomDistance + e.deltaY * 0.05));
  };
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

  const onResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener("resize", onResize);

  let rafId = 0;
  let lastNow = performance.now();
  const lastSignalPhaseColors: Array<{ ns: string; ew: string }> = [
    { ns: "", ew: "" },
    { ns: "", ew: "" },
    { ns: "", ew: "" },
    { ns: "", ew: "" },
  ];

  // Auto-quality rolling frame monitor (steps down gracefully on sustained low FPS)
  let autoWarmupRemaining = 2.5;
  let autoStepCooldown = 0;
  let autoFrameCount = 0;
  let autoFrameTime = 0;

  const applyEffectiveQualityProfile = (nextQuality: EffectiveGraphicsQuality, rebuildVeg: boolean) => {
    const prevDensity = activeProfile.grassDensity;
    effectiveQuality = nextQuality;
    activeProfile = getGraphicsQualityProfile(nextQuality);

    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, activeProfile.maxDpr)
    );
    const wNow = Math.max(1, container.clientWidth);
    const hNow = Math.max(1, container.clientHeight);
    renderer.setSize(wNow, hNow, false);

    if (!isSoftwareGl) {
      renderer.shadowMap.type = activeProfile.softShadows
        ? THREE.PCFSoftShadowMap
        : THREE.PCFShadowMap;
      sunLight.shadow.mapSize.set(activeProfile.shadowMapSize, activeProfile.shadowMapSize);
      sunLight.shadow.radius = activeProfile.shadowRadius;
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
      renderer.shadowMap.needsUpdate = true;
    }

    for (let g = 0; g < treeBatchGroups.length; g++) {
      const cast = !isSoftwareGl && activeProfile.treeCastShadow;
      treeBatchGroups[g].nearBark.castShadow = cast;
      treeBatchGroups[g].nearFoliage.castShadow = cast;
    }

    if (rebuildVeg && Math.abs(prevDensity - activeProfile.grassDensity) > 0.01) {
      rebuildTown(currentRegionState);
    } else {
      updateVegChunkLod(camera.position.x, camera.position.z, true);
      updateTreeLodBatches(camera.position.x, camera.position.z, true);
    }
    callbacks.onGraphicsQualityChange?.(qualityMode, effectiveQuality);
  };

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const rawDt = Math.max(0, (now - lastNow) / 1000);
    const dt = Math.min(rawDt, 0.05);
    lastNow = now;

    if (qualityMode === "auto" && effectiveQuality !== "low" && previewTierOverride === null && rawDt > 0 && rawDt < 0.25) {
      if (autoWarmupRemaining > 0) {
        autoWarmupRemaining -= rawDt;
      } else if (autoStepCooldown > 0) {
        autoStepCooldown -= rawDt;
      } else {
        autoFrameCount++;
        autoFrameTime += rawDt;
        if (autoFrameTime >= 3.0) {
          const avgFps = autoFrameCount / autoFrameTime;
          autoFrameCount = 0;
          autoFrameTime = 0;
          if (avgFps < 28) {
            const nextTier: EffectiveGraphicsQuality = effectiveQuality === "high" ? "medium" : "low";
            autoStepCooldown = 10.0;
            applyEffectiveQualityProfile(nextTier, true);
          }
        }
      }
    }
    const { panHalf } = getActiveCameraBounds();

    let ix = extMove.dx;
    let iz = extMove.dz;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;
    if (keys.has("w") || keys.has("arrowup")) iz -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iz += 1;

    const mag = Math.hypot(ix, iz);
    const speed = extMove.boost || keys.has("shift") ? 56 : 32;
    if (mag > 0.01) {
      cameraFocusTarget = null;
      const nx = ix / mag;
      const nz = iz / mag;
      inspector.position.x = THREE.MathUtils.clamp(
        inspector.position.x + nx * speed * dt,
        -panHalf,
        panHalf
      );
      inspector.position.z = THREE.MathUtils.clamp(
        inspector.position.z + nz * speed * dt,
        -panHalf,
        panHalf
      );
    } else if (cameraFocusTarget) {
      inspector.position.x = THREE.MathUtils.damp(
        inspector.position.x,
        cameraFocusTarget.x,
        6,
        dt
      );
      inspector.position.z = THREE.MathUtils.damp(
        inspector.position.z,
        cameraFocusTarget.z,
        6,
        dt
      );
      if (
        Math.hypot(
          inspector.position.x - cameraFocusTarget.x,
          inspector.position.z - cameraFocusTarget.z
        ) < 0.25
      ) {
        cameraFocusTarget = null;
      }
    }

    const w = currentRegionState.environment.weather;
    const isFlooded = w === "flooding" || currentRegionState.environment.floodRisk >= 75;
    const targetFloodOpacity = isFlooded ? 0.45 : 0.0;
    floodMat.opacity += (targetFloodOpacity - floodMat.opacity) * 0.06;
    floodPlane.position.y = isFlooded ? 0.14 : -0.45;

    if (pMat.opacity > 0.02) {
      const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
      const isRain = w === "rain" || w === "storm" || w === "flooding";
      const vy = isRain ? -32 : -3.5;
      const vx = w === "storm" ? -12 : isRain ? -4 : 1.5;
      for (let i = 0; i < particleCount; i++) {
        let px = posAttr.getX(i) + vx * dt;
        let py = posAttr.getY(i) + vy * dt;
        if (py < 0.5) {
          py = 64;
          px = (Math.random() - 0.5) * 280;
        }
        posAttr.setXY(i, px, py);
      }
      posAttr.needsUpdate = true;
    }

    const inPreview = previewTierOverride !== null;
    const servicesNow = currentRegionState.services;
    const powerDeficitNow = servicesNow
      ? servicesNow.powerSupply < servicesNow.powerDemand
      : false;
    stepTrafficSimulation(trafficSim, dt, {
      transitReliability: currentRegionState.transit?.reliability ?? 60,
      protestActive: currentRegionState.factions.commons.resistance === "plaza_protest",
      weather: w,
      powerDeficit: powerDeficitNow,
    });

    // Update 4 intersection signal phases (only touch Three.js Color when color changes)
    for (let p = 0; p < 4; p++) {
      const sampleNodeKey = p === 0 ? "0,0" : p === 1 ? "0,1" : p === 2 ? "0,2" : "1,0";
      const sigState = getIntersectionLightState(sampleNodeKey, trafficSim.simTime);
      const cached = lastSignalPhaseColors[p];
      if (cached.ns !== sigState.ns) {
        cached.ns = sigState.ns;
        const hex = sigState.ns === "green" ? "#22C55E" : sigState.ns === "yellow" ? "#F59E0B" : "#EF4444";
        signalPhaseMats[p].ns.color.set(hex);
        signalPhaseMats[p].ns.emissive.set(hex);
      }
      if (cached.ew !== sigState.ew) {
        cached.ew = sigState.ew;
        const hex = sigState.ew === "green" ? "#22C55E" : sigState.ew === "yellow" ? "#F59E0B" : "#EF4444";
        signalPhaseMats[p].ew.color.set(hex);
        signalPhaseMats[p].ew.emissive.set(hex);
      }
    }

    for (let i = 0; i < trafficSim.vehicles.length; i++) {
      const v = trafficSim.vehicles[i];
      const entry = trafficMeshes.get(v.id);
      if (!entry) continue;
      entry.mesh.visible = !inPreview && v.active;
      if (entry.mesh.visible) {
        entry.mesh.position.set(v.x, 0.1, v.z);
        entry.mesh.rotation.y = v.yaw;
      }
    }

    const pedWeatherMult = w === "storm" || w === "flooding" ? 0.35 : 1.0;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    const turnAlpha = 1 - Math.exp(-9.5 * dt);
    const lodEnterFarSq = activeProfile.pedFarDist * activeProfile.pedFarDist;
    const pedExitDist = Math.max(12, activeProfile.pedFarDist - 8);
    const lodExitFarSq = pedExitDist * pedExitDist;

    for (let i = 0; i < pedestrianActors.length; i++) {
      const p = pedestrianActors[i];
      if (!p.mesh.visible) continue;
      p.progress = (p.progress + p.speed * pedWeatherMult * dt) % 1;
      const sample = sampleClosedWalkPath(pedestrianPaths[p.pathIndex], p.progress);

      const worldDist = p.hasPos
        ? Math.hypot(sample.x - p.prevX, sample.z - p.prevZ)
        : 0;
      p.prevX = sample.x;
      p.prevZ = sample.z;
      p.hasPos = true;

      const strideCycleMeters = 1.44 * p.heightScale;
      p.walkPhase = (p.walkPhase + (worldDist / strideCycleMeters) * Math.PI * 2) % (Math.PI * 2);

      const targetYaw = Math.atan2(sample.dx, sample.dz);
      let yawDelta = targetYaw - p.yaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      p.yaw += yawDelta * turnAlpha;

      p.mesh.position.set(sample.x, 0.168, sample.z);
      p.mesh.rotation.y = p.yaw;

      const dxCam = sample.x - camX;
      const dyCam = 0.9 - camY;
      const dzCam = sample.z - camZ;
      const distSq = dxCam * dxCam + dyCam * dyCam + dzCam * dzCam;
      if (!p.isFarLod && distSq > lodEnterFarSq) {
        p.isFarLod = true;
      } else if (p.isFarLod && distSq < lodExitFarSq) {
        p.isFarLod = false;
      }

      updatePedestrianAnimation(p.mesh, p.walkPhase, pedWeatherMult, p.isFarLod);
    }

    aviationSystem.update(dt, camX, camY, camZ, w, inPreview);

    const desiredCamX = inspector.position.x + zoomDistance * 0.72;
    const desiredCamY = zoomDistance * 0.65;
    const desiredCamZ = inspector.position.z + zoomDistance * 0.84;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamX, 7, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamY, 7, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamZ, 7, dt);
    camera.lookAt(inspector.position.x, 1.8, inspector.position.z - 6);

    mats.updateVegetationUniforms(now * 0.001, camera.position);
    updateVegChunkLod(camera.position.x, camera.position.z);
    updateTreeLodBatches(camera.position.x, camera.position.z);

    renderer.render(scene, camera);
  };

  (window as unknown as Record<string, unknown>).__newleafWorldStats = () => ({
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    ...aviationSystem.getActiveCounts(),
  });

  rafId = requestAnimationFrame(animate);

  return {
    updateRegion: (nextRegion: CityRegionState) => {
      const prevTier = currentRegionState.tier;
      currentRegionState = nextRegion;
      applyEnvironmentAtmosphere(nextRegion);

      if (nextRegion.tier !== prevTier) {
        const { panHalf, maxZoom } = getCameraBoundsForTier(nextRegion.tier);
        inspector.position.x = THREE.MathUtils.clamp(inspector.position.x, -panHalf, panHalf);
        inspector.position.z = THREE.MathUtils.clamp(inspector.position.z, -panHalf, panHalf);
        zoomDistance = Math.min(maxZoom, zoomDistance);
      }

      const nextSig = computeStructuralWorldSignature(nextRegion);
      const structChanged = nextSig !== lastStructuralSignature;
      const nextSnapKey = computeSnapshotStateKey(nextRegion, nextSig);
      const snapChanged = nextSnapKey !== lastSnapshotStateKey;
      if (structChanged || snapChanged) {
        lastSnapshotStateKey = nextSnapKey;
        graphicsSnapshot = buildGraphicsWorldSnapshot(nextRegion);
      } else {
        graphicsSnapshot.metrics = nextRegion.metrics;
      }

      if (structChanged) {
        lastStructuralSignature = nextSig;
        currentRoadAnalysis = analyzeRoadNetwork(nextRegion.grid, getRegionRoads(nextRegion));
        syncTrafficNetworkAndFleet(trafficSim, nextRegion, currentRoadAnalysis);
        syncTrafficMeshes();
        rebuildTown(nextRegion);
        updateSelectionRingPos();
        updateRoadPreviewVisuals();
      } else if (snapChanged) {
        applyPreviewModeVisibility();
      }
    },
    getGraphicsSnapshot: () => graphicsSnapshot,
    setGraphicsQuality: (mode: GraphicsQualityMode) => {
      qualityMode = mode;
      saveGraphicsQualitySetting(mode);
      autoWarmupRemaining = 2.0;
      autoStepCooldown = 0;
      autoFrameCount = 0;
      autoFrameTime = 0;
      const targetEffective: EffectiveGraphicsQuality =
        mode === "auto" ? resolveInitialAutoQuality(isSoftwareGl) : mode;
      applyEffectiveQualityProfile(targetEffective, true);
    },
    setSelectedBlock: (row: number, col: number) => {
      selectedCell = { row, col };
      updateSelectionRingPos();
    },
    focusBlock: (row: number, col: number) => {
      selectedCell = { row, col };
      updateSelectionRingPos();
      const { x, z } = gridCellCenter(row, col, BLOCK_SIZE);
      const { panHalf } = getActiveCameraBounds();
      cameraFocusTarget = {
        x: THREE.MathUtils.clamp(x, -panHalf, panHalf),
        z: THREE.MathUtils.clamp(z, -panHalf, panHalf),
      };
    },
    setZoningOverlay: (enabled: boolean) => {
      zoningOverlayEnabled = enabled;
      applyPreviewModeVisibility();
    },
    setInteractionMode: (mode: WorldInteractionMode) => {
      interactionMode = mode;
      roadDraftStart = null;
      if (mode.type !== "build_airport") airportHoverCell = null;
      if (mode.type !== "move_building") moveHoverCell = null;
      if (mode.type !== "toggle_bus_stop") busStopHoverSegId = null;
      applyPreviewModeVisibility();
      updateRoadPreviewVisuals();
    },
    cancelRoadDraft: () => {
      roadDraftStart = null;
      airportHoverCell = null;
      moveHoverCell = null;
      busStopHoverSegId = null;
      updateRoadPreviewVisuals();
    },
    setMoveInput: (dx: number, dz: number, boost: boolean) => {
      extMove = { dx, dz, boost };
    },
    adjustZoom: (delta: number) => {
      const { maxZoom } = getActiveCameraBounds();
      zoomDistance = Math.max(28, Math.min(maxZoom, zoomDistance + delta));
    },
    setPreviewTier: (opt: PreviewTierOption) => {
      setPreviewTierInternal(opt);
    },
    resetCamera: () => {
      inspector.position.set(0, 0, 10);
      zoomDistance = 104;
      cameraFocusTarget = null;
      const { panHalf, maxZoom } = getCameraBoundsForTier(currentRegionState.tier);
      inspector.position.x = THREE.MathUtils.clamp(inspector.position.x, -panHalf, panHalf);
      inspector.position.z = THREE.MathUtils.clamp(inspector.position.z, -panHalf, panHalf);
      zoomDistance = Math.min(maxZoom, Math.max(28, zoomDistance));
      camera.position.set(
        inspector.position.x + zoomDistance * 0.72,
        zoomDistance * 0.65,
        inspector.position.z + zoomDistance * 0.84
      );
      camera.lookAt(inspector.position.x, 1.8, inspector.position.z - 6);
    },
    dispose: () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", resetPointerState);
      window.removeEventListener("blur", resetPointerState);
      renderer.domElement.removeEventListener("wheel", onWheel);

      disposePrototypeInstance();
      disposeObjectGeometries(townGroup);
      disposeObjectGeometries(zoningOverlayGroup);
      trafficMeshes.forEach((entry) => {
        scene.remove(entry.mesh);
        disposeObjectGeometries(entry.mesh);
      });
      trafficMeshes.clear();
      signalPhaseMats.forEach((pair) => {
        pair.ns.dispose();
        pair.ew.dispose();
      });
      busStopBannerMat.dispose();
      pedestrianActors.forEach((p) => disposeObjectGeometries(p.mesh));
      groundGeo.dispose();
      floodGeo.dispose();
      floodMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      selRingGeo.dispose();
      selRingMat.dispose();
      hoverRingGeo.dispose();
      hoverRingMat.dispose();
      zoneWireGeo.dispose();
      unlockedWireMat.dispose();
      lockedWireMat.dispose();
      warnDisconnectedWireMat.dispose();
      warnNoRoadWireMat.dispose();
      previewValidMat.dispose();
      previewInvalidMat.dispose();
      previewRemoveMat.dispose();
      roadCursorGeo.dispose();
      roadCursorMat.dispose();
      roadAnchorGeo.dispose();
      roadAnchorMat.dispose();
      ridgeGeos.forEach((g) => g.dispose());
      envTarget.dispose();

      townHitMeshes.length = 0;
      blockHitMeshes.length = 0;
      vegChunks = [];
      treeBatchGroups = [];
      scene.remove(prototypeGroup);

      delete (window as unknown as Record<string, unknown>).__newleafWorldStats;
      aviationSystem.dispose();
      renderer.dispose();
      mats.dispose();
      airMats.dispose();
      releaseSharedAssetPools();
    },
  };
}
