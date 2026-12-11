import * as THREE from "three";
import type { CityRegionState, CityTier } from "../types/city";
import {
  BLOCK_SIZE,
  buildPedestrian,
  buildStoneFountain,
  buildStreetLamp,
  buildStylizedTree,
  buildTownBuilding,
  buildVehicle,
  seededRand,
  type TownBuildingArchetype,
} from "./AssetFactory";
import { createStylizedMaterialSet, type StylizedMaterialSet } from "./MaterialLibrary";
import { buildSpatialPrototype, type SpatialPrototypeResult } from "./SpatialPrototype";
import type { PreviewTierOption } from "./PrototypePreviewControl";

export interface CityWorldCallbacks {
  onSelectBlock?: (row: number, col: number) => void;
}

export interface CityWorldController {
  updateRegion: (region: CityRegionState) => void;
  setMoveInput: (dx: number, dz: number, boost: boolean) => void;
  adjustZoom: (delta: number) => void;
  setPreviewTier?: (tier: PreviewTierOption) => void;
  dispose: () => void;
}

function getAtmosphereForTier(tier: 1 | 2 | 3 | 4): {
  skyHex: string;
  sunHex: string;
  sunIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
} {
  switch (tier) {
    case 1:
      return { skyHex: "#E3D4B8", sunHex: "#FFE8C2", sunIntensity: 1.74, hemiIntensity: 1.15, fogDensity: 0.0022 };
    case 2:
      return { skyHex: "#DAD0BC", sunHex: "#FFECC9", sunIntensity: 1.76, hemiIntensity: 1.16, fogDensity: 0.0021 };
    case 3:
      return { skyHex: "#D0DCE3", sunHex: "#FFF1D8", sunIntensity: 1.78, hemiIntensity: 1.17, fogDensity: 0.0019 };
    case 4:
      return { skyHex: "#C6D7E5", sunHex: "#FFF6E5", sunIntensity: 1.8, hemiIntensity: 1.18, fogDensity: 0.0018 };
  }
}

