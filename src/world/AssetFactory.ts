import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BuildingLevel, CityBlock, CityTier, FacilityType } from "../types/city";
import type { StylizedMaterialSet } from "./MaterialLibrary";
import { buildStylizedTree } from "./TreeAssets";
export { buildStylizedTree };

export const BLOCK_SIZE = 28;

const gltfLoader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group>();
const glbLoading = new Map<string, Promise<THREE.Group | null>>();

function loadGlbTemplate(url: string): Promise<THREE.Group | null> {
  if (glbCache.has(url)) return Promise.resolve(glbCache.get(url)!);
  if (glbLoading.has(url)) return glbLoading.get(url)!;

  const p = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        glbCache.set(url, root);
        resolve(root);
      },
      undefined,
      () => resolve(null)
    );
  });

  glbLoading.set(url, p);
  return p;
}

function attachGlbModel(
  target: THREE.Group,
  fallbackGroup: THREE.Group,
  url: string,
  desiredHeight: number,
  desiredWidth: number | null
) {
  target.userData.disposed = false;
  loadGlbTemplate(url).then((template) => {
    if (!template || target.userData.disposed) return;
    const clone = template.clone(true);
    clone.traverse((child) => {
      child.userData.isSharedGlb = true;
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    const rawBox = new THREE.Box3().setFromObject(clone);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const hScale = rawSize.y > 0.001 ? desiredHeight / rawSize.y : 1;
    const wScale = desiredWidth && rawSize.x > 0.001 ? desiredWidth / rawSize.x : hScale;
    const scale = Math.min(hScale, wScale);

    clone.scale.setScalar(scale);
    clone.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(clone);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    clone.position.x -= center.x;
    clone.position.z -= center.z;
    clone.position.y -= scaledBox.min.y;

    fallbackGroup.visible = false;
    target.add(clone);
  });
}

function shadowMesh<T extends THREE.Object3D>(obj: T, cast = true, receive = true): T {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

export function seededRand(seed: number): () => number {
  let s = (Math.abs(seed) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildStreetLamp(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.8, 8), mats.metalSteel);
  post.position.y = 1.4;
  fallback.add(post);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.22), mats.stuccoCream);
  lantern.position.set(0.16, 2.78, 0);
  fallback.add(lantern);

  g.add(fallback);
  attachGlbModel(g, fallback, "/models/street_lamp.glb", 3.0, 0.6);
  return shadowMesh(g);
}

export function buildPedestrian(
  mats: Pick<
    StylizedMaterialSet,
    | "stuccoCream"
    | "brickWarm"
    | "stuccoSand"
    | "metalSteel"
    | "brickTerracotta"
    | "roofSage"
    | "woodTimber"
    | "slateRoof"
  >,
  seed: number
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(seed);
  const shirts = [
    mats.stuccoCream,
    mats.brickWarm,
    mats.stuccoSand,
    mats.brickTerracotta,
    mats.roofSage,
  ];
  const trousers = [mats.metalSteel, mats.slateRoof];
  const shirtMat = shirts[Math.floor(rand() * shirts.length)];
  const trouserMat = trousers[Math.floor(rand() * trousers.length)];
  const hairMat = rand() > 0.5 ? mats.woodTimber : mats.slateRoof;

  const torso = new THREE.Group();
  torso.position.y = 0.9;
  g.add(torso);

  const chest = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.18, 0.42, 4, 10),
    shirtMat
  );
  chest.position.y = 0.2;
  chest.scale.set(1, 1, 0.8);
  torso.add(chest);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10),
    mats.stuccoCream
  );
  collar.position.y = 0.57;
  torso.add(collar);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.07, 0.13, 8),
    mats.stuccoSand
  );
  neck.position.y = 0.67;
  torso.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), mats.stuccoSand);
  head.position.y = 0.84;
  torso.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairMat
  );
  hair.position.y = 0.9;
  torso.add(hair);

  const arms: THREE.Group[] = [];
  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.25, 1.16, 0);
    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.22, 3, 8),
      shirtMat
    );
    upperArm.position.y = -0.16;
    arm.add(upperArm);

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.047, 0.2, 3, 8),
      shirtMat
    );
    forearm.position.y = -0.45;
    arm.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), mats.stuccoSand);
    hand.position.y = -0.63;
    arm.add(hand);
    g.add(arm);
    arms.push(arm);

    const leg = new THREE.Group();
    leg.position.set(side * 0.11, 0.72, 0);
    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.075, 0.16, 3, 8),
      trouserMat
    );
    thigh.position.y = -0.15;
    leg.add(thigh);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), trouserMat);
    knee.position.y = -0.29;
    leg.add(knee);

    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.22, 3, 8),
      trouserMat
    );
    shin.position.y = -0.47;
    leg.add(shin);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.09, 0.22),
      mats.slateRoof
    );
    shoe.position.set(0, -0.67, 0.05);
    leg.add(shoe);
    g.add(leg);
    legs.push(leg);
  }

  if (rand() > 0.62) {
    const backpack = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.38, 0.14),
      mats.brickTerracotta
    );
    backpack.position.set(0, 1.12, -0.2);
    g.add(backpack);
  }

  g.userData.walkCycle = {
    leftArm: arms[0],
    rightArm: arms[1],
    leftLeg: legs[0],
    rightLeg: legs[1],
    body: torso,
  };

  // Slight variation prevents the crowd from looking like identical clones.
  g.rotation.y = (rand() - 0.5) * 0.8;
  g.scale.setScalar(1.25);
  return shadowMesh(g);
}

export function buildStoneFountain(mats: StylizedMaterialSet, tier: CityTier): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();
  const radius = tier >= 3 ? 3.4 : 2.9;

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.05, 0.42, 24),
    mats.plazaStone
  );
  basin.position.y = 0.21;
  fallback.add(basin);

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.85, radius * 0.85, 0.1, 24),
    mats.waterFountain
  );
  water.position.y = 0.4;
  fallback.add(water);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.32, 1.05, 16),
    mats.plazaStone
  );
  stem.position.y = 0.96;
  fallback.add(stem);

  const upperBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.36, 0.24, 18),
    mats.plazaStone
  );
  upperBowl.position.y = 1.52;
  fallback.add(upperBowl);

  g.add(fallback);
  attachGlbModel(g, fallback, "/models/plaza_fountain.glb", 2.0, radius * 2.0);
  return shadowMesh(g);
}

interface VehicleMaterialPalette {
  paintPickup: THREE.MeshStandardMaterial;
  paintPickupBed: THREE.MeshStandardMaterial;
  paintBus: THREE.MeshStandardMaterial;
  paintBusCream: THREE.MeshStandardMaterial;
  paintTramBody: THREE.MeshStandardMaterial;
  paintTramBand: THREE.MeshStandardMaterial;
  paintScooter: THREE.MeshStandardMaterial;
  paintScooterCream: THREE.MeshStandardMaterial;
  roofDark: THREE.MeshStandardMaterial;
  trimDark: THREE.MeshStandardMaterial;
  bellowsDark: THREE.MeshStandardMaterial;
  glassAuto: THREE.MeshStandardMaterial;
  alloyChrome: THREE.MeshStandardMaterial;
  headlightGlow: THREE.MeshStandardMaterial;
  taillightGlow: THREE.MeshStandardMaterial;
  indicatorAmber: THREE.MeshStandardMaterial;
  ledDisplay: THREE.MeshStandardMaterial;
  riderJacket: THREE.MeshStandardMaterial;
  riderPants: THREE.MeshStandardMaterial;
  riderHelmet: THREE.MeshStandardMaterial;
  riderSkin: THREE.MeshStandardMaterial;
  riderVisor: THREE.MeshStandardMaterial;
}

let cachedVehiclePalette: VehicleMaterialPalette | null = null;

function getVehiclePalette(): VehicleMaterialPalette {
  if (cachedVehiclePalette) return cachedVehiclePalette;
  cachedVehiclePalette = {
    paintPickup: new THREE.MeshStandardMaterial({
      color: "#C9653B",
      roughness: 0.36,
      metalness: 0.18,
    }),
    paintPickupBed: new THREE.MeshStandardMaterial({
      color: "#2E333C",
      roughness: 0.84,
      metalness: 0.1,
    }),
    paintBus: new THREE.MeshStandardMaterial({
      color: "#268276",
      roughness: 0.36,
      metalness: 0.16,
    }),
    paintBusCream: new THREE.MeshStandardMaterial({
      color: "#F2ECE0",
      roughness: 0.44,
      metalness: 0.08,
    }),
    paintTramBody: new THREE.MeshStandardMaterial({
      color: "#EFE6D4",
      roughness: 0.38,
      metalness: 0.12,
    }),
    paintTramBand: new THREE.MeshStandardMaterial({
      color: "#A43830",
      roughness: 0.42,
      metalness: 0.14,
    }),
    paintScooter: new THREE.MeshStandardMaterial({
      color: "#CC4B3A",
      roughness: 0.34,
      metalness: 0.22,
    }),
    paintScooterCream: new THREE.MeshStandardMaterial({
      color: "#EFE7D6",
      roughness: 0.42,
      metalness: 0.08,
    }),
    roofDark: new THREE.MeshStandardMaterial({
      color: "#3E4754",
      roughness: 0.62,
      metalness: 0.22,
    }),
    trimDark: new THREE.MeshStandardMaterial({
      color: "#242830",
      roughness: 0.74,
      metalness: 0.18,
    }),
    bellowsDark: new THREE.MeshStandardMaterial({
      color: "#323640",
      roughness: 0.86,
      metalness: 0.06,
    }),
    glassAuto: new THREE.MeshStandardMaterial({
      color: "#2A475C",
      roughness: 0.1,
      metalness: 0.76,
    }),
    alloyChrome: new THREE.MeshStandardMaterial({
      color: "#BCC6D2",
      roughness: 0.24,
      metalness: 0.86,
    }),
    headlightGlow: new THREE.MeshStandardMaterial({
      color: "#FFF6DA",
      emissive: "#FFE7A0",
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.1,
    }),
    taillightGlow: new THREE.MeshStandardMaterial({
      color: "#DC382E",
      emissive: "#B81D18",
      emissiveIntensity: 0.7,
      roughness: 0.22,
      metalness: 0.1,
    }),
    indicatorAmber: new THREE.MeshStandardMaterial({
      color: "#F39C38",
      emissive: "#D97B16",
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.12,
    }),
    ledDisplay: new THREE.MeshStandardMaterial({
      color: "#F8BD4A",
      emissive: "#E59822",
      emissiveIntensity: 0.8,
      roughness: 0.3,
      metalness: 0.05,
    }),
    riderJacket: new THREE.MeshStandardMaterial({
      color: "#315B70",
      roughness: 0.88,
      metalness: 0.02,
    }),
    riderPants: new THREE.MeshStandardMaterial({
      color: "#303744",
      roughness: 0.92,
      metalness: 0.01,
    }),
    riderHelmet: new THREE.MeshStandardMaterial({
      color: "#E9B94E",
      roughness: 0.4,
      metalness: 0.12,
    }),
    riderSkin: new THREE.MeshStandardMaterial({
      color: "#C98F6B",
      roughness: 0.94,
      metalness: 0,
    }),
    riderVisor: new THREE.MeshStandardMaterial({
      color: "#263D50",
      roughness: 0.16,
      metalness: 0.48,
    }),
  };
  return cachedVehiclePalette;
}

interface LoftStation {
  z: number;
  points: Array<[number, number]>; // Counter-clockwise in XY when viewed from +Z
}

function createLoftedGeometry(
  stations: LoftStation[],
  capRear = true,
  capFront = true
): THREE.BufferGeometry {
  const ringCount = stations.length;
  const ptsPerRing = stations[0]?.points.length ?? 0;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < ringCount; s++) {
    const st = stations[s];
    for (let i = 0; i < ptsPerRing; i++) {
      positions.push(st.points[i][0], st.points[i][1], st.z);
    }
  }

  for (let s = 0; s < ringCount - 1; s++) {
    const baseA = s * ptsPerRing;
    const baseB = (s + 1) * ptsPerRing;
    for (let i = 0; i < ptsPerRing; i++) {
      const next = (i + 1) % ptsPerRing;
      const a = baseA + i;
      const b = baseA + next;
      const c = baseB + next;
      const d = baseB + i;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const addCap = (station: LoftStation, flip: boolean) => {
    let cx = 0;
    let cy = 0;
    for (const [x, y] of station.points) {
      cx += x;
      cy += y;
    }
    cx /= ptsPerRing;
    cy /= ptsPerRing;

    const centerIdx = positions.length / 3;
    positions.push(cx, cy, station.z);
    const ringStart = positions.length / 3;
    for (const [x, y] of station.points) {
      positions.push(x, y, station.z);
    }
    for (let i = 0; i < ptsPerRing; i++) {
      const next = (i + 1) % ptsPerRing;
      if (flip) {
        indices.push(centerIdx, ringStart + next, ringStart + i);
      } else {
        indices.push(centerIdx, ringStart + i, ringStart + next);
      }
    }
  };

  if (capRear && ringCount > 0) addCap(stations[0], true);
  if (capFront && ringCount > 0) addCap(stations[ringCount - 1], false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeRoundedBodyRing(
  halfW: number,
  yBotCenter: number,
  ySkirtOuter: number,
  yBelt: number,
  yRoofEdge: number,
  yRoofCrown: number,
  tumbleIn: number
): Array<[number, number]> {
  const hw = Math.max(0.08, halfW);
  const rw = Math.max(0.06, hw - tumbleIn);
  const yMidSide = ySkirtOuter + (yBelt - ySkirtOuter) * 0.45;
  const yUpper = yBelt + (yRoofEdge - yBelt) * 0.55;
  const yCrownShoulder = yRoofEdge + (yRoofCrown - yRoofEdge) * 0.72;

  return [
    [0, yBotCenter],
    [hw * 0.62, yBotCenter],
    [hw * 0.88, ySkirtOuter],
    [hw * 0.99, yMidSide],
    [hw, yBelt],
    [hw - tumbleIn * 0.48, yUpper],
    [rw, yRoofEdge],
    [rw * 0.52, yCrownShoulder],
    [0, yRoofCrown],
    [-rw * 0.52, yCrownShoulder],
    [-rw, yRoofEdge],
    [-(hw - tumbleIn * 0.48), yUpper],
    [-hw, yBelt],
    [-hw * 0.99, yMidSide],
    [-hw * 0.88, ySkirtOuter],
    [-hw * 0.62, yBotCenter],
  ];
}

function makeHullRing(
  halfW: number,
  yBotCenter: number,
  ySkirtOuter: number,
  yTop: number,
  shoulderInset = 0.04
): Array<[number, number]> {
  const hw = Math.max(0.08, halfW);
  const yLow = ySkirtOuter + (yTop - ySkirtOuter) * 0.35;
  const yShoulder = ySkirtOuter + (yTop - ySkirtOuter) * 0.85;
  return [
    [0, yBotCenter],
    [hw * 0.6, yBotCenter],
    [hw * 0.88, ySkirtOuter],
    [hw * 0.98, yLow],
    [hw, yShoulder],
    [hw - shoulderInset, yTop],
    [0, yTop + 0.02],
    [-(hw - shoulderInset), yTop],
    [-hw, yShoulder],
    [-hw * 0.98, yLow],
    [-hw * 0.88, ySkirtOuter],
    [-hw * 0.6, yBotCenter],
  ];
}

function wheelArchHeightAt(
  z: number,
  axles: Array<{ z: number; r: number }>,
  baseY: number,
  axleY: number
): number {
  let y = baseY;
  for (const axle of axles) {
    const dz = Math.abs(z - axle.z);
    if (dz < axle.r) {
      const arch = axleY + Math.sqrt(Math.max(0, axle.r * axle.r - dz * dz));
      if (arch > y) y = arch;
    }
  }
  return y;
}

function addSampledAxleStations(
  zList: number[],
  axleZ: number,
  archR: number
) {
  [-1, -0.82, -0.5, 0, 0.5, 0.82, 1].forEach((f) => {
    zList.push(Number((axleZ + f * archR).toFixed(3)));
  });
}

function addVehicleWheel(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  pal: VehicleMaterialPalette,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  withHub = true
) {
  const wheel = new THREE.Group();
  wheel.position.set(x, y, z);
  wheel.userData.isVehicleWheel = { radius };

  // Main tire cylinder + slight beveled shoulder rings for chunky stylized silhouette
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width * 0.86, 20),
    mats.rubberTire
  );
  tire.rotation.z = Math.PI / 2;
  wheel.add(tire);

  const sidewall = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, width, 20),
    mats.rubberTire
  );
  sidewall.rotation.z = Math.PI / 2;
  wheel.add(sidewall);

  if (withHub) {
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 16),
      pal.alloyChrome
    );
    rim.rotation.z = Math.PI / 2;
    wheel.add(rim);

    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.44, radius * 0.5, width + 0.032, 12),
      pal.roofDark
    );
    dish.rotation.z = Math.PI / 2;
    wheel.add(dish);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width + 0.048, 10),
      pal.alloyChrome
    );
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);
  }

  target.add(wheel);
}

