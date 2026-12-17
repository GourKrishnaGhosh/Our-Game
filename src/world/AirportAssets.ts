import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StylizedMaterialSet } from "./MaterialLibrary";

export type AircraftKind = "jet" | "prop_plane";
export type HelicopterVariant = "heli_passenger" | "heli_utility" | "heli_emergency";
export type AviationCraftKind = AircraftKind | HelicopterVariant;

export interface AirportMaterialSet {
  apronConcrete: THREE.MeshStandardMaterial;
  runwayAsphalt: THREE.MeshStandardMaterial;
  taxiwayAsphalt: THREE.MeshStandardMaterial;
  runwayWhite: THREE.MeshStandardMaterial;
  taxiYellow: THREE.MeshStandardMaterial;
  terminalSteel: THREE.MeshStandardMaterial;
  terminalGlass: THREE.MeshStandardMaterial;
  terminalRoof: THREE.MeshStandardMaterial;
  hangarMetal: THREE.MeshStandardMaterial;
  cargoRed: THREE.MeshStandardMaterial;
  beaconAmber: THREE.MeshStandardMaterial;
  lightWhite: THREE.MeshBasicMaterial;
  lightBlue: THREE.MeshBasicMaterial;
  lightGreen: THREE.MeshBasicMaterial;
  lightRed: THREE.MeshBasicMaterial;
  aircraftWhite: THREE.MeshStandardMaterial;
  airlineNavy: THREE.MeshStandardMaterial;
  airlineTeal: THREE.MeshStandardMaterial;
  heliUtilityYellow: THREE.MeshStandardMaterial;
  heliMedevacRed: THREE.MeshStandardMaterial;
  cockpitTint: THREE.MeshStandardMaterial;
  rotorBlade: THREE.MeshStandardMaterial;
  rotorBlur: THREE.MeshBasicMaterial;
  unitBox: THREE.BoxGeometry;
  unitCyl: THREE.CylinderGeometry;
  unitOct: THREE.CylinderGeometry;
  dispose: () => void;
}

export function createAirportMaterialSet(): AirportMaterialSet {
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  return {
    apronConcrete: trackMat(
      new THREE.MeshStandardMaterial({ color: "#C6CCD2", roughness: 0.84, metalness: 0.04 })
    ),
    runwayAsphalt: trackMat(
      new THREE.MeshStandardMaterial({ color: "#282D35", roughness: 0.88, metalness: 0.04 })
    ),
    taxiwayAsphalt: trackMat(
      new THREE.MeshStandardMaterial({ color: "#39404B", roughness: 0.85, metalness: 0.04 })
    ),
    runwayWhite: trackMat(
      new THREE.MeshStandardMaterial({ color: "#F1F5F9", roughness: 0.72, metalness: 0.02 })
    ),
    taxiYellow: trackMat(
      new THREE.MeshStandardMaterial({ color: "#F59E0B", roughness: 0.62, metalness: 0.06 })
    ),
    terminalSteel: trackMat(
      new THREE.MeshStandardMaterial({ color: "#526071", roughness: 0.44, metalness: 0.58 })
    ),
    terminalGlass: trackMat(
      new THREE.MeshStandardMaterial({ color: "#5FA3C8", roughness: 0.14, metalness: 0.72 })
    ),
    terminalRoof: trackMat(
      new THREE.MeshStandardMaterial({ color: "#E6EBF0", roughness: 0.42, metalness: 0.34 })
    ),
    hangarMetal: trackMat(
      new THREE.MeshStandardMaterial({ color: "#9AA5B2", roughness: 0.52, metalness: 0.48 })
    ),
    cargoRed: trackMat(
      new THREE.MeshStandardMaterial({ color: "#CF4E36", roughness: 0.58, metalness: 0.14 })
    ),
    beaconAmber: trackMat(
      new THREE.MeshStandardMaterial({
        color: "#FBBF24",
        emissive: "#F59E0B",
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    ),
    lightWhite: trackMat(new THREE.MeshBasicMaterial({ color: "#FEF9C3" })),
    lightBlue: trackMat(new THREE.MeshBasicMaterial({ color: "#38BDF8" })),
    lightGreen: trackMat(new THREE.MeshBasicMaterial({ color: "#34D399" })),
    lightRed: trackMat(new THREE.MeshBasicMaterial({ color: "#F87171" })),
    aircraftWhite: trackMat(
      new THREE.MeshStandardMaterial({ color: "#F8FAFC", roughness: 0.34, metalness: 0.26 })
    ),
    airlineNavy: trackMat(
      new THREE.MeshStandardMaterial({ color: "#1D4ED8", roughness: 0.38, metalness: 0.28 })
    ),
    airlineTeal: trackMat(
      new THREE.MeshStandardMaterial({ color: "#0D9488", roughness: 0.38, metalness: 0.26 })
    ),
    heliUtilityYellow: trackMat(
      new THREE.MeshStandardMaterial({ color: "#EA580C", roughness: 0.42, metalness: 0.24 })
    ),
    heliMedevacRed: trackMat(
      new THREE.MeshStandardMaterial({ color: "#DC2626", roughness: 0.38, metalness: 0.22 })
    ),
    cockpitTint: trackMat(
      new THREE.MeshStandardMaterial({ color: "#182436", roughness: 0.12, metalness: 0.78 })
    ),
    rotorBlade: trackMat(
      new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.48, metalness: 0.38 })
    ),
    rotorBlur: trackMat(
      new THREE.MeshBasicMaterial({
        color: "#CBD5E1",
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    ),
    unitBox: trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    unitCyl: trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10)),
    unitOct: trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
    dispose: () => {
      mats.forEach((m) => m.dispose());
      geos.forEach((g) => g.dispose());
    },
  };
}

export interface AirportLayoutAnchors {
  level: 1 | 2;
  runwayStartLocal: THREE.Vector3;
  runwayEndLocal: THREE.Vector3;
  gateSpotsLocal: Array<{ pos: THREE.Vector3; yaw: number }>;
  taxiOutRouteLocal: THREE.Vector3[];
  taxiReturnRouteLocal: THREE.Vector3[];
  helipadsLocal: THREE.Vector3[];
  detailGroup: THREE.Group;
  atcRadarPivot: THREE.Object3D | null;
}

