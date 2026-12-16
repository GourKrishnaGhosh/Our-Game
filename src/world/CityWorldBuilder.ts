import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { CityRegionState, CityTier, FacilityType, RegionId, WeatherType } from "../types/city";
import type { GraphicsWorldContractSnapshot } from "../types/graphics";
import {
  BLOCK_SIZE,
  buildFacilityBuilding,
  buildFlowerBed,
  buildGardenHedge,
  buildMonumentObelisk,
  buildParkBench,
  buildPedestrian,
  buildPlacementGhost,
  buildShrubCluster,
  buildStoneFountain,
  buildStreetLamp,
  buildStylizedTree,
  buildVehicle,
  seededRand,
} from "./AssetFactory";
import { createStylizedMaterialSet, type StylizedMaterialSet } from "./MaterialLibrary";
import { buildSpatialPrototype, type SpatialPrototypeResult } from "./SpatialPrototype";
import type { PreviewTierOption } from "./PrototypePreviewControl";
import { buildGraphicsWorldSnapshot } from "./graphicsContract";
import { WEATHER_CATALOG } from "../state/cityStore";
import { gridCellCenter } from "./StreetNetwork";
import { buildParcelGrassMesh } from "./GrassSystem";
import {
  batchTreeInstances,
  releaseTreeAssetPool,
  retainTreeAssetPool,
  updateTreeBatchLod,
  type TreeBatchCollection,
} from "./TreeAssets";
import {
  buildTransitStops,
  createTrafficSimulationState,
  stepTrafficSystem,
  type TransitStop,
  type TrafficVehicleState,
} from "./trafficSystem";
import {
  buildPedestrianGraph,
  createPedestrianAgents,
  stepPedestrianSystem,
  type PedestrianAgentState,
} from "./pedestrianSystem";

export interface CityWorldCallbacks {
  onSelectBlock?: (row: number, col: number) => void;
}

export interface PlacementPreviewSpec {
  row: number;
  col: number;
  facility: Exclude<FacilityType, "none">;
  valid: boolean;
}

export interface CityWorldController {
  updateRegion: (region: CityRegionState) => void;
  getGraphicsSnapshot: () => GraphicsWorldContractSnapshot;
  setSelectedBlock: (row: number | null, col: number | null) => void;
  focusBlock: (row: number, col: number) => void;
  setZoningOverlay: (enabled: boolean) => void;
  setPlacementPreview: (spec: PlacementPreviewSpec | null) => void;
  setMoveInput: (dx: number, dz: number, boost: boolean) => void;
  adjustZoom: (delta: number) => void;
  setPreviewTier?: (tier: PreviewTierOption) => void;
  setSimSpeed?: (speed: 0 | 1 | 2) => void;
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
    if (child.userData.isSharedGlb) return;
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if (child.userData.isSharedGeometry) return;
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
  const isSoftwareGl = detectSoftwareWebGL();
  const mats: StylizedMaterialSet = createStylizedMaterialSet();
  retainTreeAssetPool();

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
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight("#FFF5E4", "#7C8A5C", initAtmo.hemiIntensity);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(initAtmo.sunHex, initAtmo.sunIntensity);
  sunLight.position.set(125, 185, 105);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 600;
  const bound = 230;
  sunLight.shadow.camera.left = -bound;
  sunLight.shadow.camera.right = bound;
  sunLight.shadow.camera.top = bound;
  sunLight.shadow.camera.bottom = -bound;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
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