function addWheelWellAndArch(
  target: THREE.Group,
  pal: VehicleMaterialPalette,
  side: 1 | -1,
  xOuter: number,
  axleY: number,
  axleZ: number,
  archR: number,
  depth: number,
  flareMat: THREE.Material
) {
  // Recessed dark semi-cylindrical wheel-well cavity liner
  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(archR * 0.97, archR * 0.97, depth, 16, 1, false, 0, Math.PI),
    pal.trimDark
  );
  liner.rotation.z = Math.PI / 2;
  liner.position.set(side * (xOuter - depth * 0.5 + 0.01), axleY, axleZ);
  target.add(liner);

  // Sculpted fender flare lip hugging the wheel arch cutout
  const flare = new THREE.Mesh(
    new THREE.TorusGeometry(archR * 1.01, 0.048, 8, 16, Math.PI),
    flareMat
  );
  flare.rotation.y = Math.PI / 2;
  flare.position.set(side * (xOuter + 0.01), axleY, axleZ);
  target.add(flare);
}

function addSideMirror(
  target: THREE.Group,
  pal: VehicleMaterialPalette,
  side: 1 | -1,
  xEdge: number,
  y: number,
  z: number,
  size: [number, number, number]
) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * (xEdge - 0.02), y - 0.06, z),
    new THREE.Vector3(side * (xEdge + 0.11), y - 0.02, z + 0.03),
    new THREE.Vector3(side * (xEdge + 0.13), y + 0.04, z + 0.01),
  ]);
  const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.022, 6, false), pal.trimDark);
  target.add(arm);

  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(size[0] * 0.55, size[0] * 0.55, size[1], 10),
    pal.trimDark
  );
  housing.scale.set(1, 1, size[2] / Math.max(0.05, size[0]));
  housing.position.set(side * (xEdge + 0.13), y + 0.04, z);
  target.add(housing);
}

function buildBusMesh(mats: StylizedMaterialSet, pal: VehicleMaterialPalette): THREE.Group {
  const bus = new THREE.Group();

  const frontAxleZ = 1.72;
  const rearAxleZ = -1.66;
  const wheelR = 0.4;
  const archR = 0.48;
  const axles = [
    { z: frontAxleZ, r: archR },
    { z: rearAxleZ, r: archR },
  ];

  // Collect Z stations including smooth wheel-arch cutouts and tapered rounded nose/tail
  const rawZ = [-2.94, -2.84, -2.6, -2.25, -0.5, 0.7, 2.28, 2.66, 2.86, 2.96];
  addSampledAxleStations(rawZ, rearAxleZ, archR);
  addSampledAxleStations(rawZ, frontAxleZ, archR);
  const hullZ = Array.from(new Set(rawZ)).sort((a, b) => a - b);

  const widthAtZ = (z: number): number => {
    if (z > 2.25) {
      const t = THREE.MathUtils.clamp((z - 2.25) / (2.96 - 2.25), 0, 1);
      return 0.99 - 0.34 * t * t;
    }
    if (z < -2.25) {
      const t = THREE.MathUtils.clamp((-2.25 - z) / (2.94 - 2.25), 0, 1);
      return 0.99 - 0.28 * t * t;
    }
    return 0.99;
  };

  // 1. Sculpted Lower Body Hull with tapered nose/tail & carved wheel arches
  const hullStations: LoftStation[] = hullZ.map((z) => {
    const hw = widthAtZ(z);
    const ySkirt = wheelArchHeightAt(z, axles, 0.3, wheelR);
    const yTop = z > 2.68 ? 1.04 - (z - 2.68) * 0.42 : 1.06;
    const yBotC = z > 2.75 || z < -2.75 ? 0.36 : 0.26;
    return {
      z,
      points: makeHullRing(hw, yBotC, ySkirt, yTop, 0.05),
    };
  });
  bus.add(new THREE.Mesh(createLoftedGeometry(hullStations, true, true), pal.paintBus));

  // Inner dark undercarriage chassis spine
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.2, 5.36),
    pal.trimDark
  );
  chassis.position.set(0, 0.28, 0.0);
  bus.add(chassis);

  // Sculpted wraparound cream beltline stripe following the nose & tail taper
  const stripeZ = [-2.92, -2.65, -2.25, 2.25, 2.68, 2.94];
  const stripeStations: LoftStation[] = stripeZ.map((z) => {
    const hw = widthAtZ(z) + 0.015;
    return {
      z,
      points: [
        [hw, 0.88],
        [hw, 1.01],
        [-hw, 1.01],
        [-hw, 0.88],
      ],
    };
  });
  bus.add(new THREE.Mesh(createLoftedGeometry(stripeStations, true, true), pal.paintBusCream));

  // 2. Recessed Curved Glasshouse Core (sits inset behind pillars & arched roof overhang)
  const glassLoft: LoftStation[] = [
    { z: -2.84, hw: 0.72, topInset: 0.14, yBot: 1.04, yTop: 2.04 },
    { z: -2.62, hw: 0.84, topInset: 0.14, yBot: 1.04, yTop: 2.08 },
    { z: -2.2, hw: 0.92, topInset: 0.13, yBot: 1.04, yTop: 2.1 },
    { z: 2.18, hw: 0.92, topInset: 0.13, yBot: 1.04, yTop: 2.1 },
    { z: 2.52, hw: 0.84, topInset: 0.13, yBot: 1.04, yTop: 2.08 },
    { z: 2.66, hw: 0.78, topInset: 0.12, yBot: 1.03, yTop: 2.02 },
    { z: 2.82, hw: 0.66, topInset: 0.1, yBot: 1.03, yTop: 1.48 },
  ].map((s) => ({
    z: s.z,
    points: [
      [s.hw, s.yBot],
      [s.hw - s.topInset, s.yTop],
      [0, s.yTop + 0.04],
      [-(s.hw - s.topInset), s.yTop],
      [-s.hw, s.yBot],
    ],
  }));
  bus.add(new THREE.Mesh(createLoftedGeometry(glassLoft, true, true), pal.glassAuto));

  // Raked curved front windshield mask & brow header above the sloped glass
  const windshieldStations: LoftStation[] = [
    { z: 2.52, points: makeRoundedBodyRing(0.87, 1.98, 2.02, 2.06, 2.14, 2.24, 0.14) },
    { z: 2.68, points: makeRoundedBodyRing(0.79, 1.92, 1.96, 2.02, 2.1, 2.18, 0.14) },
    { z: 2.82, points: makeRoundedBodyRing(0.68, 1.84, 1.88, 1.95, 2.02, 2.08, 0.12) },
  ];
  bus.add(new THREE.Mesh(createLoftedGeometry(windshieldStations, true, true), pal.paintBus));

  // 3. Curved Arched Dome Roof Cap (smoothly rounds into sides & nose/tail)
  const roofStations: LoftStation[] = [
    { z: -2.9, points: makeRoundedBodyRing(0.68, 1.96, 2.0, 2.04, 2.12, 2.22, 0.14) },
    { z: -2.65, points: makeRoundedBodyRing(0.84, 2.04, 2.06, 2.1, 2.22, 2.34, 0.14) },
    { z: -2.2, points: makeRoundedBodyRing(0.94, 2.06, 2.08, 2.12, 2.28, 2.42, 0.14) },
    { z: 2.18, points: makeRoundedBodyRing(0.94, 2.06, 2.08, 2.12, 2.28, 2.42, 0.14) },
    { z: 2.52, points: makeRoundedBodyRing(0.86, 2.04, 2.06, 2.1, 2.22, 2.34, 0.14) },
    { z: 2.74, points: makeRoundedBodyRing(0.72, 1.94, 1.98, 2.02, 2.12, 2.2, 0.12) },
  ];
  bus.add(new THREE.Mesh(createLoftedGeometry(roofStations, true, true), pal.paintBusCream));

  // Sculpted tumblehome window pillars framing individual inset windows
  const pillarAngle = 0.12;
  [-1, 1].forEach((side) => {
    // Curved/raked A-pillar hugging the windshield corner cleanly
    const aPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.065, 1.0, 8),
      pal.paintBus
    );
    aPillar.position.set(side * 0.75, 1.53, 2.57);
    aPillar.rotation.x = -0.2;
    aPillar.rotation.z = side * pillarAngle;
    bus.add(aPillar);

    // Rear corner D-pillars
    const dPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 1.06, 8),
      pal.paintBus
    );
    dPillar.position.set(side * 0.78, 1.56, -2.66);
    dPillar.rotation.x = 0.12;
    dPillar.rotation.z = side * pillarAngle;
    bus.add(dPillar);
  });

  // Side mullions dividing left & right passenger windows
  [-1.6, -0.82, -0.02, 0.78, 1.58].forEach((mz) => {
    const mullionL = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 1.05, 6),
      pal.paintBus
    );
    mullionL.position.set(-0.89, 1.56, mz);
    mullionL.rotation.z = -pillarAngle;
    bus.add(mullionL);
  });
  [-1.6, -0.9, 0.62, 1.12, 2.02].forEach((mz) => {
    const mullionR = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 1.05, 6),
      pal.paintBus
    );
    mullionR.position.set(0.89, 1.56, mz);
    mullionR.rotation.z = pillarAngle;
    bus.add(mullionR);
  });

  // Curb-side (+X) recessed bi-fold passenger doors
  [1.56, -0.44].forEach((dz) => {
    const doorStep = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.74, 0.72),
      pal.trimDark
    );
    doorStep.position.set(0.91, 0.68, dz);
    bus.add(doorStep);

    const doorGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 1.56, 0.64),
      pal.glassAuto
    );
    doorGlass.position.set(0.93, 1.32, dz);
    doorGlass.rotation.z = 0.06;
    bus.add(doorGlass);

    const doorSeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.62, 6),
      pal.trimDark
    );
    doorSeam.position.set(0.955, 1.32, dz);
    doorSeam.rotation.z = 0.06;
    bus.add(doorSeam);
  });

  // Illuminated LED destination display pod embedded cleanly in front brow
  const destHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.76, 8),
    pal.trimDark
  );
  destHousing.rotation.z = Math.PI / 2;
  destHousing.position.set(0, 1.97, 2.75);
  bus.add(destHousing);

  const destLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.1, 0.06),
    pal.ledDisplay
  );
  destLed.position.set(0, 1.96, 2.81);
  destLed.rotation.x = -0.22;
  bus.add(destLed);

  // Curved wrap-around front and rear bumpers
  const frontBumper = createLoftedGeometry(
    [
      { z: 2.58, points: makeHullRing(0.92, 0.28, 0.28, 0.44, 0.03) },
      { z: 2.82, points: makeHullRing(0.8, 0.28, 0.28, 0.44, 0.03) },
      { z: 2.98, points: makeHullRing(0.62, 0.29, 0.29, 0.43, 0.03) },
    ],
    true,
    true
  );
  bus.add(new THREE.Mesh(frontBumper, pal.trimDark));

  const rearBumper = createLoftedGeometry(
    [
      { z: -2.97, points: makeHullRing(0.68, 0.29, 0.29, 0.44, 0.03) },
      { z: -2.8, points: makeHullRing(0.84, 0.28, 0.28, 0.44, 0.03) },
      { z: -2.56, points: makeHullRing(0.94, 0.28, 0.28, 0.44, 0.03) },
    ],
    true,
    true
  );
  bus.add(new THREE.Mesh(rearBumper, pal.trimDark));

  // Streamlined rooftop HVAC dome & dual fan grilles
  const hvac = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: -1.35, points: makeRoundedBodyRing(0.46, 2.34, 2.36, 2.4, 2.48, 2.54, 0.1) },
        { z: -1.1, points: makeRoundedBodyRing(0.6, 2.34, 2.36, 2.44, 2.54, 2.6, 0.1) },
        { z: 0.35, points: makeRoundedBodyRing(0.6, 2.34, 2.36, 2.44, 2.54, 2.6, 0.1) },
        { z: 0.6, points: makeRoundedBodyRing(0.44, 2.34, 2.36, 2.4, 2.48, 2.54, 0.1) },
      ],
      true,
      true
    ),
    pal.paintBusCream
  );
  bus.add(hvac);

  [-0.7, 0.0].forEach((fz) => {
    const fanGrill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.06, 14),
      pal.roofDark
    );
    fanGrill.position.set(0, 2.58, fz);
    bus.add(fanGrill);
  });

  // Recessed front grille, round projector headlights, amber corners, vertical taillights
  const frontGrille = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.22, 0.08),
    pal.trimDark
  );
  frontGrille.position.set(0, 0.6, 2.94);
  bus.add(frontGrille);

  [-1, 1].forEach((side) => {
    const hlBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12),
      pal.alloyChrome
    );
    hlBezel.rotation.x = Math.PI / 2;
    hlBezel.rotation.z = -side * 0.16;
    hlBezel.position.set(side * 0.56, 0.62, 2.91);
    bus.add(hlBezel);

    const hlLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.095, 12),
      pal.headlightGlow
    );
    hlLens.rotation.x = Math.PI / 2;
    hlLens.rotation.z = -side * 0.16;
    hlLens.position.set(side * 0.56, 0.62, 2.92);
    bus.add(hlLens);

    const cornerInd = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      pal.indicatorAmber
    );
    cornerInd.position.set(side * 0.72, 0.66, 2.84);
    bus.add(cornerInd);

    const tailHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.34, 10),
      pal.taillightGlow
    );
    tailHousing.position.set(side * 0.64, 0.74, -2.89);
    bus.add(tailHousing);

    addSideMirror(bus, pal, side as 1 | -1, 0.88, 1.62, 2.66, [0.1, 0.28, 0.12]);

    // Wheel wells, flared arches, and 4 prominent wheels
    addWheelWellAndArch(bus, pal, side as 1 | -1, 0.99, wheelR, frontAxleZ, archR, 0.34, pal.trimDark);
    addWheelWellAndArch(bus, pal, side as 1 | -1, 0.99, wheelR, rearAxleZ, archR, 0.34, pal.trimDark);
    addVehicleWheel(bus, mats, pal, side * 0.84, wheelR, frontAxleZ, wheelR, 0.3, true);
    addVehicleWheel(bus, mats, pal, side * 0.84, wheelR, rearAxleZ, wheelR, 0.3, true);
  });

  return bus;
}