function pushInst(
  list: THREE.Matrix4[],
  dummy: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  ry = 0
) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, ry, 0);
  dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix();
  list.push(dummy.matrix.clone());
}

function flushInstanced(
  parent: THREE.Object3D,
  matrices: THREE.Matrix4[],
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow = false,
  receiveShadow = false
) {
  if (matrices.length === 0) return;
  const im = new THREE.InstancedMesh(geo, mat, matrices.length);
  im.userData.isSharedGeometry = true;
  im.castShadow = castShadow;
  im.receiveShadow = receiveShadow;
  for (let i = 0; i < matrices.length; i++) {
    im.setMatrixAt(i, matrices[i]);
  }
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  parent.add(im);
}

function mergeBucketParts(
  parts: Array<{ geo: THREE.BufferGeometry; x: number; y: number; z: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }>,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh | null {
  if (parts.length === 0) return null;
  const list: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    pos.set(p.x, p.y, p.z);
    euler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    quat.setFromEuler(euler);
    scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
    mat4.compose(pos, quat, scale);
    g.applyMatrix4(mat4);
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  list.forEach((g) => g.dispose());
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Builds either a Regional Airport (Level 1, 2x2 parcels = 49.4m x 49.4m)
 * or an International Airport (Level 2, 3x2 parcels = 77.4m x 49.4m).
 * Uses InstancedMesh for lights, markings, terminal glass mullions, and fencing,
 * plus a separate detailGroup for distance-based LOD culling.
 */
export function buildAirportFacility(
  level: 1 | 2,
  cityMats: StylizedMaterialSet,
  airMats: AirportMaterialSet
): { group: THREE.Group; anchors: AirportLayoutAnchors } {
  const isIntl = level >= 2;
  const padW = isIntl ? 77.4 : 49.4;
  const padD = 49.4;

  const group = new THREE.Group();
  const detailGroup = new THREE.Group();
  detailGroup.userData.isAirportDetailLod = true;
  group.add(detailGroup);

  const dummy = new THREE.Object3D();

  // Instanced batches (shared unitBox / unitCyl geometries!)
  const apronMats: THREE.Matrix4[] = [];
  const runwayMats: THREE.Matrix4[] = [];
  const taxiMats: THREE.Matrix4[] = [];
  const whiteMarkMats: THREE.Matrix4[] = [];
  const yellowMarkMats: THREE.Matrix4[] = [];
  const whiteLightMats: THREE.Matrix4[] = [];
  const blueLightMats: THREE.Matrix4[] = [];
  const greenLightMats: THREE.Matrix4[] = [];
  const redLightMats: THREE.Matrix4[] = [];
  const fenceMats: THREE.Matrix4[] = [];
  const windowGlassMats: THREE.Matrix4[] = [];
  const steelDetailMats: THREE.Matrix4[] = [];

  // 1. Base Turf Pad + Apron Concrete + Access Road Loop
  const baseTurf = new THREE.Mesh(
    new THREE.BoxGeometry(padW, 0.1, padD),
    cityMats.foliageOlive
  );
  baseTurf.position.set(0, 0.05, 0);
  baseTurf.receiveShadow = true;
  baseTurf.userData.isGroundPad = true;
  group.add(baseTurf);

  const runwayZ = isIntl ? 11.2 : 11.5;
  const runwayW = isIntl ? 72.0 : 45.6;
  const runwayD = isIntl ? 10.6 : 8.6;
  const taxiZ = isIntl ? 1.8 : 2.6;
  const apronZ = isIntl ? -8.6 : -6.6;
  const apronW = isIntl ? 44.0 : 25.0;
  const apronD = isIntl ? 12.2 : 10.4;

  // Main paved runway & taxiway
  pushInst(runwayMats, dummy, 0, 0.115, runwayZ, runwayW, 0.06, runwayD);
  pushInst(taxiMats, dummy, 0, 0.112, taxiZ, runwayW - (isIntl ? 10 : 8), 0.055, isIntl ? 3.2 : 2.5);

  // Runway connecting taxiways (left, right, and center high-speed turnoff on International)
  const linkX = runwayW * 0.5 - (isIntl ? 6.5 : 5.2);
  pushInst(taxiMats, dummy, -linkX, 0.112, (runwayZ + taxiZ) * 0.5, 2.8, 0.055, runwayZ - taxiZ);
  pushInst(taxiMats, dummy, linkX, 0.112, (runwayZ + taxiZ) * 0.5, 2.8, 0.055, runwayZ - taxiZ);
  if (isIntl) {
    pushInst(taxiMats, dummy, -8.5, 0.112, (runwayZ + taxiZ) * 0.5, 2.5, 0.055, runwayZ - taxiZ, 0.38);
    pushInst(taxiMats, dummy, 10.5, 0.112, (runwayZ + taxiZ) * 0.5, 2.5, 0.055, runwayZ - taxiZ, -0.38);
  }

  // Apron Concrete Pad
  pushInst(apronMats, dummy, isIntl ? -4.0 : -3.5, 0.114, apronZ, apronW, 0.06, apronD);
  // Taxiway-to-Apron lead-ins
  pushInst(taxiMats, dummy, isIntl ? -13.0 : -9.0, 0.112, (taxiZ + apronZ) * 0.5, 3.0, 0.055, taxiZ - apronZ);
  pushInst(taxiMats, dummy, isIntl ? 5.0 : 2.0, 0.112, (taxiZ + apronZ) * 0.5, 3.0, 0.055, taxiZ - apronZ);

  // Airport Access Road & Parking Strip along north edge (z = -20.8)
  pushInst(taxiMats, dummy, 0, 0.11, -padD * 0.5 + 2.4, padW - 3.2, 0.05, 3.4);
  pushInst(apronMats, dummy, isIntl ? 18.0 : 12.0, 0.112, -padD * 0.5 + 6.5, isIntl ? 15.0 : 10.0, 0.05, 5.2);

  // 2. Runway Markings (InstancedMesh!)
  // Threshold piano bars (both ends)
  const threshX = runwayW * 0.5 - 2.6;
  const barCount = isIntl ? 6 : 4;
  for (let b = 0; b < barCount; b++) {
    const bz = runwayZ + (b - (barCount - 1) * 0.5) * 1.35;
    pushInst(whiteMarkMats, dummy, -threshX, 0.15, bz, 3.1, 0.014, 0.55);
    pushInst(whiteMarkMats, dummy, threshX, 0.15, bz, 3.1, 0.014, 0.55);
  }
  // Aiming point blocks + edge lines
  pushInst(whiteMarkMats, dummy, -runwayW * 0.34, 0.15, runwayZ - 2.2, 4.2, 0.014, 0.85);
  pushInst(whiteMarkMats, dummy, -runwayW * 0.34, 0.15, runwayZ + 2.2, 4.2, 0.014, 0.85);
  pushInst(whiteMarkMats, dummy, runwayW * 0.34, 0.15, runwayZ - 2.2, 4.2, 0.014, 0.85);
  pushInst(whiteMarkMats, dummy, runwayW * 0.34, 0.15, runwayZ + 2.2, 4.2, 0.014, 0.85);
  pushInst(whiteMarkMats, dummy, 0, 0.15, runwayZ - runwayD * 0.5 + 0.35, runwayW - 1.2, 0.012, 0.22);
  pushInst(whiteMarkMats, dummy, 0, 0.15, runwayZ + runwayD * 0.5 - 0.35, runwayW - 1.2, 0.012, 0.22);

  // Dashed runway centerline
  const dashStart = -runwayW * 0.5 + 6.0;
  const dashEnd = runwayW * 0.5 - 6.0;
  for (let x = dashStart; x <= dashEnd; x += 4.5) {
    pushInst(whiteMarkMats, dummy, x, 0.15, runwayZ, 2.3, 0.014, 0.28);
  }

  // Yellow taxiway centerline & apron safety markings
  pushInst(yellowMarkMats, dummy, 0, 0.146, taxiZ, runwayW - (isIntl ? 11 : 9), 0.012, 0.18);
  pushInst(yellowMarkMats, dummy, -linkX, 0.146, (runwayZ + taxiZ) * 0.5, 0.18, 0.012, runwayZ - taxiZ);
  pushInst(yellowMarkMats, dummy, linkX, 0.146, (runwayZ + taxiZ) * 0.5, 0.18, 0.012, runwayZ - taxiZ);
  const gateCount = isIntl ? 3 : 2;
  const gateSpacing = isIntl ? 11.5 : 9.2;
  const gateOriginX = isIntl ? -15.5 : -8.2;
  for (let g = 0; g < gateCount; g++) {
    const gx = gateOriginX + g * gateSpacing;
    pushInst(yellowMarkMats, dummy, gx, 0.148, apronZ + 1.2, 0.22, 0.014, 6.0);
    pushInst(yellowMarkMats, dummy, gx, 0.148, apronZ - 1.6, 2.2, 0.014, 0.22);
  }

  // 3. Runway, Threshold, Approach & Taxiway Edge Lights (Detail LOD InstancedMesh!)
  for (let x = -runwayW * 0.5 + 1.2; x <= runwayW * 0.5 - 1.2; x += 5.2) {
    pushInst(whiteLightMats, dummy, x, 0.24, runwayZ - runwayD * 0.5 - 0.25, 0.24, 0.22, 0.24);
    pushInst(whiteLightMats, dummy, x, 0.24, runwayZ + runwayD * 0.5 + 0.25, 0.24, 0.22, 0.24);
  }
  for (let z = runwayZ - runwayD * 0.42; z <= runwayZ + runwayD * 0.42; z += 1.6) {
    pushInst(greenLightMats, dummy, -runwayW * 0.5 + 0.35, 0.22, z, 0.22, 0.18, 0.22);
    pushInst(redLightMats, dummy, runwayW * 0.5 - 0.35, 0.22, z, 0.22, 0.18, 0.22);
  }
  for (let x = -runwayW * 0.44; x <= runwayW * 0.44; x += 6.2) {
    pushInst(blueLightMats, dummy, x, 0.22, taxiZ - 1.7, 0.18, 0.18, 0.18);
    pushInst(blueLightMats, dummy, x, 0.22, taxiZ + 1.7, 0.18, 0.18, 0.18);
  }
  // PAPI lights (4-box precision approach indicator)
  for (let p = 0; p < 4; p++) {
    pushInst(
      p < 2 ? whiteLightMats : redLightMats,
      dummy,
      -runwayW * 0.36 + p * 0.75,
      0.28,
      runwayZ - runwayD * 0.5 - 0.9,
      0.34,
      0.24,
      0.34
    );
  }

  // 4. Helipads (1 on Regional, 2 on International)
  const helipadsLocal: THREE.Vector3[] = [];
  const addHelipad = (hx: number, hz: number) => {
    helipadsLocal.push(new THREE.Vector3(hx, 0.16, hz));
    pushInst(apronMats, dummy, hx, 0.118, hz, 7.6, 0.06, 7.6);
    pushInst(yellowMarkMats, dummy, hx, 0.15, hz - 3.3, 6.8, 0.014, 0.24);
    pushInst(yellowMarkMats, dummy, hx, 0.15, hz + 3.3, 6.8, 0.014, 0.24);
    pushInst(yellowMarkMats, dummy, hx - 3.3, 0.15, hz, 0.24, 0.014, 6.8);
    pushInst(yellowMarkMats, dummy, hx + 3.3, 0.15, hz, 0.24, 0.014, 6.8);
    // Crisp 'H' marking
    pushInst(whiteMarkMats, dummy, hx - 1.1, 0.152, hz, 0.42, 0.015, 3.4);
    pushInst(whiteMarkMats, dummy, hx + 1.1, 0.152, hz, 0.42, 0.015, 3.4);
    pushInst(whiteMarkMats, dummy, hx, 0.152, hz, 2.2, 0.015, 0.42);
    // Corner helipad perimeter lights
    [-3.4, 3.4].forEach((ox) => {
      [-3.4, 3.4].forEach((oz) => {
        pushInst(greenLightMats, dummy, hx + ox, 0.24, hz + oz, 0.2, 0.2, 0.2);
      });
    });
  };

  if (isIntl) {
    addHelipad(23.5, -8.8);
    addHelipad(32.5, -8.8);
  } else {
    addHelipad(16.5, -7.2);
  }

  // 5. Terminal, Concourses, Jet Bridges, ATC Tower, Hangars & Cargo Facilities
  const concreteParts: Parameters<typeof mergeBucketParts>[0] = [];
  const roofParts: Parameters<typeof mergeBucketParts>[0] = [];
  const steelParts: Parameters<typeof mergeBucketParts>[0] = [];
  const hangarParts: Parameters<typeof mergeBucketParts>[0] = [];
  const cargoParts: Parameters<typeof mergeBucketParts>[0] = [];

  const termZ = isIntl ? -16.8 : -15.6;
  const termX = isIntl ? -5.0 : -4.5;

  if (!isIntl) {
    // --- REGIONAL TERMINAL (compact modern glass-and-concrete concourse) ---
    concreteParts.push({ geo: airMats.unitBox, x: termX, y: 2.0, z: termZ, sx: 16.5, sy: 3.8, sz: 6.2 });
    roofParts.push({ geo: airMats.unitBox, x: termX, y: 4.1, z: termZ + 0.5, rx: -0.06, sx: 17.6, sy: 0.45, sz: 7.8 });
    // Terminal drop-off canopy
    steelParts.push({ geo: airMats.unitBox, x: termX, y: 2.3, z: termZ - 3.8, sx: 8.6, sy: 0.22, sz: 1.8 });
    // Window curtain-wall bands (Instanced)
    for (let wx = -6.8; wx <= 6.8; wx += 2.2) {
      pushInst(windowGlassMats, dummy, termX + wx, 2.05, termZ + 3.12, 1.75, 2.4, 0.14);
      pushInst(windowGlassMats, dummy, termX + wx, 2.05, termZ - 3.12, 1.75, 2.4, 0.14);
    }
    // Single Arched Aircraft Hangar (west side)
    hangarParts.push({ geo: airMats.unitBox, x: -17.8, y: 2.4, z: -13.5, sx: 8.8, sy: 4.6, sz: 9.2 });
    roofParts.push({ geo: airMats.unitCyl, x: -17.8, y: 4.7, z: -13.5, rx: Math.PI * 0.5, sx: 8.9, sy: 9.2, sz: 3.6 });
    steelParts.push({ geo: airMats.unitBox, x: -17.8, y: 2.1, z: -8.85, sx: 6.8, sy: 3.8, sz: 0.2 });
    // Fuel tank & ground service shed
    cargoParts.push({ geo: airMats.unitCyl, x: -19.2, y: 1.2, z: -4.8, rz: Math.PI * 0.5, sx: 1.8, sy: 3.6, sz: 1.8 });
    concreteParts.push({ geo: airMats.unitBox, x: -15.5, y: 0.9, z: -4.2, sx: 3.0, sy: 1.6, sz: 2.4 });
  } else {
    // --- INTERNATIONAL TERMINAL (grand curved/multi-wing steel & glass terminal + concourses) ---
    // Central grand hall
    concreteParts.push({ geo: airMats.unitBox, x: termX, y: 3.1, z: termZ, sx: 26.0, sy: 6.0, sz: 8.4 });
    roofParts.push({ geo: airMats.unitBox, x: termX, y: 6.4, z: termZ + 0.6, rx: -0.05, sx: 28.0, sy: 0.7, sz: 10.6 });
    // East & West angled concourse wings
    concreteParts.push({ geo: airMats.unitBox, x: termX - 17.5, y: 2.3, z: termZ + 1.8, ry: 0.16, sx: 13.5, sy: 4.4, sz: 5.8 });
    roofParts.push({ geo: airMats.unitBox, x: termX - 17.5, y: 4.75, z: termZ + 1.8, ry: 0.16, sx: 14.4, sy: 0.55, sz: 6.8 });
    concreteParts.push({ geo: airMats.unitBox, x: termX + 17.5, y: 2.3, z: termZ + 1.8, ry: -0.16, sx: 13.5, sy: 4.4, sz: 5.8 });
    roofParts.push({ geo: airMats.unitBox, x: termX + 17.5, y: 4.75, z: termZ + 1.8, ry: -0.16, sx: 14.4, sy: 0.55, sz: 6.8 });
    // Departure canopy & drop-off awning
    steelParts.push({ geo: airMats.unitBox, x: termX, y: 3.3, z: termZ - 4.9, sx: 16.0, sy: 0.35, sz: 2.4 });

    // Terminal glass curtain wall bays (InstancedMesh)
    for (let wx = -11.5; wx <= 11.5; wx += 2.5) {
      pushInst(windowGlassMats, dummy, termX + wx, 3.2, termZ + 4.24, 2.1, 4.1, 0.16);
      pushInst(windowGlassMats, dummy, termX + wx, 3.2, termZ - 4.24, 2.1, 4.1, 0.16);
    }
    for (let wx = -5.0; wx <= 5.0; wx += 2.5) {
      pushInst(windowGlassMats, dummy, termX - 17.5 + wx, 2.3, termZ + 4.8, 1.9, 2.9, 0.16, 0.16);
      pushInst(windowGlassMats, dummy, termX + 17.5 + wx, 2.3, termZ + 4.8, 1.9, 2.9, 0.16, -0.16);
    }

    // 3 Articulated Passenger Jet Bridges extending onto the apron
    for (let g = 0; g < 3; g++) {
      const gx = gateOriginX + g * gateSpacing;
      steelParts.push({ geo: airMats.unitBox, x: gx - 0.8, y: 2.6, z: termZ + 6.4, sx: 1.35, sy: 1.45, sz: 4.4 });
      steelParts.push({ geo: airMats.unitCyl, x: gx - 0.8, y: 1.2, z: termZ + 8.3, sx: 0.45, sy: 2.4, sz: 0.45 });
      concreteParts.push({ geo: airMats.unitBox, x: gx - 0.8, y: 2.6, z: termZ + 8.9, ry: 0.35, sx: 1.45, sy: 1.35, sz: 1.8 });
    }

    // Twin Large Maintenance Hangars (west side)
    [-19.2, -8.8].forEach((hz) => {
      hangarParts.push({ geo: airMats.unitBox, x: -31.0, y: 2.9, z: hz, sx: 10.6, sy: 5.6, sz: 8.6 });
      roofParts.push({ geo: airMats.unitCyl, x: -31.0, y: 5.7, z: hz, rx: Math.PI * 0.5, sx: 10.8, sy: 8.6, sz: 4.0 });
      steelParts.push({ geo: airMats.unitBox, x: -25.6, y: 2.4, z: hz, sx: 0.25, sy: 4.6, sz: 6.4 });
    });

    // Dedicated Cargo Terminal & Fuel Farm (east side)
    cargoParts.push({ geo: airMats.unitBox, x: 28.5, y: 2.2, z: -17.5, sx: 12.0, sy: 4.2, sz: 6.8 });
    roofParts.push({ geo: airMats.unitBox, x: 28.5, y: 4.45, z: -17.5, sx: 12.6, sy: 0.38, sz: 7.2 });
    steelParts.push({ geo: airMats.unitBox, x: 28.5, y: 1.5, z: -14.0, sx: 9.6, sy: 2.2, sz: 0.3 });
    // Fuel tanks
    cargoParts.push({ geo: airMats.unitCyl, x: 34.5, y: 1.4, z: -2.2, sx: 2.6, sy: 2.8, sz: 2.6 });
    cargoParts.push({ geo: airMats.unitCyl, x: 31.2, y: 1.4, z: -2.2, sx: 2.6, sy: 2.8, sz: 2.6 });
  }

  // 6. ATC Control Tower (compact on Regional, prominent sculpted tower on International)
  const atcX = isIntl ? 15.5 : 8.8;
  const atcZ = isIntl ? -15.2 : -14.5;
  const atcH = isIntl ? 17.5 : 10.2;
  const cabR = isIntl ? 3.2 : 2.1;

  // Concrete shaft + flared collar
  concreteParts.push({ geo: airMats.unitOct, x: atcX, y: atcH * 0.42, z: atcZ, sx: cabR * 0.95, sy: atcH * 0.84, sz: cabR * 0.95 });
  concreteParts.push({ geo: airMats.unitOct, x: atcX, y: atcH * 0.86, z: atcZ, sx: cabR * 1.45, sy: 1.1, sz: cabR * 1.45 });
  roofParts.push({ geo: airMats.unitOct, x: atcX, y: atcH + 1.55, z: atcZ, sx: cabR * 1.65, sy: 0.55, sz: cabR * 1.65 });

  // Observation glass cab
  const cabMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(cabR * 0.85, cabR * 0.68, 2.2, 8),
    airMats.terminalGlass
  );
  cabMesh.position.set(atcX, atcH + 0.3, atcZ);
  group.add(cabMesh);

  // Rotating Radar Dish Pivot on ATC roof
  const atcRadarPivot = new THREE.Group();
  atcRadarPivot.position.set(atcX, atcH + 2.25, atcZ);
  const radarMast = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
  radarMast.userData.isSharedGeometry = true;
  radarMast.scale.set(0.32, 0.9, 0.32);
  atcRadarPivot.add(radarMast);
  const radarBar = new THREE.Mesh(airMats.unitBox, airMats.aircraftWhite);
  radarBar.userData.isSharedGeometry = true;
  radarBar.position.set(0, 0.55, 0);
  radarBar.scale.set(isIntl ? 2.4 : 1.5, 0.45, 0.32);
  atcRadarPivot.add(radarBar);
  const beacon = new THREE.Mesh(airMats.unitOct, airMats.beaconAmber);
  beacon.userData.isSharedGeometry = true;
  beacon.position.set(0, 0.95, 0);
  beacon.scale.set(0.36, 0.36, 0.36);
  atcRadarPivot.add(beacon);
  group.add(atcRadarPivot);

  // 7. Ground Service Props & Perimeter Security Fencing (Detail LOD InstancedMesh!)
  for (let i = 0; i < (isIntl ? 5 : 2); i++) {
    const cx = (isIntl ? -19 : -10) + i * 8.2;
    pushInst(steelDetailMats, dummy, cx, 0.45, apronZ - 4.0, 1.5, 0.65, 0.9);
  }
  // Parked cars in airport parking lot
  const parkX0 = isIntl ? 12.5 : 8.5;
  for (let c = 0; c < (isIntl ? 6 : 3); c++) {
    pushInst(
      c % 2 === 0 ? steelDetailMats : whiteMarkMats,
      dummy,
      parkX0 + c * 2.1,
      0.42,
      -padD * 0.5 + 6.5,
      1.1,
      0.55,
      2.1
    );
  }
  if (isIntl) {
    // Perimeter fence posts along runway/apron perimeter
    for (let x = -padW * 0.48; x <= padW * 0.48; x += 4.8) {
      pushInst(fenceMats, dummy, x, 0.65, padD * 0.48, 0.14, 1.1, 0.14);
    }
    for (let z = -padD * 0.44; z <= padD * 0.44; z += 4.8) {
      pushInst(fenceMats, dummy, -padW * 0.48, 0.65, z, 0.14, 1.1, 0.14);
      pushInst(fenceMats, dummy, padW * 0.48, 0.65, z, 0.14, 1.1, 0.14);
    }
  }

  // Merge static architectural shells (few draw calls!)
  const mergedConcrete = mergeBucketParts(concreteParts, airMats.apronConcrete, true, true);
  const mergedRoof = mergeBucketParts(roofParts, airMats.terminalRoof, true, true);
  const mergedSteel = mergeBucketParts(steelParts, airMats.terminalSteel, true, true);
  const mergedHangar = mergeBucketParts(hangarParts, airMats.hangarMetal, true, true);
  const mergedCargo = mergeBucketParts(cargoParts, airMats.cargoRed, true, true);
  [mergedConcrete, mergedRoof, mergedSteel, mergedHangar, mergedCargo].forEach((m) => {
    if (m) group.add(m);
  });

  // Flush batched InstancedMeshes
  flushInstanced(group, apronMats, airMats.unitBox, airMats.apronConcrete, false, true);
  flushInstanced(group, runwayMats, airMats.unitBox, airMats.runwayAsphalt, false, true);
  flushInstanced(group, taxiMats, airMats.unitBox, airMats.taxiwayAsphalt, false, true);
  flushInstanced(group, whiteMarkMats, airMats.unitBox, airMats.runwayWhite, false, false);
  flushInstanced(group, yellowMarkMats, airMats.unitBox, airMats.taxiYellow, false, false);
  flushInstanced(group, windowGlassMats, airMats.unitBox, airMats.terminalGlass, false, false);

  // Detail LOD InstancedMeshes (hidden when zoomed far out!)
  flushInstanced(detailGroup, whiteLightMats, airMats.unitBox, airMats.lightWhite, false, false);
  flushInstanced(detailGroup, blueLightMats, airMats.unitBox, airMats.lightBlue, false, false);
  flushInstanced(detailGroup, greenLightMats, airMats.unitBox, airMats.lightGreen, false, false);
  flushInstanced(detailGroup, redLightMats, airMats.unitBox, airMats.lightRed, false, false);
  flushInstanced(detailGroup, fenceMats, airMats.unitBox, airMats.terminalSteel, false, false);
  flushInstanced(detailGroup, steelDetailMats, airMats.unitBox, airMats.terminalSteel, false, false);

  const gateSpotsLocal: Array<{ pos: THREE.Vector3; yaw: number }> = [];
  for (let g = 0; g < gateCount; g++) {
    gateSpotsLocal.push({
      pos: new THREE.Vector3(gateOriginX + g * gateSpacing, 0.16, apronZ + 1.0),
      yaw: 0,
    });
  }

  const runwayStartLocal = new THREE.Vector3(-runwayW * 0.5 + 4.5, 0.16, runwayZ);
  const runwayEndLocal = new THREE.Vector3(runwayW * 0.5 - 4.5, 0.16, runwayZ);

  const taxiOutRouteLocal = [
    new THREE.Vector3(gateOriginX, 0.16, taxiZ),
    new THREE.Vector3(-linkX, 0.16, taxiZ),
    runwayStartLocal.clone(),
  ];
  const taxiReturnRouteLocal = [
    new THREE.Vector3(linkX, 0.16, runwayZ),
    new THREE.Vector3(linkX, 0.16, taxiZ),
    new THREE.Vector3(gateOriginX, 0.16, taxiZ),
  ];

  return {
    group,
    anchors: {
      level,
      runwayStartLocal,
      runwayEndLocal,
      gateSpotsLocal,
      taxiOutRouteLocal,
      taxiReturnRouteLocal,
      helipadsLocal,
      detailGroup,
      atcRadarPivot,
    },
  };
}

// ============================================================================
// Aircraft & Helicopter Models (Shared Geometries & Independent Rotor/Prop Pivots)
// ============================================================================

export interface AircraftRig {
  kind: AviationCraftKind;
  propellerPivots: THREE.Object3D[];
  propBlurDiscs: THREE.Mesh[];
  mainRotorPivot: THREE.Object3D | null;
  tailRotorPivot: THREE.Object3D | null;
  mainBlurDisc: THREE.Mesh | null;
  gearGroup: THREE.Group | null;
}

/**
 * Builds a Passenger Jet (swept wings, winglets, twin underwing turbofan engines — NO propellers,
 * cockpit/cabin windows, tail stabilizers, retractable landing gear, airline livery).
 * Forward axis = +Z.
 */
export function buildPassengerJet(
  airMats: AirportMaterialSet,
  variantIdx = 0
): THREE.Group {
  const root = new THREE.Group();
  const liveryMat = variantIdx % 2 === 0 ? airMats.airlineNavy : airMats.airlineTeal;

  // Fuselage body (+Z nose)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 4.4, 10), airMats.aircraftWhite);
  body.rotation.x = Math.PI * 0.5;
  body.position.set(0, 0.72, 0);
  body.castShadow = true;
  root.add(body);

  // Nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.05, 10), airMats.aircraftWhite);
  nose.rotation.x = Math.PI * 0.5;
  nose.position.set(0, 0.68, 2.7);
  nose.castShadow = true;
  root.add(nose);

  // Tail cone
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 10), liveryMat);
  tailCone.rotation.x = -Math.PI * 0.5;
  tailCone.position.set(0, 0.74, -2.75);
  root.add(tailCone);

  // Cockpit windshield & passenger window stripe
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.46), airMats.cockpitTint);
  cockpit.position.set(0, 0.92, 2.15);
  cockpit.rotation.x = 0.28;
  root.add(cockpit);

  const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 3.4), airMats.cockpitTint);
  windowStrip.position.set(0, 0.8, 0.1);
  root.add(windowStrip);

  const liveryStripe = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 3.8), liveryMat);
  liveryStripe.position.set(0, 0.64, -0.05);
  root.add(liveryStripe);

  // Swept Main Wings + Winglets
  ([-1, 1] as const).forEach((side) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.11, 1.05), airMats.aircraftWhite);
    wing.position.set(side * 1.48, 0.62, -0.15);
    wing.rotation.y = side * -0.34;
    wing.castShadow = true;
    root.add(wing);

    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.36), liveryMat);
    winglet.position.set(side * 2.75, 0.85, -0.62);
    winglet.rotation.z = side * -0.22;
    root.add(winglet);

    // Underwing Turbofan Jet Engine Nacelle (intake + nozzle, NO propeller!)
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.95, 10), airMats.hangarMetal);
    nacelle.rotation.x = Math.PI * 0.5;
    nacelle.position.set(side * 1.15, 0.44, 0.18);
    nacelle.castShadow = true;
    root.add(nacelle);

    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 10), airMats.cockpitTint);
    intake.rotation.x = Math.PI * 0.5;
    intake.position.set(side * 1.15, 0.44, 0.66);
    root.add(intake);
  });

  // Vertical Tail Fin & Horizontal Stabilizers
  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.25, 0.95), liveryMat);
  vFin.position.set(0, 1.42, -2.55);
  vFin.rotation.x = -0.35;
  vFin.castShadow = true;
  root.add(vFin);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.55), airMats.aircraftWhite);
  hStab.position.set(0, 0.85, -2.72);
  root.add(hStab);

  // Tricycle Landing Gear (retractable!)
  const gearGroup = new THREE.Group();
  const noseGear = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
  noseGear.userData.isSharedGeometry = true;
  noseGear.scale.set(0.08, 0.42, 0.08);
  noseGear.position.set(0, 0.25, 1.9);
  gearGroup.add(noseGear);
  ([-0.8, 0.8] as const).forEach((gx) => {
    const mainGear = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
    mainGear.userData.isSharedGeometry = true;
    mainGear.scale.set(0.1, 0.42, 0.1);
    mainGear.position.set(gx, 0.25, -0.2);
    gearGroup.add(mainGear);
  });
  root.add(gearGroup);

  const rig: AircraftRig = {
    kind: "jet",
    propellerPivots: [],
    propBlurDiscs: [],
    mainRotorPivot: null,
    tailRotorPivot: null,
    mainBlurDisc: null,
    gearGroup,
  };
  root.userData.aviationRig = rig;
  return root;
}

