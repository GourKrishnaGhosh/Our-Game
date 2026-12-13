import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { CityBlock, CityTier } from "../types/city";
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
  loadGlbTemplate(url).then((template) => {
    if (!template) return;
    const clone = template.clone(true);
    clone.traverse((child) => {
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
  const rand = seededRand(seed);
  const shirtMat = rand() > 0.5 ? mats.stuccoCream : mats.brickWarm;
  const trouserMat = rand() > 0.5 ? mats.metalSteel : mats.glassWindow;

  // Keep pedestrians procedurally modelled so they remain visible even when
  // optional external character assets are unavailable or poorly scaled.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.27), shirtMat);
  torso.position.y = 0.98;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mats.stuccoSand);
  head.position.y = 1.39;
  g.add(head);

  const arms: THREE.Mesh[] = [];
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.16), shirtMat);
    arm.position.set(side * 0.29, 0.96, 0);
    arm.rotation.z = side * -0.08;
    g.add(arm);
    arms.push(arm);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.58, 0.19), trouserMat);
    leg.position.set(side * 0.11, 0.29, 0);
    g.add(leg);
    legs.push(leg);
  }

  g.userData.walkCycle = {
    leftArm: arms[0],
    rightArm: arms[1],
    leftLeg: legs[0],
    rightLeg: legs[1],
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

export function buildVehicle(
  mats: StylizedMaterialSet,
  kind: "scooter" | "pickup" | "bus" | "tram"
): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();

  const addWheel = (
    target: THREE.Group,
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number
  ) => {
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 18),
      mats.rubberTire
    );
    tire.rotation.z = Math.PI / 2;
    tire.position.set(x, y, z);
    target.add(tire);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, width + 0.025, 14),
      mats.metalSteel
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(x, y, z);
    target.add(hub);
  };

  const addBar = (
    target: THREE.Group,
    a: THREE.Vector3,
    b: THREE.Vector3,
    radius: number,
    material: THREE.Material
  ) => {
    const delta = new THREE.Vector3().subVectors(b, a);
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, delta.length(), 8),
      material
    );
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    target.add(bar);
  };

  if (kind === "pickup") {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.44, 3.5), mats.brickWarm);
    chassis.position.y = 0.54;
    fallback.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.68, 1.3), mats.brickTerracotta);
    cab.position.set(0, 1.06, 0.42);
    fallback.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.43, 0.05), mats.glassWindow);
    windshield.position.set(0, 1.13, 1.09);
    fallback.add(windshield);

    for (const side of [-1, 1]) {
      const sideWindow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.72), mats.glassWindow);
      sideWindow.position.set(side * 0.79, 1.13, 0.42);
      fallback.add(sideWindow);
    }

    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.12, 1.45), mats.metalSteel);
    bed.position.set(0, 0.83, -1.02);
    fallback.add(bed);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 1.52), mats.brickTerracotta);
      rail.position.set(side * 0.72, 0.98, -1.02);
      fallback.add(rail);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 0.12), mats.brickTerracotta);
    tailgate.position.set(0, 0.98, -1.77);
    fallback.add(tailgate);

    for (const [wx, wz] of [[-0.78, 1.05], [0.78, 1.05], [-0.78, -1.05], [0.78, -1.05]]) {
      addWheel(fallback, wx, 0.32, wz, 0.32, 0.22);
    }

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.18), mats.metalSteel);
    bumper.position.set(0, 0.48, 1.78);
    fallback.add(bumper);
    g.add(fallback);
    // This is the only vehicle GLB currently present in public/models/.
    // Keep the procedural fallback visible if that exact asset fails to load.
    attachGlbModel(g, fallback, "/models/vehicle_pickup.glb", 1.65, 1.75);
  } else if (kind === "scooter") {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.82), mats.metalSteel);
    frame.position.set(0, 0.54, 0);
    fallback.add(frame);

    const frontWheelZ = 0.48;
    const rearWheelZ = -0.48;
    addWheel(fallback, 0, 0.28, frontWheelZ, 0.28, 0.13);
    addWheel(fallback, 0, 0.28, rearWheelZ, 0.28, 0.13);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.58), mats.brickTerracotta);
    body.position.set(0, 0.58, -0.02);
    fallback.add(body);

    const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.62, 0.18), mats.stuccoCream);
    frontShield.position.set(0, 0.82, 0.37);
    frontShield.rotation.x = -0.12;
    fallback.add(frontShield);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.52), mats.rubberTire);
    seat.position.set(0, 1.0, -0.2);
    fallback.add(seat);

    addBar(fallback, new THREE.Vector3(0, 0.55, 0.48), new THREE.Vector3(0, 1.05, 0.58), 0.055, mats.metalSteel);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), mats.rubberTire);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.08, 0.58);
    fallback.add(handlebar);

    const headlamp = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), mats.stuccoCream);
    headlamp.position.set(0, 0.91, 0.49);
    fallback.add(headlamp);

    for (const side of [-1, 1]) {
      const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 7), mats.metalSteel);
      mirrorStem.position.set(side * 0.2, 1.2, 0.57);
      mirrorStem.rotation.z = side * -0.55;
      fallback.add(mirrorStem);
      const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mats.metalSteel);
      mirror.scale.set(1, 0.7, 0.45);
      mirror.position.set(side * 0.28, 1.31, 0.57);
      fallback.add(mirror);
    }
    g.add(fallback);
  } else if (kind === "bus") {
    // Low-floor city bus with distinct front/rear glazing, passenger doors,
    // wheel hubs, mirrors, destination display and rooftop equipment.
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.42, 5.35), mats.metalSteel);
    chassis.position.y = 0.48;
    fallback.add(chassis);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.62, 5.45), mats.stuccoSand);
    body.position.y = 1.42;
    fallback.add(body);

    const lowerBand = new THREE.Mesh(new THREE.BoxGeometry(1.93, 0.28, 5.48), mats.brickTerracotta);
    lowerBand.position.set(0, 0.88, 0);
    fallback.add(lowerBand);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.12, 5.25), mats.stuccoCream);
    roof.position.y = 2.3;
    fallback.add(roof);

    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const window = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.68, 0.78), mats.glassWindow);
        window.position.set(side * 0.956, 1.68, -1.82 + i * 0.82);
        fallback.add(window);
      }

      // Wide double passenger doors make the vehicle read as public transport.
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.42, 0.82), mats.stuccoCream);
      doorFrame.position.set(side * 0.968, 1.31, 0.9);
      fallback.add(doorFrame);
      const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.12, 0.66), mats.glassWindow);
      doorGlass.position.set(side * 1.006, 1.34, 0.9);
      fallback.add(doorGlass);
      const doorSplit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.08, 0.035), mats.metalSteel);
      doorSplit.position.set(side * 1.05, 1.34, 0.9);
      fallback.add(doorSplit);

      for (const z of [-1.72, 1.72]) {
        addWheel(fallback, side * 0.91, 0.42, z, 0.34, 0.16);
      }

      const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.42), mats.metalSteel);
      mirrorArm.position.set(side * 1.02, 1.85, 2.38);
      fallback.add(mirrorArm);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.2), mats.rubberTire);
      mirror.position.set(side * 1.08, 1.88, 2.55);
      fallback.add(mirror);
    }

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.68, 0.055), mats.glassWindow);
    windshield.position.set(0, 1.72, 2.74);
    fallback.add(windshield);
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.05), mats.glassWindow);
    rearGlass.position.set(0, 1.7, -2.74);
    fallback.add(rearGlass);

    const destination = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.2, 0.06), mats.metalSteel);
    destination.position.set(0, 2.13, 2.78);
    fallback.add(destination);
    for (const x of [-0.58, 0.58]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.07), mats.stuccoCream);
      lamp.position.set(x, 1.02, 2.77);
      fallback.add(lamp);
    }
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 0.16), mats.metalSteel);
    frontBumper.position.set(0, 0.55, 2.78);
    fallback.add(frontBumper);

    // Roof-mounted air-conditioning pod adds a recognisable transit detail.
    const roofPod = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.18, 1.05), mats.metalSteel);
    roofPod.position.set(0, 2.42, -0.55);
    fallback.add(roofPod);
    g.add(fallback);
  } else {
    // Two-section articulated tram with doors, bogies, destination boards,
    // an accordion connector and a simple roof pantograph.
    const tram = new THREE.Group();
    const buildSection = (z: number, front: boolean) => {
      const section = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.38, 4.15), mats.metalSteel);
      base.position.y = 0.48;
      section.add(base);

      const shell = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.55, 4.2), mats.stuccoCream);
      shell.position.y = 1.42;
      section.add(shell);

      const lowerStripe = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 4.22), mats.brickTerracotta);
      lowerStripe.position.y = 0.88;
      section.add(lowerStripe);

      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const window = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.66, 0.72), mats.glassWindow);
          window.position.set(side * 0.916, 1.65, -1.45 + i * 0.9);
          section.add(window);
        }

        const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.38, 0.74), mats.stuccoSand);
        doorFrame.position.set(side * 0.93, 1.28, -0.35);
        section.add(doorFrame);
        const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.12, 0.58), mats.glassWindow);
        doorGlass.position.set(side * 0.97, 1.3, -0.35);
        section.add(doorGlass);

        for (const wheelZ of [-1.35, 1.35]) {
          addWheel(section, side * 0.88, 0.38, wheelZ, 0.27, 0.14);
        }
      }

      const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.66, 0.05), mats.glassWindow);
      frontGlass.position.set(0, 1.68, front ? 2.12 : -2.12);
      section.add(frontGlass);

      const endLamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.06), mats.stuccoCream);
      endLamp.position.set(-0.55, 1.02, front ? 2.13 : -2.13);
      section.add(endLamp);
      const endLamp2 = endLamp.clone();
      endLamp2.position.x = 0.55;
      section.add(endLamp2);

      section.position.z = z;
      tram.add(section);
    };

    buildSection(2.15, true);
    buildSection(-2.15, false);

    // Flexible articulation bellows between the two car sections.
    const connector = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.42, 0.5), mats.rubberTire);
    connector.position.y = 1.35;
    tram.add(connector);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 8.3), mats.stuccoSand);
    roof.position.y = 2.24;
    tram.add(roof);

    const destination = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.18, 0.06), mats.metalSteel);
    destination.position.set(0, 2.02, 4.27);
    tram.add(destination);

    // Diamond-like pantograph: raised arms and a contact bar.
    addBar(tram, new THREE.Vector3(-0.42, 2.32, 0.05), new THREE.Vector3(-0.22, 2.95, 0.05), 0.045, mats.metalSteel);
    addBar(tram, new THREE.Vector3(0.42, 2.32, 0.05), new THREE.Vector3(0.22, 2.95, 0.05), 0.045, mats.metalSteel);
    addBar(tram, new THREE.Vector3(-0.22, 2.95, 0.05), new THREE.Vector3(0.22, 2.95, 0.05), 0.04, mats.metalSteel);
    tram.position.y = 0.08;
    g.add(tram);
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

  // Ridge cap & eave trim for richer roof definition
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
  // A restrained foundation and corner structure make the building sit
  // convincingly on the street instead of reading as a plain box.
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.18, 0.28, d + 0.18),
    mats.sidewalkConcrete
  );
  plinth.position.y = 0.14;
  target.add(plinth);

  const pilasterGeo = new THREE.BoxGeometry(0.18, h - 0.35, 0.2);
  [
    [-w / 2 + 0.1, -d / 2 + 0.1],
    [w / 2 - 0.1, -d / 2 + 0.1],
    [-w / 2 + 0.1, d / 2 - 0.1],
    [w / 2 - 0.1, d / 2 - 0.1],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(pilasterGeo, mats.stuccoCream);
    p.position.set(px, (h - 0.35) / 2 + 0.28, pz);
    target.add(p);
  });

  const frontZ = d / 2 + 0.075;
  const floors = Math.max(1, Math.floor((h - 0.45) / 3.05));
  const windowWidth = Math.min(0.92, w / 7);
  const windowHeight = isShop ? 1.55 : 1.12;
  const columns = Math.max(2, Math.floor(w / 2.35));
  const spacing = (w - 2.0) / Math.max(1, columns - 1);

  // Upper-storey windows are arranged in a clear, repeatable rhythm.
  for (let floor = 0; floor < floors; floor++) {
    if (isShop && floor === 0) continue;
    const y = 1.05 + floor * 2.65 + (isShop ? 0.25 : 0);
    if (y + windowHeight / 2 > h - 0.35) continue;

    for (let i = 0; i < columns; i++) {
      const x = -w / 2 + 1.0 + i * spacing;
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(windowWidth + 0.2, windowHeight + 0.2, 0.12),
        mats.stuccoCream
      );
      frame.position.set(x, y, frontZ);
      target.add(frame);

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(windowWidth, windowHeight, 0.14),
        mats.glassWindow
      );
      glass.position.set(x, y, frontZ + 0.025);
      target.add(glass);

      // A subtle sill gives the facade depth and catches light.
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(windowWidth + 0.28, 0.09, 0.22),
        mats.sidewalkConcrete
      );
      sill.position.set(x, y - windowHeight / 2 - 0.06, frontZ + 0.035);
      target.add(sill);
    }
  }

  if (isShop) {
    // Ground-floor shopfront: broad display glazing, a separate entrance,
    // and a sign band so commercial buildings read as businesses.
    const shopWidth = w * 0.68;
    const shopGlass = new THREE.Mesh(
      new THREE.BoxGeometry(shopWidth, 1.45, 0.1),
      mats.glassWindow
    );
    shopGlass.position.set(-w * 0.035, 1.12, frontZ + 0.025);
    target.add(shopGlass);

    const shopFrame = new THREE.Mesh(
      new THREE.BoxGeometry(shopWidth + 0.18, 1.62, 0.12),
      mats.stuccoCream
    );
    shopFrame.position.set(-w * 0.035, 1.12, frontZ);
    target.add(shopFrame);

    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, 0.38, 0.16),
      mats.woodTimber
    );
    sign.position.set(0, 2.12, frontZ + 0.04);
    target.add(sign);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.82, 0.16),
      mats.brickTerracotta
    );
    door.position.set(w * 0.39, 0.91, frontZ + 0.04);
    target.add(door);
  } else {
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 1.9, 0.16),
      mats.woodTimber
    );
    door.position.set(0, 0.95, frontZ + 0.025);
    target.add(door);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.12, 0.72),
      mats.brickTerracotta
    );
    canopy.position.set(0, 2.0, d / 2 + 0.38);
    target.add(canopy);
  }

  // Side windows prevent buildings looking unfinished when viewed at an angle.
  const sideWindowCount = Math.max(1, Math.floor(d / 3.2));
  for (const side of [-1, 1]) {
    for (let i = 0; i < sideWindowCount; i++) {
      const z = -d / 2 + ((i + 1) * d) / (sideWindowCount + 1);
      const sideWindow = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.9, 0.72),
        mats.glassWindow
      );
      sideWindow.position.set(side * (w / 2 + 0.055), Math.min(h - 1, 2.15), z);
      target.add(sideWindow);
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
  | "apartment_midrise"
  | "shop_awning"
  | "shop_corner"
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
  const isApartment = archetype === "apartment_midrise";
  const isShop = archetype === "shop_awning" || archetype === "shop_corner";
  const isCornerShop = archetype === "shop_corner";
  const isCottage = archetype === "house_cottage";
  const isModernHouse = archetype === "house_modern";
  const isCivic = archetype === "civic_hall";

  const w =
    (isCivic || isApartment
      ? 11.4
      : isTallBrick
        ? 9.6
        : isFlatBlock
          ? 9.2
          : isCornerShop
            ? 8.8
            : isCottage
              ? 6.6 + rand() * 0.7
              : isModernHouse
                ? 8.2 + rand() * 0.8
                : 7.4 + rand() * 1.8) * scaleMult;
  const d =
    (isCivic || isApartment
      ? 9.4
      : isTallBrick
        ? 8.6
        : isFlatBlock
          ? 8.0
          : isCornerShop
            ? 8.2
            : isCottage
              ? 6.0 + rand() * 0.6
              : isModernHouse
                ? 7.2 + rand() * 0.8
                : 6.8 + rand() * 1.5) * scaleMult;
  const h =
    (isCivic
      ? 7.8 + rand() * 1.2
      : isApartment
        ? 11.2 + rand() * 2.0
        : isTallBrick
          ? 9.0 + rand() * 2.0
          : isFlatBlock
            ? 4.2 + rand() * 1.2
            : isCornerShop
              ? 4.6 + rand() * 0.5
              : isCottage
                ? 3.2 + rand() * 0.6
                : isModernHouse
                  ? 4.0 + rand() * 0.7
                  : 3.7 + rand() * 1.5) * scaleMult;

  const wallMat =
    archetype === "house_brick" || isTallBrick || isApartment
      ? mats.brickWarm
      : isCivic || isCornerShop
        ? mats.stuccoSand
        : isFlatBlock || isModernHouse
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

  if (isApartment) {
    // Repeated projecting balconies give the mid-rise a recognisable residential silhouette.
    const balconyFloors = Math.max(2, Math.floor((h - 2.4) / 3.0));
    for (let floor = 1; floor <= balconyFloors; floor++) {
      const y = 1.0 + floor * 2.85;
      if (y > h - 0.7) continue;
      for (const x of [-w * 0.29, 0, w * 0.29]) {
        const balcony = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.22, 0.13, 0.72),
          mats.sidewalkConcrete
        );
        balcony.position.set(x, y - 0.38, d / 2 + 0.36);
        fallback.add(balcony);

        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.22, 0.12, 0.08),
          mats.metalSteel
        );
        rail.position.set(x, y - 0.02, d / 2 + 0.69);
        fallback.add(rail);

        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(
            new THREE.BoxGeometry(0.07, 0.34, 0.07),
            mats.metalSteel
          );
          post.position.set(x + side * (w * 0.105 - 0.04), y - 0.18, d / 2 + 0.69);
          fallback.add(post);
        }
      }
    }
  }

  if (isModernHouse) {
    // Broad horizontal glazing and a slim canopy distinguish contemporary homes.
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58, 0.72, 0.14),
      mats.glassTower
    );
    ribbon.position.set(-w * 0.08, Math.min(h - 1.1, 2.55), d / 2 + 0.11);
    fallback.add(ribbon);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.72, 0.12, 0.9),
      mats.sidewalkConcrete
    );
    canopy.position.set(0, h * 0.52, d / 2 + 0.43);
    fallback.add(canopy);
  }

  if (isCottage) {
    // A compact bay window and offset chimney create a smaller cottage profile.
    const bay = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 1.05, 0.42),
      mats.stuccoSand
    );
    bay.position.set(-w * 0.2, 1.12, d / 2 + 0.18);
    fallback.add(bay);

    const bayGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.72, 0.08),
      mats.glassWindow
    );
    bayGlass.position.set(-w * 0.2, 1.16, d / 2 + 0.41);
    fallback.add(bayGlass);
  }

  if (isCornerShop) {
    // Side-facing display glazing makes corner retail legible from either street.
    const sideDisplay = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.42, d * 0.52),
      mats.glassWindow
    );
    sideDisplay.position.set(w / 2 + 0.07, 1.12, -d * 0.12);
    fallback.add(sideDisplay);

    const sideCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.14, d * 0.66),
      mats.brickTerracotta
    );
    sideCanopy.position.set(w / 2 + 0.38, 1.9, -d * 0.12);
    fallback.add(sideCanopy);
  }

  if (isCivic) {
    // Civic entrance portico and roofline marker distinguish public buildings.
    const steps = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.22, 1.25),
      mats.plazaStone
    );
    steps.position.set(0, 0.12, d / 2 + 0.68);
    fallback.add(steps);

    for (const x of [-1.65, -0.55, 0.55, 1.65]) {
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.2, Math.min(2.8, h * 0.48), 12),
        mats.stuccoCream
      );
      column.position.set(x, Math.min(2.8, h * 0.48) / 2 + 0.28, d / 2 + 0.62);
      fallback.add(column);
    }

    const portico = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.24, 1.45),
      mats.sidewalkConcrete
    );
    portico.position.set(0, Math.min(2.8, h * 0.48) + 0.42, d / 2 + 0.62);
    fallback.add(portico);
  } else if (!isShop && !isFlatBlock && !isApartment && !isModernHouse && !isCivic) {
    // Small chimney and porch details add a domestic silhouette to traditional houses.
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 1.15, 0.62),
      mats.brickWarm
    );
    chimney.position.set(w * 0.28, h + roofSlopeH * 0.58, -d * 0.18);
    fallback.add(chimney);

    const porchPosts = [-0.72, 0.72];
    porchPosts.forEach((x) => {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 1.75, 0.12),
        mats.stuccoCream
      );
      post.position.set(x, 0.98, d / 2 + 0.58);
      fallback.add(post);
    });
  }

  if (isFlatBlock || isApartment || isModernHouse || isCivic) {
    const parapet = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.28, 0.3, d + 0.28),
      mats.sidewalkConcrete
    );
    parapet.position.y = h + 0.15;
    fallback.add(parapet);

    if (isModernHouse) {
      const roofPanel = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.3, 0.08, d * 0.28),
        mats.solarPanel
      );
      roofPanel.position.set(w * 0.22, h + 0.22, -d * 0.18);
      roofPanel.rotation.x = -0.12;
      fallback.add(roofPanel);
    }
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

  // Only use a GLB when the repository contains a matching model. New
  // archetypes keep their own procedural silhouette instead of being replaced
  // by an unrelated generic model after loading.
  const glbUrl =
    archetype === "brick_tall"
      ? "/models/town_brick_tall.glb"
      : isFlatBlock
        ? "/models/town_flat_block.glb"
        : archetype === "shop_awning"
          ? "/models/town_shop_awning.glb"
          : archetype === "house_brick"
            ? "/models/town_house_brick.glb"
            : archetype === "house_stucco"
              ? "/models/town_house_stucco.glb"
              : null;

  if (glbUrl) {
    attachGlbModel(
      group,
      fallback,
      glbUrl,
      h + (isFlatBlock ? 0.3 : roofSlopeH),
      w + 0.36
    );
  }

  return shadowMesh(group);
}

export function buildBuildingForBlock(
  block: CityBlock,
  mats: StylizedMaterialSet,
  seed: number
): THREE.Group {
  const cellSeed = seed + block.row * 97 + block.col * 31;
  const rand = seededRand(cellSeed);
  let arch: TownBuildingArchetype;

  if (block.kind === "commercial") {
    arch = rand() > 0.5 ? "shop_awning" : "shop_corner";
  } else if (block.blockTier >= 3 && rand() > 0.76) {
    arch = "apartment_midrise";
  } else if (block.blockTier >= 2 && rand() > 0.84) {
    arch = rand() > 0.5 ? "brick_tall" : "civic_hall";
  } else {
    const style = rand();
    arch =
      style < 0.2
        ? "house_cottage"
        : style < 0.43
          ? "house_stucco"
          : style < 0.64
            ? "house_brick"
            : style < 0.82
              ? "house_modern"
              : "flat_block";
  }
  const b = buildTownBuilding(arch, mats, cellSeed, 1);
  b.rotation.y = ((block.row + block.col) % 4) * (Math.PI / 2);
  return b;
}