function buildTramMesh(mats: StylizedMaterialSet, pal: VehicleMaterialPalette): THREE.Group {
  const tram = new THREE.Group();

  const buildDetailedBogie = (target: THREE.Group, zCenter: number, wheelCount: 2 | 4) => {
    const bogie = new THREE.Group();
    bogie.position.set(0, 0, zCenter);

    const wheelR = 0.24;
    const zOffsets = wheelCount === 4 ? [-0.46, 0.46] : [0];
    const frameLen = wheelCount === 4 ? 1.38 : 0.78;

    // Bogie side frames, bolster & coil spring dampers
    [-0.64, 0.64].forEach((bx) => {
      const sideBeam = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.16, frameLen),
        pal.roofDark
      );
      sideBeam.position.set(bx, 0.27, 0);
      bogie.add(sideBeam);

      const spring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.18, 10),
        pal.paintTramBand
      );
      spring.position.set(bx, 0.33, 0);
      bogie.add(spring);
    });

    const bolster = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.14, 0.34),
      pal.trimDark
    );
    bolster.position.set(0, 0.3, 0);
    bogie.add(bolster);

    zOffsets.forEach((wz) => {
      const axleShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 1.24, 8),
        pal.alloyChrome
      );
      axleShaft.rotation.z = Math.PI / 2;
      axleShaft.position.set(0, wheelR, wz);
      bogie.add(axleShaft);

      [-0.56, 0.56].forEach((wx) => {
        addVehicleWheel(bogie, mats, pal, wx, wheelR, wz, wheelR, 0.14, true);
      });
    });

    target.add(bogie);
  };

  const buildTramSection = (isFront: boolean): THREE.Group => {
    const sec = new THREE.Group();
    const dir = isFront ? 1 : -1;

    // Streamlined carriage stations (inner end z = -1.46*dir -> aerodynamic tapered nose z = +1.68*dir)
    const localZ = [-1.46, -0.7, 0.3, 0.96, 1.34, 1.56, 1.68].map((v) => v * dir);
    localZ.sort((a, b) => a - b);

    const widthAtLocalZ = (z: number): number => {
      const distNose = dir > 0 ? z - 0.92 : -0.92 - z;
      if (distNose <= 0) return 0.93;
      const t = THREE.MathUtils.clamp(distNose / (1.68 - 0.92), 0, 1);
      return 0.93 - 0.42 * t * t;
    };

    const topAtLocalZ = (z: number): number => {
      const distNose = dir > 0 ? z - 1.0 : -1.0 - z;
      if (distNose <= 0) return 1.06;
      const t = THREE.MathUtils.clamp(distNose / (1.68 - 1.0), 0, 1);
      return 1.06 - 0.24 * t * t;
    };

    // 1. Lower sculpted passenger hull
    const hullStations: LoftStation[] = localZ.map((z) => {
      const hw = widthAtLocalZ(z);
      const yTop = topAtLocalZ(z);
      const distNose = dir > 0 ? z - 1.2 : -1.2 - z;
      const ySkirt = distNose > 0 ? 0.3 + distNose * 0.16 : 0.34;
      return {
        z,
        points: makeHullRing(hw, ySkirt - 0.04, ySkirt, yTop, 0.05),
      };
    });
    sec.add(new THREE.Mesh(createLoftedGeometry(hullStations, true, true), pal.paintTramBody));

    // Heritage crimson waist band wrapping the curved nose cleanly outside hull skin
    const bandStations: LoftStation[] = localZ.map((z) => {
      const hw = widthAtLocalZ(z) + 0.024;
      const yTop = topAtLocalZ(z) - 0.03;
      return {
        z,
        points: [
          [hw, yTop - 0.24],
          [hw, yTop],
          [-hw, yTop],
          [-hw, yTop - 0.24],
        ],
      };
    });
    sec.add(new THREE.Mesh(createLoftedGeometry(bandStations, true, true), pal.paintTramBand));

    // 2. Recessed tapered glasshouse with curved nose windshield
    const glassZ = [-1.42, 0.92, 1.28, 1.56].map((v) => v * dir).sort((a, b) => a - b);
    const glassStations: LoftStation[] = glassZ.map((z) => {
      const hw = widthAtLocalZ(z) - 0.05;
      const distNose = dir > 0 ? z - 1.0 : -1.0 - z;
      const t = distNose > 0 ? THREE.MathUtils.clamp(distNose / 0.58, 0, 1) : 0;
      const yBot = topAtLocalZ(z) - 0.02;
      const yTop = 2.08 - 0.42 * t;
      return {
        z,
        points: [
          [hw, yBot],
          [hw - 0.12, yTop],
          [0, yTop + 0.04],
          [-(hw - 0.12), yTop],
          [-hw, yBot],
        ],
      };
    });
    sec.add(new THREE.Mesh(createLoftedGeometry(glassStations, true, true), pal.glassAuto));

    // 3. Curved arched carriage roof cap tapering smoothly down at the cab nose
    const roofZ = [-1.46, 0.85, 1.24, 1.48].map((v) => v * dir).sort((a, b) => a - b);
    const roofStations: LoftStation[] = roofZ.map((z) => {
      const hw = widthAtLocalZ(z);
      const distNose = dir > 0 ? z - 0.85 : -0.85 - z;
      const t = distNose > 0 ? THREE.MathUtils.clamp(distNose / 0.63, 0, 1) : 0;
      const yBase = 2.04 - 0.28 * t * t;
      const yCrown = 2.42 - 0.36 * t * t;
      return {
        z,
        points: makeRoundedBodyRing(hw, yBase, yBase + 0.04, yBase + 0.08, yCrown - 0.12, yCrown, 0.15),
      };
    });
    sec.add(new THREE.Mesh(createLoftedGeometry(roofStations, true, true), pal.paintTramBody));

    // Streamlined rooftop equipment cowling
    const roofPod = new THREE.Mesh(
      createLoftedGeometry(
        [
          { z: -1.1 * dir, points: makeRoundedBodyRing(0.46, 2.34, 2.36, 2.42, 2.5, 2.56, 0.1) },
          { z: 0.45 * dir, points: makeRoundedBodyRing(0.46, 2.34, 2.36, 2.42, 2.5, 2.56, 0.1) },
          { z: 0.8 * dir, points: makeRoundedBodyRing(0.32, 2.32, 2.34, 2.38, 2.44, 2.48, 0.08) },
        ].sort((a, b) => a.z - b.z),
        true,
        true
      ),
      pal.roofDark
    );
    sec.add(roofPod);

    // Sculpted side pillars & recessed double sliding doors
    [-1, 1].forEach((side) => {
      [-1.32, -0.52, 0.46, 1.06].forEach((pz) => {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.068, 1.04, 8),
          pal.paintTramBody
        );
        pillar.position.set(side * 0.83, 1.56, pz * dir);
        pillar.rotation.z = side * 0.11;
        sec.add(pillar);
      });

      // Double-leaf recessed passenger door
      const doorGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 1.48, 0.72),
        pal.glassAuto
      );
      doorGlass.position.set(side * 0.86, 1.32, -0.02 * dir);
      doorGlass.rotation.z = side * 0.06;
      sec.add(doorGlass);

      const doorMullion = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 1.52, 6),
        pal.paintTramBand
      );
      doorMullion.position.set(side * 0.88, 1.32, -0.02 * dir);
      doorMullion.rotation.z = side * 0.06;
      sec.add(doorMullion);
    });

    // Illuminated route display embedded cleanly in curved brow + cyclops headlamp
    const routePod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.5, 8),
      pal.trimDark
    );
    routePod.rotation.z = Math.PI / 2;
    routePod.position.set(0, 1.88, 1.38 * dir);
    sec.add(routePod);

    const routeLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.09, 0.06),
      pal.ledDisplay
    );
    routeLed.position.set(0, 1.88, 1.44 * dir);
    routeLed.rotation.x = -dir * 0.28;
    sec.add(routeLed);

    const noseLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12),
      isFront ? pal.headlightGlow : pal.taillightGlow
    );
    noseLamp.rotation.x = Math.PI / 2;
    noseLamp.position.set(0, 0.62, 1.68 * dir);
    sec.add(noseLamp);

    [-0.44, 0.44].forEach((lx) => {
      const sideLamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.09, 10),
        isFront ? pal.headlightGlow : pal.taillightGlow
      );
      sideLamp.rotation.x = Math.PI / 2;
      sideLamp.rotation.y = -dir * Math.sign(lx) * 0.28;
      sideLamp.position.set(lx, 0.6, 1.58 * dir);
      sec.add(sideLamp);
    });

    // Detailed 4-wheel bogie beneath each carriage
    buildDetailedBogie(sec, 0.18 * dir, 4);

    return sec;
  };

  const frontSection = buildTramSection(true);
  frontSection.position.z = 1.76;
  tram.add(frontSection);

  const rearSection = buildTramSection(false);
  rearSection.position.z = -1.76;
  tram.add(rearSection);

  // Articulated arched accordion bellows matching carriage cross-section
  for (let i = -3; i <= 3; i++) {
    const pleatR = i % 2 === 0 ? 0.8 : 0.74;
    const pleat = new THREE.Mesh(
      createLoftedGeometry(
        [
          { z: i * 0.085 - 0.03, points: makeRoundedBodyRing(pleatR, 0.38, 0.42, 1.06, 2.04, 2.34, 0.13) },
          { z: i * 0.085 + 0.03, points: makeRoundedBodyRing(pleatR, 0.38, 0.42, 1.06, 2.04, 2.34, 0.13) },
        ],
        true,
        true
      ),
      i % 2 === 0 ? pal.bellowsDark : pal.trimDark
    );
    tram.add(pleat);
  }

  // Central articulation bogie
  buildDetailedBogie(tram, 0, 2);

  // Ceramic insulators + articulated diamond pantograph on front carriage roof
  const pantoGroup = new THREE.Group();
  pantoGroup.position.set(0, 2.42, 1.25);

  [
    [-0.3, -0.28],
    [0.3, -0.28],
    [-0.3, 0.28],
    [0.3, 0.28],
  ].forEach(([ix, iz]) => {
    const ins = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.065, 0.14, 8),
      pal.paintTramBand
    );
    ins.position.set(ix, 0.07, iz);
    pantoGroup.add(ins);
  });

  const pantoFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.06, 0.72),
    pal.trimDark
  );
  pantoFrame.position.y = 0.14;
  pantoGroup.add(pantoFrame);

  [-0.18, 0.18].forEach((ax) => {
    const lowerArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.03, 0.56, 8),
      pal.paintTramBand
    );
    lowerArm.position.set(ax, 0.36, -0.14);
    lowerArm.rotation.x = -0.64;
    pantoGroup.add(lowerArm);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 0.56, 8),
      pal.alloyChrome
    );
    upperArm.position.set(ax, 0.74, -0.14);
    upperArm.rotation.x = 0.64;
    pantoGroup.add(upperArm);

    // Opposite tension strut completing the classic articulated diamond silhouette
    const backLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.02, 0.52, 6),
      pal.trimDark
    );
    backLower.position.set(ax, 0.36, 0.16);
    backLower.rotation.x = 0.58;
    pantoGroup.add(backLower);

    const backUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.018, 0.52, 6),
      pal.alloyChrome
    );
    backUpper.position.set(ax, 0.72, 0.16);
    backUpper.rotation.x = -0.58;
    pantoGroup.add(backUpper);
  });

  const collectorShoe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 1.18, 8),
    pal.alloyChrome
  );
  collectorShoe.rotation.z = Math.PI / 2;
  collectorShoe.position.set(0, 0.96, 0.01);
  pantoGroup.add(collectorShoe);

  tram.add(pantoGroup);

  return tram;
}