/**
 * Builds a Twin-Propeller Regional Aircraft with independently rotating left/right propellers.
 * Forward axis = +Z.
 */
export function buildPropellerAircraft(airMats: AirportMaterialSet): THREE.Group {
  const root = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 3.2, 10), airMats.aircraftWhite);
  body.rotation.x = Math.PI * 0.5;
  body.position.set(0, 0.58, 0);
  body.castShadow = true;
  root.add(body);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.72, 10), airMats.airlineTeal);
  nose.rotation.x = Math.PI * 0.5;
  nose.position.set(0, 0.56, 1.94);
  root.add(nose);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.45), airMats.cockpitTint);
  cockpit.position.set(0, 0.74, 1.32);
  cockpit.rotation.x = 0.24;
  root.add(cockpit);

  const cabinWindows = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 1.9), airMats.cockpitTint);
  cabinWindows.position.set(0, 0.65, 0.05);
  root.add(cabinWindows);

  // High wing + T-tail
  const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.1, 0.78), airMats.aircraftWhite);
  wing.position.set(0, 0.88, 0.12);
  wing.castShadow = true;
  root.add(wing);

  const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.95, 0.68), airMats.airlineTeal);
  vTail.position.set(0, 1.1, -1.55);
  vTail.rotation.x = -0.22;
  root.add(vTail);

  const hTail = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.42), airMats.aircraftWhite);
  hTail.position.set(0, 1.52, -1.68);
  root.add(hTail);

  // Twin Wing Nacelles + Independent Spinning Propellers
  const propellerPivots: THREE.Object3D[] = [];
  const propBlurDiscs: THREE.Mesh[] = [];

  ([-1.05, 1.05] as const).forEach((px) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.76, 8), airMats.hangarMetal);
    pod.rotation.x = Math.PI * 0.5;
    pod.position.set(px, 0.82, 0.35);
    root.add(pod);

    const propPivot = new THREE.Group();
    propPivot.position.set(px, 0.82, 0.76);

    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 8), airMats.airlineTeal);
    spinner.rotation.x = Math.PI * 0.5;
    propPivot.add(spinner);

    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(airMats.unitBox, airMats.rotorBlade);
      blade.userData.isSharedGeometry = true;
      blade.scale.set(0.06, 0.44, 0.02);
      blade.rotation.z = (b * Math.PI * 2) / 3;
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI * 2) / 3;
      blade.rotation.z = 0;
      blade.position.y = 0.22;
      arm.add(blade);
      propPivot.add(arm);
    }

    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 12), airMats.rotorBlur);
    disc.visible = false;
    propPivot.add(disc);
    propBlurDiscs.push(disc);

    root.add(propPivot);
    propellerPivots.push(propPivot);
  });

  // Landing Gear
  const gearGroup = new THREE.Group();
  [[0, 1.4], [-0.62, -0.15], [0.62, -0.15]].forEach(([gx, gz]) => {
    const strut = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
    strut.userData.isSharedGeometry = true;
    strut.scale.set(0.07, 0.36, 0.07);
    strut.position.set(gx, 0.22, gz);
    gearGroup.add(strut);
  });
  root.add(gearGroup);

  const rig: AircraftRig = {
    kind: "prop_plane",
    propellerPivots,
    propBlurDiscs,
    mainRotorPivot: null,
    tailRotorPivot: null,
    mainBlurDisc: null,
    gearGroup,
  };
  root.userData.aviationRig = rig;
  return root;
}

