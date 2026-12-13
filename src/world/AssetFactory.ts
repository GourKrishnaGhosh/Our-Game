import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BuildingLevel, CityBlock, CityTier, FacilityType } from "../types/city";
import type { StylizedMaterialSet } from "./MaterialLibrary";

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

export function buildStylizedTree(
  mats: StylizedMaterialSet,
  variant: "starter" | "metro" | "gold" = "starter",
  scale = 1,
  seed = 1
): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();
  const rand = seededRand(seed);

  const trunkH = (1.1 + rand() * 0.35) * scale;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13 * scale, 0.22 * scale, trunkH, 8),
    mats.woodTimber
  );
  trunk.position.y = trunkH / 2;
  trunk.rotation.z = (rand() - 0.5) * 0.08;
  fallback.add(trunk);

  const canopyMat =
    variant === "gold"
      ? mats.foliageGold
      : variant === "metro"
        ? mats.foliageLush
        : mats.foliageOlive;

  const altMat = variant === "gold" ? mats.foliageOlive : mats.foliageGold;

  const puffs: Array<[number, number, number, number, THREE.Material]> = [
    [0, trunkH + 0.95 * scale, 0, 1.2 * scale, canopyMat],
    [-0.68 * scale, trunkH + 0.68 * scale, 0.26 * scale, 0.86 * scale, canopyMat],
    [0.64 * scale, trunkH + 0.72 * scale, -0.22 * scale, 0.9 * scale, altMat],
    [0.08 * scale, trunkH + 1.42 * scale, -0.15 * scale, 0.78 * scale, canopyMat],
    [0.25 * scale, trunkH + 0.58 * scale, 0.45 * scale, 0.65 * scale, altMat],
  ];

  puffs.forEach(([px, py, pz, r, m]) => {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m);
    puff.position.set(px, py, pz);
    puff.scale.set(1.08, 0.88, 1.02);
    fallback.add(puff);
  });

  g.add(fallback);
  attachGlbModel(g, fallback, "/models/tree_canopy.glb", 4.6 * scale, 3.6 * scale);
  return shadowMesh(g);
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

export function buildPedestrian(mats: StylizedMaterialSet, seed: number): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();
  const rand = seededRand(seed);
  const shirtMat = rand() > 0.5 ? mats.stuccoCream : mats.brickWarm;

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.56, 0.2), mats.glassWindow);
  legs.position.y = 0.28;
  fallback.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.24), shirtMat);
  torso.position.y = 0.81;
  fallback.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), mats.stuccoSand);
  head.position.y = 1.22;
  fallback.add(head);

  g.add(fallback);
  attachGlbModel(g, fallback, "/models/pedestrian_small.glb", 1.5, 0.6);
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

export function buildVehicle(
  mats: StylizedMaterialSet,
  kind: "scooter" | "pickup" | "bus" | "tram"
): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();

  if (kind === "pickup") {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.44, 3.5), mats.brickWarm);
    chassis.position.y = 0.54;
    fallback.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 1.3), mats.brickTerracotta);
    cab.position.set(0, 1.06, 0.42);
    fallback.add(cab);

    [
      [-0.78, 1.05],
      [0.78, 1.05],
      [-0.78, -1.05],
      [0.78, -1.05],
    ].forEach(([wx, wz]) => {
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14),
        mats.rubberTire
      );
      tire.rotation.z = Math.PI / 2;
      tire.position.set(wx, 0.32, wz);
      fallback.add(tire);
    });

    g.add(fallback);
    attachGlbModel(g, fallback, "/models/vehicle_pickup.glb", 1.65, 1.75);
  } else if (kind === "scooter") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 1.15), mats.brickTerracotta);
    body.position.y = 0.44;
    g.add(body);
  } else if (kind === "bus") {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.85, 5.6), mats.busLaneTeal);
    body.position.y = 1.22;
    g.add(body);
  } else {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.9, 6.4), mats.stuccoCream);
    hull.position.y = 1.25;
    g.add(hull);
  }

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
  isShop: boolean
) {
  const pilasterGeo = new THREE.BoxGeometry(0.22, h, 0.22);
  [
    [-w / 2 + 0.08, -d / 2 + 0.08],
    [w / 2 - 0.08, -d / 2 + 0.08],
    [-w / 2 + 0.08, d / 2 - 0.08],
    [w / 2 - 0.08, d / 2 - 0.08],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(pilasterGeo, mats.stuccoCream);
    p.position.set(px, h / 2, pz);
    target.add(p);
  });

  const cols = Math.max(2, Math.floor(w / 2.6));
  const spacing = (w - 2.2) / Math.max(1, cols - 1);
  for (let i = 0; i < cols; i++) {
    const wx = -w / 2 + 1.1 + i * spacing;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.05, 0.14), mats.stuccoCream);
    frame.position.set(wx, Math.min(h - 1.2, 2.25), d / 2 + 0.05);
    target.add(frame);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.82, 0.16), mats.glassWindow);
    glass.position.set(wx, Math.min(h - 1.2, 2.25), d / 2 + 0.06);
    target.add(glass);

    if (h >= 7.2) {
      const upperFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.05, 0.14), mats.stuccoCream);
      upperFrame.position.set(wx, h - 2.1, d / 2 + 0.05);
      target.add(upperFrame);

      const upperGlass = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.82, 0.16), mats.glassWindow);
      upperGlass.position.set(wx, h - 2.1, d / 2 + 0.06);
      target.add(upperGlass);
    }
  }

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(isShop ? 1.5 : 0.95, 1.9, 0.16),
    mats.woodTimber
  );
  door.position.set(0, 0.95, d / 2 + 0.06);
  target.add(door);
}