function buildPickupMesh(
  mats: StylizedMaterialSet,
  pal: VehicleMaterialPalette
): THREE.Group {
  const pickup = new THREE.Group();

  const frontAxleZ = 1.24;
  const rearAxleZ = -1.14;
  const wheelR = 0.36;
  const archR = 0.44;
  const axles = [
    { z: frontAxleZ, r: archR },
    { z: rearAxleZ, r: archR },
  ];

  // 1. Sculpted Front Hood + Lower Cab Fender Hull (z = -0.08..+1.94, cleanly meeting bed)
  const frontRawZ = [-0.08, 0.68, 0.92, 1.72, 1.88, 1.94];
  addSampledAxleStations(frontRawZ, frontAxleZ, archR);
  const frontZ = Array.from(new Set(frontRawZ)).sort((a, b) => a - b);

  const frontHullStations: LoftStation[] = frontZ.map((z) => {
    const noseT = THREE.MathUtils.clamp((z - 1.45) / (1.94 - 1.45), 0, 1);
    const hw = 0.87 - 0.13 * noseT * noseT;
    const hoodSlope = z > 0.92 ? THREE.MathUtils.clamp((z - 0.92) / (1.94 - 0.92), 0, 1) : 0;
    const ySkirt = wheelArchHeightAt(z, axles, 0.34, wheelR);
    const yBelt = 1.04 - 0.13 * hoodSlope - 0.06 * noseT * noseT;
    const yCrown = yBelt + (z > 0.95 ? 0.09 * (1 - noseT * 0.65) : 0.03);
    return {
      z,
      points: makeRoundedBodyRing(hw, 0.34, ySkirt, yBelt - 0.05, yBelt, yCrown, 0.09),
    };
  });
  pickup.add(new THREE.Mesh(createLoftedGeometry(frontHullStations, true, true), pal.paintPickup));

  // 2. Sculpted Sloped-Windshield Cab + Curved Roof (z = -0.06..+1.04, y = 1.02..1.66)
  const cabGlassStations: LoftStation[] = [
    { z: -0.06, points: makeRoundedBodyRing(0.81, 1.02, 1.04, 1.06, 1.54, 1.6, 0.14) },
    { z: 0.64, points: makeRoundedBodyRing(0.8, 1.02, 1.04, 1.06, 1.54, 1.6, 0.14) },
    { z: 1.04, points: makeRoundedBodyRing(0.77, 1.0, 1.02, 1.04, 1.12, 1.16, 0.1) },
  ];
  pickup.add(new THREE.Mesh(createLoftedGeometry(cabGlassStations, true, true), pal.glassAuto));

  // Rounded Cab Roof Cap & Corner Pillars framing the recessed glasshouse
  const cabRoofStations: LoftStation[] = [
    { z: -0.08, points: makeRoundedBodyRing(0.72, 1.5, 1.52, 1.55, 1.62, 1.68, 0.1) },
    { z: 0.66, points: makeRoundedBodyRing(0.71, 1.5, 1.52, 1.55, 1.62, 1.68, 0.1) },
    { z: 0.78, points: makeRoundedBodyRing(0.66, 1.44, 1.46, 1.49, 1.55, 1.6, 0.09) },
  ];
  pickup.add(new THREE.Mesh(createLoftedGeometry(cabRoofStations, true, true), pal.paintPickup));

  // Angled A-pillars, B-pillars, and rear cab C-pillars
  [-1, 1].forEach((side) => {
    const aPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.068, 0.66, 8),
      pal.paintPickup
    );
    aPillar.position.set(side * 0.72, 1.29, 0.83);
    aPillar.rotation.x = -0.62;
    aPillar.rotation.z = side * 0.18;
    pickup.add(aPillar);

    const cPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.09, 0.56, 8),
      pal.paintPickup
    );
    cPillar.position.set(side * 0.74, 1.28, -0.02);
    cPillar.rotation.z = side * 0.18;
    pickup.add(cPillar);
  });

  // 3. Recessed Open Cargo Bed with Sculpted Outer Quarter Panels (z = -1.92..-0.06)
  const bedRawZ = [-1.92, -1.78, -0.62, -0.06];
  addSampledAxleStations(bedRawZ, rearAxleZ, archR);
  const bedZ = Array.from(new Set(bedRawZ)).sort((a, b) => a - b);

  // Left and Right outer quarter-wall shells leaving a true open cavity in the middle!
  [-1, 1].forEach((side) => {
    const quarterStations: LoftStation[] = bedZ.map((z) => {
      const tailT = THREE.MathUtils.clamp((-1.62 - z) / (1.92 - 1.62), 0, 1);
      const outerX = 0.87 - 0.08 * tailT * tailT;
      const innerX = 0.7;
      const ySkirt = wheelArchHeightAt(z, axles, 0.34, wheelR);
      const yTop = 1.07 - 0.03 * tailT;
      const yOuterMid = Math.max(0.76, ySkirt + (yTop - ySkirt) * 0.45);
      const rightRing: Array<[number, number]> = [
        [innerX, 0.54],
        [outerX * 0.94, ySkirt],
        [outerX + 0.02, yOuterMid],
        [outerX - 0.02, yTop],
        [innerX - 0.015, yTop],
        [innerX, 0.74],
      ];
      return {
        z,
        points:
          side > 0
            ? rightRing
            : rightRing
                .slice()
                .reverse()
                .map(([x, y]): [number, number] => [-x, y]),
      };
    });
    pickup.add(new THREE.Mesh(createLoftedGeometry(quarterStations, true, true), pal.paintPickup));
  });

  // Inner dark cargo bed floor, inner walls, bulkhead & wheel-well humps
  const bedFloor = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.22, 1.78),
    pal.paintPickupBed
  );
  bedFloor.position.set(0, 0.5, -0.98);
  pickup.add(bedFloor);

  const bulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(1.42, 0.5, 0.1),
    pal.paintPickupBed
  );
  bulkhead.position.set(0, 0.82, -0.1);
  pickup.add(bulkhead);

  [-0.58, 0.58].forEach((hx) => {
    const wheelHump = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.22, 12, 1, false, 0, Math.PI),
      pal.paintPickupBed
    );
    wheelHump.rotation.z = Math.PI / 2;
    wheelHump.position.set(hx, 0.6, rearAxleZ);
    pickup.add(wheelHump);
  });

  // Distinct sculpted rear tailgate with chrome latch & molded top lip
  const tailgate = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: -1.9, points: makeHullRing(0.75, 0.56, 0.58, 1.05, 0.03) },
        { z: -1.75, points: makeHullRing(0.75, 0.56, 0.58, 1.05, 0.03) },
      ],
      true,
      true
    ),
    pal.paintPickup
  );
  pickup.add(tailgate);

  const tailgateLatch = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.08, 0.06),
    pal.alloyChrome
  );
  tailgateLatch.position.set(0, 0.94, -1.9);
  pickup.add(tailgateLatch);

  // Sculpted wrap-around front and rear chrome/steel bumpers
  const frontBumper = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: 1.66, points: makeHullRing(0.86, 0.34, 0.35, 0.5, 0.03) },
        { z: 1.84, points: makeHullRing(0.78, 0.34, 0.35, 0.5, 0.03) },
        { z: 1.98, points: makeHullRing(0.64, 0.35, 0.36, 0.49, 0.03) },
      ],
      true,
      true
    ),
    pal.alloyChrome
  );
  pickup.add(frontBumper);

  const rearBumper = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: -1.98, points: makeHullRing(0.68, 0.35, 0.36, 0.49, 0.03) },
        { z: -1.84, points: makeHullRing(0.81, 0.34, 0.35, 0.5, 0.03) },
        { z: -1.68, points: makeHullRing(0.88, 0.34, 0.35, 0.5, 0.03) },
      ],
      true,
      true
    ),
    pal.alloyChrome
  );
  pickup.add(rearBumper);

  // Chrome-framed slatted front grille + clearly visible proud headlights + amber corner lamps
  const grilleBezel = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: 1.89, points: makeHullRing(0.39, 0.54, 0.55, 0.8, 0.03) },
        { z: 1.97, points: makeHullRing(0.37, 0.55, 0.56, 0.79, 0.03) },
      ],
      true,
      true
    ),
    pal.alloyChrome
  );
  pickup.add(grilleBezel);

  const grilleInsert = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.19, 0.04),
    pal.trimDark
  );
  grilleInsert.position.set(0, 0.67, 1.965);
  pickup.add(grilleInsert);

  [-0.045, 0.045].forEach((gy) => {
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.024, 0.05),
      pal.alloyChrome
    );
    slat.position.set(0, 0.67 + gy, 1.975);
    pickup.add(slat);
  });

  [-1, 1].forEach((side) => {
    const hlBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.105, 0.09, 12),
      pal.alloyChrome
    );
    hlBezel.rotation.x = Math.PI / 2;
    hlBezel.rotation.z = -side * 0.14;
    hlBezel.position.set(side * 0.51, 0.69, 1.91);
    pickup.add(hlBezel);

    const hlLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.105, 12),
      pal.headlightGlow
    );
    hlLens.rotation.x = Math.PI / 2;
    hlLens.rotation.z = -side * 0.14;
    hlLens.position.set(side * 0.51, 0.69, 1.925);
    pickup.add(hlLens);

    const cornerAmber = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 8),
      pal.indicatorAmber
    );
    cornerAmber.scale.set(0.9, 1.1, 0.8);
    cornerAmber.position.set(side * 0.66, 0.69, 1.84);
    pickup.add(cornerAmber);

    const tailLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8),
      pal.taillightGlow
    );
    tailLamp.position.set(side * 0.76, 0.84, -1.87);
    pickup.add(tailLamp);

    addSideMirror(pickup, pal, side as 1 | -1, 0.79, 1.18, 0.76, [0.1, 0.16, 0.09]);

    // Deep wheel wells, flared fenders, and 4 chunky utility wheels
    addWheelWellAndArch(pickup, pal, side as 1 | -1, 0.87, wheelR, frontAxleZ, archR, 0.32, pal.trimDark);
    addWheelWellAndArch(pickup, pal, side as 1 | -1, 0.87, wheelR, rearAxleZ, archR, 0.32, pal.trimDark);
    addVehicleWheel(pickup, mats, pal, side * 0.75, wheelR, frontAxleZ, wheelR, 0.28, true);
    addVehicleWheel(pickup, mats, pal, side * 0.75, wheelR, rearAxleZ, wheelR, 0.28, true);
  });

  return pickup;
}

function buildScooterMesh(mats: StylizedMaterialSet, pal: VehicleMaterialPalette): THREE.Group {
  const scooter = new THREE.Group();

  // 1. Clearly visible front & rear wheels with alloy rims
  addVehicleWheel(scooter, mats, pal, 0, 0.23, 0.54, 0.23, 0.15, true);
  addVehicleWheel(scooter, mats, pal, 0, 0.22, -0.48, 0.22, 0.16, true);

  // Curved wrap-around front mudguard fender & twin telescopic fork tubes
  const frontFender = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.17, 14, 1, false, 0.15, 2.0),
    pal.paintScooter
  );
  frontFender.rotation.z = Math.PI / 2;
  frontFender.position.set(0, 0.23, 0.54);
  scooter.add(frontFender);

  [-0.08, 0.08].forEach((fx) => {
    const forkLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.52, 8),
      pal.alloyChrome
    );
    forkLeg.position.set(fx, 0.44, 0.46);
    forkLeg.rotation.x = -0.3;
    scooter.add(forkLeg);
  });

  // 2. Curved teardrop front leg-shield fairing (lofted smooth contour)
  const shieldStations: LoftStation[] = [
    { z: 0.24, points: makeRoundedBodyRing(0.18, 0.28, 0.3, 0.56, 0.88, 0.94, 0.08) },
    { z: 0.34, points: makeRoundedBodyRing(0.24, 0.3, 0.34, 0.62, 0.9, 0.96, 0.1) },
    { z: 0.46, points: makeRoundedBodyRing(0.21, 0.36, 0.42, 0.64, 0.84, 0.9, 0.09) },
    { z: 0.55, points: makeRoundedBodyRing(0.12, 0.46, 0.5, 0.64, 0.76, 0.8, 0.05) },
  ];
  scooter.add(new THREE.Mesh(createLoftedGeometry(shieldStations, true, true), pal.paintScooter));

  // Cream front crest accent & horn grille on leg shield
  const frontCrest = new THREE.Mesh(
    createLoftedGeometry(
      [
        { z: 0.44, points: makeRoundedBodyRing(0.08, 0.48, 0.5, 0.68, 0.86, 0.9, 0.03) },
        { z: 0.56, points: makeRoundedBodyRing(0.06, 0.48, 0.5, 0.64, 0.78, 0.82, 0.02) },
      ],
      true,
      true
    ),
    pal.paintScooterCream
  );
  scooter.add(frontCrest);

  // 3. Open low step-through floorboard deck (leaves clear U-shaped step-through silhouette)
  const deckStations: LoftStation[] = [
    { z: -0.06, points: makeHullRing(0.2, 0.22, 0.24, 0.3, 0.03) },
    { z: 0.14, points: makeHullRing(0.21, 0.22, 0.24, 0.3, 0.03) },
    { z: 0.32, points: makeHullRing(0.19, 0.24, 0.26, 0.32, 0.03) },
  ];
  scooter.add(new THREE.Mesh(createLoftedGeometry(deckStations, true, true), pal.trimDark));

  // 4. Sculpted Vespa-style bulbous rear body cowl flowing smoothly down into the step-through deck
  const rearCowlStations: LoftStation[] = [
    { z: -0.75, points: makeRoundedBodyRing(0.1, 0.44, 0.46, 0.54, 0.6, 0.63, 0.04) },
    { z: -0.58, points: makeRoundedBodyRing(0.22, 0.34, 0.38, 0.54, 0.66, 0.69, 0.08) },
    { z: -0.34, points: makeRoundedBodyRing(0.26, 0.28, 0.32, 0.52, 0.67, 0.7, 0.09) },
    { z: -0.1, points: makeRoundedBodyRing(0.22, 0.24, 0.27, 0.44, 0.62, 0.66, 0.08) },
    { z: 0.04, points: makeRoundedBodyRing(0.15, 0.23, 0.25, 0.34, 0.45, 0.48, 0.05) },
    { z: 0.14, points: makeRoundedBodyRing(0.11, 0.23, 0.24, 0.28, 0.32, 0.34, 0.03) },
  ];
  scooter.add(new THREE.Mesh(createLoftedGeometry(rearCowlStations, true, true), pal.paintScooter));

  // Exposed upswept chrome exhaust muffler on right side (+X)
  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.048, 0.48, 10),
    pal.alloyChrome
  );
  exhaust.rotation.x = Math.PI / 2 + 0.16;
  exhaust.position.set(0.16, 0.27, -0.45);
  scooter.add(exhaust);

  // 5. Contoured saddle seat (rider scoop + slightly raised rear pillion) + chrome grab rail
  const seatStations: LoftStation[] = [
    { z: -0.64, points: makeRoundedBodyRing(0.13, 0.66, 0.68, 0.75, 0.81, 0.84, 0.05) },
    { z: -0.42, points: makeRoundedBodyRing(0.16, 0.66, 0.68, 0.74, 0.8, 0.83, 0.06) },
    { z: -0.2, points: makeRoundedBodyRing(0.15, 0.63, 0.65, 0.71, 0.76, 0.79, 0.05) },
    { z: -0.05, points: makeRoundedBodyRing(0.11, 0.58, 0.6, 0.65, 0.69, 0.72, 0.04) },
  ];
  scooter.add(new THREE.Mesh(createLoftedGeometry(seatStations, true, true), pal.trimDark));

  const grabRailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 0.71, -0.58),
    new THREE.Vector3(-0.11, 0.73, -0.7),
    new THREE.Vector3(0, 0.74, -0.73),
    new THREE.Vector3(0.11, 0.73, -0.7),
    new THREE.Vector3(0.12, 0.71, -0.58),
  ]);
  scooter.add(new THREE.Mesh(new THREE.TubeGeometry(grabRailCurve, 10, 0.016, 6, false), pal.alloyChrome));

  // 6. Curved tubular handlebars, nacelle, clear mini-visor, headlight, taillight & mirrors
  const nacelle = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 12, 10),
    pal.paintScooter
  );
  nacelle.scale.set(1.15, 0.82, 1.05);
  nacelle.position.set(0, 1.0, 0.3);
  scooter.add(nacelle);

  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, 1.02, 0.22),
    new THREE.Vector3(-0.18, 1.04, 0.3),
    new THREE.Vector3(0, 1.03, 0.32),
    new THREE.Vector3(0.18, 1.04, 0.3),
    new THREE.Vector3(0.34, 1.02, 0.22),
  ]);
  scooter.add(new THREE.Mesh(new THREE.TubeGeometry(barCurve, 12, 0.022, 8, false), pal.alloyChrome));

  [-1, 1].forEach((side) => {
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8),
      pal.trimDark
    );
    grip.rotation.z = Math.PI / 2;
    grip.rotation.y = side * 0.36;
    grip.position.set(side * 0.29, 1.02, 0.24);
    scooter.add(grip);

    const stalk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6),
      pal.alloyChrome
    );
    stalk.position.set(side * 0.22, 1.11, 0.29);
    stalk.rotation.z = -side * 0.28;
    scooter.add(stalk);

    const mirrorDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10),
      pal.trimDark
    );
    mirrorDisk.rotation.x = Math.PI / 2;
    mirrorDisk.position.set(side * 0.26, 1.19, 0.28);
    scooter.add(mirrorDisk);
  });

  // Round chrome-ring headlight + clear flyscreen + ruby rear tail lamp
  const hlRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.08, 14),
    pal.alloyChrome
  );
  hlRim.rotation.x = Math.PI / 2;
  hlRim.position.set(0, 0.99, 0.4);
  scooter.add(hlRim);

  const headlight = new THREE.Mesh(
    new THREE.SphereGeometry(0.072, 12, 10),
    pal.headlightGlow
  );
  headlight.position.set(0, 0.99, 0.42);
  scooter.add(headlight);

  const taillight = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 10, 8),
    pal.taillightGlow
  );
  taillight.scale.set(1.2, 0.85, 0.7);
  taillight.position.set(0, 0.56, -0.74);
  scooter.add(taillight);

  // 7. Seated rider, parented to the scooter so it follows every movement and turn.
  const rider = new THREE.Group();

  const addRiderSegment = (
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    material: THREE.Material
  ) => {
    const direction = new THREE.Vector3().subVectors(end, start);
    const segmentLength = direction.length();
    const segment = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, Math.max(0.04, segmentLength - radius * 2), 4, 8),
      material
    );
    segment.position.copy(start).add(end).multiplyScalar(0.5);
    segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    rider.add(segment);
  };

  // Hips sit on the saddle; the torso leans slightly forward toward the bars.
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.18, 0.3, 5, 10),
    pal.riderJacket
  );
  torso.position.set(0, 1.12, -0.23);
  torso.rotation.x = 0.2;
  rider.add(torso);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.075, 0.14, 10),
    pal.riderSkin
  );
  neck.position.set(0, 1.4, -0.16);
  rider.add(neck);

  // Head, bright helmet shell and dark front visor read clearly at the game's camera height.
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), pal.riderSkin);
  face.scale.set(0.88, 1, 0.9);
  face.position.set(0, 1.51, -0.075);
  rider.add(face);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), pal.riderHelmet);
  helmet.scale.set(1.02, 0.9, 1.08);
  helmet.position.set(0, 1.61, -0.15);
  rider.add(helmet);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 10), pal.riderVisor);
  visor.scale.set(0.94, 0.48, 0.32);
  visor.position.set(0, 1.535, 0.025);
  rider.add(visor);

  // Bent legs: thighs angle forward from the saddle, with shoes resting on the deck.
  ([-1, 1] as const).forEach((side) => {
    const hip = new THREE.Vector3(side * 0.11, 0.87, -0.34);
    const knee = new THREE.Vector3(side * 0.16, 0.55, -0.04);
    const ankle = new THREE.Vector3(side * 0.16, 0.29, 0.13);

    addRiderSegment(hip, knee, 0.075, pal.riderPants);
    addRiderSegment(knee, ankle, 0.065, pal.riderPants);

    const kneeJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      pal.riderPants
    );
    kneeJoint.position.copy(knee);
    rider.add(kneeJoint);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.11, 0.24),
      pal.trimDark
    );
    shoe.position.set(side * 0.16, 0.245, 0.22);
    rider.add(shoe);
  });

  // Arms bend naturally forward; gloved hands meet the existing handlebar grips.
  ([-1, 1] as const).forEach((side) => {
    const shoulder = new THREE.Vector3(side * 0.15, 1.24, -0.22);
    const elbow = new THREE.Vector3(side * 0.235, 1.13, -0.015);
    const hand = new THREE.Vector3(side * 0.29, 1.03, 0.235);

    addRiderSegment(shoulder, elbow, 0.055, pal.riderJacket);
    addRiderSegment(elbow, hand, 0.045, pal.riderJacket);

    const elbowJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      pal.riderJacket
    );
    elbowJoint.position.copy(elbow);
    rider.add(elbowJoint);

    const glove = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 10, 8),
      pal.trimDark
    );
    glove.position.copy(hand);
    rider.add(glove);
  });

  scooter.add(rider);
  return scooter;
}