export function createCityWorld(
  container: HTMLElement,
  initialRegion: CityRegionState,
  callbacks: CityWorldCallbacks = {}
): CityWorldController {
  const mats: StylizedMaterialSet = createStylizedMaterialSet();

  const initAtmo = getAtmosphereForTier(initialRegion.tier);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(initAtmo.skyHex);
  scene.fog = new THREE.FogExp2(initAtmo.skyHex, initAtmo.fogDensity);

  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const camera = new THREE.PerspectiveCamera(39, width / height, 0.5, 950);
  let zoomDistance = 78;
  camera.position.set(zoomDistance * 0.7, zoomDistance * 0.66, zoomDistance * 0.82);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight("#FFF3DE", "#8D9568", initAtmo.hemiIntensity);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(initAtmo.sunHex, initAtmo.sunIntensity);
  sunLight.position.set(110, 175, 95);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 560;
  const bound = 180;
  sunLight.shadow.camera.left = -bound;
  sunLight.shadow.camera.right = bound;
  sunLight.shadow.camera.top = bound;
  sunLight.shadow.camera.bottom = -bound;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const worldSpan = BLOCK_SIZE * 12;
  const groundMesh = new THREE.Mesh(
    new THREE.BoxGeometry(worldSpan + 750, 6, worldSpan + 750),
    mats.groundGrass
  );
  groundMesh.position.y = -3;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Rolling countryside hills behind the town
  const ridgePositions: Array<[number, number, number, number]> = [
    [-220, -240, 155, 15],
    [-35, -260, 180, 17],
    [155, -240, 160, 15],
    [-245, -75, 135, 12],
    [240, -85, 140, 12],
  ];
  ridgePositions.forEach(([rx, rz, rr, rh]) => {
    const ridge = new THREE.Mesh(
      new THREE.CylinderGeometry(rr * 0.45, rr, rh, 24, 1, false),
      mats.foliageGold
    );
    ridge.scale.set(1.35, 1, 0.48);
    ridge.position.set(rx, rh / 2 - 0.3, rz);
    ridge.receiveShadow = true;
    scene.add(ridge);
  });

  const townGroup = new THREE.Group();
  scene.add(townGroup);
  const blockHitMeshes: THREE.Object3D[] = [];
  const townHitMeshes: THREE.Object3D[] = [];
  const prototypeHitMeshes: THREE.Object3D[] = [];

  const prototypeGroup = new THREE.Group();
  prototypeGroup.visible = false;
  scene.add(prototypeGroup);

  let currentTier: CityTier = initialRegion.tier;
  let currentRegionState: CityRegionState = initialRegion;
  let previewTierOverride: CityTier | null = null;
  let activePrototype: SpatialPrototypeResult | null = null;

  interface TrafficActor {
    mesh: THREE.Group;
    axis: "x" | "z";
    laneCoord: number;
    dir: 1 | -1;
    speed: number;
    minKindTier: number;
    minTransitLevel?: number;
  }

  const trafficActors: TrafficActor[] = [];

  interface PedestrianActor {
    mesh: THREE.Group;
    waypoints: THREE.Vector3[];
    waypointIndex: number;
    walkPhase: number;
    speed: number;
  }

  const pedestrianActors: PedestrianActor[] = [];

  const registerPedestrian = (mesh: THREE.Group, seedOffset = 0) => {
    const x = mesh.position.x;
    const z = mesh.position.z;
    const phase = Math.abs(seedOffset) % 4;
    const waypoints = [
      new THREE.Vector3(x, 0, z),
      new THREE.Vector3(x + (phase % 2 === 0 ? 4.5 : -4.5), 0, z + 1.5),
      new THREE.Vector3(x + (phase % 2 === 0 ? 3 : -3), 0, z + 5),
      new THREE.Vector3(x - (phase % 2 === 0 ? 1.5 : -1.5), 0, z + 3.5),
    ];
    pedestrianActors.push({
      mesh,
      waypoints,
      waypointIndex: 1,
      walkPhase: phase * 1.7,
      speed: 0.9 + (phase % 3) * 0.18,
    });
  };

  const shouldShowTrafficActor = (actor: TrafficActor) =>
    previewTierOverride === null &&
    currentTier >= actor.minKindTier &&
    currentRegionState.upgrades.transit >= (actor.minTransitLevel ?? 0);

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
    prototypeGroup.visible = inPreviewMode;
    trafficActors.forEach((actor) => {
      actor.mesh.visible = shouldShowTrafficActor(actor);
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

  // Smooth curve/polyline road helper so streets don't look like rigid rulers
  const addCurvedRoad = (
    points: Array<[number, number]>,
    widthRoad: number,
    withSidewalk = true,
    withDashes = true
  ) => {
    if (points.length < 2) return;
    const vecs = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(vecs, false, "catmullrom", 0.35);
    const totalLen = curve.getLength();
    const segs = Math.max(12, Math.floor(totalLen / 6));
    const sampled = curve.getPoints(segs);

    for (let i = 0; i < sampled.length - 1; i++) {
      const a = sampled[i];
      const b = sampled[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const angle = Math.atan2(dx, dz);
      const cx = (a.x + b.x) * 0.5;
      const cz = (a.z + b.z) * 0.5;

      const seg = new THREE.Group();
      seg.position.set(cx, 0, cz);
      seg.rotation.y = angle;

      if (withSidewalk) {
        const walk = new THREE.Mesh(
          new THREE.BoxGeometry(widthRoad + 1.8, 0.06, len + 0.35),
          mats.sidewalkConcrete
        );
        walk.position.y = 0.03;
        walk.receiveShadow = true;
        seg.add(walk);
      }

      const road = new THREE.Mesh(
        new THREE.BoxGeometry(widthRoad, 0.09, len + 0.35),
        mats.asphaltRoad
      );
      road.position.y = 0.045;
      road.receiveShadow = true;
      seg.add(road);

      if (withDashes && i % 3 === 0) {
        const dash = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.1, Math.min(3.2, len * 0.7)),
          mats.stuccoCream
        );
        dash.position.set(0, 0.05, 0);
        seg.add(dash);
      }

      townGroup.add(seg);
    }
  };

  const rebuildTown = (region: CityRegionState) => {
    pedestrianActors.length = 0;
    while (townGroup.children.length > 0) {
      townGroup.remove(townGroup.children[0]);
    }
    townHitMeshes.length = 0;

    const seed =
      region.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      region.tier * 37;
    const rand = seededRand(seed);

    // Central Town Square (olive lawn, garden beds, diagonal/cross paths, fountain, leafy trees)
    const sqW = 50;
    const sqD = 38;
    const sqCenterX = -3;
    const sqCenterZ = -10;
    const sqLeft = sqCenterX - sqW * 0.5;
    const sqRight = sqCenterX + sqW * 0.5;
    const sqTop = sqCenterZ - sqD * 0.5;
    const sqBottom = sqCenterZ + sqD * 0.5;

    const sqSidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(sqW + 3.6, 0.07, sqD + 3.6),
      mats.sidewalkConcrete
    );
    sqSidewalk.position.set(sqCenterX, 0.035, sqCenterZ);
    sqSidewalk.receiveShadow = true;
    townGroup.add(sqSidewalk);

    const sqGrass = new THREE.Mesh(
      new THREE.BoxGeometry(sqW, 0.1, sqD),
      mats.foliageOlive
    );
    sqGrass.position.set(sqCenterX, 0.05, sqCenterZ);
    sqGrass.receiveShadow = true;
    townGroup.add(sqGrass);

    // Subtle garden/soil beds & paths inside the square
    const path1 = new THREE.Mesh(
      new THREE.BoxGeometry(sqW - 4, 0.105, 1.5),
      mats.plazaStone
    );
    path1.position.set(sqCenterX, 0.0525, sqCenterZ + 0.5);
    path1.rotation.y = 0.04;
    path1.receiveShadow = true;
    townGroup.add(path1);

    const path2 = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.105, sqD - 4),
      mats.plazaStone
    );
    path2.position.set(sqCenterX + 1.5, 0.0525, sqCenterZ);
    path2.rotation.y = -0.05;
    path2.receiveShadow = true;
    townGroup.add(path2);

    const flowerBed1 = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.5, 0.11, 16),
      mats.woodTimber
    );
    flowerBed1.scale.set(1.4, 1, 0.75);
    flowerBed1.position.set(sqLeft + 10, 0.055, sqTop + 8.5);
    flowerBed1.receiveShadow = true;
    townGroup.add(flowerBed1);

    const flowerBed2 = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 3.1, 0.11, 16),
      mats.woodTimber
    );
    flowerBed2.scale.set(1.3, 1, 0.8);
    flowerBed2.position.set(sqRight - 10, 0.055, sqBottom - 8);
    flowerBed2.receiveShadow = true;
    townGroup.add(flowerBed2);

    const fountain = buildStoneFountain(mats, region.tier);
    fountain.position.set(sqCenterX + 1.5, 0.1, sqCenterZ + 0.5);
    townGroup.add(fountain);

    const westTree = buildStylizedTree(mats, "starter", 1.55, seed + 11);
    westTree.position.set(sqLeft + 9.5, 0.1, sqCenterZ - 1.0);
    townGroup.add(westTree);

    const eastTree = buildStylizedTree(mats, "metro", 1.2, seed + 17);
    eastTree.position.set(sqRight - 10.5, 0.1, sqTop + 8.5);
    townGroup.add(eastTree);

    const shrubSpots: Array<[number, number, number, THREE.Material]> = [
      [sqLeft + 8.5, sqTop + 8.2, 0.55, mats.foliageGold],
      [sqLeft + 11.2, sqTop + 8.8, 0.45, mats.foliageLush],
      [sqRight - 9.5, sqBottom - 7.8, 0.55, mats.foliageGold],
      [sqRight - 11.5, sqBottom - 8.2, 0.42, mats.foliageOlive],
      [sqLeft + 6.5, sqBottom - 6.0, 0.5, mats.foliageOlive],
      [sqRight - 6.5, sqTop + 6.0, 0.48, mats.foliageLush],
    ];
    shrubSpots.forEach(([sx, sz, sr, smat]) => {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(sr, 1), smat);
      bush.position.set(sx, 0.3, sz);
      bush.castShadow = true;
      bush.receiveShadow = true;
      townGroup.add(bush);
    });

    // Organic small-town streets (avoiding uniform grid intersections)
    const southInterX = sqCenterX + 5;
    const southInterZ = sqBottom + 21;

    // Street hugging the south edge of the square & curving gently out
    addCurvedRoad(
      [
        [-125, sqBottom + 5.5],
        [-45, sqBottom + 4.5],
        [southInterX, sqBottom + 5.0],
        [58, sqBottom + 6.5],
        [130, sqBottom + 4.5],
      ],
      8.6,
      true,
      true
    );

    // Main south avenue leading from the square down into the foreground junction
    addCurvedRoad(
      [
        [southInterX, sqBottom + 5.0],
        [southInterX - 1.5, southInterZ],
        [southInterX + 2.0, southInterZ + 75],
      ],
      8.6,
      true,
      true
    );

    // Cross street at the southern junction with slight organic bend
    addCurvedRoad(
      [
        [-125, southInterZ - 2.0],
        [-40, southInterZ + 0.5],
        [southInterX - 1.5, southInterZ],
        [48, southInterZ - 1.5],
        [125, southInterZ + 1.5],
      ],
      8.2,
      true,
      true
    );

    // West town street curving slightly behind & beside the square
    addCurvedRoad(
      [
        [sqLeft - 6.0, -120],
        [sqLeft - 4.5, sqTop - 4.0],
        [sqLeft - 6.5, sqCenterZ],
        [sqLeft - 4.5, sqBottom + 5.5],
        [-68, southInterZ - 2.0],
      ],
      6.4,
      true,
      false
    );

    // East town street with a slight bend
    addCurvedRoad(
      [
        [sqRight + 6.0, -120],
        [sqRight + 4.5, sqTop - 4.0],
        [sqRight + 7.0, sqCenterZ + 4],
        [sqRight + 5.0, sqBottom + 6.5],
        [72, southInterZ - 1.5],
      ],
      6.4,
      true,
      false
    );

    // Inner-north lane behind the square (connecting east & west sides organically)
    addCurvedRoad(
      [
        [-115, sqTop - 4.5],
        [-30, sqTop - 6.0],
        [25, sqTop - 3.5],
        [115, sqTop - 5.5],
      ],
      6.2,
      true,
      false
    );

    // Upper background village lane for depth
    addCurvedRoad(
      [
        [-110, sqTop - 46],
        [-20, sqTop - 49],
        [35, sqTop - 44],
        [110, sqTop - 47],
      ],
      5.8,
      true,
      false
    );

    const placeClusterBuilding = (
      x: number,
      z: number,
      yaw: number,
      archetype: TownBuildingArchetype,
      scaleMult: number,
      blockIdx: number,
      withTree = false,
      withLamp = false,
      withPed = false
    ) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(x, 0, z);

      const bldg = buildTownBuilding(archetype, mats, seed + blockIdx * 53, scaleMult);
      bldg.rotation.y = yaw;
      bGroup.add(bldg);

      if (withTree) {
        const tree = buildStylizedTree(mats, "starter", 0.85 + rand() * 0.22, seed + blockIdx * 71);
        tree.position.set(-4.4 * scaleMult, 0, 3.2 * scaleMult);
        bGroup.add(tree);
      }

      if (withLamp) {
        const lamp = buildStreetLamp(mats);
        lamp.position.set(4.1 * scaleMult, 0, 3.5 * scaleMult);
        bGroup.add(lamp);
      }

      if (withPed) {
        const ped = buildPedestrian(mats, seed + blockIdx * 91);
        ped.position.set(3.5 * scaleMult, 0, 4.8 * scaleMult);
        bGroup.add(ped);
        registerPedestrian(ped, blockIdx);
      }

      const fallbackBlock = region.grid[blockIdx % Math.max(1, region.grid.length)];
      const row = fallbackBlock ? fallbackBlock.row : 0;
      const col = fallbackBlock ? fallbackBlock.col : 0;
      bGroup.userData = { row, col };
      bGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData = { row, col };
          townHitMeshes.push(child);
        }
      });

      townGroup.add(bGroup);
    };

    // Compact town clusters along the north side of the square (close spacing, varied heights & setbacks)
    const northRowZ = sqTop - 13.5;
    const northSpecs: Array<[number, TownBuildingArchetype, number, number, boolean, boolean]> = [
      [-46, "house_brick", 0.6, 0.92, true, false],
      [-36.5, "house_stucco", -1.4, 0.88, false, false],
      [-26.5, "brick_tall", 0.8, 1.05, false, true],
      [-16.5, "house_stucco", -0.7, 0.9, false, false],
      [-7.0, "shop_awning", 0.5, 0.93, false, false],
      [3.0, "civic_hall", -1.2, 0.96, false, true],
      [13.5, "brick_tall", 0.9, 1.06, false, false],
      [23.5, "house_stucco", -0.8, 0.92, true, false],
      [33.0, "flat_block", 0.6, 0.9, false, true],
      [42.5, "house_brick", -0.6, 0.92, false, false],
    ];
    northSpecs.forEach(([bx, arch, dzOff, sc, hasTr, hasLp], idx) => {
      placeClusterBuilding(
        bx,
        northRowZ + dzOff,
        (rand() - 0.5) * 0.14,
        arch,
        sc,
        idx + 1,
        hasTr,
        hasLp,
        idx % 3 === 0
      );
    });

    // West side compact cluster
    const westColX = sqLeft - 13.5;
    const westSpecs: Array<[number, TownBuildingArchetype, number, number, boolean, boolean]> = [
      [-23, "house_stucco", -1.1, 0.9, true, false],
      [-13.5, "house_brick", 1.0, 0.94, false, true],
      [-4.0, "shop_awning", -0.8, 0.88, false, false],
      [5.5, "house_stucco", 1.1, 0.95, false, true],
      [15.0, "house_brick", -0.9, 0.92, true, false],
    ];
    westSpecs.forEach(([bz, arch, dxOff, sc, hasTr, hasLp], idx) => {
      placeClusterBuilding(
        westColX + dxOff,
        bz,
        Math.PI * 0.5 + (rand() - 0.5) * 0.12,
        arch,
        sc,
        idx + 12,
        hasTr,
        hasLp,
        idx === 1
      );
    });

    // East side compact cluster
    const eastColX = sqRight + 13.5;
    const eastSpecs: Array<[number, TownBuildingArchetype, number, number, boolean, boolean]> = [
      [-22, "brick_tall", 1.1, 1.04, true, false],
      [-12.5, "flat_block", -0.9, 0.94, false, true],
      [-3.0, "shop_awning", 0.8, 0.9, false, false],
      [6.5, "civic_hall", -1.0, 0.94, false, true],
      [16.0, "house_stucco", 0.9, 0.93, true, false],
    ];
    eastSpecs.forEach(([bz, arch, dxOff, sc, hasTr, hasLp], idx) => {
      placeClusterBuilding(
        eastColX + dxOff,
        bz,
        -Math.PI * 0.5 + (rand() - 0.5) * 0.12,
        arch,
        sc,
        idx + 20,
        hasTr,
        hasLp,
        idx === 2
      );
    });

    // South side framing the main southern intersection in tight clusters
    const southFrontZ = sqBottom + 13.0;
    placeClusterBuilding(southInterX - 22, southFrontZ - 0.8, 0.05, "house_brick", 0.92, 30, true, false, false);
    placeClusterBuilding(southInterX - 12.5, southFrontZ + 0.9, -0.04, "shop_awning", 0.94, 31, false, true, true);
    placeClusterBuilding(southInterX + 12.5, southFrontZ + 0.8, 0.04, "shop_awning", 0.93, 32, false, true, false);
    placeClusterBuilding(southInterX + 22, southFrontZ - 0.9, -0.05, "house_stucco", 0.95, 33, true, false, true);

    placeClusterBuilding(southInterX - 24, southInterZ + 12.5, 0.05, "house_stucco", 0.9, 34, true, false, true);
    placeClusterBuilding(southInterX - 14.5, southInterZ + 13.2, -0.04, "flat_block", 0.88, 35, false, true, false);
    placeClusterBuilding(southInterX + 14.5, southInterZ + 13.0, 0.04, "house_brick", 0.92, 36, false, true, false);
    placeClusterBuilding(southInterX + 24, southInterZ + 12.2, -0.05, "house_stucco", 0.9, 37, true, false, true);

    // Background & flanking small-town clusters for depth
    for (let i = 0; i < 12; i++) {
      const ex = -62 + i * 11.2 + (rand() - 0.5) * 1.0;
      const ez = sqTop - 55 + (rand() - 0.5) * 2.0;
      const arch: TownBuildingArchetype =
        i % 5 === 0 ? "brick_tall" : i % 3 === 0 ? "flat_block" : i % 2 === 0 ? "house_brick" : "house_stucco";
      placeClusterBuilding(ex, ez, (rand() - 0.5) * 0.14, arch, 0.84 + rand() * 0.12, 40 + i, i % 4 === 0, false, false);
    }

    for (let i = 0; i < 7; i++) {
      const ez = -34 + i * 12.5 + (rand() - 0.5) * 1.1;
      placeClusterBuilding(
        -82 + (rand() - 0.5) * 1.2,
        ez,
        Math.PI * 0.5 + (rand() - 0.5) * 0.12,
        i % 3 === 0 ? "shop_awning" : i % 2 === 0 ? "house_stucco" : "house_brick",
        0.85 + rand() * 0.12,
        50 + i,
        i % 2 === 0,
        false,
        false
      );
      placeClusterBuilding(
        82 + (rand() - 0.5) * 1.2,
        ez,
        -Math.PI * 0.5 + (rand() - 0.5) * 0.12,
        i % 4 === 0 ? "brick_tall" : i % 3 === 0 ? "flat_block" : i % 2 === 0 ? "shop_awning" : "house_stucco",
        0.85 + rand() * 0.12,
        60 + i,
        i % 2 === 1,
        false,
        false
      );
    }

    // Fuller stylized trees around outskirts & park edges
    const treeCoords: Array<[number, number, number]> = [
      [-58, sqBottom + 12, 1.15],
      [60, sqBottom + 13, 1.05],
      [-56, sqTop - 32, 1.2],
      [56, sqTop - 31, 1.1],
      [-105, -18, 1.28],
      [105, -14, 1.22],
      [-68, -78, 1.32],
      [70, -80, 1.18],
      [-42, southInterZ + 28, 1.1],
      [44, southInterZ + 26, 1.15],
    ];
    treeCoords.forEach(([tx, tz, sc], idx) => {
      const tree = buildStylizedTree(mats, idx % 3 === 0 ? "metro" : "starter", sc, seed + 200 + idx);
      tree.position.set(tx, 0, tz);
      townGroup.add(tree);
    });

    // Upgrade-driven town development. Every milestone is derived from the
    // persisted upgrade level, so it survives region rebuilds and reloads.
    const infrastructureLevel = Math.max(0, Math.min(4, region.upgrades.infrastructure));
    const transitLevel = Math.max(0, Math.min(4, region.upgrades.transit));
    const workersLevel = Math.max(0, Math.min(4, region.upgrades.workers));

    // INFRASTRUCTURE
    const upgradeLampSpots: Array<[number, number]> = [
      [-48, sqBottom + 7], [-20, sqBottom + 7], [18, sqBottom + 7],
      [48, sqBottom + 7], [southInterX - 5, southInterZ + 28],
      [southInterX + 7, southInterZ + 58], [-58, sqTop - 24],
      [58, sqTop - 24],
    ];
    upgradeLampSpots.slice(0, infrastructureLevel * 2).forEach(([x, z]) => {
      const lamp = buildStreetLamp(mats);
      lamp.position.set(x, 0, z);
      townGroup.add(lamp);
    });

    // Level 2: solar arrays appear on selected rooftops.
    if (infrastructureLevel >= 2) {
      const solarRoofSpots: Array<[number, number, number]> = [
        [-26.5, northRowZ + 0.8, 5.2],
        [33, northRowZ + 0.6, 5.0],
        [eastColX + 0.2, -12.5, 4.6],
        [westColX - 0.2, -13.5, 4.5],
      ];
      solarRoofSpots.slice(0, (infrastructureLevel - 1) * 2).forEach(([x, z, y]) => {
        const panel = new THREE.Group();
        const plate = new THREE.Mesh(
          new THREE.BoxGeometry(2.5, 0.12, 1.5),
          mats.glassWindow
        );
        plate.position.y = 0.16;
        plate.rotation.x = -0.12;
        panel.add(plate);
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(2.65, 0.1, 1.65),
          mats.metalSteel
        );
        frame.position.y = 0.08;
        panel.add(frame);
        panel.position.set(x, y, z);
        townGroup.add(panel);
      });
    }

    // Level 3: roadside utility cabinets mark upgraded public infrastructure.
    if (infrastructureLevel >= 3) {
      const cabinetSpots: Array<[number, number]> = [
        [-42, sqBottom + 5.5], [42, sqBottom + 5.5], [southInterX + 8, southInterZ + 22],
        [-68, sqTop - 5],
      ];
      cabinetSpots.slice(0, infrastructureLevel - 1).forEach(([x, z]) => {
        const cabinet = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 1.25, 0.65),
          mats.metalSteel
        );
        cabinet.position.set(x, 0.63, z);
        cabinet.castShadow = true;
        townGroup.add(cabinet);
      });
    }

    // Level 4: formal pedestrian crossings and public benches at the main junction.
    if (infrastructureLevel >= 4) {
      for (let i = 0; i < 7; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.11, 4.2),
          mats.stuccoCream
        );
        stripe.position.set(southInterX - 5.1 + i * 1.7, 0.09, southInterZ - 5.4);
        townGroup.add(stripe);
      }
      [-1, 1].forEach((side) => {
        const bench = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, 0.18, 0.65),
          mats.woodTimber
        );
        bench.position.set(sqCenterX + side * 19, 0.62, sqBottom + 3.5);
        townGroup.add(bench);
        const legs = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.55, 0.16),
          mats.metalSteel
        );
        legs.position.set(sqCenterX + side * 19, 0.3, sqBottom + 3.5);
        townGroup.add(legs);
      });
    }

    // TRANSIT
    const stopSpots: Array<[number, number]> = [
      [sqCenterX - 25, sqBottom + 9],
      [sqCenterX + 28, sqBottom + 9],
      [southInterX + 7, southInterZ + 38],
      [sqCenterX + 65, sqBottom + 8],
    ];
    stopSpots.slice(0, transitLevel).forEach(([x, z]) => {
      const stop = new THREE.Group();
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 0.22, 2.0),
        mats.metalSteel
      );
      roof.position.y = 2.5;
      stop.add(roof);
      [-2.0, 2.0].forEach((px) => {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 2.4, 0.12),
          mats.metalSteel
        );
        post.position.set(px, 1.2, 0);
        stop.add(post);
      });
      const backPanel = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 1.5, 0.1),
        mats.glassWindow
      );
      backPanel.position.set(0, 1.25, -0.85);
      stop.add(backPanel);
      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.16, 0.55),
        mats.woodTimber
      );
      bench.position.set(0, 0.65, 0.35);
      stop.add(bench);
      stop.position.set(x, 0, z);
      townGroup.add(stop);
    });

    // Level 3: dedicated tram guideway along the northern town road.
    if (transitLevel >= 3) {
      [-1.0, 1.0].forEach((offset) => {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(220, 0.12, 0.16),
          mats.metalSteel
        );
        rail.position.set(0, 0.14, sqTop - 47 + offset);
        townGroup.add(rail);
      });
      for (let x = -100; x <= 100; x += 12) {
        const sleeper = new THREE.Mesh(
          new THREE.BoxGeometry(0.35, 0.12, 3.0),
          mats.woodTimber
        );
        sleeper.position.set(x, 0.08, sqTop - 47);
        townGroup.add(sleeper);
      }
    }

    // Level 4: a small interchange building connects the bus and tram routes.
    if (transitLevel >= 4) {
      const hub = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(9, 2.8, 5.5),
        mats.stuccoSand
      );
      base.position.y = 1.4;
      hub.add(base);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(11, 0.35, 7),
        mats.metalSteel
      );
      canopy.position.y = 3.0;
      hub.add(canopy);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 0.7, 0.18),
        mats.stuccoCream
      );
      sign.position.set(0, 2.35, 2.85);
      hub.add(sign);
      hub.position.set(sqCenterX + 70, 0, sqBottom + 18);
      townGroup.add(hub);
    }

    // WORKERS & LOCAL ECONOMY
    // Place the workforce in the open plaza and along its visible approaches,
    // rather than scattering small figures behind distant buildings.
    const workerSpots: Array<[number, number]> = [
      [-18, sqCenterZ - 9], [12, sqCenterZ - 8],
      [-17, sqCenterZ + 7], [13, sqCenterZ + 7],
      [-24, sqBottom + 5], [18, sqBottom + 5],
      [-southInterX - 7, southInterZ + 5], [southInterX + 10, southInterZ + 7],
    ];
    workerSpots.slice(0, workersLevel * 2).forEach(([x, z], index) => {
      const pedestrian = buildPedestrian(mats, seed + 900 + index * 17);
      pedestrian.position.set(x, 0, z);
      townGroup.add(pedestrian);
      registerPedestrian(pedestrian, index);
    });

    // Level 2: a small active worksite shows that the workforce is expanding.
    if (workersLevel >= 2) {
      const site = new THREE.Group();
      const frameMaterial = mats.metalSteel;
      for (const x of [-2.1, 2.1]) {
        for (const z of [-1.5, 1.5]) {
          const post = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 3.8, 0.16),
            frameMaterial
          );
          post.position.set(x, 1.9, z);
          site.add(post);
        }
      }
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 0.18, 0.18),
        frameMaterial
      );
      beam.position.y = 3.8;
      site.add(beam);
      const barrier = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 0.85, 0.22),
        mats.brickTerracotta
      );
      barrier.position.set(0, 0.42, 2.0);
      site.add(barrier);
      site.position.set(southInterX - 48, 0, southInterZ + 18);
      townGroup.add(site);
    }

    // Level 3: market stalls bring more visible commercial activity.
    if (workersLevel >= 3) {
      [-1, 1].forEach((side) => {
        const stall = new THREE.Group();
        const counter = new THREE.Mesh(
          new THREE.BoxGeometry(3.0, 1.0, 1.8),
          mats.woodTimber
        );
        counter.position.y = 0.5;
        stall.add(counter);
        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.18, 2.2),
          side < 0 ? mats.brickTerracotta : mats.stuccoCream
        );
        canopy.position.y = 2.4;
        stall.add(canopy);
        [-1.3, 1.3].forEach((x) => {
          const post = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 2.3, 0.12),
            mats.metalSteel
          );
          post.position.set(x, 1.15, 0);
          stall.add(post);
        });
        stall.position.set(sqCenterX + side * 32, 0, sqBottom + 14);
        townGroup.add(stall);
      });
    }

    // Level 4: a staffed civic works depot completes the workforce district.
    if (workersLevel >= 4) {
      const depot = new THREE.Group();
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(8, 4.2, 6),
        mats.brickWarm
      );
      building.position.y = 2.1;
      depot.add(building);
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(8.6, 0.35, 6.6),
        mats.stuccoSand
      );
      roof.position.y = 4.35;
      depot.add(roof);
      depot.position.set(sqCenterX - 72, 0, southInterZ + 24);
      townGroup.add(depot);
    }

    if (previewTierOverride !== null) {
      rebuildPrototype(region);
    }
    applyPreviewModeVisibility();
  };

  const applyTierAtmosphere = (tier: 1 | 2 | 3 | 4) => {
    const atmo = getAtmosphereForTier(tier);
    scene.background = new THREE.Color(atmo.skyHex);
    scene.fog = new THREE.FogExp2(atmo.skyHex, atmo.fogDensity);
    sunLight.color.set(atmo.sunHex);
    sunLight.intensity = atmo.sunIntensity;
    hemiLight.intensity = atmo.hemiIntensity;
  };

  const inspector = new THREE.Group();
  inspector.position.set(0, 0, 16);
  scene.add(inspector);

  const spawnTraffic = () => {
    const pickup1 = buildVehicle(mats, "pickup");
    const pickup2 = buildVehicle(mats, "pickup");
    const scooter = buildVehicle(mats, "scooter");
    const bus = buildVehicle(mats, "bus");
    const tram = buildVehicle(mats, "tram");
    const pickup1Opposite = buildVehicle(mats, "pickup");
    const pickup2Opposite = buildVehicle(mats, "pickup");
    const scooterOpposite = buildVehicle(mats, "scooter");
    const busOpposite = buildVehicle(mats, "bus");
    const tramOpposite = buildVehicle(mats, "tram");

    const southSquareRoadZ = 14;
    const southMainRoadZ = 33;
    const southInterX = 2;

    const configs: Array<{
      mesh: THREE.Group;
      axis: "x" | "z";
      laneCoord: number;
      dir: 1 | -1;
      speed: number;
      minKindTier: number;
      minTransitLevel?: number;
      startPos: number;
    }> = [
      { mesh: pickup1, axis: "x", laneCoord: southSquareRoadZ + 1.4, dir: 1, speed: 10, minKindTier: 1, startPos: -28 },
      { mesh: pickup2, axis: "z", laneCoord: southInterX + 1.4, dir: -1, speed: 9.5, minKindTier: 1, startPos: 32 },
      { mesh: scooter, axis: "x", laneCoord: southMainRoadZ - 1.4, dir: -1, speed: 12, minKindTier: 1, startPos: 18 },
      { mesh: bus, axis: "x", laneCoord: -34, dir: 1, speed: 14, minKindTier: 1, minTransitLevel: 2, startPos: -40 },
      { mesh: tram, axis: "x", laneCoord: -76, dir: 1, speed: 9, minKindTier: 1, minTransitLevel: 3, startPos: -90 },
      // Opposing traffic uses the parallel lane and travels in the reverse direction.
      { mesh: pickup1Opposite, axis: "x", laneCoord: southSquareRoadZ - 1.4, dir: -1, speed: 9.2, minKindTier: 1, startPos: 112 },
      { mesh: pickup2Opposite, axis: "z", laneCoord: southInterX - 1.4, dir: 1, speed: 8.8, minKindTier: 1, startPos: -112 },
      { mesh: scooterOpposite, axis: "x", laneCoord: southMainRoadZ + 1.4, dir: 1, speed: 11, minKindTier: 1, startPos: -112 },
      { mesh: busOpposite, axis: "x", laneCoord: -36.8, dir: -1, speed: 12.5, minKindTier: 1, minTransitLevel: 2, startPos: 112 },
      { mesh: tramOpposite, axis: "x", laneCoord: -78.4, dir: -1, speed: 8.5, minKindTier: 1, minTransitLevel: 3, startPos: 112 },
    ];

    configs.forEach((cfg) => {
      if (cfg.axis === "x") {
        cfg.mesh.position.set(cfg.startPos, 0.1, cfg.laneCoord);
        cfg.mesh.rotation.y = cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        cfg.mesh.position.set(cfg.laneCoord, 0.1, cfg.startPos);
        cfg.mesh.rotation.y = cfg.dir > 0 ? 0 : Math.PI;
      }
      scene.add(cfg.mesh);
      trafficActors.push({
        mesh: cfg.mesh,
        axis: cfg.axis,
        laneCoord: cfg.laneCoord,
        dir: cfg.dir,
        speed: cfg.speed,
        minKindTier: cfg.minKindTier,
        minTransitLevel: cfg.minTransitLevel,
      });
    });
  };
  spawnTraffic();

  rebuildTown(initialRegion);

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
  const onPointerDown = (e: PointerEvent) => {
    if (!callbacks.onSelectBlock) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(blockHitMeshes, false);
    if (hits.length > 0) {
      const data = hits[0].object.userData as { row?: number; col?: number };
      if (typeof data.row === "number" && typeof data.col === "number") {
        callbacks.onSelectBlock(data.row, data.col);
      }
    }
  };
  renderer.domElement.addEventListener("pointerdown", onPointerDown);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    zoomDistance = Math.max(40, Math.min(180, zoomDistance + e.deltaY * 0.05));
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
  const halfLimit = worldSpan / 2 - 16;

  const animate = (now: number) => {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    let ix = extMove.dx;
    let iz = extMove.dz;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;
    if (keys.has("w") || keys.has("arrowup")) iz -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iz += 1;

    const mag = Math.hypot(ix, iz);
    const speed = extMove.boost || keys.has("shift") ? 44 : 24;
    if (mag > 0.01) {
      const nx = ix / mag;
      const nz = iz / mag;
      inspector.position.x = Math.max(
        -halfLimit,
        Math.min(halfLimit, inspector.position.x + nx * speed * dt)
      );
      inspector.position.z = Math.max(
        -halfLimit,
        Math.min(halfLimit, inspector.position.z + nz * speed * dt)
      );
    }

    const protestSlowdown =
      currentRegionState.factions.commons.resistance === "plaza_protest" ? 0.55 : 1.0;

    pedestrianActors.forEach((actor) => {
      const target = actor.waypoints[actor.waypointIndex];
      const dx = target.x - actor.mesh.position.x;
      const dz = target.z - actor.mesh.position.z;
      const distance = Math.hypot(dx, dz);

      if (distance < 0.35) {
        actor.waypointIndex = (actor.waypointIndex + 1) % actor.waypoints.length;
      } else {
        const step = Math.min(distance, actor.speed * dt);
        actor.mesh.position.x += (dx / distance) * step;
        actor.mesh.position.z += (dz / distance) * step;
        actor.mesh.rotation.y = Math.atan2(dx, dz);
        actor.walkPhase += dt * actor.speed * 5;
        const cycle = actor.mesh.userData.walkCycle as
          | { leftArm: THREE.Object3D; rightArm: THREE.Object3D; leftLeg: THREE.Object3D; rightLeg: THREE.Object3D }
          | undefined;
        if (cycle) {
          const swing = Math.sin(actor.walkPhase) * 0.42;
          cycle.leftArm.rotation.x = swing;
          cycle.rightArm.rotation.x = -swing;
          cycle.leftLeg.rotation.x = -swing;
          cycle.rightLeg.rotation.x = swing;
        }
      }
    });

    trafficActors.forEach((actor) => {
      actor.mesh.visible = shouldShowTrafficActor(actor);
      if (!actor.mesh.visible) return;

      if (actor.axis === "x") {
        actor.mesh.position.x += actor.dir * actor.speed * protestSlowdown * dt;
        if (actor.mesh.position.x >= 126 || actor.mesh.position.x <= -126) {
          actor.mesh.position.x = THREE.MathUtils.clamp(actor.mesh.position.x, -126, 126);
          actor.dir = actor.dir === 1 ? -1 : 1;
          actor.mesh.rotation.y = actor.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
      } else {
        actor.mesh.position.z += actor.dir * actor.speed * protestSlowdown * dt;
        if (actor.mesh.position.z >= 126 || actor.mesh.position.z <= -126) {
          actor.mesh.position.z = THREE.MathUtils.clamp(actor.mesh.position.z, -126, 126);
          actor.dir = actor.dir === 1 ? -1 : 1;
          actor.mesh.rotation.y = actor.dir > 0 ? 0 : Math.PI;
        }
      }
    });

    const desiredCamX = inspector.position.x + zoomDistance * 0.7;
    const desiredCamY = zoomDistance * 0.66;
    const desiredCamZ = inspector.position.z + zoomDistance * 0.82;

    camera.position.x += (desiredCamX - camera.position.x) * 0.08;
    camera.position.y += (desiredCamY - camera.position.y) * 0.08;
    camera.position.z += (desiredCamZ - camera.position.z) * 0.08;
    camera.lookAt(inspector.position.x, 2.0, inspector.position.z - 12);

    renderer.render(scene, camera);
  };

  rafId = requestAnimationFrame(animate);

  return {
    updateRegion: (nextRegion: CityRegionState) => {
      currentRegionState = nextRegion;
      currentTier = nextRegion.tier;
      applyTierAtmosphere(nextRegion.tier);
      rebuildTown(nextRegion);
    },
    setMoveInput: (dx: number, dz: number, boost: boolean) => {
      extMove = { dx, dz, boost };
    },
    adjustZoom: (delta: number) => {
      zoomDistance = Math.max(40, Math.min(180, zoomDistance + delta));
    },
    setPreviewTier: (opt: PreviewTierOption) => {
      setPreviewTierInternal(opt);
    },
    dispose: () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("wheel", onWheel);

      disposePrototypeInstance();
      townHitMeshes.length = 0;
      blockHitMeshes.length = 0;
      scene.remove(prototypeGroup);

      renderer.dispose();
      mats.dispose();
    },
  };
}