/**
 * Builds 3 Visually Distinct Helicopter Variants:
 * - heli_passenger: sleek rounded executive cabin, glass canopy, skids
 * - heli_utility: heavy boxy orange/amber cargo hull, twin turbine pod, heavy skids/hook
 * - heli_emergency: red-and-white medevac hull, searchlight nose pod, rooftop beacon
 * Forward axis = +Z. Main rotor rotates around local Y; tail rotor rotates around local X!
 */
export function buildHelicopter(
  variant: HelicopterVariant,
  airMats: AirportMaterialSet
): THREE.Group {
  const root = new THREE.Group();

  const isUtil = variant === "heli_utility";
  const isEmerg = variant === "heli_emergency";
  const primaryMat = isUtil
    ? airMats.heliUtilityYellow
    : isEmerg
      ? airMats.heliMedevacRed
      : airMats.airlineNavy;
  const trimMat = isUtil ? airMats.terminalSteel : airMats.aircraftWhite;

  // Cabin Body
  if (isUtil) {
    // Rugged heavy-lift cargo fuselage
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.88, 2.35), primaryMat);
    hull.position.set(0, 0.72, 0.15);
    hull.castShadow = true;
    root.add(hull);
    const cargoStripe = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 1.85), trimMat);
    cargoStripe.position.set(0, 0.68, 0.0);
    root.add(cargoStripe);
    const glassNose = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.44, 0.58), airMats.cockpitTint);
    glassNose.position.set(0, 0.8, 1.38);
    glassNose.rotation.x = 0.22;
    root.add(glassNose);
    // Twin overhead turbine pods
    ([-0.24, 0.24] as const).forEach((tx) => {
      const turb = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.95, 8), airMats.hangarMetal);
      turb.rotation.x = Math.PI * 0.5;
      turb.position.set(tx, 1.24, 0.1);
      root.add(turb);
    });
  } else if (isEmerg) {
    // Medevac streamlined hull + nose searchlight pod + roof beacon
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.78, 2.05), airMats.aircraftWhite);
    hull.position.set(0, 0.68, 0.2);
    hull.castShadow = true;
    root.add(hull);
    const medBand = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 1.75), primaryMat);
    medBand.position.set(0, 0.56, 0.1);
    root.add(medBand);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), airMats.cockpitTint);
    canopy.scale.set(0.88, 0.75, 1.1);
    canopy.position.set(0, 0.76, 1.15);
    root.add(canopy);
    // Nose searchlight pod + rooftop beacon
    const searchlight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 8), airMats.lightWhite);
    searchlight.rotation.x = Math.PI * 0.5;
    searchlight.position.set(0.18, 0.38, 1.48);
    root.add(searchlight);
    const medBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), airMats.lightRed);
    medBeacon.position.set(0, 1.14, 0.75);
    root.add(medBeacon);
  } else {
    // Sleek executive passenger helicopter
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), primaryMat);
    hull.scale.set(0.85, 0.78, 1.95);
    hull.position.set(0, 0.68, 0.25);
    hull.castShadow = true;
    root.add(hull);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 8), airMats.cockpitTint);
    canopy.scale.set(0.84, 0.7, 1.2);
    canopy.position.set(0, 0.76, 0.85);
    root.add(canopy);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 1.55), airMats.aircraftWhite);
    stripe.position.set(0, 0.62, 0.1);
    root.add(stripe);
  }

  // Landing Skids (distinct tubular skids + cross struts)
  ([-0.46, 0.46] as const).forEach((sx) => {
    const skid = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
    skid.userData.isSharedGeometry = true;
    skid.rotation.x = Math.PI * 0.5;
    skid.scale.set(0.06, 2.05, 0.06);
    skid.position.set(sx, 0.06, 0.25);
    root.add(skid);
    [-0.45, 0.75].forEach((sz) => {
      const leg = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
      leg.userData.isSharedGeometry = true;
      leg.scale.set(0.05, 0.34, 0.05);
      leg.position.set(sx * 0.85, 0.2, sz);
      leg.rotation.z = sx > 0 ? 0.26 : -0.26;
      root.add(leg);
    });
  });

  // Tail Boom + Vertical Fin + Horizontal Stabilizer
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.95, 8), primaryMat);
  boom.rotation.x = Math.PI * 0.5;
  boom.position.set(0, 0.74, -1.65);
  boom.castShadow = true;
  root.add(boom);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.36), primaryMat);
  fin.position.set(0, 0.96, -2.55);
  fin.rotation.x = -0.28;
  root.add(fin);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.05, 0.22), trimMat);
  hStab.position.set(0, 0.78, -2.25);
  root.add(hStab);

  // Independent Main Rotor Hub & 4 Blades (rotates around local Y!)
  const mainRotorPivot = new THREE.Group();
  mainRotorPivot.position.set(0, isUtil ? 1.38 : 1.18, 0.12);
  const mast = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
  mast.userData.isSharedGeometry = true;
  mast.scale.set(0.14, 0.22, 0.14);
  mainRotorPivot.add(mast);

  const bladeLen = isUtil ? 1.95 : 1.65;
  for (let b = 0; b < 4; b++) {
    const bladeArm = new THREE.Group();
    bladeArm.rotation.y = (b * Math.PI) / 2;
    const blade = new THREE.Mesh(airMats.unitBox, airMats.rotorBlade);
    blade.userData.isSharedGeometry = true;
    blade.scale.set(0.11, 0.03, bladeLen);
    blade.position.set(0, 0.06, bladeLen * 0.5 + 0.06);
    bladeArm.add(blade);
    mainRotorPivot.add(bladeArm);
  }
  const mainBlurDisc = new THREE.Mesh(
    new THREE.CircleGeometry(bladeLen + 0.08, 16),
    airMats.rotorBlur
  );
  mainBlurDisc.rotation.x = -Math.PI * 0.5;
  mainBlurDisc.position.y = 0.06;
  mainBlurDisc.visible = false;
  mainRotorPivot.add(mainBlurDisc);
  root.add(mainRotorPivot);

  // Independent Tail Rotor Hub & 2 Blades (rotates around local X!)
  const tailRotorPivot = new THREE.Group();
  tailRotorPivot.position.set(0.12, 1.0, -2.62);
  const tailHub = new THREE.Mesh(airMats.unitCyl, airMats.terminalSteel);
  tailHub.userData.isSharedGeometry = true;
  tailHub.rotation.z = Math.PI * 0.5;
  tailHub.scale.set(0.08, 0.12, 0.08);
  tailRotorPivot.add(tailHub);

  for (let b = 0; b < 2; b++) {
    const tBlade = new THREE.Mesh(airMats.unitBox, airMats.rotorBlade);
    tBlade.userData.isSharedGeometry = true;
    tBlade.scale.set(0.02, 0.58, 0.07);
    if (b === 1) tBlade.rotation.x = Math.PI * 0.5;
    tailRotorPivot.add(tBlade);
  }
  root.add(tailRotorPivot);

  // Navigation Lights (wingtip/skid green & red)
  const navG = new THREE.Mesh(airMats.unitBox, airMats.lightGreen);
  navG.userData.isSharedGeometry = true;
  navG.scale.set(0.08, 0.08, 0.08);
  navG.position.set(0.45, 0.65, 0.5);
  root.add(navG);
  const navR = new THREE.Mesh(airMats.unitBox, airMats.lightRed);
  navR.userData.isSharedGeometry = true;
  navR.scale.set(0.08, 0.08, 0.08);
  navR.position.set(-0.45, 0.65, 0.5);
  root.add(navR);

  const rig: AircraftRig = {
    kind: variant,
    propellerPivots: [],
    propBlurDiscs: [],
    mainRotorPivot,
    tailRotorPivot,
    mainBlurDisc,
    gearGroup: null,
  };
  root.userData.aviationRig = rig;
  return root;
}