export function buildVehicle(
  mats: StylizedMaterialSet,
  kind: "scooter" | "pickup" | "bus" | "tram"
): THREE.Group {
  const g = new THREE.Group();
  const pal = getVehiclePalette();

  let body: THREE.Group;
  if (kind === "pickup") {
    // Render the redesigned procedural pickup directly so legacy /models/vehicle_pickup.glb
    // does not overwrite it; loadGlbTemplate/attachGlbModel remain intact for other assets.
    body = buildPickupMesh(mats, pal);
  } else if (kind === "scooter") {
    body = buildScooterMesh(mats, pal);
  } else if (kind === "bus") {
    body = buildBusMesh(mats, pal);
  } else {
    body = buildTramMesh(mats, pal);
  }

  const wheels: Array<{ obj: THREE.Object3D; radius: number }> = [];
  body.traverse((child) => {
    const wheelMeta = child.userData.isVehicleWheel as { radius?: number } | undefined;
    if (wheelMeta && typeof wheelMeta.radius === "number") {
      wheels.push({ obj: child, radius: wheelMeta.radius });
    }
  });

  g.add(body);
  g.userData.wheels = wheels;
  g.userData.chassis = body;

  return shadowMesh(g);
}

function addPitchedRoof(
  target: THREE.Group,
  width: number,
  depth: number,
  height: number,
  yBase: number,
  roofMat: THREE.Material
) {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });
  geom.rotateY(-Math.PI / 2);
  geom.translate(hw, yBase, 0);

  target.add(new THREE.Mesh(geom, roofMat));

  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.1, 0.14, 0.22),
    roofMat
  );
  ridge.position.set(0, yBase + height + 0.04, 0);
  target.add(ridge);
}

function addFacadeTrim(
  target: THREE.Group,
  w: number,
  d: number,
  h: number,
  mats: StylizedMaterialSet,
  isShop: boolean,
  floorsOverride?: number
) {
  // Continuous plinth and corner pilasters establish a stronger architectural silhouette.
  const pilasterGeo = new THREE.BoxGeometry(0.2, h, 0.2);
  [
    [-w / 2 + 0.1, -d / 2 + 0.1],
    [w / 2 - 0.1, -d / 2 + 0.1],
    [-w / 2 + 0.1, d / 2 - 0.1],
    [w / 2 - 0.1, d / 2 - 0.1],
  ].forEach(([px, pz]) => {
    const pilaster = new THREE.Mesh(pilasterGeo, mats.stuccoCream);
    pilaster.position.set(px, h / 2, pz);
    target.add(pilaster);
  });

  const addWindow = (
    face: "front" | "back" | "left" | "right",
    along: number,
    y: number,
    width: number
  ) => {
    const height = Math.min(1.08, Math.max(0.76, h * 0.22));
    const rotationY =
      face === "back" ? Math.PI : face === "right" ? Math.PI / 2 : face === "left" ? -Math.PI / 2 : 0;
    const baseX = face === "right" ? w / 2 + 0.055 : face === "left" ? -w / 2 - 0.055 : along;
    const baseZ = face === "front" ? d / 2 + 0.055 : face === "back" ? -d / 2 - 0.055 : along;

    const addPanel = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      localX: number,
      localY: number,
      localZ: number
    ) => {
      const panel = new THREE.Mesh(geometry, material);
      const offset = new THREE.Vector3(localX, localY, localZ);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotationY);
      panel.position.set(baseX + offset.x, y + offset.y, baseZ + offset.z);
      panel.rotation.y = rotationY;
      target.add(panel);
    };

    addPanel(new THREE.BoxGeometry(width + 0.18, height + 0.18, 0.14), mats.stuccoCream, 0, 0, 0);
    addPanel(new THREE.BoxGeometry(width, height, 0.075), isShop || h < 6.4 ? mats.warmWindowGlow : mats.glassWindow, 0, 0, 0.075);
    addPanel(new THREE.BoxGeometry(0.045, height, 0.09), mats.stuccoSand, 0, 0, 0.13);
    addPanel(new THREE.BoxGeometry(width + 0.24, 0.1, 0.25), mats.slateRoof, 0, -height / 2 - 0.1, 0.08);
  };

  const floors = floorsOverride ?? (h >= 7.2 ? 3 : h >= 3.2 ? 2 : 1);
  const rows =
    floors === 1
      ? [h * 0.43]
      : floors === 2
        ? [h * 0.28, h * 0.72]
        : [h * 0.2, h * 0.48, h * 0.76];

  // Front and rear windows, plus windows on both side elevations.
  rows.forEach((y) => {
    const frontOffset = Math.min(w * 0.27, w / 2 - 0.8);
    addWindow("front", -frontOffset, y, Math.min(0.92, w * 0.17));
    addWindow("front", frontOffset, y, Math.min(0.92, w * 0.17));
    addWindow("back", -frontOffset, y, Math.min(0.92, w * 0.17));
    addWindow("back", frontOffset, y, Math.min(0.92, w * 0.17));
    addWindow("left", 0, y, Math.min(0.82, d * 0.18));
    addWindow("right", 0, y, Math.min(0.82, d * 0.18));
  });

  // Recessed front entrance with surround, handle and stone threshold.
  const doorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(isShop ? 1.75 : 1.28, 2.12, 0.18),
    mats.stuccoCream
  );
  doorFrame.position.set(0, 1.08, d / 2 + 0.075);
  target.add(doorFrame);

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(isShop ? 1.52 : 0.98, 1.9, 0.12),
    mats.woodTimber
  );
  door.position.set(0, 0.98, d / 2 + 0.18);
  target.add(door);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.06), mats.monumentBrass);
  handle.position.set(isShop ? 0.55 : 0.34, 1.0, d / 2 + 0.26);
  target.add(handle);

  const step = new THREE.Mesh(new THREE.BoxGeometry(isShop ? 2.0 : 1.55, 0.16, 0.5), mats.plazaStone);
  step.position.set(0, 0.12, d / 2 + 0.28);
  target.add(step);

  if (!isShop) {
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.72), mats.slateRoof);
    canopy.position.set(0, 2.22, d / 2 + 0.34);
    target.add(canopy);
  } else {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.48, 0.16), mats.woodTimber);
    sign.position.set(0, Math.min(h - 0.45, 2.35), d / 2 + 0.16);
    target.add(sign);
  }

  // Projecting balcony and rail detail distinguish larger apartments and civic buildings.
  if (h >= 7.2) {
    const balconyY = Math.min(h - 2.7, 4.0);
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.16, 1.0), mats.plazaStone);
    balcony.position.set(0, balconyY, d / 2 + 0.42);
    target.add(balcony);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.075, 0.075), mats.metalSteel);
    rail.position.set(0, balconyY + 0.62, d / 2 + 0.84);
    target.add(rail);

    for (let i = 0; i < 7; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.56, 0.07), mats.metalSteel);
      post.position.set(-w * 0.31 + i * (w * 0.62 / 6), balconyY + 0.36, d / 2 + 0.84);
      target.add(post);
    }
  }
}

export type TownBuildingArchetype =
  | "house_stucco"
  | "house_brick"
  | "house_cottage"
  | "house_modern"
  | "brick_tall"
  | "flat_block"
  | "shop_awning"
  | "civic_hall"
  | "luxury_villa";