  // Surrounding rolling countryside hills framing the horizon
  const ridgeGeos: THREE.BufferGeometry[] = [];
  const ridgePositions: Array<[number, number, number, number]> = [
    [-250, -310, 175, 19],
    [-40, -330, 195, 22],
    [175, -300, 170, 18],
    [-310, -85, 150, 15],
    [300, -95, 155, 15],
    [-260, 260, 145, 13],
    [250, 265, 150, 14],
  ];
  ridgePositions.forEach(([rx, rz, rr, rh]) => {
    const rGeo = new THREE.CylinderGeometry(rr * 0.45, rr, rh, 24, 1, false);
    ridgeGeos.push(rGeo);
    const ridge = new THREE.Mesh(rGeo, mats.outskirtsSoil);
    ridge.scale.set(1.35, 1, 0.52);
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

  const townGroup = new THREE.Group();
  scene.add(townGroup);

  const zoningOverlayGroup = new THREE.Group();
  zoningOverlayGroup.visible = false;
  scene.add(zoningOverlayGroup);

  const placementPreviewGroup = new THREE.Group();
  placementPreviewGroup.visible = false;
  scene.add(placementPreviewGroup);

  const blockHitMeshes: THREE.Object3D[] = [];
  const townHitMeshes: THREE.Object3D[] = [];
  const prototypeHitMeshes: THREE.Object3D[] = [];

  const prototypeGroup = new THREE.Group();
  prototypeGroup.visible = false;
  scene.add(prototypeGroup);

  let currentRegionState: CityRegionState = initialRegion;
  let graphicsSnapshot: GraphicsWorldContractSnapshot = buildGraphicsWorldSnapshot(initialRegion);
  let contractVehicleMap = new Map<string, GraphicsWorldContractSnapshot["vehicles"][number]>(
    graphicsSnapshot.vehicles.map((v) => [v.instanceId, v])
  );
  let previewTierOverride: CityTier | null = null;
  let activePrototype: SpatialPrototypeResult | null = null;
  let selectedCell: { row: number; col: number } | null = { row: 4, col: 6 };
  let hoveredCell: { row: number; col: number } | null = null;
  let zoningOverlayEnabled = false;
  let placementPreviewKey: string | null = null;

  const updateSelectionRingPos = () => {
    if (!selectedCell) {
      selectionRing.visible = false;
      return;
    }
    const { x, z } = gridCellCenter(selectedCell.row, selectedCell.col, BLOCK_SIZE);
    selectionRing.position.set(x, 0.52, z);
    selectionRing.visible = previewTierOverride === null;
  };
  updateSelectionRingPos();

  interface TrafficMeshEntry {
    instanceId: string;
    mesh: THREE.Group;
    kind: TrafficVehicleState["kind"];
  }

  interface PedestrianMeshEntry {
    id: string;
    mesh: THREE.Group;
  }

  interface PopAnimation {
    target: THREE.Group;
    elapsed: number;
    duration: number;
  }

  let currentSimSpeed: 0 | 1 | 2 = 1;
  let trafficStates: TrafficVehicleState[] = [];
  let transitStops: TransitStop[] = [];
  const trafficMeshMap = new Map<string, TrafficMeshEntry>();
  const pedestrianMeshes: PedestrianMeshEntry[] = [];
  let pedGraph = buildPedestrianGraph(initialRegion);
  let pedestrianAgents: PedestrianAgentState[] = [];
  const knownBlockSignatures = new Map<string, string>();
  const popAnimations: PopAnimation[] = [];
  let hasBuiltOnce = false;
  let lastWorldStructureSig = "";
  let lastVehicleSetSig = "";

  const computeWorldStructureSig = (
    reg: CityRegionState,
    snap: GraphicsWorldContractSnapshot
  ): string => {
    const base = `${reg.id}|${reg.tier}|${reg.upgrades.transit}|${reg.environment.greenery < 40 ? 1 : 0}`;
    const blocks = reg.grid
      .map((b, idx) => {
        const op = snap.buildings[idx]?.operationalStatus ?? "";
        return `${b.unlocked ? 1 : 0}${b.facility}${b.facilityLevel ?? 1}${b.damaged ? 1 : 0}${b.monumentId ?? ""}${b.hasSolarRoof ? 1 : 0}${op}`;
      })
      .join(",");
    return `${base}::${blocks}`;
  };

  const computeVehicleSetSig = (snap: GraphicsWorldContractSnapshot): string =>
    snap.vehicles
      .map((v) => `${v.instanceId}:${v.vehicleType}:${v.route.roadExtent}:${v.operationalState}`)
      .join("|");

  const computeTransitStopSig = (snap: GraphicsWorldContractSnapshot): string =>
    snap.buildings
      .filter(
        (b) =>
          b.constructionStatus === "built" && b.facilityType === "transit_hub"
      )
      .map((b) => `${b.instanceId}:${b.position.x}:${b.position.z}`)
      .join("|");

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
    placementPreviewGroup.visible =
      !inPreviewMode && placementPreviewGroup.children.length > 0;
    prototypeGroup.visible = inPreviewMode;
    selectionRing.visible = !inPreviewMode && selectedCell !== null;
    hoverRing.visible = !inPreviewMode && hoveredCell !== null;
    for (const entry of trafficMeshMap.values()) {
      entry.mesh.visible = !inPreviewMode && contractVehicleMap.has(entry.instanceId);
    }
    const targetActivePeds = Math.min(
      pedestrianMeshes.length,
      graphicsSnapshot.citizens.length
    );
    pedestrianMeshes.forEach((p, idx) => {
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

  const addRoadSegment = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    roadWidth: number,
    sidewalkWidth: number,
    kind: "boulevard" | "collector" | "lane",
    withBusLane: boolean,
    withTramTrack: boolean
  ) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;

    const seg = new THREE.Group();
    seg.position.set((x1 + x2) * 0.5, 0, (z1 + z2) * 0.5);
    seg.rotation.y = Math.atan2(dx, dz);

    const walk = new THREE.Mesh(
      new THREE.BoxGeometry(roadWidth + sidewalkWidth * 2, 0.07, len),
      mats.sidewalkConcrete
    );
    walk.position.y = 0.035;
    walk.receiveShadow = true;
    seg.add(walk);

    const road = new THREE.Mesh(
      new THREE.BoxGeometry(roadWidth, 0.09, len),
      mats.asphaltRoad
    );
    road.position.y = 0.048;
    road.receiveShadow = true;
    seg.add(road);

    if (withBusLane && kind === "boulevard") {
      const busStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.095, len),
        mats.busLaneTeal
      );
      busStrip.position.set(roadWidth * 0.34, 0.05, 0);
      seg.add(busStrip);
    }

    if (withTramTrack && kind === "boulevard") {
      [-0.45, 0.45].forEach((rx) => {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.1, len),
          mats.metalSteel
        );
        rail.position.set(rx, 0.052, 0);
        seg.add(rail);
      });
    }

    if (kind !== "lane" && len > 10) {
      const count = Math.floor((len - 4) / 14);
      for (let i = 0; i < count; i++) {
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(kind === "boulevard" ? 0.2 : 0.14, 0.098, 3.0),
          kind === "boulevard" ? mats.monumentBrass : mats.crosswalkStripe
        );
        dash.position.set(0, 0.05, -len * 0.5 + 7 + i * 14);
        seg.add(dash);
      }
    }

    townGroup.add(seg);
  };

  const addIntersectionPad = (x: number, z: number, roadW: number, walkW: number, addCrosswalk: boolean) => {
    const walkPad = new THREE.Mesh(
      new THREE.BoxGeometry(roadW + walkW * 2, 0.074, roadW + walkW * 2),
      mats.sidewalkConcrete
    );
    walkPad.position.set(x, 0.037, z);
    walkPad.receiveShadow = true;
    townGroup.add(walkPad);

    const roadPad = new THREE.Mesh(
      new THREE.BoxGeometry(roadW, 0.094, roadW),
      mats.asphaltRoad
    );
    roadPad.position.set(x, 0.049, z);
    roadPad.receiveShadow = true;
    townGroup.add(roadPad);

    if (addCrosswalk) {
      for (let s = -2; s <= 2; s++) {
        const barN = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.098, 1.3), mats.crosswalkStripe);
        barN.position.set(x + s * 0.9, 0.05, z - roadW * 0.5 - 0.8);
        townGroup.add(barN);
        const barS = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.098, 1.3), mats.crosswalkStripe);
        barS.position.set(x + s * 0.9, 0.05, z + roadW * 0.5 + 0.8);
        townGroup.add(barS);
      }
    }
  };

  let treeBatches: TreeBatchCollection = {
    groups: [],
    lastCameraX: Number.NaN,
    lastCameraZ: Number.NaN,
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

    const seed =
      region.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      region.tier * 37;
    const rand = seededRand(seed);

    // 1. Central Civic Square covering the 4 core plaza cells (rows 5..6, cols 5..6)
    const sqSize = BLOCK_SIZE * 2 - 6.8;
    const sqWalk = new THREE.Mesh(
      new THREE.BoxGeometry(sqSize + 3.4, 0.075, sqSize + 3.4),
      mats.sidewalkConcrete
    );
    sqWalk.position.set(0, 0.038, 0);
    sqWalk.receiveShadow = true;
    townGroup.add(sqWalk);

    const sqGrass = new THREE.Mesh(
      new THREE.BoxGeometry(sqSize, 0.1, sqSize),
      region.environment.greenery < 40 ? mats.foliageGold : mats.foliageOlive
    );
    sqGrass.position.set(0, 0.05, 0);
    sqGrass.receiveShadow = true;
    townGroup.add(sqGrass);

    const crossA = new THREE.Mesh(new THREE.BoxGeometry(sqSize - 2, 0.115, 3.0), mats.plazaStone);
    crossA.position.set(0, 0.058, 0);
    crossA.receiveShadow = true;
    townGroup.add(crossA);

    const crossB = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.115, sqSize - 2), mats.plazaStone);
    crossB.position.set(0, 0.058, 0);
    crossB.receiveShadow = true;
    townGroup.add(crossB);

    const centralHubStone = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.8, 0.125, 24), mats.plazaStone);
    centralHubStone.position.set(0, 0.062, 0);
    centralHubStone.receiveShadow = true;
    townGroup.add(centralHubStone);

    const fountain = buildStoneFountain(mats, region.tier);
    fountain.position.set(0, 0.12, 0);
    townGroup.add(fountain);

    // Plaza trees, benches & lamps
    const sqTreeOffsets: Array<[number, number, number]> = [
      [-15, -15, 1.3],
      [15, -15, 1.2],
      [-15, 15, 1.25],
      [15, 15, 1.32],
    ];
    sqTreeOffsets.forEach(([tx, tz, sc], idx) => {
      const tree = buildStylizedTree(
        mats,
        region.environment.greenery < 40 ? "gold" : idx % 2 === 0 ? "starter" : "metro",
        sc,
        seed + 11 + idx * 7
      );
      tree.position.set(tx, 0.1, tz);
      townGroup.add(tree);

      const bench = buildParkBench(mats);
      bench.position.set(tx * 0.55, 0.11, tz * 0.55);
      bench.rotation.y = Math.atan2(-tx, -tz);
      townGroup.add(bench);

      const flowerBed = buildFlowerBed(mats, seed + 51 + idx * 9);
      flowerBed.position.set(tx * 0.72, 0.1, tz * 0.92);
      townGroup.add(flowerBed);

      const hedge = buildGardenHedge(mats, 3.6);
      hedge.position.set(tx * 0.95, 0.1, tz * 0.62);
      hedge.rotation.y = Math.PI / 2;
      townGroup.add(hedge);
    });

    // 2. Hierarchical Connected Road Network aligned cleanly along parcel boundaries
    const halfSpanIdx = region.tier === 1 ? 3 : region.tier === 2 ? 4 : region.tier === 3 ? 5 : 6;
    const minLine = 6 - halfSpanIdx;
    const maxLine = 6 + halfSpanIdx;
    const minCoord = (minLine - 6) * BLOCK_SIZE;
    const maxCoord = (maxLine - 6) * BLOCK_SIZE;
    const hasBusLanes = region.upgrades.transit >= 1;
    const hasTramTracks = region.upgrades.transit >= 3;

    const getRoadStyle = (coord: number): { kind: "boulevard" | "collector" | "lane"; w: number; sw: number } => {
      const absC = Math.abs(coord);
      if (absC === BLOCK_SIZE) return { kind: "boulevard", w: 6.2, sw: 1.6 };
      if (absC === BLOCK_SIZE * 2 || absC === BLOCK_SIZE * 3) return { kind: "collector", w: 4.6, sw: 1.3 };
      return { kind: "lane", w: 3.6, sw: 1.1 };
    };

    for (let idx = minLine; idx <= maxLine; idx++) {
      const coord = (idx - 6) * BLOCK_SIZE;
      const style = getRoadStyle(coord);

      if (coord === 0) {
        // Split around central square [-28, +28] so park plaza stays pedestrian-only
        if (minCoord < -BLOCK_SIZE) {
          addRoadSegment(minCoord, 0, -BLOCK_SIZE, 0, style.w, style.sw, style.kind, false, false);
          addRoadSegment(0, minCoord, 0, -BLOCK_SIZE, style.w, style.sw, style.kind, false, false);
        }
        if (maxCoord > BLOCK_SIZE) {
          addRoadSegment(BLOCK_SIZE, 0, maxCoord, 0, style.w, style.sw, style.kind, false, false);
          addRoadSegment(0, BLOCK_SIZE, 0, maxCoord, style.w, style.sw, style.kind, false, false);
        }
      } else {
        addRoadSegment(minCoord, coord, maxCoord, coord, style.w, style.sw, style.kind, hasBusLanes, hasTramTracks);
        addRoadSegment(coord, minCoord, coord, maxCoord, style.w, style.sw, style.kind, hasBusLanes, hasTramTracks);
      }
    }

    // 4 Regional approach highways linking the civic boulevards out to the countryside horizon
    const approachReach = maxCoord + 150;
    addRoadSegment(-approachReach, BLOCK_SIZE, minCoord, BLOCK_SIZE, 5.8, 1.2, "boulevard", false, false);
    addRoadSegment(maxCoord, BLOCK_SIZE, approachReach, BLOCK_SIZE, 5.8, 1.2, "boulevard", false, false);
    addRoadSegment(BLOCK_SIZE, -approachReach, BLOCK_SIZE, minCoord, 5.8, 1.2, "boulevard", false, false);
    addRoadSegment(BLOCK_SIZE, maxCoord, BLOCK_SIZE, approachReach, 5.8, 1.2, "boulevard", false, false);

    // Paved intersection pads & boulevard lamps/trees
    for (let rIdx = minLine; rIdx <= maxLine; rIdx++) {
      const rz = (rIdx - 6) * BLOCK_SIZE;
      for (let cIdx = minLine; cIdx <= maxLine; cIdx++) {
        const cx = (cIdx - 6) * BLOCK_SIZE;
        if (cx === 0 && rz === 0) continue; // Interior of central plaza
        const sR = getRoadStyle(rz);
        const sC = getRoadStyle(cx);
        const w = Math.max(sR.w, sC.w);
        const sw = Math.max(sR.sw, sC.sw);
        const nearPlaza = Math.abs(cx) === BLOCK_SIZE && Math.abs(rz) === BLOCK_SIZE;
        addIntersectionPad(cx, rz, w, sw, nearPlaza);

        if (nearPlaza || (Math.abs(cx) <= BLOCK_SIZE * 2 && Math.abs(rz) <= BLOCK_SIZE * 2 && (rIdx + cIdx) % 2 === 0)) {
          const lamp = buildStreetLamp(mats);
          lamp.position.set(cx + w * 0.5 + 0.9, 0.07, rz + w * 0.5 + 0.9);
          townGroup.add(lamp);
        }
      }
    }

    // 3. Project ALL 144 parcels + conditional Zoning Overlay
    const padSize = BLOCK_SIZE - 6.6;
    const parcelGrassGeo = new THREE.BoxGeometry(padSize, 0.04, padSize);
    const parcelGrassMesh = buildParcelGrassMesh(region.grid, seed, 28);
    if (parcelGrassMesh) townGroup.add(parcelGrassMesh);
    const hitPadGeo = new THREE.BoxGeometry(BLOCK_SIZE - 4.0, 0.05, BLOCK_SIZE - 4.0);
    const zoneOverlayGeo = new THREE.BoxGeometry(padSize + 0.6, 0.1, padSize + 0.6);
    const zoneWireGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(padSize + 0.7, 0.22, padSize + 0.7));
    const unlockedWireMat = new THREE.LineBasicMaterial({ color: "#86EFAC" });
    const lockedWireMat = new THREE.LineBasicMaterial({ color: "#94A3B8", transparent: true, opacity: 0.45 });

    for (const block of region.grid) {
      const { x, z } = gridCellCenter(block.row, block.col, BLOCK_SIZE);
      const isCenterPlaza = block.quarter === "civic_square";

      // Invisible/ground raycast hit pad so every single parcel (even outskirts) is selectable
      const hitTile = new THREE.Mesh(
        hitPadGeo,
        block.unlocked
          ? block.kind === "park"
            ? mats.foliageLush
            : mats.foliageOlive
          : mats.groundGrass
      );
      hitTile.position.set(x, block.unlocked ? 0.015 : -0.01, z);
      hitTile.receiveShadow = true;
      hitTile.userData = { row: block.row, col: block.col };
      townGroup.add(hitTile);
      townHitMeshes.push(hitTile);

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
        const zonePad = new THREE.Mesh(zoneOverlayGeo, zMat);
        zonePad.position.set(x, 0.12, z);
        zoningOverlayGroup.add(zonePad);

        const wire = new THREE.LineSegments(
          zoneWireGeo,
          block.unlocked ? unlockedWireMat : lockedWireMat
        );
        wire.position.set(x, 0.16, z);
        zoningOverlayGroup.add(wire);
      }

      if (isCenterPlaza) {
        if (block.monumentId) {
          const mon = buildMonumentObelisk(mats);
          mon.position.set(x, 0.12, z);
          townGroup.add(mon);
        }
        continue;
      }

      if (!block.unlocked) {
        // Organic countryside groves outside the city limits (no spreadsheet grid lines)
        if ((block.row * 7 + block.col * 11) % 4 === 0) {
          const wildTree = buildStylizedTree(
            mats,
            region.id === "arid_oasis" ? "gold" : "starter",
            0.95 + rand() * 0.35,
            seed + block.row * 13 + block.col
          );
          wildTree.position.set(x + (rand() - 0.5) * 9, 0, z + (rand() - 0.5) * 9);
          townGroup.add(wildTree);
        }
        continue;
      }

      // Unlocked urban parcel (position, rotation, level & assetId synced with Graphics Contract)
      const buildingContract = graphicsSnapshot.buildings[block.row * 12 + block.col];
      const sigKey = `${block.row}:${block.col}`;
      const nextSig = `${block.facility}:${block.facilityLevel ?? 1}`;
      const prevSig = knownBlockSignatures.get(sigKey);
      knownBlockSignatures.set(sigKey, nextSig);

      if (block.facility && block.facility !== "none") {
        const bGroup = buildFacilityBuilding(
          block.facility,
          mats,
          seed + block.row * 41 + block.col * 17,
          block.blockTier,
          block.hasSolarRoof,
          block.facilityLevel ?? 1
        );
        bGroup.position.set(x, buildingContract?.position.y ?? 0.05, z);
        bGroup.rotation.y = buildingContract?.rotationY ?? ((block.row + block.col) % 4) * (Math.PI / 2);
        bGroup.userData = {
          instanceId: buildingContract?.instanceId,
          assetId: buildingContract?.assetId,
          operationalStatus: buildingContract?.operationalStatus,
        };

        // Visible 3D operational & damage markers
        const opStatus = buildingContract?.operationalStatus;
        if (opStatus === "damaged") {
          for (const side of [-1, 1]) {
            const beam = new THREE.Mesh(
              new THREE.BoxGeometry(0.28, 3.6, 0.28),
              mats.woodTimber
            );
            beam.position.set(side * 4.2, 1.8, side * 4.2);
            beam.rotation.z = side * 0.22;
            bGroup.add(beam);
          }
          const hazardBeacon = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.68, 0),
            mats.clinicCrimson
          );
          hazardBeacon.position.set(0, 6.4 + (block.facilityLevel ?? 1) * 1.1, 0);
          bGroup.add(hazardBeacon);
        } else if (opStatus === "brownout") {
          const outageMarker = new THREE.Mesh(
            new THREE.BoxGeometry(0.95, 0.95, 0.95),
            mats.monumentBrass
          );
          outageMarker.position.set(2.4, 5.8 + (block.facilityLevel ?? 1) * 1.0, 2.4);
          outageMarker.rotation.y = Math.PI / 4;
          bGroup.add(outageMarker);
        } else if (opStatus === "water_shortage") {
          const waterMarker = new THREE.Mesh(
            new THREE.ConeGeometry(0.65, 1.35, 8),
            mats.waterFountain
          );
          waterMarker.position.set(-2.2, 5.9 + (block.facilityLevel ?? 1) * 1.0, 2.2);
          waterMarker.rotation.x = Math.PI;
          bGroup.add(waterMarker);
        } else if (opStatus === "understaffed") {
          const staffMarker = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, 0.85, 8),
            mats.monumentBrass
          );
          staffMarker.position.set(0, 5.5 + (block.facilityLevel ?? 1) * 0.9, -2.5);
          bGroup.add(staffMarker);
        }

        bGroup.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.userData.noHitTest) {
            child.userData = { row: block.row, col: block.col };
            townHitMeshes.push(child);
          }
        });
        townGroup.add(bGroup);

        if (hasBuiltOnce && prevSig !== nextSig) {
          bGroup.scale.setScalar(0.28);
          popAnimations.push({ target: bGroup, elapsed: 0, duration: 0.36 });
        }

        // Boulevard edge street trees along inner parcels
        if (Math.abs(x) <= BLOCK_SIZE * 2 && (block.row + block.col) % 2 === 0) {
          const lamp = buildStreetLamp(mats);
          lamp.position.set(x + padSize * 0.48, 0.06, z + padSize * 0.48);
          townGroup.add(lamp);
        }
      } else {
        // Vacant buildable urban parcel: natural grass lot with low shrubs/sapling (no neon grid box!)
        const vacantLawn = new THREE.Mesh(
          parcelGrassGeo,
          block.kind === "park" ? mats.foliageLush : mats.foliageOlive
        );
        vacantLawn.position.set(x, 0.025, z);
        vacantLawn.receiveShadow = true;
        vacantLawn.userData = { row: block.row, col: block.col };
        townGroup.add(vacantLawn);
        townHitMeshes.push(vacantLawn);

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

    treeBatches = batchTreeInstances(
      townGroup,
      new Set(popAnimations.map((animation) => animation.target))
    );
    if (previewTierOverride !== null) {
      rebuildPrototype(region);
    }
    hasBuiltOnce = true;
    applyPreviewModeVisibility();
  };

  const applyEnvironmentAtmosphere = (region: CityRegionState) => {
    const atmo = getAtmosphereForRegion(
      region.id,
      region.tier,
      region.environment.weather,
      region.environment.pollution
    );
    scene.background = new THREE.Color(atmo.skyHex);
    scene.fog = new THREE.FogExp2(atmo.skyHex, atmo.fogDensity);
    sunLight.color.set(atmo.sunHex);
    sunLight.intensity = atmo.sunIntensity;
    hemiLight.intensity = atmo.hemiIntensity;

    // Distinct regional landscape biome tint for outskirts & horizon hills
    if (region.id === "coastal_harbor") {
      mats.groundGrass.color.set("#DCEEE8");
      mats.outskirtsSoil.color.set("#84A8A1");
    } else if (region.id === "alpine_hub") {
      mats.groundGrass.color.set("#D3E6DD");
      mats.outskirtsSoil.color.set("#7E978B");
    } else if (region.id === "arid_oasis") {
      mats.groundGrass.color.set("#E9D2A2");
      mats.outskirtsSoil.color.set("#D1AE74");
    } else {
      mats.groundGrass.color.set("#FFFFFF");
      mats.outskirtsSoil.color.set("#9BAA72");
    }

    // Foliage health tinting responds visibly to environmental score & greenery
    if (graphicsSnapshot.foliageHealth === "thriving") {
      mats.canopyLush.color.set("#FFFFFF");
      mats.canopyOlive.color.set("#FFFFFF");
      mats.canopyGold.color.set("#FFFFFF");
      mats.foliageLush.color.set("#679C48");
    } else if (graphicsSnapshot.foliageHealth === "wilted") {
      mats.canopyLush.color.set("#B6A16B");
      mats.canopyOlive.color.set("#AE9761");
      mats.canopyGold.color.set("#B89854");
      mats.foliageLush.color.set("#9E8E52");
    } else {
      mats.canopyLush.color.set("#DEE4BC");
      mats.canopyOlive.color.set("#DCE0B4");
      mats.canopyGold.color.set("#EBDFB2");
      mats.foliageLush.color.set("#7C9D4E");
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

  const syncTrafficActors = () => {
    contractVehicleMap = new Map(
      graphicsSnapshot.vehicles.map((v) => [v.instanceId, v])
    );
    transitStops = buildTransitStops(
      graphicsSnapshot.buildings,
      graphicsSnapshot.vehicles
    );
    trafficStates = createTrafficSimulationState(graphicsSnapshot.vehicles, trafficStates);
    const desiredIds = new Set(trafficStates.map((st) => st.instanceId));

    for (const [id, entry] of trafficMeshMap.entries()) {
      const targetState = trafficStates.find((st) => st.instanceId === id);
      if (!desiredIds.has(id) || !targetState || entry.kind !== targetState.kind) {
        scene.remove(entry.mesh);
        disposeObjectGeometries(entry.mesh);
        trafficMeshMap.delete(id);
      }
    }

    for (const st of trafficStates) {
      if (!trafficMeshMap.has(st.instanceId)) {
        const mesh = buildVehicle(mats, st.kind);
        mesh.position.set(st.x, 0.1, st.z);
        mesh.rotation.y = st.yaw;
        scene.add(mesh);
        trafficMeshMap.set(st.instanceId, {
          instanceId: st.instanceId,
          mesh,
          kind: st.kind,
        });
      }
    }
  };

  const spawnActors = () => {
    syncTrafficActors();

    const pedInit = createPedestrianAgents(initialRegion, 22);
    pedGraph = pedInit.graph;
    pedestrianAgents = pedInit.agents;

    pedestrianAgents.forEach((agent, i) => {
      const ped = buildPedestrian(mats, 500 + i * 31);
      ped.position.set(agent.x, 0.12, agent.z);
      ped.rotation.y = agent.yaw;
      scene.add(ped);
      pedestrianMeshes.push({
        id: agent.id,
        mesh: ped,
      });
    });
  };
  spawnActors();

  applyEnvironmentAtmosphere(initialRegion);
  rebuildTown(initialRegion);
  lastWorldStructureSig = computeWorldStructureSig(initialRegion, graphicsSnapshot);
  lastVehicleSetSig = computeVehicleSetSig(graphicsSnapshot);
  let lastTransitStopSig = computeTransitStopSig(graphicsSnapshot);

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
  const halfLimit = worldSpan / 2 - 14;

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

  const onPointerDown = (e: PointerEvent) => {
    if (e.target !== renderer.domElement) return;
    startedOnCanvas = true;
    pointerDownPos = { x: e.clientX, y: e.clientY };
    lastDragPos = { x: e.clientX, y: e.clientY };
    isDraggingMap = false;
  };

  const onPointerMove = (e: PointerEvent) => {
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
          -halfLimit,
          halfLimit
        );
        inspector.position.z = THREE.MathUtils.clamp(
          inspector.position.z + (dx - dy) * panScale * 0.72,
          -halfLimit,
          halfLimit
        );
        lastDragPos = { x: e.clientX, y: e.clientY };
        renderer.domElement.style.cursor = "grabbing";
        return;
      }
    }

    if (e.target !== renderer.domElement) {
      if (hoveredCell !== null || hoverRing.visible) {
        hoveredCell = null;
        hoverRing.visible = false;
        renderer.domElement.style.cursor = "default";
      }
      return;
    }

    const now = performance.now();
    if (now - lastHoverCheck < 45) return;
    lastHoverCheck = now;

    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(blockHitMeshes, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === "number" && typeof data.col === "number") {
        hoveredCell = { row: data.row, col: data.col };
        const { x, z } = gridCellCenter(data.row, data.col, BLOCK_SIZE);
        hoverRing.position.set(x, 0.35, z);
        hoverRing.visible = previewTierOverride === null;
        renderer.domElement.style.cursor = "pointer";
        return;
      }
    }
    hoveredCell = null;
    hoverRing.visible = false;
    renderer.domElement.style.cursor = "default";
  };

  const onPointerUp = (e: PointerEvent) => {
    const wasDrag = isDraggingMap;
    const wasCanvasOrigin = startedOnCanvas;
    resetPointerState();

    if (wasDrag || !wasCanvasOrigin || e.target !== renderer.domElement || !callbacks.onSelectBlock) {
      return;
    }
    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(blockHitMeshes, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === "number" && typeof data.col === "number") {
        selectedCell = { row: data.row, col: data.col };
        updateSelectionRingPos();
        callbacks.onSelectBlock(data.row, data.col);
      }
    }
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", resetPointerState);
  window.addEventListener("blur", resetPointerState);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    zoomDistance = Math.max(42, Math.min(230, zoomDistance + e.deltaY * 0.05));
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
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let lastNow = performance.now();

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext | null;
    if (!gl || typeof gl.fenceSync !== "function") {
      timeoutId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        timeoutId = window.setTimeout(cb, 80);
      }
    };
    timeoutId = window.setTimeout(poll, 5);
  };

  const animate = (now: number) => {
    if (disposed) return;
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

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
        -halfLimit,
        halfLimit
      );
      inspector.position.z = THREE.MathUtils.clamp(
        inspector.position.z + nz * speed * dt,
        -halfLimit,
        halfLimit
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

    for (let i = popAnimations.length - 1; i >= 0; i--) {
      const anim = popAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      anim.target.scale.setScalar(0.28 + 0.72 * eased);
      if (t >= 1) {
        anim.target.scale.setScalar(1);
        popAnimations.splice(i, 1);
      }
    }

    const weatherCatalogEntry = WEATHER_CATALOG[w];
    const weatherSlowdown = weatherCatalogEntry?.trafficSpeedMult ?? 1.0;
    const targetActivePeds = Math.min(
      pedestrianMeshes.length,
      graphicsSnapshot.citizens.length
    );

    const activePedObstacles = pedestrianAgents
      .slice(0, targetActivePeds)
      .map((p) => ({ x: p.x, z: p.z, crossingRoad: p.crossingRoad }));

    stepTrafficSystem(trafficStates, {
      dt,
      weatherSpeedMult: weatherSlowdown,
      transitReliability: currentRegionState.transit?.reliability ?? 50,
      simSpeedMultiplier: currentSimSpeed,
      pedestrians: activePedObstacles,
      transitStops,
    });

    for (const st of trafficStates) {
      const entry = trafficMeshMap.get(st.instanceId);
      if (!entry) continue;
      const contractVehicle = contractVehicleMap.get(st.instanceId);
      entry.mesh.visible = previewTierOverride === null && Boolean(contractVehicle);
      if (!entry.mesh.visible) continue;

      entry.mesh.position.set(st.x, 0.1, st.z);
      entry.mesh.rotation.y = st.yaw;

      const motionSpeed = st.currentSpeed * currentSimSpeed;
      const wheels = entry.mesh.userData.wheels as
        | Array<{ obj: THREE.Object3D; radius: number }>
        | undefined;
      if (wheels && motionSpeed > 0.1) {
        for (const wItem of wheels) {
          wItem.obj.rotation.x += (motionSpeed * dt) / Math.max(0.15, wItem.radius);
        }
      }
      const chassis = entry.mesh.userData.chassis as THREE.Object3D | undefined;
      if (chassis) {
        chassis.position.y =
          motionSpeed > 0.8
            ? Math.sin(now * 0.013 + st.phaseOffset) * 0.016
            : 0;
      }
    }

    const pedWeatherMult = weatherCatalogEntry?.pedestrianSpeedMult ?? 1.0;
    const activeVehicleHazards = trafficStates.map((v) => ({ x: v.x, z: v.z }));
    stepPedestrianSystem(
      pedestrianAgents,
      pedGraph,
      dt,
      pedWeatherMult,
      currentSimSpeed,
      activeVehicleHazards
    );

    pedestrianMeshes.forEach((entry, idx) => {
      const agent = pedestrianAgents[idx];
      if (!agent || !entry.mesh.visible) return;
      entry.mesh.position.set(agent.x, 0.12, agent.z);
      entry.mesh.rotation.y = agent.yaw;

      const cycle = entry.mesh.userData.walkCycle as
        | {
            leftArm: THREE.Object3D;
            rightArm: THREE.Object3D;
            leftLeg: THREE.Object3D;
            rightLeg: THREE.Object3D;
            body?: THREE.Object3D;
          }
        | undefined;
      if (cycle) {
        if (agent.isWaiting || currentSimSpeed === 0) {
          cycle.leftArm.rotation.x *= 0.82;
          cycle.rightArm.rotation.x *= 0.82;
          cycle.leftLeg.rotation.x *= 0.82;
          cycle.rightLeg.rotation.x *= 0.82;
        } else {
          const swing = Math.sin(agent.walkPhase) * 0.34;
          cycle.leftArm.rotation.x = swing;
          cycle.rightArm.rotation.x = -swing;
          cycle.leftLeg.rotation.x = -swing;
          cycle.rightLeg.rotation.x = swing;
        }
        if (cycle.body) {
          cycle.body.rotation.z =
            agent.isWaiting || currentSimSpeed === 0
              ? cycle.body.rotation.z * 0.82
              : Math.sin(agent.walkPhase * 2) * 0.025;
        }
      }
    });

    const desiredCamX = inspector.position.x + zoomDistance * 0.72;
    const desiredCamY = zoomDistance * 0.65;
    const desiredCamZ = inspector.position.z + zoomDistance * 0.84;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamX, 7, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamY, 7, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamZ, 7, dt);
    camera.lookAt(inspector.position.x, 1.8, inspector.position.z - 6);

    mats.updateVegetationUniforms(now * 0.001, camera.position);
    updateTreeBatchLod(treeBatches, camera.position);
    renderer.render(scene, camera);

    if (disposed) return;
    if (isSoftwareGl) {
      afterDraw(() => {
        if (!disposed) {
          rafId = requestAnimationFrame(animate);
        }
      });
    } else {
      rafId = requestAnimationFrame(animate);
    }
  };

  rafId = requestAnimationFrame(animate);

  const clearPlacementPreview = () => {
    disposeObjectGeometries(placementPreviewGroup);
    while (placementPreviewGroup.children.length > 0) {
      placementPreviewGroup.remove(placementPreviewGroup.children[0]);
    }
    placementPreviewGroup.visible = false;
    placementPreviewKey = null;
  };

  return {
    updateRegion: (nextRegion: CityRegionState) => {
      currentRegionState = nextRegion;
      graphicsSnapshot = buildGraphicsWorldSnapshot(nextRegion);

      const nextVehicleSig = computeVehicleSetSig(graphicsSnapshot);
      const nextTransitStopSig = computeTransitStopSig(graphicsSnapshot);
      if (
        nextVehicleSig !== lastVehicleSetSig ||
        nextTransitStopSig !== lastTransitStopSig
      ) {
        lastVehicleSetSig = nextVehicleSig;
        lastTransitStopSig = nextTransitStopSig;
        syncTrafficActors();
      } else {
        contractVehicleMap = new Map(
          graphicsSnapshot.vehicles.map((v) => [v.instanceId, v])
        );
      }

      applyEnvironmentAtmosphere(nextRegion);

      const nextStructureSig = computeWorldStructureSig(nextRegion, graphicsSnapshot);
      if (nextStructureSig !== lastWorldStructureSig) {
        lastWorldStructureSig = nextStructureSig;
        pedGraph = buildPedestrianGraph(nextRegion);
        rebuildTown(nextRegion);
        renderer.render(scene, camera);
      }
    },
    getGraphicsSnapshot: () => graphicsSnapshot,
    setSelectedBlock: (row: number | null, col: number | null) => {
      selectedCell = row !== null && col !== null ? { row, col } : null;
      updateSelectionRingPos();
    },
    focusBlock: (row: number, col: number) => {
      selectedCell = { row, col };
      updateSelectionRingPos();
      const { x, z } = gridCellCenter(row, col, BLOCK_SIZE);
      cameraFocusTarget = { x, z };
    },
    setZoningOverlay: (enabled: boolean) => {
      zoningOverlayEnabled = enabled;
      applyPreviewModeVisibility();
    },
    setPlacementPreview: (spec: PlacementPreviewSpec | null) => {
      if (!spec) {
        if (placementPreviewKey !== null) {
          clearPlacementPreview();
        }
        return;
      }
      const nextKey = `${spec.row}:${spec.col}:${spec.facility}:${spec.valid}`;
      if (placementPreviewKey === nextKey) return;
      clearPlacementPreview();
      placementPreviewKey = nextKey;

      const ghost = buildPlacementGhost(spec.facility, mats, spec.valid);
      const { x, z } = gridCellCenter(spec.row, spec.col, BLOCK_SIZE);
      ghost.position.set(x, 0.08, z);
      ghost.rotation.y = ((spec.row + spec.col) % 4) * (Math.PI / 2);
      placementPreviewGroup.add(ghost);
      placementPreviewGroup.visible = previewTierOverride === null;
    },
    setMoveInput: (dx: number, dz: number, boost: boolean) => {
      extMove = { dx, dz, boost };
    },
    adjustZoom: (delta: number) => {
      zoomDistance = Math.max(42, Math.min(230, zoomDistance + delta));
    },
    setPreviewTier: (opt: PreviewTierOption) => {
      setPreviewTierInternal(opt);
    },
    setSimSpeed: (speed: 0 | 1 | 2) => {
      currentSimSpeed = speed;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", resetPointerState);
      window.removeEventListener("blur", resetPointerState);
      renderer.domElement.removeEventListener("wheel", onWheel);

      disposePrototypeInstance();
      clearPlacementPreview();
      disposeObjectGeometries(townGroup);
      disposeObjectGeometries(zoningOverlayGroup);
      trafficMeshMap.forEach((a) => disposeObjectGeometries(a.mesh));
      pedestrianMeshes.forEach((p) => disposeObjectGeometries(p.mesh));
      groundGeo.dispose();
      floodGeo.dispose();
      floodMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      selRingGeo.dispose();
      selRingMat.dispose();
      hoverRingGeo.dispose();
      hoverRingMat.dispose();
      ridgeGeos.forEach((g) => g.dispose());
      envTarget.dispose();

      townHitMeshes.length = 0;
      blockHitMeshes.length = 0;
      scene.remove(prototypeGroup);
      scene.remove(placementPreviewGroup);

      renderer.dispose();
      mats.dispose();
      releaseTreeAssetPool();
    },
  };
}