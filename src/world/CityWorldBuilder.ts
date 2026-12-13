import * as THREE from "three";
import type { CityEnvironment, CityRegionState, CityTier } from "../types/city";
import { normalizeEnvironment } from "../simulation/WorldEnvironment";
import { projectRegionToWorld } from "./WorldProjection";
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
  onInspectLandmark?: (landmarkId: string) => void;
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
  // Cover the expanded outer districts so their buildings and avenue trees cast shadows.
  const bound = 260;
  sunLight.shadow.camera.left = -bound;
  sunLight.shadow.camera.right = bound;
  sunLight.shadow.camera.top = bound;
  sunLight.shadow.camera.bottom = -bound;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  // Navigation bounds now cover the expanded outer districts, not just the starter core.
  const worldSpan = Math.max(BLOCK_SIZE * 32, 460);
  const groundMesh = new THREE.Mesh(
    new THREE.BoxGeometry(worldSpan + 750, 6, worldSpan + 750),
    mats.groundGrass
  );
  groundMesh.position.y = -3;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  const rainPositions = new Float32Array(320 * 3);
  for (let i = 0; i < 320; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 260;
    rainPositions[i * 3 + 1] = Math.random() * 75;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 260;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rainMaterial = new THREE.PointsMaterial({
    color: "#C6DCEB", size: 0.75, transparent: true, opacity: 0.55, depthWrite: false,
  });
  const rainField = new THREE.Points(rainGeometry, rainMaterial);
  rainField.visible = false;
  scene.add(rainField);

  const applyEnvironmentAtmosphere = (
    source?: Partial<CityEnvironment>,
    regionId = initialRegion.id
  ) => {
    const environment = normalizeEnvironment(source, regionId);
    const presets: Record<CityEnvironment["weather"], { sky: string; sun: string; sunIntensity: number; hemi: number; fog: number }> = {
      clear: { sky: "#DCE9E4", sun: "#FFF0D2", sunIntensity: 1.82, hemi: 1.18, fog: 0.0018 },
      cloudy: { sky: "#BAC8D0", sun: "#E7E1D4", sunIntensity: 1.28, hemi: 1.02, fog: 0.0026 },
      rain: { sky: "#8FA6B5", sun: "#C4D0D8", sunIntensity: 0.92, hemi: 0.9, fog: 0.0034 },
      storm: { sky: "#52677C", sun: "#AAB8C5", sunIntensity: 0.68, hemi: 0.72, fog: 0.0042 },
      heatwave: { sky: "#E5BE91", sun: "#FFF0BD", sunIntensity: 2.0, hemi: 1.1, fog: 0.0031 },
      smog: { sky: "#A99D86", sun: "#D8C5A0", sunIntensity: 0.72, hemi: 0.78, fog: 0.0052 },
    };
    const preset = presets[environment.weather];
    scene.background = new THREE.Color(preset.sky);
    scene.fog = new THREE.FogExp2(preset.sky, preset.fog + environment.pollution * 0.000008);
    sunLight.color.set(preset.sun);
    sunLight.intensity = preset.sunIntensity;
    hemiLight.intensity = preset.hemi;
    rainField.visible = environment.weather === "rain" || environment.weather === "storm";
    const groundMaterial = groundMesh.material as THREE.MeshStandardMaterial;
    groundMaterial.color.set(
      environment.pollution >= 75 ? "#A69C87" :
      environment.greenery >= 65 ? "#C2D1A2" : "#D8CBA8"
    );
  };

  applyEnvironmentAtmosphere(initialRegion.environment);


  // Soft, low rolling hills frame the town without forming giant cut-off cylinders.
  const ridgePositions: Array<[number, number, number, number, number]> = [
    [-225, -245, 118, 12, 0.48],
    [-35, -268, 142, 15, 0.42],
    [165, -245, 120, 11, 0.5],
    [-252, -82, 105, 9, 0.46],
    [250, -90, 108, 10, 0.46],
  ];
  ridgePositions.forEach(([rx, rz, width, height, depth]) => {
    const ridge = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      mats.foliageGold
    );
    ridge.scale.set(width, height, width * depth);
    ridge.position.set(rx, height * 0.42 - 0.35, rz);
    ridge.receiveShadow = true;
    scene.add(ridge);
  });

  const townGroup = new THREE.Group();
  scene.add(townGroup);
  const blockHitMeshes: THREE.Object3D[] = [];
  const townHitMeshes: THREE.Object3D[] = [];
  const landmarkHitMeshes: THREE.Object3D[] = [];
  const prototypeHitMeshes: THREE.Object3D[] = [];

  const prototypeGroup = new THREE.Group();
  prototypeGroup.visible = false;
  scene.add(prototypeGroup);

  let currentTier: CityTier = initialRegion.tier;
  let currentRegionState: CityRegionState = initialRegion;
  let previewTierOverride: CityTier | null = null;

  // Only rebuild the expensive 3D town when persisted world-affecting state changes.
  // Cash, reputation, trust and day-count updates must not reset traffic/pedestrian actors.
  let currentWorldProjection = projectRegionToWorld(initialRegion);
  const getWorldStateSignature = (region: CityRegionState): string => {
    const projection = projectRegionToWorld(region);
    const { environment: _environment, ...structuralProjection } = projection;
    return JSON.stringify(structuralProjection);
  };
  let worldStateSignature = getWorldStateSignature(initialRegion);
  let activePrototype: SpatialPrototypeResult | null = null;

  interface TrafficActor {
    mesh: THREE.Group;
    routeId: string;
    curve: THREE.CatmullRomCurve3;
    routeLength: number;
    distance: number;
    direction: 1 | -1;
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
    pauseTimer: number;
  }

  const pedestrianActors: PedestrianActor[] = [];

  const registerPedestrian = (
    mesh: THREE.Group,
    seedOffset = 0,
    axis: "x" | "z" = "x",
    spanOverride?: number
  ) => {
    const x = mesh.position.x;
    const z = mesh.position.z;
    const seed = Math.abs(seedOffset * 7919 + Math.round(x * 17 + z * 31));
    const phase = (seed % 997) / 997 * Math.PI * 2;
    const span = spanOverride ?? (4.0 + (seed % 5) * 0.32);
    // Use a compact four-point walking loop instead of a two-point shuttle.
    // Plaza workers get a wider loop; building-side pedestrians stay within
    // their local frontage so they do not wander through walls or road lanes.
    const crossSpan = spanOverride
      ? Math.min(2.6, span * 0.34)
      : Math.min(1.5, span * 0.38);
    const waypoints = axis === "x"
      ? [
          new THREE.Vector3(x - span, 0, z - crossSpan),
          new THREE.Vector3(x + span, 0, z - crossSpan),
          new THREE.Vector3(x + span, 0, z + crossSpan),
          new THREE.Vector3(x - span, 0, z + crossSpan),
        ]
      : [
          new THREE.Vector3(x - crossSpan, 0, z - span),
          new THREE.Vector3(x - crossSpan, 0, z + span),
          new THREE.Vector3(x + crossSpan, 0, z + span),
          new THREE.Vector3(x + crossSpan, 0, z - span),
        ];
    pedestrianActors.push({
      mesh,
      waypoints,
      waypointIndex: seed % waypoints.length,
      walkPhase: phase,
      speed: 0.72 + ((seed * 13) % 100) / 100 * 0.62,
      pauseTimer: ((seed * 7) % 100) / 100 * 1.4,
    });
  };

  const shouldShowTrafficActor = (actor: TrafficActor) =>
    previewTierOverride === null &&
    currentTier >= actor.minKindTier &&
    currentWorldProjection.transitLevel >= (actor.minTransitLevel ?? 0);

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

  // Road centerlines are also used as placement constraints for buildings.
  const roadCorridors: Array<{ points: THREE.Vector3[]; width: number }> = [];

  // Return a point on the nearest road's verge, never on its carriageway.
  // sideHint alternates furniture between the two sides when the source point
  // lies directly on a road centerline.
  const getRoadsidePlacement = (x: number, z: number, sideHint = 1, extraOffset = 2.0) => {
    let best: { x: number; z: number; dx: number; dz: number; width: number; distanceSq: number } | null = null;
    for (const corridor of roadCorridors) {
      for (let i = 0; i < corridor.points.length - 1; i++) {
        const a = corridor.points[i];
        const b = corridor.points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lengthSq = dx * dx + dz * dz;
        if (lengthSq < 0.001) continue;
        const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / lengthSq, 0, 1);
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const distanceSq = (x - px) ** 2 + (z - pz) ** 2;
        if (!best || distanceSq < best.distanceSq) best = { x: px, z: pz, dx, dz, width: corridor.width, distanceSq };
      }
    }
    if (!best) return { x, z, yaw: 0 };
    const length = Math.hypot(best.dx, best.dz) || 1;
    const nx = -best.dz / length;
    const nz = best.dx / length;
    const signedSide = (best.dx * (z - best.z) - best.dz * (x - best.x));
    const side = Math.abs(signedSide) > 0.05 ? Math.sign(signedSide) : (sideHint >= 0 ? 1 : -1);
    const offset = best.width * 0.5 + 0.9 + extraOffset;
    let placedX = best.x + nx * offset * side;
    let placedZ = best.z + nz * offset * side;

    // At junctions, clearing the nearest road alone can still leave a bench,
    // cabinet or shelter on a crossing street. Push the candidate clear of
    // every road/sidewalk corridor before returning it.
    for (let pass = 0; pass < 20; pass++) {
      let moved = false;
      for (const corridor of roadCorridors) {
        for (let i = 0; i < corridor.points.length - 1; i++) {
          const a = corridor.points[i];
          const b = corridor.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const lengthSq = dx * dx + dz * dz;
          if (lengthSq < 0.001) continue;
          const t = THREE.MathUtils.clamp(
            ((placedX - a.x) * dx + (placedZ - a.z) * dz) / lengthSq,
            0,
            1
          );
          const px = a.x + dx * t;
          const pz = a.z + dz * t;
          const awayX = placedX - px;
          const awayZ = placedZ - pz;
          const distance = Math.hypot(awayX, awayZ);
          const required = corridor.width * 0.5 + 1.8 + 1.5;
          if (distance < required) {
            const length = Math.sqrt(lengthSq);
            const pushX = distance > 0.001 ? awayX / distance : (-dz / length) * side;
            const pushZ = distance > 0.001 ? awayZ / distance : (dx / length) * side;
            const push = required - distance + 0.25;
            placedX += pushX * push;
            placedZ += pushZ * push;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    return {
      x: placedX,
      z: placedZ,
      yaw: Math.atan2(best.dx, best.dz),
    };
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
    roadCorridors.push({
      points: sampled.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      width: widthRoad,
    });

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
    const world = currentWorldProjection;
    pedestrianActors.length = 0;
    landmarkHitMeshes.length = 0;
    roadCorridors.length = 0;
    while (townGroup.children.length > 0) {
      townGroup.remove(townGroup.children[0]);
    }
    townHitMeshes.length = 0;

    const seed =
      world.regionId.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      world.tier * 37;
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

    const fountain = buildStoneFountain(mats, world.tier);
    fountain.position.set(sqCenterX + 1.5, 0.1, sqCenterZ + 0.5);
    fountain.userData.landmarkId = "central_fountain";
    landmarkHitMeshes.push(fountain);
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

    // OUTER TOWN EXPANSION
    // The playable town is intentionally larger than the four 12x12 prototype previews.
    // These connected district streets extend the settlement beyond its starter core.
    addCurvedRoad([[-205, -148], [-90, -151], [25, -147], [135, -150], [205, -146]], 7.2, true, true);
    addCurvedRoad([[-205, 148], [-95, 145], [20, 150], [125, 146], [205, 151]], 7.2, true, true);
    addCurvedRoad([[-174, -150], [-171, -65], [-175, 25], [-170, 95], [-174, 150]], 7.0, true, false);
    addCurvedRoad([[174, -150], [171, -65], [176, 25], [170, 95], [174, 150]], 7.0, true, false);
    addCurvedRoad([[-174, -92], [-80, -89], [20, -94], [105, -90], [174, -92]], 6.4, true, false);
    addCurvedRoad([[-174, 88], [-80, 91], [20, 86], [105, 90], [174, 88]], 6.4, true, false);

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
      // Push each building beyond every road + sidewalk envelope. Multiple passes
      // handle locations close to two intersecting streets.
      let safeX = x;
      let safeZ = z;
      // Account for the building footprint, not just its origin, when clearing roads.
      const buildingClearance = 10.5 * scaleMult;
      for (let pass = 0; pass < 32; pass++) {
        let moved = false;
        for (const corridor of roadCorridors) {
          for (let i = 0; i < corridor.points.length - 1; i++) {
            const a = corridor.points[i];
            const b = corridor.points[i + 1];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const lengthSq = dx * dx + dz * dz;
            if (lengthSq < 0.001) continue;
            const t = THREE.MathUtils.clamp(
              ((safeX - a.x) * dx + (safeZ - a.z) * dz) / lengthSq,
              0,
              1
            );
            const px = a.x + dx * t;
            const pz = a.z + dz * t;
            const awayX = safeX - px;
            const awayZ = safeZ - pz;
            const distance = Math.hypot(awayX, awayZ);
            const required = corridor.width * 0.5 + 1.8 + buildingClearance;
            if (distance < required) {
              const fallbackLength = Math.hypot(dx, dz) || 1;
              const nx = distance > 0.001 ? awayX / distance : -dz / fallbackLength;
              const nz = distance > 0.001 ? awayZ / distance : dx / fallbackLength;
              const push = required - distance + 0.35;
              safeX += nx * push;
              safeZ += nz * push;
              moved = true;
            }
          }
        }
        if (!moved) break;
      }

      const bGroup = new THREE.Group();
      bGroup.position.set(safeX, 0, safeZ);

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
        lamp.position.set(7.0 * scaleMult, 0, 6.0 * scaleMult);
        bGroup.add(lamp);
      }

      if (withPed) {
        const ped = buildPedestrian(mats, seed + blockIdx * 91);
        ped.position.set(3.5 * scaleMult, 0, 4.8 * scaleMult);
        bGroup.add(ped);
        registerPedestrian(ped, blockIdx);
      }

      const fallbackBlock = world.blocks[blockIdx % Math.max(1, world.blocks.length)];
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

    // SECONDARY DISTRICTS: mixed residential streets, local shops and mid-rise blocks.
    // Lots are placed against the new road network and passed through the same road-clearance solver.
    const outerArchetypes: TownBuildingArchetype[] = [
      "house_brick", "house_stucco", "shop_awning", "flat_block", "house_brick", "brick_tall",
    ];
    for (let i = 0; i < 9; i++) {
      const x = -145 + i * 36;
      const arch = outerArchetypes[(i + 1) % outerArchetypes.length];
      placeClusterBuilding(x, -164 + (rand() - 0.5) * 3, (rand() - 0.5) * 0.12, arch, 0.92 + rand() * 0.12, 80 + i, i % 3 === 0, i % 4 === 0, false);
      placeClusterBuilding(x + 5, 164 + (rand() - 0.5) * 3, (rand() - 0.5) * 0.12, outerArchetypes[(i + 3) % outerArchetypes.length], 0.9 + rand() * 0.14, 100 + i, i % 3 === 1, i % 4 === 2, false);
    }
    for (let i = 0; i < 5; i++) {
      const z = -115 + i * 55;
      placeClusterBuilding(-190 + (rand() - 0.5) * 3, z, Math.PI * 0.5 + (rand() - 0.5) * 0.1, outerArchetypes[(i + 2) % outerArchetypes.length], 0.9 + rand() * 0.12, 120 + i, i % 2 === 0, false, false);
      placeClusterBuilding(190 + (rand() - 0.5) * 3, z + 8, -Math.PI * 0.5 + (rand() - 0.5) * 0.1, outerArchetypes[(i + 4) % outerArchetypes.length], 0.92 + rand() * 0.1, 130 + i, i % 2 === 1, false, false);
    }

    // Tree-lined avenues and small green pockets make the expansion read as a town,
    // rather than a bare road grid. Keep these beyond the outer carriageways.
    for (let i = 0; i < 11; i++) {
      const x = -160 + i * 32;
      const northTree = buildStylizedTree(mats, i % 3 === 0 ? "metro" : "starter", 0.95 + rand() * 0.32, seed + 500 + i);
      northTree.position.set(x, 0, -185 - rand() * 4);
      townGroup.add(northTree);
      const southTree = buildStylizedTree(mats, i % 4 === 0 ? "metro" : "starter", 0.9 + rand() * 0.35, seed + 540 + i);
      southTree.position.set(x + 8, 0, 185 + rand() * 4);
      townGroup.add(southTree);
    }
    for (let i = 0; i < 6; i++) {
      const z = -125 + i * 48;
      const westTree = buildStylizedTree(mats, "starter", 0.9 + rand() * 0.3, seed + 580 + i);
      westTree.position.set(-205 - rand() * 4, 0, z);
      townGroup.add(westTree);
      const eastTree = buildStylizedTree(mats, "metro", 0.9 + rand() * 0.3, seed + 600 + i);
      eastTree.position.set(205 + rand() * 4, 0, z + 8);
      townGroup.add(eastTree);
    }

    // Four neighbourhood pocket parks break up the outer residential blocks.
    const pocketParkCenters: Array<[number, number]> = [
      [-125, -120], [125, -120], [-125, 120], [125, 120],
    ];
    pocketParkCenters.forEach(([px, pz], index) => {
      const park = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.12, 16),
        mats.foliageOlive
      );
      park.position.set(px, 0.06, pz);
      park.receiveShadow = true;
      townGroup.add(park);
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(17, 0.13, 1.35),
        mats.plazaStone
      );
      path.position.set(px, 0.12, pz);
      townGroup.add(path);
      [-7, 7].forEach((offset, treeIndex) => {
        const tree = buildStylizedTree(mats, (index + treeIndex) % 2 ? "metro" : "starter", 0.95 + rand() * 0.2, seed + 700 + index * 10 + treeIndex);
        tree.position.set(px + offset, 0.12, pz + (treeIndex === 0 ? -5 : 5));
        townGroup.add(tree);
      });
      for (let shrubIndex = 0; shrubIndex < 3; shrubIndex++) {
        const shrub = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.65 + rand() * 0.2, 1),
          shrubIndex % 2 ? mats.foliageLush : mats.foliageGold
        );
        shrub.position.set(px - 4 + shrubIndex * 4, 0.55, pz + 5.5);
        shrub.castShadow = true;
        townGroup.add(shrub);
      }
    });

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
    const infrastructureLevel = world.infrastructureLevel;
    const transitLevel = world.transitLevel;
    const workersLevel = world.workersLevel;

    // INFRASTRUCTURE
    const upgradeLampSpots: Array<[number, number]> = [
      [-48, sqBottom + 7], [-20, sqBottom + 7], [18, sqBottom + 7],
      [48, sqBottom + 7], [southInterX - 5, southInterZ + 28],
      [southInterX + 7, southInterZ + 58], [-58, sqTop - 24],
      [58, sqTop - 24],
    ];
    upgradeLampSpots.slice(0, infrastructureLevel * 2).forEach(([x, z], index) => {
      const lamp = buildStreetLamp(mats);
      const placement = getRoadsidePlacement(x, z, index % 2 === 0 ? 1 : -1, 3.4);
      lamp.position.set(placement.x, 0, placement.z);
      lamp.rotation.y = placement.yaw;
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
      cabinetSpots.slice(0, infrastructureLevel - 1).forEach(([x, z], index) => {
        const cabinet = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 1.25, 0.65),
          mats.metalSteel
        );
        const placement = getRoadsidePlacement(x, z, index % 2 === 0 ? -1 : 1, 3.0);
        cabinet.position.set(placement.x, 0.63, placement.z);
        cabinet.castShadow = true;
        townGroup.add(cabinet);
      });
    }

    // Level 4: formal pedestrian crossings and public benches at the main junction.
    if (infrastructureLevel >= 4) {
      // Zebra crossing spans the carriageway only; stripes are perpendicular to traffic.
      for (let i = 0; i < 5; i++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.82, 0.11, 7.0),
          mats.stuccoCream
        );
        stripe.position.set(southInterX - 3.0 + i * 1.5, 0.09, southInterZ);
        townGroup.add(stripe);
      }
      [-1, 1].forEach((side) => {
        const sourceX = sqCenterX + side * 19;
        const placement = getRoadsidePlacement(sourceX, sqBottom + 3.5, side, 3.8);
        const bench = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, 0.18, 0.65),
          mats.woodTimber
        );
        bench.position.set(placement.x, 0.62, placement.z);
        // The bench's long axis is local X; rotate it parallel to the road.
        bench.rotation.y = placement.yaw + Math.PI / 2;
        townGroup.add(bench);
        const legs = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.55, 0.16),
          mats.metalSteel
        );
        legs.position.set(placement.x, 0.3, placement.z);
        legs.rotation.y = placement.yaw + Math.PI / 2;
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
    stopSpots.slice(0, transitLevel).forEach(([x, z], index) => {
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
      const placement = getRoadsidePlacement(x, z, index % 2 === 0 ? 1 : -1, 3.8);
      stop.position.set(placement.x, 0, placement.z);
      // Put the shelter's long side parallel to the road, with its footprint on the verge.
      stop.rotation.y = placement.yaw + Math.PI / 2;
      townGroup.add(stop);
    });

    // Level 3: tram rails follow the actual curved northern road corridor.
    // Segment construction keeps the guideway inside the road instead of extending
    // as a straight 220-unit strip beyond the town's road endpoints.
    if (transitLevel >= 3) {
      const tramCorridor = roadCorridors[6];
      if (tramCorridor) {
        const railOffset = Math.min(1.0, tramCorridor.width * 0.22);
        const points = tramCorridor.points;
        for (let i = 0; i < points.length - 1; i++) {
          const a = points[i];
          const b = points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const length = Math.hypot(dx, dz);
          if (length < 0.1) continue;
          const nx = dz / length;
          const nz = -dx / length;
          const angle = Math.atan2(dx, dz);
          for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(
              new THREE.BoxGeometry(0.16, 0.12, length + 0.08),
              mats.metalSteel
            );
            rail.position.set((a.x + b.x) * 0.5 + nx * railOffset * side, 0.14, (a.z + b.z) * 0.5 + nz * railOffset * side);
            rail.rotation.y = angle;
            townGroup.add(rail);
          }
          if (i % 3 === 0) {
            const sleeper = new THREE.Mesh(
              new THREE.BoxGeometry(2.8, 0.12, 0.34),
              mats.woodTimber
            );
            sleeper.position.set((a.x + b.x) * 0.5, 0.08, (a.z + b.z) * 0.5);
            sleeper.rotation.y = angle;
            townGroup.add(sleeper);
          }
        }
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
    const workerSpots: Array<[number, number, "x" | "z"]> = [
      [-20, sqCenterZ + 0.5, "x"], [15, sqCenterZ + 0.5, "x"],
      [sqCenterX + 1.5, sqTop + 5, "z"], [sqCenterX + 1.5, sqBottom - 5, "z"],
      [-11, sqCenterZ + 0.5, "x"], [7, sqCenterZ + 0.5, "x"],
      [sqCenterX + 1.5, sqCenterZ - 12, "z"], [sqCenterX + 1.5, sqCenterZ + 12, "z"],
      [-17, sqCenterZ + 0.5, "x"], [12, sqCenterZ + 0.5, "x"],
      [sqCenterX + 1.5, sqTop + 11, "z"], [sqCenterX + 1.5, sqBottom - 11, "z"],
    ];
    // Higher worker levels add people to the public square, not just more copies
    // of the same two short loops.
    workerSpots.slice(0, workersLevel * 3).forEach(([x, z, axis], index) => {
      const pedestrian = buildPedestrian(mats, seed + 900 + index * 17);
      pedestrian.position.set(x, 0, z);
      townGroup.add(pedestrian);
      registerPedestrian(pedestrian, seed + index * 101, axis, 7.5);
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
    // Build traffic lanes from the exact sampled centerlines used to render roads.
    // This prevents vehicles from drifting onto hand-written paths that only
    // approximately match the visible street geometry.
    roadCorridors.forEach((road, roadIndex) => {
      const center = new THREE.CatmullRomCurve3(
        road.points.map((point) => point.clone().setY(0.12)),
        false,
        "centripetal"
      );
      center.arcLengthDivisions = 400;

      const laneOffset = Math.min(2.0, road.width * 0.23);
      const createLaneCurve = (offset: number) => {
        const lanePoints: THREE.Vector3[] = [];
        for (let i = 0; i <= 100; i++) {
          const t = i / 100;
          const point = center.getPointAt(t);
          const tangent = center.getTangentAt(t);
          const normal = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
          lanePoints.push(point.addScaledVector(normal, offset));
        }
        const lane = new THREE.CatmullRomCurve3(lanePoints, false, "centripetal");
        lane.arcLengthDivisions = 400;
        return lane;
      };

      ([
        { direction: 1 as const, offset: laneOffset, start: 0.18 + (roadIndex % 3) * 0.17 },
        { direction: -1 as const, offset: -laneOffset, start: 0.82 - (roadIndex % 3) * 0.17 },
      ]).forEach((laneConfig, laneIndex) => {
        const isMainStreet = roadIndex <= 2;
        const isTransitRoute = roadIndex === 6;
        const kind: "pickup" | "scooter" | "bus" | "tram" =
          isTransitRoute && laneIndex === 0
            ? "tram"
            : isMainStreet && roadIndex === 0 && laneIndex === 0
              ? "bus"
              : (roadIndex + laneIndex) % 2 === 0
                ? "pickup"
                : "scooter";
        const curve = createLaneCurve(laneConfig.offset);
        const routeLength = curve.getLength();
        const distance = routeLength * laneConfig.start;
        const point = curve.getPointAt(laneConfig.start);
        const tangent = curve.getTangentAt(laneConfig.start);
        const mesh = buildVehicle(mats, kind);
        mesh.position.copy(point);
        mesh.rotation.y = Math.atan2(
          tangent.x * laneConfig.direction,
          tangent.z * laneConfig.direction
        );
        scene.add(mesh);
        trafficActors.push({
          mesh,
          routeId: `road-${roadIndex}`,
          curve,
          routeLength,
          distance,
          direction: laneConfig.direction,
          speed: kind === "tram" ? 7.8 : kind === "bus" ? 7.0 : kind === "scooter" ? 10.0 : 8.8,
          minKindTier: 1,
          minTransitLevel: kind === "tram" ? 3 : kind === "bus" ? 2 : 0,
        });
      });
    });
  };

  rebuildTown(initialRegion);
  spawnTraffic();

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
    if (callbacks.onInspectLandmark && landmarkHitMeshes.length > 0) {
      const landmarkHits = raycaster.intersectObjects(landmarkHitMeshes, true);
      if (landmarkHits.length > 0) {
        let object: THREE.Object3D | null = landmarkHits[0].object;
        while (object && typeof object.userData.landmarkId !== "string") {
          object = object.parent;
        }
        const landmarkId = object?.userData.landmarkId;
        if (typeof landmarkId === "string") {
          callbacks.onInspectLandmark(landmarkId);
          return;
        }
      }
    }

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
      if (actor.pauseTimer > 0) {
        actor.pauseTimer = Math.max(0, actor.pauseTimer - dt);
        return;
      }

      const target = actor.waypoints[actor.waypointIndex];
      const dx = target.x - actor.mesh.position.x;
      const dz = target.z - actor.mesh.position.z;
      const distance = Math.hypot(dx, dz);

      if (distance < 0.18) {
        actor.waypointIndex = (actor.waypointIndex + 1) % actor.waypoints.length;
        actor.pauseTimer = 0.3 + (Math.sin(actor.walkPhase * 2.3 + actor.waypointIndex) + 1) * 0.55;
      } else {
        const weather = currentWorldProjection.environment.weather;
        const weatherSlowdown = weather === "storm" ? 0.45 : weather === "rain" ? 0.72 : weather === "heatwave" ? 0.82 : weather === "smog" ? 0.9 : 1;
        const step = Math.min(distance, actor.speed * weatherSlowdown * dt);
        actor.mesh.position.x += (dx / distance) * step;
        actor.mesh.position.z += (dz / distance) * step;
        actor.mesh.rotation.y = Math.atan2(dx, dz);
        actor.walkPhase += dt * actor.speed * 5.5;
        const cycle = actor.mesh.userData.walkCycle as
          | { leftArm: THREE.Object3D; rightArm: THREE.Object3D; leftLeg: THREE.Object3D; rightLeg: THREE.Object3D }
          | undefined;
        if (cycle) {
          const swing = Math.sin(actor.walkPhase) * 0.34;
          cycle.leftArm.rotation.x = swing;
          cycle.rightArm.rotation.x = -swing;
          cycle.leftLeg.rotation.x = -swing;
          cycle.rightLeg.rotation.x = swing;
        }
      }
    });

    if (rainField.visible) {
      const positions = rainGeometry.attributes.position as THREE.BufferAttribute;
      const values = positions.array as Float32Array;
      const fallSpeed = currentWorldProjection.environment.weather === "storm" ? 58 : 36;
      for (let i = 0; i < values.length; i += 3) {
        values[i + 1] -= fallSpeed * dt;
        if (values[i + 1] < 0) {
          values[i] = inspector.position.x + (Math.random() - 0.5) * 220;
          values[i + 1] = 55 + Math.random() * 25;
          values[i + 2] = inspector.position.z + (Math.random() - 0.5) * 220;
        }
      }
      positions.needsUpdate = true;
    }

    trafficActors.forEach((actor) => {
      actor.mesh.visible = shouldShowTrafficActor(actor);
      if (!actor.mesh.visible) return;

      // Keep a safety gap from a vehicle ahead in the same route and lane.
      let speedScale = 1;
      for (const other of trafficActors) {
        if (other === actor || !other.mesh.visible) continue;
        if (other.routeId !== actor.routeId || other.direction !== actor.direction) continue;
        let gap = actor.direction > 0
          ? other.distance - actor.distance
          : actor.distance - other.distance;
        if (gap < 0) gap += actor.routeLength;
        if (gap > 0.1 && gap < 10) {
          speedScale = Math.min(speedScale, THREE.MathUtils.clamp((gap - 2.5) / 7.5, 0.12, 1));
        }
      }

      const weather = currentWorldProjection.environment.weather;
      const weatherSlowdown = weather === "storm" ? 0.4 : weather === "rain" ? 0.7 : weather === "heatwave" ? 0.82 : weather === "smog" ? 0.9 : 1;
      const floodSlowdown = currentWorldProjection.environment.floodRisk >= 75 ? 0.55 : 1;
      actor.distance += actor.direction * actor.speed * speedScale * protestSlowdown * weatherSlowdown * floodSlowdown * dt;
      if (actor.distance >= actor.routeLength) {
        actor.distance = actor.routeLength;
        actor.direction = -1;
      } else if (actor.distance <= 0) {
        actor.distance = 0;
        actor.direction = 1;
      }

      const t = THREE.MathUtils.clamp(actor.distance / actor.routeLength, 0, 1);
      const point = actor.curve.getPointAt(t);
      const tangent = actor.curve.getTangentAt(t);
      actor.mesh.position.copy(point);
      actor.mesh.rotation.y = Math.atan2(
        tangent.x * actor.direction,
        tangent.z * actor.direction
      );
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
      const nextSignature = getWorldStateSignature(nextRegion);
      const worldChanged = nextSignature !== worldStateSignature;
      const tierChanged = nextRegion.tier !== currentTier;

      currentRegionState = nextRegion;
      currentWorldProjection = projectRegionToWorld(nextRegion);
      currentTier = nextRegion.tier;
      applyEnvironmentAtmosphere(nextRegion.environment, nextRegion.id);

      if (tierChanged) applyTierAtmosphere(nextRegion.tier);
      applyEnvironmentAtmosphere(nextRegion.environment);
      if (!worldChanged) return;

      // Preserve simulation actor state across a world projection rebuild.
      // Upgrades may change roads/props, but must not teleport living actors
      // back to their spawn points.
      const pedestrianState = pedestrianActors.map((actor) => ({
        x: actor.mesh.position.x,
        z: actor.mesh.position.z,
        rotationY: actor.mesh.rotation.y,
        waypointIndex: actor.waypointIndex,
        walkPhase: actor.walkPhase,
        pauseTimer: actor.pauseTimer,
      }));
      const trafficState = trafficActors.map((actor) => ({
        routeId: actor.routeId,
        direction: actor.direction,
        progress: actor.routeLength > 0 ? actor.distance / actor.routeLength : 0,
      }));

      trafficActors.forEach((actor) => scene.remove(actor.mesh));
      trafficActors.length = 0;
      worldStateSignature = nextSignature;
      rebuildTown(nextRegion);
      spawnTraffic();

      // Pedestrians are recreated with the rebuilt town geometry, then restored
      // to their previous positions and animation state by stable spawn order.
      pedestrianActors.forEach((actor, index) => {
        const previous = pedestrianState[index];
        if (!previous) return;
        actor.mesh.position.set(previous.x, actor.mesh.position.y, previous.z);
        actor.mesh.rotation.y = previous.rotationY;
        actor.waypointIndex = previous.waypointIndex % actor.waypoints.length;
        actor.walkPhase = previous.walkPhase;
        actor.pauseTimer = previous.pauseTimer;
      });

      // Restore each vehicle's normalized route progress and direction. Route
      // lengths may change slightly when an upgrade changes the road projection.
      trafficActors.forEach((actor, index) => {
        const previous = trafficState[index];
        if (!previous || previous.routeId !== actor.routeId) return;
        actor.direction = previous.direction;
        actor.distance = THREE.MathUtils.clamp(previous.progress, 0, 1) * actor.routeLength;
        const t = THREE.MathUtils.clamp(actor.distance / actor.routeLength, 0, 1);
        const point = actor.curve.getPointAt(t);
        const tangent = actor.curve.getTangentAt(t);
        actor.mesh.position.copy(point);
        actor.mesh.rotation.y = Math.atan2(
          tangent.x * actor.direction,
          tangent.z * actor.direction
        );
      });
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
      trafficActors.forEach((actor) => scene.remove(actor.mesh));
      trafficActors.length = 0;
      townHitMeshes.length = 0;
      blockHitMeshes.length = 0;
      scene.remove(prototypeGroup);

      scene.remove(rainField);
      rainGeometry.dispose();
      rainMaterial.dispose();
      renderer.dispose();
      mats.dispose();
    },
  };
}