export function buildTownBuilding(
  archetype: TownBuildingArchetype,
  mats: StylizedMaterialSet,
  seed: number,
  scaleMult = 1
): THREE.Group {
  const rand = seededRand(seed);
  const group = new THREE.Group();
  const fallback = new THREE.Group();

  const isTallBrick = archetype === "brick_tall";
  const isFlatBlock = archetype === "flat_block";
  const isShop = archetype === "shop_awning";
  const isCivic = archetype === "civic_hall";
  const isLuxuryVilla = archetype === "luxury_villa";
  const isCottage = archetype === "house_cottage";
  const isModernHouse = archetype === "house_modern";

  const w =
    (isCivic
      ? 11.4
      : isTallBrick
        ? 9.6
        : isLuxuryVilla
          ? 10.2
          : isCottage
            ? 6.6 + rand() * 0.7
            : isModernHouse
              ? 8.2 + rand() * 0.8
              : isFlatBlock
                ? 9.2
                : 7.4 + rand() * 1.8) * scaleMult;
  const d =
    (isCivic
      ? 9.4
      : isTallBrick
        ? 8.6
        : isLuxuryVilla
          ? 8.6
          : isCottage
            ? 6.0 + rand() * 0.6
            : isModernHouse
              ? 7.2 + rand() * 0.8
              : isFlatBlock
                ? 8.0
                : 6.8 + rand() * 1.5) * scaleMult;
  const h =
    (isCivic
      ? 7.8 + rand() * 2.0
      : isTallBrick
        ? 9.0 + rand() * 2.6
        : isLuxuryVilla
          ? 5.9
          : isCottage
            ? 3.2 + rand() * 0.6
            : isModernHouse
              ? 4.0 + rand() * 0.7
              : isFlatBlock
                ? 3.9 + rand() * 1.8
                : 3.7 + rand() * 2.0) * scaleMult;

  const wallMat =
    archetype === "house_brick" || isTallBrick
      ? mats.brickWarm
      : isCivic
        ? mats.stuccoSand
        : isLuxuryVilla
          ? mats.stuccoCream
          : isFlatBlock || isModernHouse
            ? rand() > 0.45
              ? mats.stuccoSand
              : mats.sidewalkConcrete
            : mats.stuccoCream;

  const roofChoices = [
    mats.brickTerracotta,
    mats.roofSage,
    mats.roofSlateBlue,
    mats.roofCedar,
  ];
  const roofMat =
    isTallBrick || isCivic
      ? mats.slateRoof
      : roofChoices[Math.abs(Math.floor(seed)) % roofChoices.length];
  const roofSlopeH = (1.15 + rand() * 0.45) * scaleMult;

  const bodyHeight = isLuxuryVilla ? h * 0.62 : h;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyHeight, d), wallMat);
  body.position.y = bodyHeight / 2;
  fallback.add(body);

  if (isLuxuryVilla) {
    const upperHeight = h - bodyHeight;
    const upper = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.64, upperHeight, d * 0.66),
      mats.stuccoSand
    );
    upper.position.set(-w * 0.07, bodyHeight + upperHeight / 2, -d * 0.08);
    fallback.add(upper);

    const garageWing = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.34, bodyHeight * 0.7, d * 0.52),
      mats.stuccoCream
    );
    garageWing.position.set(w * 0.33, bodyHeight * 0.35, d * 0.16);
    fallback.add(garageWing);
  }

  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.38, 0.26, d + 0.38),
    mats.plazaStone
  );
  foundation.position.y = 0.13;
  fallback.add(foundation);

  addFacadeTrim(
    fallback,
    w,
    d,
    h,
    mats,
    isShop,
    isLuxuryVilla ? 2 : isCottage ? 1 : undefined
  );

  if (isLuxuryVilla) {
    // Covered entrance portico.
    [-2.25, 2.25].forEach((x) => {
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13 * scaleMult, 0.16 * scaleMult, 2.65 * scaleMult, 12),
        mats.stuccoSand
      );
      column.position.set(x * scaleMult, 1.45 * scaleMult, d / 2 + 0.46 * scaleMult);
      fallback.add(column);
    });

    const porticoRoof = new THREE.Mesh(
      new THREE.BoxGeometry(5.7 * scaleMult, 0.2 * scaleMult, 1.45 * scaleMult),
      mats.slateRoof
    );
    porticoRoof.position.set(0, 2.82 * scaleMult, d / 2 + 0.57 * scaleMult);
    fallback.add(porticoRoof);

    // Upper-floor balcony with a contrasting metal balustrade.
    const balconyY = bodyHeight + 0.05 * scaleMult;
    const balcony = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58, 0.16 * scaleMult, 1.05 * scaleMult),
      mats.plazaStone
    );
    balcony.position.set(-w * 0.04, balconyY, d / 2 + 0.45 * scaleMult);
    fallback.add(balcony);

    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58, 0.075 * scaleMult, 0.075 * scaleMult),
      mats.monumentBrass
    );
    topRail.position.set(-w * 0.04, balconyY + 0.88 * scaleMult, d / 2 + 0.88 * scaleMult);
    fallback.add(topRail);

    for (let i = 0; i < 7; i++) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.075 * scaleMult, 0.82 * scaleMult, 0.075 * scaleMult),
        mats.metalSteel
      );
      post.position.set(-w * 0.33 + i * (w * 0.58 / 6), balconyY + 0.46 * scaleMult, d / 2 + 0.88 * scaleMult);
      fallback.add(post);
    }

    // Segmented garage door with a raised frame.
    const garageFrame = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.26, 1.92 * scaleMult, 0.18 * scaleMult),
      mats.stuccoSand
    );
    garageFrame.position.set(w * 0.31, 1.02 * scaleMult, d / 2 + 0.09 * scaleMult);
    fallback.add(garageFrame);

    const garageDoor = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.23, 1.72 * scaleMult, 0.1 * scaleMult),
      mats.slateRoof
    );
    garageDoor.position.set(w * 0.31, 0.98 * scaleMult, d / 2 + 0.2 * scaleMult);
    fallback.add(garageDoor);

    for (let i = 0; i < 4; i++) {
      const groove = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.225, 0.035 * scaleMult, 0.035 * scaleMult),
        mats.metalSteel
      );
      groove.position.set(w * 0.31, (0.48 + i * 0.34) * scaleMult, d / 2 + 0.27 * scaleMult);
      fallback.add(groove);
    }

    // Deep overhang and planted rooftop accent.
    const roofOverhang = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.55 * scaleMult, 0.18 * scaleMult, d + 0.55 * scaleMult),
      mats.slateRoof
    );
    roofOverhang.position.y = h - 0.06 * scaleMult;
    fallback.add(roofOverhang);

    const roofPlanter = new THREE.Mesh(
      new THREE.BoxGeometry(2.0 * scaleMult, 0.42 * scaleMult, 0.72 * scaleMult),
      mats.woodTimber
    );
    roofPlanter.position.set(-w * 0.25, h + 0.18 * scaleMult, -d * 0.22);
    fallback.add(roofPlanter);

    const roofPlant = buildShrubCluster(mats, seed + 211);
    roofPlant.scale.setScalar(0.72 * scaleMult);
    roofPlant.position.set(-w * 0.25, h + 0.4 * scaleMult, -d * 0.22);
    fallback.add(roofPlant);
  }

  if (isFlatBlock || isLuxuryVilla || isModernHouse) {
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.28, 0.3, d + 0.28),
      isLuxuryVilla ? mats.slateRoof : mats.sidewalkConcrete
    );
    parapet.position.y = h + 0.15;
    fallback.add(parapet);
    if (isModernHouse) {
      const solarPanel = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, 0.08, d * 0.32),
        mats.solarPanel
      );
      solarPanel.position.set(w * 0.2, h + 0.23, -d * 0.16);
      solarPanel.rotation.x = -0.12;
      fallback.add(solarPanel);
    }
  } else {
    addPitchedRoof(fallback, w + 0.36, d + 0.36, roofSlopeH, h, roofMat);
    // Warm chimney & cozy front dormer window on residential pitched roofs
    if (archetype === "house_stucco" || archetype === "house_brick" || isCottage) {
      const chimney = new THREE.Mesh(
        new THREE.BoxGeometry(0.62 * scaleMult, 1.45 * scaleMult, 0.62 * scaleMult),
        mats.brickWarm
      );
      chimney.position.set(-w * 0.26, h + roofSlopeH * 0.65, -d * 0.18);
      fallback.add(chimney);

      const dormerBody = new THREE.Mesh(
        new THREE.BoxGeometry(1.45 * scaleMult, 0.92 * scaleMult, 1.25 * scaleMult),
        mats.stuccoCream
      );
      dormerBody.position.set(w * 0.08, h + roofSlopeH * 0.42, d * 0.22);
      fallback.add(dormerBody);

      const dormerWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.75 * scaleMult, 0.56 * scaleMult, 0.12 * scaleMult),
        mats.warmWindowGlow
      );
      dormerWindow.position.set(w * 0.08, h + roofSlopeH * 0.42, d * 0.22 + 0.64 * scaleMult);
      fallback.add(dormerWindow);

      const dormerRoof = new THREE.Mesh(
        new THREE.ConeGeometry(1.06 * scaleMult, 0.64 * scaleMult, 4),
        roofMat
      );
      dormerRoof.rotation.y = Math.PI / 4;
      dormerRoof.position.set(w * 0.08, h + roofSlopeH * 0.42 + 0.72 * scaleMult, d * 0.22);
      fallback.add(dormerRoof);
    }
  }

  if (isCottage) {
    const bay = new THREE.Mesh(
      new THREE.BoxGeometry(1.65 * scaleMult, 1.05 * scaleMult, 0.42 * scaleMult),
      mats.stuccoSand
    );
    bay.position.set(-w * 0.2, 1.12 * scaleMult, d / 2 + 0.18 * scaleMult);
    fallback.add(bay);

    const bayGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.35 * scaleMult, 0.72 * scaleMult, 0.08 * scaleMult),
      mats.glassWindow
    );
    bayGlass.position.set(-w * 0.2, 1.16 * scaleMult, d / 2 + 0.41 * scaleMult);
    fallback.add(bayGlass);
  }

  if (isModernHouse) {
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58, 0.72 * scaleMult, 0.14 * scaleMult),
      mats.glassTower
    );
    ribbon.position.set(
      -w * 0.08,
      Math.min(h - 1.1 * scaleMult, 2.55 * scaleMult),
      d / 2 + 0.11 * scaleMult
    );
    fallback.add(ribbon);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, 0.12 * scaleMult, 0.9 * scaleMult),
      mats.sidewalkConcrete
    );
    canopy.position.set(0, h * 0.52, d / 2 + 0.43 * scaleMult);
    fallback.add(canopy);
  }

  if (archetype === "house_stucco" || archetype === "house_brick" || isCottage) {
    [-w * 0.27, w * 0.27].forEach((fx, idx) => {
      const planter = new THREE.Mesh(
        new THREE.BoxGeometry(0.95 * scaleMult, 0.22 * scaleMult, 0.32 * scaleMult),
        mats.woodTimber
      );
      planter.position.set(fx, h * 0.28, d / 2 + 0.22);
      fallback.add(planter);

      const bloom = new THREE.Mesh(
        new THREE.BoxGeometry(0.84 * scaleMult, 0.18 * scaleMult, 0.24 * scaleMult),
        idx % 2 === 0 ? mats.flowerRose : mats.flowerMarigold
      );
      bloom.position.set(fx, h * 0.28 + 0.14 * scaleMult, d / 2 + 0.22);
      fallback.add(bloom);
    });
  }

  if (isShop) {
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.68, 0.16, 1.1),
      seed % 2 === 0 ? mats.busLaneTeal : roofMat
    );
    awning.position.set(0, 1.9 * scaleMult, d / 2 + 0.48);
    awning.rotation.x = 0.22;
    fallback.add(awning);
  }

  group.add(fallback);

  return shadowMesh(group);
}

export function buildFlowerBed(mats: StylizedMaterialSet, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.26, 0.9), mats.woodTimber);
  box.position.y = 0.13;
  g.add(box);

  const soil = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.12, 0.68), mats.hedgeGreen);
  soil.position.y = 0.24;
  g.add(soil);

  for (let i = -2; i <= 2; i++) {
    const mat = (i + seed) % 2 === 0 ? mats.flowerRose : mats.flowerMarigold;
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), mat);
    bloom.position.set(i * 0.44, 0.38, (i % 2) * 0.08);
    g.add(bloom);
  }
  return shadowMesh(g);
}

export function buildGardenHedge(mats: StylizedMaterialSet, length = 3.2): THREE.Group {
  const g = new THREE.Group();
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(length, 0.68, 0.56), mats.hedgeGreen);
  hedge.position.y = 0.34;
  g.add(hedge);
  return shadowMesh(g);
}

export function buildPlaygroundSet(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const frameA = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.1, 8), mats.metalSteel);
  frameA.position.set(-1.1, 1.0, 0);
  frameA.rotation.z = -0.18;
  g.add(frameA);

  const frameB = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.1, 8), mats.metalSteel);
  frameB.position.set(1.1, 1.0, 0);
  frameB.rotation.z = 0.18;
  g.add(frameB);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 8), mats.flowerMarigold);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.92, 0);
  g.add(bar);

  [-0.45, 0.45].forEach((sx) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.32), mats.brickTerracotta);
    seat.position.set(sx, 0.65, 0);
    g.add(seat);
  });

  // Mini slide beside the swings
  const slideRamp = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.1, 2.0), mats.roofSlateBlue);
  slideRamp.position.set(2.3, 0.85, 0.4);
  slideRamp.rotation.x = 0.55;
  g.add(slideRamp);

  const slideTower = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, 0.8), mats.woodTimber);
  slideTower.position.set(2.3, 0.7, -0.45);
  g.add(slideTower);

  return shadowMesh(g);
}

export function buildTownPond(mats: StylizedMaterialSet, radius = 2.6): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.35, radius + 0.45, 0.24, 20), mats.plazaStone);
  rim.position.y = 0.12;
  g.add(rim);

  const water = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.28, 20), mats.waterFountain);
  water.position.y = 0.15;
  g.add(water);
  return shadowMesh(g);
}

export function buildParkBench(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.56), mats.woodTimber);
  seat.position.y = 0.42;
  g.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 0.1), mats.woodTimber);
  back.position.set(0, 0.7, -0.23);
  back.rotation.x = -0.14;
  g.add(back);

  [-0.68, 0.68].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.5), mats.metalSteel);
    leg.position.set(lx, 0.21, 0);
    g.add(leg);
  });

  return shadowMesh(g);
}

export function buildShrubCluster(mats: StylizedMaterialSet, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(seed);
  for (let i = 0; i < 3; i++) {
    const r = 0.42 + rand() * 0.22;
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 1),
      i === 1 ? mats.foliageOlive : mats.foliageLush
    );
    bush.scale.set(1.25, 0.78, 1.15);
    bush.position.set((i - 1) * 0.55, r * 0.55, (rand() - 0.5) * 0.35);
    g.add(bush);
  }
  return shadowMesh(g);
}