export type TownBuildingArchetype =
  | "house_stucco"
  | "house_brick"
  | "brick_tall"
  | "flat_block"
  | "shop_awning"
  | "civic_hall";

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

  const w =
    (isCivic
      ? 11.4
      : isTallBrick
        ? 9.6
        : isFlatBlock
          ? 9.2
          : 7.4 + rand() * 1.8) * scaleMult;
  const d =
    (isCivic
      ? 9.4
      : isTallBrick
        ? 8.6
        : isFlatBlock
          ? 8.0
          : 6.8 + rand() * 1.5) * scaleMult;
  const h =
    (isCivic
      ? 7.8 + rand() * 2.0
      : isTallBrick
        ? 9.0 + rand() * 2.6
        : isFlatBlock
          ? 3.9 + rand() * 1.8
          : 3.7 + rand() * 2.0) * scaleMult;

  const wallMat =
    archetype === "house_brick" || isTallBrick
      ? mats.brickWarm
      : isCivic
        ? mats.stuccoSand
        : isFlatBlock
          ? rand() > 0.45
            ? mats.stuccoSand
            : mats.sidewalkConcrete
          : mats.stuccoCream;

  const roofMat = mats.brickTerracotta;
  const roofSlopeH = (1.15 + rand() * 0.45) * scaleMult;

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = h / 2;
  fallback.add(body);

  addFacadeTrim(fallback, w, d, h, mats, isShop);

  if (isFlatBlock) {
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.28, 0.3, d + 0.28),
      mats.sidewalkConcrete
    );
    parapet.position.y = h + 0.15;
    fallback.add(parapet);
  } else {
    addPitchedRoof(fallback, w + 0.36, d + 0.36, roofSlopeH, h, roofMat);
  }

  if (isShop) {
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.68, 0.16, 1.1),
      roofMat
    );
    awning.position.set(0, 1.9 * scaleMult, d / 2 + 0.48);
    awning.rotation.x = 0.22;
    fallback.add(awning);
  }

  group.add(fallback);

  const glbUrl =
    archetype === "brick_tall" || isCivic
      ? "/models/town_brick_tall.glb"
      : isFlatBlock
        ? "/models/town_flat_block.glb"
        : isShop
          ? "/models/town_shop_awning.glb"
          : archetype === "house_brick"
            ? "/models/town_house_brick.glb"
            : "/models/town_house_stucco.glb";

  attachGlbModel(
    group,
    fallback,
    glbUrl,
    h + (isFlatBlock ? 0.3 : roofSlopeH),
    w + 0.36
  );

  return shadowMesh(group);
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
    case "housing": {
      if (tier >= 3) {
        // Mid-rise urban courtyard apartments
        const yard = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.12, 17.8), mats.foliageOlive);
        yard.position.y = 0.08;
        g.add(yard);

        const towerA = buildTownBuilding("brick_tall", mats, seed + 1, 0.92);
        towerA.position.set(-4.6, 0.1, -3.5);
        g.add(towerA);

        const towerB = buildTownBuilding("brick_tall", mats, seed + 19, 0.84);
        towerB.position.set(4.8, 0.1, 3.6);
        towerB.rotation.y = Math.PI;
        g.add(towerB);

        const lowWing = buildTownBuilding("flat_block", mats, seed + 37, 0.72);
        lowWing.position.set(4.8, 0.1, -4.6);
        g.add(lowWing);

        const tree = buildStylizedTree(mats, "metro", 1.05, seed + 71);
        tree.position.set(-4.6, 0.1, 5.4);
        g.add(tree);
      } else {
        // Cohesive 3-home neighborhood cul-de-sac block with lawn & trees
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
      }
      if (facilityLevel >= 2) {
        const annex = buildTownBuilding("flat_block", mats, seed + 83, 0.78);
        annex.position.set(4.9, 0.1, 4.9);
        g.add(annex);
        const pergola = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 2.6), mats.woodTimber);
        pergola.position.set(-1.0, 2.2, 5.6);
        g.add(pergola);
      }
      if (facilityLevel >= 3) {
        const upperTower = buildTownBuilding("brick_tall", mats, seed + 101, 0.96);
        upperTower.position.set(-4.6, 0.1, 4.6);
        g.add(upperTower);
        const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 4.6), mats.monumentBrass);
        roofCrown.position.set(-4.6, 11.4, 4.6);
        g.add(roofCrown);
      }
      break;
    }

    case "market": {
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

      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 0.72), mats.protestCrimson);
      crossH.position.set(-0.6, 9.75, -2.4);
      g.add(crossH);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 2.4), mats.protestCrimson);
      crossV.position.set(-0.6, 9.75, -2.4);
      g.add(crossV);

      // Facade cross sign
      const fCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.22), mats.protestCrimson);
      fCrossH.position.set(-0.6, 6.2, 3.9);
      g.add(fCrossH);
      const fCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 0.22), mats.protestCrimson);
      fCrossV.position.set(-0.6, 6.2, 3.9);
      g.add(fCrossV);

      const tree = buildStylizedTree(mats, "metro", 1.0, seed + 13);
      tree.position.set(-7.5, 0.12, 6.4);
      g.add(tree);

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
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12), mats.protestCrimson);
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

      if (facilityLevel >= 2) {
        const pond = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.8, 0.18, 20), mats.waterFountain);
        pond.position.set(-4.2, 0.16, 0.2);
        g.add(pond);
        const bench2 = buildParkBench(mats);
        bench2.position.set(-3.4, 0.14, 3.4);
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
          : rand() > 0.5
            ? "house_stucco"
            : "house_brick";
  const b = buildTownBuilding(arch, mats, cellSeed, 1);
  b.rotation.y = ((block.row + block.col) % 4) * (Math.PI / 2);
  return b;
}