export function buildFacilityBuilding(
  facility: Exclude<FacilityType, "none">,
  mats: StylizedMaterialSet,
  seed: number,
  tier: CityTier,
  hasSolarRoof: boolean,
  facilityLevel: BuildingLevel = 1
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(seed);

  // Subtle paved sidewalk / courtyard apron unifying the 22x22 parcel footprint
  const parcelApron = new THREE.Mesh(
    new THREE.BoxGeometry(20.6, 0.08, 20.6),
    facility === "park" ? mats.foliageLush : mats.sidewalkConcrete
  );
  parcelApron.position.y = 0.04;
  g.add(parcelApron);

  switch (facility) {
    case "road": {
      const roadBed = new THREE.Mesh(
        new THREE.BoxGeometry(19.2, 0.1, 19.2),
        mats.asphaltRoad
      );
      roadBed.position.y = 0.08;
      g.add(roadBed);

      const stripeX = new THREE.Mesh(
        new THREE.BoxGeometry(16.0, 0.12, 0.6),
        mats.crosswalkStripe
      );
      stripeX.position.y = 0.09;
      g.add(stripeX);

      const stripeZ = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.12, 16.0),
        mats.crosswalkStripe
      );
      stripeZ.position.y = 0.09;
      g.add(stripeZ);

      const lamp = buildStreetLamp(mats);
      lamp.position.set(6.2, 0.1, 6.2);
      g.add(lamp);
      break;
    }
    case "housing": {
      if (facilityLevel >= 3) {
        // Upscale European-inspired manor and grand courtyard estate (no high-rises).
        const estateLawn = new THREE.Mesh(
          new THREE.BoxGeometry(18.6, 0.12, 18.6),
          mats.foliageOlive
        );
        estateLawn.position.y = 0.08;
        g.add(estateLawn);

        const villaA = buildTownBuilding("luxury_villa", mats, seed + 301, 0.72);
        villaA.position.set(-4.8, 0.1, -4.6);
        g.add(villaA);

        const villaB = buildTownBuilding("luxury_villa", mats, seed + 337, 0.65);
        villaB.position.set(4.8, 0.1, 4.6);
        villaB.rotation.y = Math.PI;
        g.add(villaB);

        const courtyardFountain = buildStoneFountain(mats, tier);
        courtyardFountain.scale.setScalar(0.65);
        courtyardFountain.position.set(0, 0.1, 0);
        g.add(courtyardFountain);

        const pathA = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.09, 4.2),
          mats.plazaStone
        );
        pathA.position.set(-3.5, 0.13, -3.5);
        pathA.rotation.y = -Math.PI / 4;
        g.add(pathA);

        const pathB = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.09, 4.2),
          mats.plazaStone
        );
        pathB.position.set(3.5, 0.13, 3.5);
        pathB.rotation.y = -Math.PI / 4;
        g.add(pathB);

        const gardenTreeA = buildStylizedTree(mats, "metro", 0.82, seed + 353);
        gardenTreeA.position.set(0, 0.1, -7.5);
        g.add(gardenTreeA);

        const gardenTreeB = buildStylizedTree(mats, "gold", 0.75, seed + 359);
        gardenTreeB.position.set(7.5, 0.1, 0);
        g.add(gardenTreeB);
      } else if (facilityLevel >= 2) {
        // Level 3 luxury-villa enclave.
        const estateLawn = new THREE.Mesh(
          new THREE.BoxGeometry(18.6, 0.12, 18.6),
          mats.foliageOlive
        );
        estateLawn.position.y = 0.08;
        g.add(estateLawn);

        const villaA = buildTownBuilding("luxury_villa", mats, seed + 301, 0.66);
        villaA.position.set(-5.6, 0.1, -5.4);
        g.add(villaA);

        const villaB = buildTownBuilding("luxury_villa", mats, seed + 337, 0.59);
        villaB.position.set(5.5, 0.1, 5.4);
        villaB.rotation.y = Math.PI;
        g.add(villaB);

        const poolDeck = new THREE.Mesh(
          new THREE.BoxGeometry(5.35, 0.18, 4.2),
          mats.plazaStone
        );
        poolDeck.position.set(0, 0.18, 0);
        g.add(poolDeck);

        const poolWater = new THREE.Mesh(
          new THREE.BoxGeometry(4.75, 0.08, 3.55),
          mats.waterFountain
        );
        poolWater.position.set(0, 0.31, 0);
        g.add(poolWater);

        const pathA = new THREE.Mesh(
          new THREE.BoxGeometry(1.55, 0.09, 4.15),
          mats.plazaStone
        );
        pathA.position.set(-4.2, 0.13, -4.2);
        pathA.rotation.y = -Math.PI / 4;
        g.add(pathA);

        const pathB = new THREE.Mesh(
          new THREE.BoxGeometry(1.45, 0.09, 4.0),
          mats.plazaStone
        );
        pathB.position.set(4.2, 0.13, 4.2);
        pathB.rotation.y = -Math.PI / 4;
        g.add(pathB);

        const gardenTreeA = buildStylizedTree(mats, "metro", 0.78, seed + 353);
        gardenTreeA.position.set(0, 0.1, -7.9);
        g.add(gardenTreeA);

        const gardenTreeB = buildStylizedTree(mats, "gold", 0.7, seed + 359);
        gardenTreeB.position.set(7.9, 0.1, -0.4);
        g.add(gardenTreeB);

        [
          [-8.0, 7.8],
          [8.0, -7.8],
          [-8.0, -0.2],
          [0.1, 8.0],
        ].forEach(([x, z], index) => {
          const hedge = buildShrubCluster(mats, seed + 370 + index);
          hedge.scale.set(0.8, 0.65, 0.8);
          hedge.position.set(x, 0.1, z);
          g.add(hedge);
        });
      } else if (tier >= 3) {
        // Higher-tier residential districts stay low-rise: varied homes and villas,
        // never apartment towers. Metropolis density comes from compact neighbourhoods.
        const yard = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.12, 17.8), mats.foliageOlive);
        yard.position.y = 0.08;
        g.add(yard);

        const homeA = buildTownBuilding("luxury_villa", mats, seed + 1, 0.78);
        homeA.position.set(-4.6, 0.1, -3.5);
        g.add(homeA);

        const homeB = buildTownBuilding("house_brick", mats, seed + 19, 0.82);
        homeB.position.set(4.8, 0.1, 3.6);
        homeB.rotation.y = Math.PI;
        g.add(homeB);

        const homeC = buildTownBuilding("house_stucco", mats, seed + 37, 0.76);
        homeC.position.set(4.8, 0.1, -4.6);
        g.add(homeC);

        const tree = buildStylizedTree(mats, "metro", 1.05, seed + 71);
        tree.position.set(-4.6, 0.1, 5.4);
        g.add(tree);
      } else {
        // Starter neighbourhood: three varied homes with a shared lawn and garden paths.
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.12, 18.6), mats.foliageOlive);
        lawn.position.y = 0.08;
        g.add(lawn);

        const walkPath = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 18.6), mats.plazaStone);
        walkPath.position.set(0, 0.09, 0);
        g.add(walkPath);

        const h1 = buildTownBuilding(seed % 2 === 0 ? "house_stucco" : "house_brick", mats, seed + 3, 0.82);
        h1.position.set(-5.2, 0.1, -4.6);
        h1.rotation.y = Math.PI / 2;
        g.add(h1);

        const h2 = buildTownBuilding(seed % 2 === 0 ? "house_brick" : "house_stucco", mats, seed + 11, 0.8);
        h2.position.set(5.2, 0.1, -3.8);
        h2.rotation.y = -Math.PI / 2;
        g.add(h2);

        const h3 = buildTownBuilding("house_stucco", mats, seed + 29, 0.84);
        h3.position.set(-4.8, 0.1, 4.8);
        h3.rotation.y = Math.PI / 2;
        g.add(h3);

        const t1 = buildStylizedTree(mats, "starter", 1.05, seed + 41);
        t1.position.set(5.2, 0.1, 5.2);
        g.add(t1);

        const t2 = buildStylizedTree(mats, "gold", 0.85, seed + 53);
        t2.position.set(2.4, 0.1, 6.2);
        g.add(t2);

        const yardFlowers = buildFlowerBed(mats, seed + 67);
        yardFlowers.position.set(4.5, 0.12, 1.6);
        g.add(yardFlowers);

        const frontHedge = buildGardenHedge(mats, 3.6);
        frontHedge.position.set(-5.0, 0.12, 8.6);
        g.add(frontHedge);
      }

      if (facilityLevel === 2) {
        const annex = buildTownBuilding("flat_block", mats, seed + 83, 0.78);
        annex.position.set(4.9, 0.1, 4.9);
        g.add(annex);

        const pergola = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 2.6), mats.woodTimber);
        pergola.position.set(-1.0, 2.2, 5.6);
        g.add(pergola);
      }
      break;
    }
    case "market": {
      if (facilityLevel >= 3 && tier >= 3) {
        // Bustling City & Metropolis commercial glass tower above lively street-level market arcade
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.plazaStone);
        plaza.position.y = 0.08;
        g.add(plaza);

        const podium = new THREE.Mesh(new THREE.BoxGeometry(15.2, 3.2, 14.4), mats.stuccoCream);
        podium.position.set(0, 1.7, 0);
        g.add(podium);

        const retailAwning = new THREE.Mesh(
          new THREE.BoxGeometry(15.6, 0.25, 1.6),
          mats.busLaneTeal
        );
        retailAwning.position.set(0, 2.5, 7.6);
        retailAwning.rotation.x = 0.18;
        g.add(retailAwning);

        const towerH = tier >= 4 ? 17.5 + rand() * 5.5 : 11.2 + rand() * 2.8;
        const officeCore = new THREE.Mesh(
          new THREE.BoxGeometry(9.6, towerH, 8.8),
          mats.skylineGlass
        );
        officeCore.position.set(0, 3.3 + towerH / 2, -0.8);
        g.add(officeCore);

        // Limestone corner ribs + brass horizontal mullions for crisp urban scale
        [-4.7, 4.7].forEach((rx) => {
          [-5.1, 3.5].forEach((rz) => {
            const rib = new THREE.Mesh(
              new THREE.BoxGeometry(0.55, towerH + 0.4, 0.55),
              mats.stuccoCream
            );
            rib.position.set(rx, 3.3 + towerH / 2, rz);
            g.add(rib);
          });
        });
        const floorBands = Math.floor(towerH / 2.8);
        for (let f = 0; f < floorBands; f++) {
          const trim = new THREE.Mesh(
            new THREE.BoxGeometry(9.86, 0.2, 9.06),
            f % 2 === 0 ? mats.monumentBrass : mats.stuccoCream
          );
          trim.position.set(0, 4.8 + f * 2.7, -0.8);
          g.add(trim);
        }

        const crownSpire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.45, 3.2, 8),
          mats.monumentBrass
        );
        crownSpire.position.set(0, 3.3 + towerH + 1.6, -0.8);
        g.add(crownSpire);

        const treeA = buildStylizedTree(mats, "metro", 0.9, seed + 88);
        treeA.position.set(-7.6, 0.12, 7.6);
        g.add(treeA);
        const treeB = buildStylizedTree(mats, "gold", 0.85, seed + 89);
        treeB.position.set(7.6, 0.12, 7.6);
        g.add(treeB);
      } else {
        // Corner neighborhood market terrace with 2 shopfronts, stalls & trees
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.plazaStone);
        plaza.position.y = 0.08;
        g.add(plaza);

        const shopA = buildTownBuilding("shop_awning", mats, seed + 7, 0.92);
        shopA.position.set(-4.5, 0.1, -4.0);
        g.add(shopA);

        const shopB = buildTownBuilding("shop_awning", mats, seed + 23, 0.82);
        shopB.position.set(4.8, 0.1, -3.2);
        shopB.rotation.y = -Math.PI / 2;
        g.add(shopB);

        // Market stalls & umbrellas in front terrace
        [
          [-4.2, 4.5, mats.brickTerracotta],
          [0.4, 5.2, mats.busLaneTeal],
          [4.5, 4.4, mats.monumentBrass],
        ].forEach(([sx, sz, canopyMat]) => {
          const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 1.3), mats.woodTimber);
          counter.position.set(sx as number, 0.52, sz as number);
          g.add(counter);

          const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.75, 6), canopyMat as THREE.Material);
          canopy.position.set(sx as number, 1.85, sz as number);
          g.add(canopy);
        });

        const tree = buildStylizedTree(mats, "metro", 0.95, seed + 61);
        tree.position.set(-7.2, 0.1, 6.8);
        g.add(tree);

        if (facilityLevel >= 2) {
          const arcade = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.8, 3.6), mats.glassTower);
          arcade.position.set(0.5, 1.5, 0.4);
          g.add(arcade);
          const arcadeRoof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.24, 4.2), mats.monumentBrass);
          arcadeRoof.position.set(0.5, 3.0, 0.4);
          g.add(arcadeRoof);
        }
        if (facilityLevel >= 3) {
          const grandHall = buildTownBuilding("civic_hall", mats, seed + 97, 0.72);
          grandHall.position.set(-4.4, 0.1, 4.8);
          g.add(grandHall);
          const signPost = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.8, 0.4), mats.monumentBrass);
          signPost.position.set(6.8, 2.0, 5.4);
          g.add(signPost);
        }
      }
      break;
    }

    case "workshop": {
      // Industrial craft yard with sawtooth hall, chimneys, cargo crates & pickup
      const yard = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.12, 19.2), mats.slateRoof);
      yard.position.y = 0.08;
      g.add(yard);

      const hall = new THREE.Mesh(new THREE.BoxGeometry(11.8, 4.6, 8.6), mats.brickWarm);
      hall.position.set(-2.2, 2.4, -3.2);
      g.add(hall);

      // Sawtooth industrial roof bays
      for (let i = -1; i <= 1; i++) {
        const saw = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 8.8), mats.slateRoof);
        saw.position.set(-2.2 + i * 3.8, 5.1, -3.2);
        saw.rotation.z = 0.22;
        g.add(saw);
      }

      // Twin industrial vents / stacks
      [-5.6, -3.2].forEach((sx) => {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 5.2, 12), mats.metalSteel);
        stack.position.set(sx, 6.2, -5.8);
        g.add(stack);
      });

      // Loading bay dock & crates
      const bay = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.2, 3.2), mats.sidewalkConcrete);
      bay.position.set(5.4, 0.7, -2.2);
      g.add(bay);

      [
        [4.8, 1.8, -1.6],
        [6.1, 1.8, -2.6],
        [5.3, 2.7, -2.1],
      ].forEach(([cx, cy, cz]) => {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), mats.woodTimber);
        crate.position.set(cx, cy, cz);
        g.add(crate);
      });

      const pickup = buildVehicle(mats, "pickup");
      pickup.position.set(3.8, 0.14, 5.2);
      pickup.rotation.y = Math.PI * 0.35;
      g.add(pickup);

      if (facilityLevel >= 2) {
        const annexHall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.8, 5.6), mats.brickWarm);
        annexHall.position.set(-4.8, 2.0, 4.4);
        g.add(annexHall);
        const craneBeam = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 0.52), mats.monumentBrass);
        craneBeam.position.set(4.2, 5.2, 1.2);
        g.add(craneBeam);
      }
      if (facilityLevel >= 3) {
        const tallStack = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 7.6, 12), mats.metalSteel);
        tallStack.position.set(-0.6, 7.0, -5.8);
        g.add(tallStack);
        const stackCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.45, 12), mats.monumentBrass);
        stackCollar.position.set(-0.6, 10.2, -5.8);
        g.add(stackCollar);
        const cargoBay = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.6, 4.2), mats.slateRoof);
        cargoBay.position.set(5.4, 1.4, 4.8);
        g.add(cargoBay);
      }
      break;
    }

    case "clinic": {
      // Modern white & glass medical center with ambulance bay & rooftop red cross helipad
      const grounds = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.12, 18.6), mats.foliageLush);
      grounds.position.y = 0.08;
      g.add(grounds);

      const driveApron = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.14, 7.2), mats.plazaStone);
      driveApron.position.set(0, 0.09, 5.4);
      g.add(driveApron);

      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(13.2, 6.8, 7.6), mats.clinicWhite);
      mainWing.position.set(-0.6, 3.5, -2.4);
      g.add(mainWing);

      const glassAtrium = new THREE.Mesh(new THREE.BoxGeometry(5.2, 5.6, 3.6), mats.glassTower);
      glassAtrium.position.set(-0.6, 2.9, 2.1);
      g.add(glassAtrium);

      const upperCore = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.6, 5.4), mats.clinicWhite);
      upperCore.position.set(-0.6, 8.2, -2.4);
      g.add(upperCore);

      // Ambulance bay canopy
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.35, 3.6), mats.slateRoof);
      canopy.position.set(5.6, 3.1, 2.8);
      g.add(canopy);
      const canopyPost = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.0, 8), mats.metalSteel);
      canopyPost.position.set(7.4, 1.5, 4.1);
      g.add(canopyPost);

      // Rooftop red-cross emblem + helipad circle
      const helipad = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 0.22, 24), mats.slateRoof);
      helipad.position.set(-0.6, 9.6, -2.4);
      g.add(helipad);

      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 0.72), mats.clinicCrimson);
      crossH.position.set(-0.6, 9.75, -2.4);
      g.add(crossH);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 2.4), mats.clinicCrimson);
      crossV.position.set(-0.6, 9.75, -2.4);
      g.add(crossV);

      // Facade cross sign
      const fCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.22), mats.clinicCrimson);
      fCrossH.position.set(-0.6, 6.2, 3.9);
      g.add(fCrossH);
      const fCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 0.22), mats.clinicCrimson);
      fCrossV.position.set(-0.6, 6.2, 3.9);
      g.add(fCrossV);

      const tree = buildStylizedTree(mats, "metro", 1.0, seed + 13);
      tree.position.set(-7.5, 0.12, 6.4);
      g.add(tree);

      const clinicFlowers = buildFlowerBed(mats, seed + 19);
      clinicFlowers.position.set(-5.2, 0.12, 8.2);
      g.add(clinicFlowers);

      if (facilityLevel >= 2) {
        const eastWing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.4, 8.6), mats.clinicWhite);
        eastWing.position.set(6.4, 2.8, -1.6);
        g.add(eastWing);
        const glassStripe = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.8, 6.2), mats.glassTower);
        glassStripe.position.set(6.4, 3.6, -1.6);
        g.add(glassStripe);
      }
      if (facilityLevel >= 3) {
        const medicalTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 4.6), mats.glassTower);
        medicalTower.position.set(-0.6, 11.0, -2.4);
        g.add(medicalTower);
        const topPad = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.22, 24), mats.slateRoof);
        topPad.position.set(-0.6, 12.7, -2.4);
        g.add(topPad);
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12), mats.clinicCrimson);
        beacon.position.set(-0.6, 13.0, -2.4);
        g.add(beacon);
      }
      break;
    }

    case "school": {
      // Brick civic school campus with clock cupola, courtyard flagpole & play yard
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.foliageOlive);
      lawn.position.y = 0.08;
      g.add(lawn);

      const courtyard = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.14, 7.6), mats.plazaStone);
      courtyard.position.set(-2.5, 0.09, 5.2);
      g.add(courtyard);

      // Main brick academic hall + flanking wings
      const mainHall = new THREE.Mesh(new THREE.BoxGeometry(12.6, 5.4, 6.4), mats.brickWarm);
      mainHall.position.set(-1.4, 2.8, -3.6);
      g.add(mainHall);
      const roofGroup = new THREE.Group();
      addPitchedRoof(roofGroup, 13.0, 6.8, 1.8, 5.5, mats.slateRoof);
      roofGroup.position.set(-1.4, 0, -3.6);
      g.add(roofGroup);

      // Stone portico entrance & clock cupola
      const portico = new THREE.Mesh(new THREE.BoxGeometry(3.8, 4.2, 1.6), mats.stuccoCream);
      portico.position.set(-1.4, 2.2, 0.2);
      g.add(portico);

      const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.88, 2.2, 8), mats.stuccoCream);
      cupola.position.set(-1.4, 8.2, -3.6);
      g.add(cupola);
      const bellRoof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 8), mats.monumentBrass);
      bellRoof.position.set(-1.4, 9.9, -3.6);
      g.add(bellRoof);

      // Flagpole in front courtyard
      const flagpole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.8, 8), mats.metalSteel);
      flagpole.position.set(-5.8, 2.5, 5.8);
      g.add(flagpole);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.08), mats.busLaneTeal);
      flag.position.set(-5.15, 4.4, 5.8);
      g.add(flag);

      // Paved sports court on side yard
      const court = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.15, 7.6), mats.brickTerracotta);
      court.position.set(6.0, 0.09, 4.8);
      g.add(court);

      const tree = buildStylizedTree(mats, "starter", 1.1, seed + 31);
      tree.position.set(6.8, 0.12, -5.6);
      g.add(tree);

      if (facilityLevel >= 2) {
        const libraryWing = new THREE.Mesh(new THREE.BoxGeometry(4.8, 4.6, 6.4), mats.stuccoCream);
        libraryWing.position.set(6.2, 2.4, -2.6);
        g.add(libraryWing);
        const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.glassTower);
        skyDome.position.set(6.2, 4.7, -2.6);
        g.add(skyDome);
      }
      if (facilityLevel >= 3) {
        const upperHall = new THREE.Mesh(new THREE.BoxGeometry(9.6, 2.6, 4.8), mats.brickWarm);
        upperHall.position.set(-1.4, 6.9, -3.6);
        g.add(upperHall);
        const bleachers = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 6.6), mats.woodTimber);
        bleachers.position.set(8.6, 0.75, 4.8);
        g.add(bleachers);
      }
      break;
    }

    case "water_plant": {
      const concretePad = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.sidewalkConcrete);
      concretePad.position.y = 0.08;
      g.add(concretePad);

      const pumpHouse = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.4, 5.6), mats.stuccoCream);
      pumpHouse.position.set(-4.8, 1.8, -3.6);
      g.add(pumpHouse);

      const tank1 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.2, 24), mats.sidewalkConcrete);
      tank1.position.set(3.8, 1.2, -3.8);
      g.add(tank1);
      const water1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 2.3, 24), mats.waterFountain);
      water1.position.set(3.8, 1.22, -3.8);
      g.add(water1);

      const tank2 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 2.0, 24), mats.sidewalkConcrete);
      tank2.position.set(3.8, 1.1, 4.2);
      g.add(tank2);
      const water2 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 2.1, 24), mats.waterFountain);
      water2.position.set(3.8, 1.12, 4.2);
      g.add(water2);

      // Elevated municipal water tower
      const towerLegs = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 5.2, 6), mats.metalSteel);
      towerLegs.position.set(-4.5, 2.7, 4.2);
      g.add(towerLegs);
      const towerBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.6, 2.4, 16), mats.waterFountain);
      towerBowl.position.set(-4.5, 6.2, 4.2);
      g.add(towerBowl);

      if (facilityLevel >= 2) {
        const tank3 = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 2.4, 24), mats.sidewalkConcrete);
        tank3.position.set(-5.2, 1.3, -7.2);
        g.add(tank3);
        const water3 = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 2.5, 24), mats.waterFountain);
        water3.position.set(-5.2, 1.32, -7.2);
        g.add(water3);
      }
      if (facilityLevel >= 3) {
        const upperTowerLegs = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 3.2, 6), mats.metalSteel);
        upperTowerLegs.position.set(-4.5, 8.6, 4.2);
        g.add(upperTowerLegs);
        const crownCap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.6, 16), mats.busLaneTeal);
        crownCap.position.set(-4.5, 10.9, 4.2);
        g.add(crownCap);
      }
      break;
    }

    case "solar_array": {
      const gravelPad = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.outskirtsSoil);
      gravelPad.position.y = 0.08;
      g.add(gravelPad);

      const subStation = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.5, 4.2), mats.metalSteel);
      subStation.position.set(-5.6, 1.35, -5.2);
      g.add(subStation);

      const battery = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.9, 2.2), mats.busLaneTeal);
      battery.position.set(-5.6, 1.05, 0.4);
      g.add(battery);

      for (let r = -1; r <= 1; r++) {
        for (let c = 0; c <= 1; c++) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.3, 8), mats.metalSteel);
          post.position.set(c * 5.8 + 0.6, 0.7, r * 5.2);
          g.add(post);

          const panel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.16, 3.2), mats.solarPanel);
          panel.position.set(c * 5.8 + 0.6, 1.55, r * 5.2);
          panel.rotation.x = 0.36;
          g.add(panel);
        }
      }

      if (facilityLevel >= 2) {
        const batteryBank2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.3, 2.4), mats.busLaneTeal);
        batteryBank2.position.set(-5.6, 1.25, 4.8);
        g.add(batteryBank2);
        for (let r = -1; r <= 1; r++) {
          const extraPanel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 2.8), mats.solarPanel);
          extraPanel.position.set(-5.6, 3.4, r * 4.4);
          extraPanel.rotation.x = 0.36;
          g.add(extraPanel);
        }
      }
      if (facilityLevel >= 3) {
        const inverterMast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 6.4, 10), mats.metalSteel);
        inverterMast.position.set(-5.6, 3.3, -5.2);
        g.add(inverterMast);
        const collectorDish = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 1.1, 0.9, 16), mats.monumentBrass);
        collectorDish.position.set(-5.6, 6.8, -5.2);
        collectorDish.rotation.x = 0.42;
        g.add(collectorDish);
      }
      break;
    }

    case "park": {
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.14, 19.6), mats.foliageLush);
      lawn.position.y = 0.08;
      g.add(lawn);

      // Cross park stone paths
      const pathA = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.17, 2.2), mats.plazaStone);
      pathA.position.y = 0.09;
      g.add(pathA);
      const pathB = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.17, 19.2), mats.plazaStone);
      pathB.position.y = 0.09;
      g.add(pathB);

      // Central gazebo pavilion
      const gazeboBase = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.0, 0.35, 8), mats.plazaStone);
      gazeboBase.position.y = 0.25;
      g.add(gazeboBase);
      const gazeboRoof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 1.6, 8), mats.brickTerracotta);
      gazeboRoof.position.y = 3.2;
      g.add(gazeboRoof);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + Math.PI / 4;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8), mats.woodTimber);
        pillar.position.set(Math.cos(ang) * 2.0, 1.45, Math.sin(ang) * 2.0);
        g.add(pillar);
      }

      const bench = buildParkBench(mats);
      bench.position.set(3.6, 0.14, 1.8);
      bench.rotation.y = -Math.PI / 2;
      g.add(bench);

      const treeOffsets: Array<[number, number, number]> = [
        [-5.6, -5.4, 1.2],
        [5.6, -5.2, 1.05],
        [-5.2, 5.6, 1.1],
        [5.4, 5.2, 1.25],
        [-6.4, 0.5, 0.85],
        [0.8, -6.2, 0.9],
      ];
      treeOffsets.forEach(([tx, tz, sc], idx) => {
        const tree = buildStylizedTree(
          mats,
          idx % 3 === 0 ? "metro" : idx % 3 === 1 ? "starter" : "gold",
          sc,
          seed + idx * 19 + Math.floor(rand() * 10)
        );
        tree.position.set(tx, 0.14, tz);
        g.add(tree);
      });

      const playground = buildPlaygroundSet(mats);
      playground.position.set(5.4, 0.14, -1.4);
      playground.rotation.y = -Math.PI / 2;
      g.add(playground);

      const parkFlowersA = buildFlowerBed(mats, seed + 41);
      parkFlowersA.position.set(-3.4, 0.14, 7.6);
      g.add(parkFlowersA);

      const parkFlowersB = buildFlowerBed(mats, seed + 43);
      parkFlowersB.position.set(3.4, 0.14, -7.6);
      g.add(parkFlowersB);

      if (facilityLevel >= 2) {
        const pond = buildTownPond(mats, 2.7);
        pond.position.set(-4.2, 0.12, 0.2);
        g.add(pond);
        const bench2 = buildParkBench(mats);
        bench2.position.set(-3.4, 0.14, 3.6);
        bench2.rotation.y = Math.PI / 4;
        g.add(bench2);
      }
      if (facilityLevel >= 3) {
        const conservatory = new THREE.Mesh(
          new THREE.SphereGeometry(2.6, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          mats.glassTower
        );
        conservatory.position.set(0, 3.8, 0);
        g.add(conservatory);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.4, 8), mats.monumentBrass);
        spire.position.set(0, 6.8, 0);
        g.add(spire);
      }
      break;
    }

    case "recycling": {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.sidewalkConcrete);
      apron.position.y = 0.08;
      g.add(apron);

      const depot = new THREE.Mesh(new THREE.BoxGeometry(10.6, 4.0, 7.8), mats.busLaneTeal);
      depot.position.set(-2.2, 2.1, -2.5);
      g.add(depot);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.35, 8.4), mats.solarPanel);
      roof.position.set(-2.2, 4.25, -2.5);
      g.add(roof);

      // Sorting bins/silos
      [
        [5.6, -4.0, mats.busLaneTeal],
        [5.6, -0.5, mats.foliageLush],
        [5.6, 3.0, mats.monumentBrass],
      ].forEach(([bx, bz, m]) => {
        const bin = new THREE.Mesh(
          new THREE.CylinderGeometry(1.25, 1.35, 2.8, 12),
          m as THREE.Material
        );
        bin.position.set(bx as number, 1.5, bz as number);
        g.add(bin);
      });

      const tree = buildStylizedTree(mats, "metro", 1.05, seed + 5);
      tree.position.set(-6.8, 0.1, 5.6);
      g.add(tree);

      if (facilityLevel >= 2) {
        const annex = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.4, 4.6), mats.stuccoCream);
        annex.position.set(-2.2, 1.8, 4.8);
        g.add(annex);
        const silo4 = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 4.2, 12), mats.busLaneTeal);
        silo4.position.set(5.6, 2.2, 6.4);
        g.add(silo4);
      }
      if (facilityLevel >= 3) {
        const digester = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.0, 5.4, 16), mats.monumentBrass);
        digester.position.set(1.6, 2.8, 4.8);
        g.add(digester);
        const chute = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.7, 1.1), mats.metalSteel);
        chute.position.set(3.2, 4.6, -0.5);
        g.add(chute);
      }
      break;
    }

    case "transit_hub": {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.12, 18.8), mats.asphaltRoad);
      bay.position.y = 0.08;
      g.add(bay);

      const platform = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.32, 6.2), mats.plazaStone);
      platform.position.set(0, 0.2, -2.4);
      g.add(platform);

      const shelter = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.32, 5.4), mats.busLaneTeal);
      shelter.position.set(0, 3.6, -2.4);
      g.add(shelter);

      const glassWall = new THREE.Mesh(new THREE.BoxGeometry(10.8, 2.4, 0.18), mats.glassTower);
      glassWall.position.set(0, 1.6, -4.5);
      g.add(glassWall);

      [-5.0, 0, 5.0].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 3.4, 10), mats.metalSteel);
        post.position.set(px, 1.9, -2.4);
        g.add(post);
      });

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.2, 0.7), mats.monumentBrass);
      pylon.position.set(-6.6, 2.2, 1.4);
      g.add(pylon);

      const bus = buildVehicle(mats, "bus");
      bus.position.set(1.2, 0.14, 3.8);
      bus.rotation.y = Math.PI / 2;
      g.add(bus);

      if (facilityLevel >= 2) {
        const shelterEast = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.3, 4.2), mats.monumentBrass);
        shelterEast.position.set(0, 3.5, 5.8);
        g.add(shelterEast);
        const bus2 = buildVehicle(mats, "bus");
        bus2.position.set(-4.2, 0.14, 1.6);
        bus2.rotation.y = -Math.PI / 2;
        g.add(bus2);
      }
      if (facilityLevel >= 3) {
        const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 9.6), mats.glassTower);
        skyBridge.position.set(4.2, 5.1, 1.6);
        g.add(skyBridge);
        const tramCar = buildVehicle(mats, "tram");
        tramCar.position.set(0.6, 0.14, -6.8);
        tramCar.rotation.y = Math.PI / 2;
        g.add(tramCar);
      }
      break;
    }
  }

  // Architectural entrance level bollards (1 = L1, 2 = L2, 3 = L3)
  for (let lvlIdx = 0; lvlIdx < facilityLevel; lvlIdx++) {
    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.9 + lvlIdx * 0.22, 8),
      facilityLevel === 3 ? mats.monumentBrass : facilityLevel === 2 ? mats.busLaneTeal : mats.metalSteel
    );
    bollard.position.set(-8.6 + lvlIdx * 1.1, 0.55 + lvlIdx * 0.11, 9.1);
    g.add(bollard);
  }

  if (
    hasSolarRoof &&
    (facility === "housing" || facility === "market" || facility === "school")
  ) {
    const solarPlate = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.14, 2.8),
      mats.solarPanel
    );
    solarPlate.position.set(0, 7.6, -2.0);
    solarPlate.rotation.x = 0.22;
    g.add(solarPlate);
  }

  return shadowMesh(g);
}

export function buildMonumentObelisk(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 2.8), mats.plazaStone);
  base.position.y = 0.42;
  g.add(base);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 1.9), mats.stuccoCream);
  plinth.position.y = 1.15;
  g.add(plinth);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.85, 4.4, 4), mats.monumentBrass);
  spire.position.y = 3.5;
  spire.rotation.y = Math.PI / 4;
  g.add(spire);

  return shadowMesh(g);
}

export function buildBuildingForBlock(
  block: CityBlock,
  mats: StylizedMaterialSet,
  seed: number
): THREE.Group {
  if (block.facility && block.facility !== "none") {
    const b = buildFacilityBuilding(
      block.facility,
      mats,
      seed,
      block.blockTier,
      block.hasSolarRoof,
      block.facilityLevel ?? 1
    );
    b.rotation.y = ((block.row + block.col) % 4) * (Math.PI / 2);
    return b;
  }
  const cellSeed = seed + block.row * 97 + block.col * 31;
  const rand = seededRand(cellSeed);
  const arch: TownBuildingArchetype =
    block.blockTier >= 2 && rand() > 0.78
      ? rand() > 0.5
        ? "brick_tall"
        : "civic_hall"
      : rand() > 0.56
        ? "flat_block"
        : block.kind === "commercial" || rand() > 0.35
          ? "shop_awning"
          : rand() > 0.78
            ? "house_cottage"
            : rand() > 0.56
              ? "house_modern"
              : rand() > 0.5
                ? "house_stucco"
                : "house_brick";
  const b = buildTownBuilding(arch, mats, cellSeed, 1);
  b.rotation.y = ((block.row + block.col) % 4) * (Math.PI / 2);
  return b;
}

export function buildPlacementGhost(
  facility: Exclude<FacilityType, "none">,
  mats: StylizedMaterialSet,
  valid: boolean
): THREE.Group {
  const ghost = buildFacilityBuilding(facility, mats, 101, 1, false, 1);
  const ghostMat = valid ? mats.previewValidMat : mats.previewInvalidMat;
  ghost.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.material = ghostMat;
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  return ghost;
}