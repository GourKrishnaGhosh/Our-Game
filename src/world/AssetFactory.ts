import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BuildingLevel, CityBlock, CityTier, FacilityType } from "../types/city";
import type { StylizedMaterialSet } from "./MaterialLibrary";

export const BLOCK_SIZE = 28;

// ============================================================================
// Shared Geometry & Material Pool (zero duplicate allocations & safe disposal)
// ============================================================================

const sharedGeoPool = new Map<string, THREE.BufferGeometry>();
let sharedAssetRefCount = 0;

function qDim(v: number): string {
  return v.toFixed(3);
}

export function getSharedBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `box:${qDim(w)}:${qDim(h)}:${qDim(d)}`;
  let g = sharedGeoPool.get(key) as THREE.BoxGeometry | undefined;
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    sharedGeoPool.set(key, g);
  }
  return g;
}

export function getSharedCylinderGeo(
  rt: number,
  rb: number,
  h: number,
  seg = 10
): THREE.CylinderGeometry {
  const key = `cyl:${qDim(rt)}:${qDim(rb)}:${qDim(h)}:${seg}`;
  let g = sharedGeoPool.get(key) as THREE.CylinderGeometry | undefined;
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    sharedGeoPool.set(key, g);
  }
  return g;
}

export function makeSharedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow = false,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.userData.isSharedGeometry = true;
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

export function retainSharedAssetPools(): void {
  sharedAssetRefCount++;
}

export function releaseSharedAssetPools(): void {
  sharedAssetRefCount = Math.max(0, sharedAssetRefCount - 1);
  if (sharedAssetRefCount > 0) return;
  sharedGeoPool.forEach((g) => g.dispose());
  sharedGeoPool.clear();
  treeTemplatePool.forEach((tpl) => {
    tpl.barkNear.dispose();
    tpl.foliageNear.dispose();
    tpl.barkFar.dispose();
    tpl.foliageFar.dispose();
  });
  treeTemplatePool.clear();
  disposePedestrianPool();
}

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
  desiredWidth: number | null,
  castShadow = true
) {
  target.userData.disposed = false;
  target.userData.skipMerge = true;
  loadGlbTemplate(url).then((template) => {
    if (!template || target.userData.disposed) return;
    const clone = template.clone(true);
    clone.traverse((child) => {
      child.userData.isSharedGlb = true;
      if (child instanceof THREE.Mesh) {
        child.castShadow = castShadow;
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

const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();

function shouldBuildingMeshCastShadow(
  mesh: THREE.Mesh,
  mats: StylizedMaterialSet
): boolean {
  if (mesh.userData.noShadow) return false;
  const mat = mesh.material;
  if (
    mat === mats.glassWindow ||
    mat === mats.storefrontGlass ||
    mat === mats.warmGlow ||
    mat === mats.crosswalkStripe ||
    mat === mats.poolWater ||
    mat === mats.waterFountain
  ) {
    return false;
  }
  if (!mesh.geometry.boundingBox) {
    mesh.geometry.computeBoundingBox();
  }
  if (mesh.geometry.boundingBox) {
    _tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    _tmpBox.getSize(_tmpSize);
    const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z);
    const minDim = Math.min(_tmpSize.x, _tmpSize.y, _tmpSize.z);
    // Tiny trims, mullions, sills, balusters, handles, joints don't need shadow map draw calls
    if (maxDim < 0.55 || (minDim < 0.14 && _tmpSize.y < 1.35 && maxDim < 1.8)) {
      return false;
    }
  }
  return mesh.castShadow;
}

function mergeStaticBuildingByMaterial(
  root: THREE.Group,
  mats: StylizedMaterialSet
): THREE.Group {
  root.updateMatrixWorld(true);

  interface BucketItem {
    mesh: THREE.Mesh;
    castShadow: boolean;
    receiveShadow: boolean;
    material: THREE.Material;
  }
  const buckets = new Map<string, BucketItem[]>();
  const obstructionBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];

  const collect = (node: THREE.Object3D) => {
    if (node.userData.skipMerge) return;
    if (node instanceof THREE.Mesh) {
      if (Array.isArray(node.material)) return;
      const geo = node.geometry;
      if (!geo || !geo.attributes.position) return;
      const castShadow = shouldBuildingMeshCastShadow(node, mats);
      node.castShadow = castShadow;
      if (!node.userData.isGroundPad && geo.boundingBox) {
        _tmpBox.copy(geo.boundingBox).applyMatrix4(node.matrixWorld);
        if (_tmpBox.min.y < 4.5) {
          obstructionBoxes.push({
            minX: _tmpBox.min.x - 0.36,
            maxX: _tmpBox.max.x + 0.36,
            minZ: _tmpBox.min.z - 0.36,
            maxZ: _tmpBox.max.z + 0.36,
          });
        }
      }
      const receiveShadow = node.receiveShadow;
      const isIndexed = geo.index !== null ? 1 : 0;
      const hasNormal = geo.attributes.normal ? 1 : 0;
      const hasUv = geo.attributes.uv ? 1 : 0;
      const key = `${node.material.uuid}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}|${isIndexed}|${hasNormal}|${hasUv}`;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push({ mesh: node, castShadow, receiveShadow, material: node.material });
      return;
    }
    for (let i = 0; i < node.children.length; i++) {
      collect(node.children[i]);
    }
  };

  for (let i = 0; i < root.children.length; i++) {
    collect(root.children[i]);
  }

  const mergedGroup = new THREE.Group();
  const _worldMat = new THREE.Matrix4();
  buckets.forEach((items) => {
    if (items.length < 3) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        _worldMat.copy(item.mesh.matrixWorld);
        item.mesh.removeFromParent();
        item.mesh.position.set(0, 0, 0);
        item.mesh.rotation.set(0, 0, 0);
        item.mesh.scale.set(1, 1, 1);
        item.mesh.applyMatrix4(_worldMat);
        item.mesh.castShadow = item.castShadow;
        item.mesh.receiveShadow = item.receiveShadow;
        mergedGroup.add(item.mesh);
      }
      return;
    }

    const clonedGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < items.length; i++) {
      const src = items[i].mesh;
      const g = src.geometry.clone();
      if (g.attributes.color || g.attributes.tangent) {
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== "position" && attrName !== "normal" && attrName !== "uv") {
            g.deleteAttribute(attrName);
          }
        }
      }
      g.applyMatrix4(src.matrixWorld);
      clonedGeos.push(g);
    }

    const merged = mergeGeometries(clonedGeos, false);
    clonedGeos.forEach((g) => g.dispose());

    if (merged) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        item.mesh.removeFromParent();
        if (!item.mesh.userData.isSharedGeometry) {
          item.mesh.geometry.dispose();
        }
      }
      const out = new THREE.Mesh(merged, items[0].material);
      out.castShadow = items[0].castShadow;
      out.receiveShadow = items[0].receiveShadow;
      mergedGroup.add(out);
    } else {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        _worldMat.copy(item.mesh.matrixWorld);
        item.mesh.removeFromParent();
        item.mesh.position.set(0, 0, 0);
        item.mesh.rotation.set(0, 0, 0);
        item.mesh.scale.set(1, 1, 1);
        item.mesh.applyMatrix4(_worldMat);
        mergedGroup.add(item.mesh);
      }
    }
  });

  // Preserve any skipMerge subtrees (e.g., async GLB trees, lamps, vehicles) and discard empty groups
  const preserved: THREE.Object3D[] = [];
  const collectPreserved = (node: THREE.Object3D) => {
    if (node.userData.skipMerge) {
      node.updateMatrixWorld(true);
      const wm = node.matrixWorld.clone();
      preserved.push(node);
      node.userData.__preservedWorld = wm;
      return;
    }
    for (let i = 0; i < node.children.length; i++) {
      collectPreserved(node.children[i]);
    }
  };
  collectPreserved(root);

  root.clear();
  root.add(mergedGroup);
  preserved.forEach((node) => {
    const wm = node.userData.__preservedWorld as THREE.Matrix4;
    delete node.userData.__preservedWorld;
    node.removeFromParent();
    node.position.set(0, 0, 0);
    node.rotation.set(0, 0, 0);
    node.scale.set(1, 1, 1);
    node.applyMatrix4(wm);
    root.add(node);
  });

  root.userData.obstructionBoxes = obstructionBoxes;
  return root;
}

export function seededRand(seed: number): () => number {
  let s = (Math.abs(seed) % 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ============================================================================
// Realistic Multi-Species Trees & Instanced Grass / Ground Plant Geometries
// ============================================================================

export type TreeSpecies =
  | "broadleaf"
  | "dense_park"
  | "tall_narrow"
  | "ornamental"
  | "autumn";

export interface TreeTemplateData {
  key: string;
  species: TreeSpecies;
  styleIdx: number;
  barkNear: THREE.BufferGeometry;
  foliageNear: THREE.BufferGeometry;
  barkFar: THREE.BufferGeometry;
  foliageFar: THREE.BufferGeometry;
  useWarmBark: boolean;
}

const treeTemplatePool = new Map<string, TreeTemplateData>();

function buildTaperedLimbGeo(
  points: THREE.Vector3[],
  rBase: number,
  rTip: number,
  tubularSegs: number,
  radialSegs: number,
  flareBase = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = tubularSegs + 1;
  const _pt = new THREE.Vector3();
  const _n = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, _pt);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    let r = rBase + (rTip - rBase) * Math.pow(t, 0.82);
    if (flareBase && t < 0.22) {
      const flare = 1.0 - t / 0.22;
      r *= 1 + 0.42 * flare * flare;
    }

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const flute = flareBase && t < 0.25 ? 1 + 0.09 * Math.sin(theta * 4) * (1 - t / 0.25) : 1;

      _n.set(
        cosT * N.x + sinT * B.x,
        cosT * N.y + sinT * B.y,
        cosT * N.z + sinT * B.z
      ).normalize();

      positions.push(
        _pt.x + _n.x * r * flute,
        _pt.y + _n.y * r * flute,
        _pt.z + _n.z * r * flute
      );
      normals.push(_n.x, _n.y, _n.z);
      uvs.push(u, t * 2.4);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo.toNonIndexed();
}

function buildOrganicLeafLobeGeo(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  crownCenterY: number,
  crownHeight: number,
  crownMaxR: number,
  rand: () => number,
  detail: 0 | 1
): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, detail);
  const nonIdx = base.index ? base.toNonIndexed() : base;
  if (nonIdx !== base) base.dispose();

  const pos = nonIdx.attributes.position as THREE.BufferAttribute;
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const rotY = rand() * Math.PI * 2;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);

  const colors = new Float32Array(pos.count * 3);
  const clusterShade = 0.88 + rand() * 0.24;
  const warmShift = (rand() - 0.5) * 0.1;

  for (let i = 0; i < pos.count; i++) {
    let lx = pos.getX(i);
    let ly = pos.getY(i);
    let lz = pos.getZ(i);

    // Organic jagged leaf-bunch silhouette perturbation
    const bump =
      1 +
      0.22 * Math.sin(lx * 3.4 + phaseA) * Math.cos(lz * 3.1 + phaseB) +
      0.14 * Math.cos(ly * 4.2 + phaseB);
    lx *= bump;
    lz *= bump;
    ly *= 1 + 0.14 * Math.sin(lx * 2.8 + ly * 2.5 + phaseA);
    if (ly < 0) ly *= 0.72; // subtly flatter canopy underside

    const wx = cx + (lx * cosY - lz * sinY) * rx;
    const wy = cy + ly * ry;
    const wz = cz + (lx * sinY + lz * cosY) * rz;
    pos.setXYZ(i, wx, wy, wz);

    // Baked ambient occlusion + sunlight gradient across crown depth
    const relY = THREE.MathUtils.clamp((wy - (crownCenterY - crownHeight * 0.5)) / Math.max(0.5, crownHeight), 0, 1);
    const radial = THREE.MathUtils.clamp(Math.hypot(wx, wz) / Math.max(0.5, crownMaxR), 0, 1);
    const ao = (0.56 + 0.34 * relY + 0.22 * radial) * clusterShade;
    colors[i * 3] = THREE.MathUtils.clamp(ao * (1 + warmShift), 0.38, 1.18);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * (1 + warmShift * 0.4), 0.38, 1.18);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * (1 - warmShift * 0.6), 0.34, 1.12);
  }

  nonIdx.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function getTreeTemplate(species: TreeSpecies, styleIdx: number): TreeTemplateData {
  const key = `${species}_${styleIdx}`;
  const existing = treeTemplatePool.get(key);
  if (existing) return existing;

  const seedMap: Record<TreeSpecies, number> = {
    broadleaf: 1013,
    dense_park: 2029,
    tall_narrow: 3041,
    ornamental: 4057,
    autumn: 5077,
  };
  const rand = seededRand(seedMap[species] + styleIdx * 131);

  const barkPieces: THREE.BufferGeometry[] = [];
  const barkFarPieces: THREE.BufferGeometry[] = [];
  const leafSpecs: Array<{
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    ry: number;
    rz: number;
  }> = [];

  let crownCenterY = 3.2;
  let crownHeight = 2.6;
  let crownMaxR = 1.9;
  const useWarmBark = species === "ornamental" || (species === "tall_narrow" && styleIdx === 1);

  if (species === "broadleaf") {
    const leanX = (rand() - 0.5) * 0.28;
    const leanZ = (rand() - 0.5) * 0.26;
    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.4, 0.85, leanZ * 0.4),
      new THREE.Vector3(leanX, 1.75, leanZ),
      new THREE.Vector3(leanX * 0.8, 2.45, leanZ * 0.8),
    ];
    barkPieces.push(buildTaperedLimbGeo(trunkPts, 0.24, 0.13, 5, 7, true));
    barkFarPieces.push(buildTaperedLimbGeo([trunkPts[0], trunkPts[2], trunkPts[3]], 0.24, 0.12, 3, 5, false));

    const branchCount = 4;
    for (let b = 0; b < branchCount; b++) {
      const ang = (b / branchCount) * Math.PI * 2 + rand() * 0.55;
      const startY = 1.45 + rand() * 0.55;
      const reach = 1.05 + rand() * 0.45;
      const endY = 2.55 + rand() * 0.65;
      const bPts = [
        new THREE.Vector3(leanX * 0.7, startY, leanZ * 0.7),
        new THREE.Vector3(Math.cos(ang) * reach * 0.55, (startY + endY) * 0.52, Math.sin(ang) * reach * 0.55),
        new THREE.Vector3(Math.cos(ang) * reach, endY, Math.sin(ang) * reach),
      ];
      barkPieces.push(buildTaperedLimbGeo(bPts, 0.1, 0.042, 3, 5, false));

      // Secondary fork sub-branch
      const subAng = ang + (rand() > 0.5 ? 0.65 : -0.65);
      barkPieces.push(
        buildTaperedLimbGeo(
          [
            bPts[1],
            new THREE.Vector3(
              bPts[1].x + Math.cos(subAng) * 0.52,
              bPts[1].y + 0.55,
              bPts[1].z + Math.sin(subAng) * 0.52
            ),
          ],
          0.055,
          0.025,
          2,
          4,
          false
        )
      );

      // Foliage clusters perched at branch tips & crown tiers
      for (let c = 0; c < 4; c++) {
        const jAng = ang + (rand() - 0.5) * 0.9;
        const jRad = reach * (0.55 + rand() * 0.72);
        leafSpecs.push({
          cx: Math.cos(jAng) * jRad,
          cy: endY + (rand() - 0.25) * 0.75,
          cz: Math.sin(jAng) * jRad,
          rx: 0.52 + rand() * 0.28,
          ry: 0.4 + rand() * 0.22,
          rz: 0.5 + rand() * 0.26,
        });
      }
    }
    // Upper crown lobes
    for (let u = 0; u < 6; u++) {
      const a = (u / 6) * Math.PI * 2 + rand() * 0.4;
      const r = u === 0 ? 0.12 : 0.48 + rand() * 0.42;
      leafSpecs.push({
        cx: Math.cos(a) * r,
        cy: 3.35 + (u === 0 ? 0.55 : rand() * 0.5),
        cz: Math.sin(a) * r,
        rx: 0.58 + rand() * 0.24,
        ry: 0.44 + rand() * 0.2,
        rz: 0.56 + rand() * 0.24,
      });
    }
    crownCenterY = 3.1;
    crownHeight = 2.4;
    crownMaxR = 1.95;
  } else if (species === "dense_park") {
    const leanX = (rand() - 0.5) * 0.16;
    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.4, 0.9, 0.05),
      new THREE.Vector3(leanX, 1.9, -0.04),
      new THREE.Vector3(leanX * 0.6, 2.8, 0),
    ];
    barkPieces.push(buildTaperedLimbGeo(trunkPts, 0.27, 0.13, 5, 7, true));
    barkFarPieces.push(buildTaperedLimbGeo([trunkPts[0], trunkPts[2], trunkPts[3]], 0.27, 0.13, 3, 5, false));

    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + rand() * 0.35;
      const startY = 1.55 + (b % 2) * 0.35;
      const reach = 1.15 + rand() * 0.42;
      const endY = 2.65 + rand() * 0.55;
      barkPieces.push(
        buildTaperedLimbGeo(
          [
            new THREE.Vector3(leanX * 0.5, startY, 0),
            new THREE.Vector3(Math.cos(ang) * reach * 0.52, (startY + endY) * 0.5, Math.sin(ang) * reach * 0.52),
            new THREE.Vector3(Math.cos(ang) * reach, endY, Math.sin(ang) * reach),
          ],
          0.11,
          0.045,
          3,
          5,
          false
        )
      );
    }

    // Lush multi-tiered overlapping dense canopy
    const ringDefs = [
      { count: 9, rMin: 1.05, rMax: 1.65, yMin: 2.35, yMax: 3.05, sMin: 0.54, sMax: 0.8 },
      { count: 9, rMin: 0.65, rMax: 1.25, yMin: 3.1, yMax: 3.85, sMin: 0.52, sMax: 0.76 },
      { count: 6, rMin: 0.12, rMax: 0.68, yMin: 3.9, yMax: 4.55, sMin: 0.48, sMax: 0.7 },
    ];
    ringDefs.forEach((ring) => {
      for (let i = 0; i < ring.count; i++) {
        const ang = (i / ring.count) * Math.PI * 2 + rand() * 0.45;
        const rad = ring.rMin + rand() * (ring.rMax - ring.rMin);
        const s = ring.sMin + rand() * (ring.sMax - ring.sMin);
        leafSpecs.push({
          cx: Math.cos(ang) * rad,
          cy: ring.yMin + rand() * (ring.yMax - ring.yMin),
          cz: Math.sin(ang) * rad,
          rx: s * (0.95 + rand() * 0.25),
          ry: s * (0.72 + rand() * 0.22),
          rz: s * (0.95 + rand() * 0.25),
        });
      }
    });
    crownCenterY = 3.45;
    crownHeight = 2.8;
    crownMaxR = 2.15;
  } else if (species === "tall_narrow") {
    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3((rand() - 0.5) * 0.08, 1.3, (rand() - 0.5) * 0.08),
      new THREE.Vector3((rand() - 0.5) * 0.12, 2.9, (rand() - 0.5) * 0.1),
      new THREE.Vector3(0, 4.4, 0),
    ];
    barkPieces.push(buildTaperedLimbGeo(trunkPts, 0.2, 0.06, 5, 6, true));
    barkFarPieces.push(buildTaperedLimbGeo([trunkPts[0], trunkPts[2], trunkPts[3]], 0.2, 0.07, 3, 5, false));

    // Steep ascending side limbs visible along lower crown
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + rand() * 0.4;
      const sy = 1.2 + b * 0.42;
      barkPieces.push(
        buildTaperedLimbGeo(
          [
            new THREE.Vector3(0, sy, 0),
            new THREE.Vector3(Math.cos(ang) * 0.46, sy + 0.72, Math.sin(ang) * 0.46),
          ],
          0.068,
          0.024,
          2,
          4,
          false
        )
      );
    }

    // Tall tapered columnar spire of irregular ascending leaf tufts
    const tiers = 6;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1);
      const y = 1.75 + frac * 3.65;
      const tierR = (1 - frac * 0.76) * 0.58;
      const tuftCount = t === tiers - 1 ? 2 : 3 + (t % 2);
      for (let i = 0; i < tuftCount; i++) {
        const ang = (i / tuftCount) * Math.PI * 2 + t * 0.9 + rand() * 0.4;
        const r = tierR * (0.4 + rand() * 0.6);
        const w = (0.46 - frac * 0.16) + rand() * 0.16;
        leafSpecs.push({
          cx: Math.cos(ang) * r,
          cy: y + (rand() - 0.5) * 0.25,
          cz: Math.sin(ang) * r,
          rx: w,
          ry: 0.48 + rand() * 0.22,
          rz: w,
        });
      }
    }
    crownCenterY = 3.6;
    crownHeight = 4.1;
    crownMaxR = 1.05;
  } else if (species === "ornamental") {
    // Graceful twin-forked or curved courtyard ornamental tree
    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.14, 0.55, 0.06),
      new THREE.Vector3(-0.08, 1.15, -0.05),
    ];
    barkPieces.push(buildTaperedLimbGeo(trunkPts, 0.17, 0.095, 4, 6, true));
    barkFarPieces.push(buildTaperedLimbGeo([trunkPts[0], trunkPts[2]], 0.17, 0.09, 2, 5, false));

    const forkConfigs = [
      { ang: 0.2 + rand() * 0.5, reach: 1.05, y: 2.05 },
      { ang: 2.3 + rand() * 0.5, reach: 0.95, y: 2.25 },
      { ang: 4.3 + rand() * 0.5, reach: 1.1, y: 1.9 },
    ];
    forkConfigs.forEach((fk) => {
      const mid = new THREE.Vector3(Math.cos(fk.ang) * fk.reach * 0.5, 1.58, Math.sin(fk.ang) * fk.reach * 0.5);
      const tip = new THREE.Vector3(Math.cos(fk.ang) * fk.reach, fk.y, Math.sin(fk.ang) * fk.reach);
      barkPieces.push(buildTaperedLimbGeo([trunkPts[2], mid, tip], 0.085, 0.032, 3, 5, false));

      // Flat airy horizontal foliage pads
      for (let c = 0; c < 5; c++) {
        const ca = fk.ang + (rand() - 0.5) * 1.15;
        const cr = fk.reach * (0.45 + rand() * 0.72);
        leafSpecs.push({
          cx: Math.cos(ca) * cr,
          cy: fk.y + 0.12 + (rand() - 0.4) * 0.42,
          cz: Math.sin(ca) * cr,
          rx: 0.54 + rand() * 0.22,
          ry: 0.26 + rand() * 0.12,
          rz: 0.52 + rand() * 0.22,
        });
      }
    });
    leafSpecs.push({ cx: 0.05, cy: 2.65, cz: -0.04, rx: 0.64, ry: 0.3, rz: 0.6 });
    leafSpecs.push({ cx: -0.35, cy: 2.48, cz: 0.28, rx: 0.52, ry: 0.26, rz: 0.5 });
    crownCenterY = 2.25;
    crownHeight = 1.3;
    crownMaxR = 1.75;
  } else {
    // Autumn tree: graceful dark bark trunk + layered amber/ochre/russet crown
    const leanX = (rand() - 0.5) * 0.22;
    const trunkPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(leanX * 0.4, 0.8, -0.05),
      new THREE.Vector3(leanX, 1.7, 0.06),
      new THREE.Vector3(leanX * 0.6, 2.5, 0),
    ];
    barkPieces.push(buildTaperedLimbGeo(trunkPts, 0.22, 0.11, 5, 7, true));
    barkFarPieces.push(buildTaperedLimbGeo([trunkPts[0], trunkPts[2], trunkPts[3]], 0.22, 0.11, 3, 5, false));

    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + rand() * 0.5;
      const reach = 1.0 + rand() * 0.35;
      const endY = 2.65 + rand() * 0.55;
      barkPieces.push(
        buildTaperedLimbGeo(
          [
            new THREE.Vector3(leanX * 0.6, 1.5 + (b % 2) * 0.3, 0),
            new THREE.Vector3(Math.cos(ang) * reach * 0.55, 2.1, Math.sin(ang) * reach * 0.55),
            new THREE.Vector3(Math.cos(ang) * reach, endY, Math.sin(ang) * reach),
          ],
          0.095,
          0.036,
          3,
          5,
          false
        )
      );
    }

    for (let i = 0; i < 22; i++) {
      const layer = i < 9 ? 0 : i < 17 ? 1 : 2;
      const ang = (i / (layer === 0 ? 9 : 8)) * Math.PI * 2 + rand() * 0.5;
      const rad = layer === 0 ? 0.85 + rand() * 0.65 : layer === 1 ? 0.45 + rand() * 0.65 : rand() * 0.48;
      const y = layer === 0 ? 2.4 + rand() * 0.6 : layer === 1 ? 3.05 + rand() * 0.65 : 3.75 + rand() * 0.5;
      leafSpecs.push({
        cx: Math.cos(ang) * rad,
        cy: y,
        cz: Math.sin(ang) * rad,
        rx: 0.48 + rand() * 0.24,
        ry: 0.38 + rand() * 0.18,
        rz: 0.48 + rand() * 0.24,
      });
    }
    crownCenterY = 3.2;
    crownHeight = 2.4;
    crownMaxR = 1.8;
  }

  const barkNear = mergeGeometries(barkPieces, false)!;
  barkPieces.forEach((g) => g.dispose());

  const barkFar = mergeGeometries(barkFarPieces, false)!;
  barkFarPieces.forEach((g) => g.dispose());

  const nearLeafPieces = leafSpecs.map((sp) =>
    buildOrganicLeafLobeGeo(
      sp.cx,
      sp.cy,
      sp.cz,
      sp.rx,
      sp.ry,
      sp.rz,
      crownCenterY,
      crownHeight,
      crownMaxR,
      rand,
      0
    )
  );
  const foliageNear = mergeGeometries(nearLeafPieces, false)!;
  nearLeafPieces.forEach((g) => g.dispose());

  // Far LOD: 5 larger low-poly organic crown masses (zero shadow casters)
  const farSpecs = leafSpecs.filter((_, idx) => idx % Math.max(1, Math.floor(leafSpecs.length / 5)) === 0).slice(0, 5);
  const farLeafPieces = farSpecs.map((sp) =>
    buildOrganicLeafLobeGeo(
      sp.cx * 0.85,
      sp.cy,
      sp.cz * 0.85,
      sp.rx * 1.48,
      sp.ry * 1.35,
      sp.rz * 1.48,
      crownCenterY,
      crownHeight,
      crownMaxR,
      rand,
      0
    )
  );
  const foliageFar = mergeGeometries(farLeafPieces, false)!;
  farLeafPieces.forEach((g) => g.dispose());

  const tpl: TreeTemplateData = {
    key,
    species,
    styleIdx,
    barkNear,
    foliageNear,
    barkFar,
    foliageFar,
    useWarmBark,
  };
  treeTemplatePool.set(key, tpl);
  return tpl;
}

export function resolveTreeSpecies(
  variant: "starter" | "metro" | "gold" | TreeSpecies,
  seed: number
): TreeSpecies {
  if (
    variant === "broadleaf" ||
    variant === "dense_park" ||
    variant === "tall_narrow" ||
    variant === "ornamental" ||
    variant === "autumn"
  ) {
    return variant;
  }
  const s = Math.abs(seed);
  if (variant === "gold") {
    return s % 3 === 1 ? "ornamental" : "autumn";
  }
  if (variant === "metro") {
    const parkCycle: TreeSpecies[] = ["dense_park", "broadleaf", "tall_narrow", "ornamental"];
    return parkCycle[s % parkCycle.length];
  }
  if (s % 9 === 0) return "autumn";
  const starterCycle: TreeSpecies[] = ["broadleaf", "tall_narrow", "dense_park", "ornamental"];
  return starterCycle[s % starterCycle.length];
}

export interface TreeBatchMeta {
  template: TreeTemplateData;
  barkMat: THREE.Material;
  foliageMat: THREE.Material;
  scale: number;
  tintHex: number;
}

export function buildStylizedTree(
  mats: StylizedMaterialSet,
  variant: "starter" | "metro" | "gold" | TreeSpecies = "starter",
  scale = 1,
  seed = 1
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(seed);
  const species = resolveTreeSpecies(variant, seed);
  const styleIdx = Math.abs(seed) % 2;
  const tpl = getTreeTemplate(species, styleIdx);

  const barkMat = tpl.useWarmBark ? mats.barkWarm : mats.barkDark;
  const foliageMat =
    species === "autumn"
      ? Math.abs(seed) % 3 === 0
        ? mats.treeLeafGold
        : mats.treeLeafAutumn
      : species === "tall_narrow"
        ? mats.treeLeafDeep
        : species === "ornamental"
          ? mats.treeLeafOrnamental
          : mats.treeLeafLush;

  const barkMesh = makeSharedMesh(tpl.barkNear, barkMat, true, true);
  barkMesh.scale.setScalar(scale);
  barkMesh.userData.noHitTest = true;
  g.add(barkMesh);

  const foliageMesh = makeSharedMesh(tpl.foliageNear, foliageMat, true, true);
  foliageMesh.scale.setScalar(scale);
  foliageMesh.userData.noHitTest = true;
  g.add(foliageMesh);

  g.rotation.y = rand() * Math.PI * 2;

  const tintPalette: Record<TreeSpecies, number[]> = {
    broadleaf: [0xffffff, 0xf2f7e8, 0xe4eedc, 0xf6f9eb],
    dense_park: [0xffffff, 0xe8f3e0, 0xf4f8eb],
    tall_narrow: [0xffffff, 0xe4efe0, 0xdce8d9],
    ornamental: [0xffffff, 0xf5f9e6, 0xebf3dc],
    autumn: [0xffffff, 0xffe8c6, 0xf7d6ae],
  };
  const choices = tintPalette[species];
  const tintHex = choices[Math.abs(seed) % choices.length];

  g.userData.skipMerge = true;
  g.userData.isTree = true;
  g.userData.treeBatchMeta = {
    template: tpl,
    barkMat,
    foliageMat,
    scale,
    tintHex,
  } satisfies TreeBatchMeta;

  return g;
}

function buildCurvedGrassBladePiece(
  ox: number,
  oz: number,
  yaw: number,
  height: number,
  baseWidth: number,
  lean: number,
  segments: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = t * height;
    const zCurve = t * t * lean;
    const w = baseWidth * (1 - t * 0.92);

    // Slight forward tilt normal facing upward & outward
    const ny = 0.55 + t * 0.35;
    const nz = 0.72;
    const nLen = Math.hypot(ny, nz);
    const lnx = 0;
    const lny = ny / nLen;
    const lnz = nz / nLen;

    const rnx = lnx * cosY + lnz * sinY;
    const rnz = -lnx * sinY + lnz * cosY;

    if (i < segments) {
      const lxL = -w * 0.5;
      const lxR = w * 0.5;
      const wxL = ox + (lxL * cosY + zCurve * sinY);
      const wzL = oz + (-lxL * sinY + zCurve * cosY);
      const wxR = ox + (lxR * cosY + zCurve * sinY);
      const wzR = oz + (-lxR * sinY + zCurve * cosY);

      positions.push(wxL, y, wzL, wxR, y, wzR);
      normals.push(rnx, lny, rnz, rnx, lny, rnz);
      uvs.push(0, t, 1, t);
    } else {
      const wxTip = ox + zCurve * sinY;
      const wzTip = oz + zCurve * cosY;
      positions.push(wxTip, y, wzTip);
      normals.push(rnx, lny, rnz);
      uvs.push(0.5, 1);
    }
  }

  for (let i = 0; i < segments - 1; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const tipStart = (segments - 1) * 2;
  indices.push(tipStart, tipStart + 1, tipStart + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo.toNonIndexed();
}

export function getSharedGrassNearGeo(variantIdx: 0 | 1 | 2): THREE.BufferGeometry {
  const key = `grass_near_v${variantIdx}`;
  const existing = sharedGeoPool.get(key);
  if (existing) return existing;

  const rand = seededRand(8100 + variantIdx * 97);
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 5;
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const r = 0.06 + rand() * 0.27;
    const h = 0.34 + rand() * 0.36;
    const bw = 0.095 + rand() * 0.045;
    const lean = 0.14 + rand() * 0.22;
    blades.push(
      buildCurvedGrassBladePiece(
        Math.cos(ang) * r,
        Math.sin(ang) * r,
        ang + (rand() - 0.5) * 0.8,
        h,
        bw,
        lean,
        2
      )
    );
  }
  const merged = mergeGeometries(blades, false)!;
  blades.forEach((b) => b.dispose());
  merged.computeBoundingSphere();
  sharedGeoPool.set(key, merged);
  return merged;
}

export function getSharedGrassMidGeo(): THREE.BufferGeometry {
  const key = "grass_mid_v0";
  const existing = sharedGeoPool.get(key);
  if (existing) return existing;

  const blades = [
    buildCurvedGrassBladePiece(0, 0.1, 0.2, 0.44, 0.15, 0.2, 2),
    buildCurvedGrassBladePiece(-0.12, -0.06, 2.3, 0.38, 0.14, 0.18, 2),
    buildCurvedGrassBladePiece(0.12, -0.07, 4.3, 0.41, 0.14, 0.21, 2),
  ];
  const merged = mergeGeometries(blades, false)!;
  blades.forEach((b) => b.dispose());
  merged.computeBoundingSphere();
  sharedGeoPool.set(key, merged);
  return merged;
}

export function getSharedGroundPlantGeo(variantIdx: 0 | 1): THREE.BufferGeometry {
  const key = `ground_plant_v${variantIdx}`;
  const existing = sharedGeoPool.get(key);
  if (existing) return existing;

  const paintGeo = (geo: THREE.BufferGeometry, r: number, g: number, b: number) => {
    const count = geo.attributes.position.count;
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = r;
      cols[i * 3 + 1] = g;
      cols[i * 3 + 2] = b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    return geo;
  };

  const pieces: THREE.BufferGeometry[] = [];
  if (variantIdx === 0) {
    // Broad lush woodland fern / clover rosette
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + (i % 2) * 0.25;
      pieces.push(
        paintGeo(
          buildCurvedGrassBladePiece(
            Math.cos(ang) * 0.07,
            Math.sin(ang) * 0.07,
            ang,
            0.3 + (i % 2) * 0.09,
            0.16,
            0.28,
            2
          ),
          0.36,
          0.62,
          0.22
        )
      );
    }
  } else {
    // Wildflower & meadow herb cluster (green foliage + warm golden blossom)
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.3;
      pieces.push(
        paintGeo(
          buildCurvedGrassBladePiece(Math.cos(ang) * 0.08, Math.sin(ang) * 0.08, ang, 0.32, 0.11, 0.18, 2),
          0.35,
          0.6,
          0.22
        )
      );
    }
    const stem = paintGeo(
      buildCurvedGrassBladePiece(0.03, 0.02, 0.4, 0.4, 0.055, 0.07, 2),
      0.38,
      0.64,
      0.24
    );
    pieces.push(stem);
    const oct = new THREE.OctahedronGeometry(0.095, 0);
    const bloom = oct.index ? oct.toNonIndexed() : oct;
    if (bloom !== oct) oct.dispose();
    const bUv = new Float32Array(bloom.attributes.position.count * 2);
    for (let i = 0; i < bUv.length; i += 2) {
      bUv[i] = 0.5;
      bUv[i + 1] = 1.0;
    }
    bloom.setAttribute("uv", new THREE.BufferAttribute(bUv, 2));
    bloom.translate(0.05, 0.42, 0.04);
    pieces.push(paintGeo(bloom, 1.0, 0.86, 0.28));
  }
  const merged = mergeGeometries(pieces, false)!;
  pieces.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  sharedGeoPool.set(key, merged);
  return merged;
}

export function getSharedSoilPatchGeo(): THREE.BufferGeometry {
  const key = "soil_patch_disc";
  const existing = sharedGeoPool.get(key);
  if (existing) return existing;

  const geo = new THREE.CircleGeometry(1, 10);
  geo.rotateX(-Math.PI / 2);
  sharedGeoPool.set(key, geo);
  return geo;
}

export function buildStreetLamp(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const fallback = new THREE.Group();

  const plinth = makeSharedMesh(getSharedCylinderGeo(0.11, 0.15, 0.24, 8), mats.ironDark, false, true);
  plinth.position.y = 0.12;
  fallback.add(plinth);

  const post = makeSharedMesh(getSharedCylinderGeo(0.045, 0.075, 2.75, 8), mats.ironDark, false, true);
  post.position.y = 1.5;
  fallback.add(post);

  const collar = makeSharedMesh(getSharedCylinderGeo(0.075, 0.075, 0.08, 8), mats.monumentBrass, false, false);
  collar.position.y = 2.72;
  fallback.add(collar);

  const arm = makeSharedMesh(getSharedBoxGeo(0.38, 0.065, 0.07), mats.ironDark, false, true);
  arm.position.set(0.16, 2.86, 0);
  fallback.add(arm);

  const cap = makeSharedMesh(getSharedCylinderGeo(0.06, 0.17, 0.09, 8), mats.charcoalTrim, false, false);
  cap.position.set(0.32, 2.84, 0);
  fallback.add(cap);

  const lantern = makeSharedMesh(getSharedCylinderGeo(0.11, 0.08, 0.16, 8), mats.warmGlow, false, false);
  lantern.position.set(0.32, 2.72, 0);
  fallback.add(lantern);

  g.add(fallback);
  attachGlbModel(g, fallback, "/models/street_lamp.glb", 3.0, 0.6, false);
  return g;
}

// ============================================================================
// Articulated Stylized Human Characters (5 Archetypes, Shared Pool & 2-Tier LOD)
// ============================================================================

export type CitizenArchetype =
  | "resident"
  | "office"
  | "construction"
  | "shop"
  | "park_visitor";

export interface PedestrianRig {
  archetype: CitizenArchetype;
  heightScale: number;
  hipsBaseY: number;
  walkPhase: number;
  lodNear: THREE.Group;
  lodFar: THREE.Group;
  hipsRoot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
  kneeLPivot: THREE.Group;
  kneeRPivot: THREE.Group;
  ankleLPivot: THREE.Group;
  ankleRPivot: THREE.Group;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  elbowLPivot: THREE.Group;
  elbowRPivot: THREE.Group;
  farLegL: THREE.Mesh;
  farLegR: THREE.Mesh;
  farArmL: THREE.Mesh;
  farArmR: THREE.Mesh;
}

interface PedestrianAssetPool {
  geos: {
    pelvis: THREE.BufferGeometry;
    belt: THREE.BufferGeometry;
    skirtFlare: THREE.BufferGeometry;
    torsoChest: THREE.BufferGeometry;
    jacketShell: THREE.BufferGeometry;
    lapelStrip: THREE.BufferGeometry;
    collarRing: THREE.BufferGeometry;
    neckTie: THREE.BufferGeometry;
    vestStripe: THREE.BufferGeometry;
    apronBib: THREE.BufferGeometry;
    apronWrap: THREE.BufferGeometry;
    neck: THREE.BufferGeometry;
    head: THREE.BufferGeometry;
    nose: THREE.BufferGeometry;
    eyeDot: THREE.BufferGeometry;
    ear: THREE.BufferGeometry;
    hairCap: THREE.BufferGeometry;
    hairFringe: THREE.BufferGeometry;
    hairSideLock: THREE.BufferGeometry;
    hairBackDrape: THREE.BufferGeometry;
    hairBun: THREE.BufferGeometry;
    hairCurlPuff: THREE.BufferGeometry;
    capBrim: THREE.BufferGeometry;
    hardHatDome: THREE.BufferGeometry;
    hardHatRidge: THREE.BufferGeometry;
    sunHatBrim: THREE.BufferGeometry;
    shoulderCap: THREE.BufferGeometry;
    upperArm: THREE.BufferGeometry;
    cuff: THREE.BufferGeometry;
    elbowSphere: THREE.BufferGeometry;
    forearm: THREE.BufferGeometry;
    hand: THREE.BufferGeometry;
    thigh: THREE.BufferGeometry;
    kneeSphere: THREE.BufferGeometry;
    shin: THREE.BufferGeometry;
    shoeBody: THREE.BufferGeometry;
    shoeToe: THREE.BufferGeometry;
    backpackBody: THREE.BufferGeometry;
    backpackFlap: THREE.BufferGeometry;
    backpackStrap: THREE.BufferGeometry;
    satchelBody: THREE.BufferGeometry;
    satchelStrap: THREE.BufferGeometry;
    briefcaseBody: THREE.BufferGeometry;
    handbagBody: THREE.BufferGeometry;
    farTorso: THREE.BufferGeometry;
    farHead: THREE.BufferGeometry;
    farLeg: THREE.BufferGeometry;
    farArm: THREE.BufferGeometry;
  };
  mats: {
    skins: THREE.MeshStandardMaterial[];
    hairs: THREE.MeshStandardMaterial[];
    shirts: THREE.MeshStandardMaterial[];
    jackets: THREE.MeshStandardMaterial[];
    pants: THREE.MeshStandardMaterial[];
    shoes: THREE.MeshStandardMaterial[];
    bags: THREE.MeshStandardMaterial[];
    hiVis: THREE.MeshStandardMaterial[];
    reflective: THREE.MeshStandardMaterial;
    hardHatYellow: THREE.MeshStandardMaterial;
    hardHatWhite: THREE.MeshStandardMaterial;
    aprons: THREE.MeshStandardMaterial[];
    tie: THREE.MeshStandardMaterial;
    eyeDark: THREE.MeshStandardMaterial;
    brassBuckle: THREE.MeshStandardMaterial;
  };
  dispose: () => void;
}

let pedPoolCache: PedestrianAssetPool | null = null;

function disposePedestrianPool(): void {
  if (!pedPoolCache) return;
  pedPoolCache.dispose();
  pedPoolCache = null;
}

function getPedestrianPool(): PedestrianAssetPool {
  if (pedPoolCache) return pedPoolCache;

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const gTrack = <T extends THREE.BufferGeometry>(g: T): T => {
    geosToDispose.push(g);
    return g;
  };
  const mTrack = (
    color: string,
    roughness = 0.72,
    metalness = 0.04,
    emissive?: string,
    emissiveIntensity = 0
  ): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    matsToDispose.push(m);
    return m;
  };

  // Pre-translated limb geometries so joint rotations occur directly at shoulder/elbow/hip/knee/ankle pivots!
  const upperArm = gTrack(new THREE.CylinderGeometry(0.049, 0.041, 0.25, 8));
  upperArm.translate(0, -0.125, 0);

  const forearm = gTrack(new THREE.CylinderGeometry(0.039, 0.031, 0.22, 8));
  forearm.translate(0, -0.11, 0);

  const thigh = gTrack(new THREE.CylinderGeometry(0.072, 0.055, 0.40, 10));
  thigh.translate(0, -0.20, 0);

  const shin = gTrack(new THREE.CylinderGeometry(0.054, 0.041, 0.38, 10));
  shin.translate(0, -0.19, 0);

  const torsoChest = gTrack(new THREE.CylinderGeometry(0.156, 0.122, 0.36, 12));
  torsoChest.scale(1.18, 1, 0.76);
  torsoChest.translate(0, 0.18, 0);

  const jacketShell = gTrack(new THREE.CylinderGeometry(0.165, 0.132, 0.33, 12));
  jacketShell.scale(1.20, 1, 0.80);
  jacketShell.translate(0, 0.165, -0.004);

  const pelvis = gTrack(new THREE.CylinderGeometry(0.118, 0.132, 0.17, 12));
  pelvis.scale(1.18, 1, 0.80);

  const belt = gTrack(new THREE.CylinderGeometry(0.123, 0.125, 0.045, 12));
  belt.scale(1.19, 1, 0.82);

  const skirtFlare = gTrack(new THREE.CylinderGeometry(0.128, 0.215, 0.36, 14));
  skirtFlare.scale(1.12, 1, 0.86);

  const apronWrap = gTrack(
    new THREE.CylinderGeometry(0.132, 0.145, 0.24, 12, 1, false, -1.25, 2.5)
  );
  apronWrap.scale(1.2, 1, 0.82);

  const neck = gTrack(new THREE.CylinderGeometry(0.045, 0.052, 0.09, 8));
  neck.translate(0, 0.045, 0);

  const head = gTrack(new THREE.SphereGeometry(0.118, 12, 10));
  head.scale(0.94, 1.08, 0.98);

  const hairCap = gTrack(
    new THREE.SphereGeometry(0.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)
  );
  hairCap.scale(0.96, 1.09, 1.01);

  const hardHatDome = gTrack(
    new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );
  hardHatDome.scale(0.98, 1.02, 1.05);

  const farTorso = gTrack(new THREE.CylinderGeometry(0.165, 0.135, 0.54, 7));
  farTorso.scale(1.16, 1, 0.78);
  farTorso.translate(0, 0.27, 0);

  const farHead = gTrack(new THREE.SphereGeometry(0.125, 7, 6));
  farHead.scale(0.95, 1.08, 0.98);

  const farLeg = gTrack(new THREE.CylinderGeometry(0.068, 0.046, 0.82, 6));
  farLeg.translate(0, -0.41, 0);

  const farArm = gTrack(new THREE.CylinderGeometry(0.046, 0.036, 0.50, 6));
  farArm.translate(0, -0.25, 0);

  pedPoolCache = {
    geos: {
      pelvis,
      belt,
      skirtFlare,
      torsoChest,
      jacketShell,
      lapelStrip: gTrack(new THREE.BoxGeometry(0.055, 0.22, 0.035)),
      collarRing: gTrack(new THREE.CylinderGeometry(0.088, 0.105, 0.045, 10)),
      neckTie: gTrack(new THREE.BoxGeometry(0.036, 0.21, 0.025)),
      vestStripe: gTrack(new THREE.CylinderGeometry(0.168, 0.146, 0.045, 12)),
      apronBib: gTrack(new THREE.BoxGeometry(0.17, 0.19, 0.03)),
      apronWrap,
      neck,
      head,
      nose: gTrack(new THREE.BoxGeometry(0.022, 0.032, 0.03)),
      eyeDot: gTrack(new THREE.SphereGeometry(0.013, 6, 5)),
      ear: gTrack(new THREE.SphereGeometry(0.024, 6, 5)),
      hairCap,
      hairFringe: gTrack(new THREE.BoxGeometry(0.16, 0.048, 0.055)),
      hairSideLock: gTrack(new THREE.BoxGeometry(0.048, 0.17, 0.12)),
      hairBackDrape: gTrack(new THREE.BoxGeometry(0.18, 0.19, 0.075)),
      hairBun: gTrack(new THREE.SphereGeometry(0.062, 8, 7)),
      hairCurlPuff: gTrack(new THREE.DodecahedronGeometry(0.068, 0)),
      capBrim: gTrack(new THREE.CylinderGeometry(0.125, 0.135, 0.02, 10, 1, false, -0.9, 1.8)),
      hardHatDome,
      hardHatRidge: gTrack(new THREE.BoxGeometry(0.032, 0.03, 0.22)),
      sunHatBrim: gTrack(new THREE.CylinderGeometry(0.24, 0.25, 0.022, 14)),
      shoulderCap: gTrack(new THREE.SphereGeometry(0.055, 8, 7)),
      upperArm,
      cuff: gTrack(new THREE.CylinderGeometry(0.048, 0.046, 0.04, 8)),
      elbowSphere: gTrack(new THREE.SphereGeometry(0.041, 8, 6)),
      forearm,
      hand: gTrack(new THREE.SphereGeometry(0.035, 8, 6)),
      thigh,
      kneeSphere: gTrack(new THREE.SphereGeometry(0.052, 8, 6)),
      shin,
      shoeBody: gTrack(new THREE.BoxGeometry(0.094, 0.065, 0.17)),
      shoeToe: gTrack(new THREE.SphereGeometry(0.048, 8, 6)),
      backpackBody: gTrack(new THREE.BoxGeometry(0.22, 0.29, 0.11)),
      backpackFlap: gTrack(new THREE.BoxGeometry(0.23, 0.07, 0.12)),
      backpackStrap: gTrack(new THREE.BoxGeometry(0.036, 0.055, 0.24)),
      satchelBody: gTrack(new THREE.BoxGeometry(0.075, 0.21, 0.24)),
      satchelStrap: gTrack(new THREE.BoxGeometry(0.028, 0.36, 0.028)),
      briefcaseBody: gTrack(new THREE.BoxGeometry(0.072, 0.21, 0.30)),
      handbagBody: gTrack(new THREE.BoxGeometry(0.085, 0.19, 0.22)),
      farTorso,
      farHead,
      farLeg,
      farArm,
    },
    mats: {
      skins: [
        mTrack("#F4CBB2", 0.68, 0.02),
        mTrack("#E6B392", 0.68, 0.02),
        mTrack("#D1946E", 0.68, 0.02),
        mTrack("#A96E4B", 0.68, 0.02),
        mTrack("#794A32", 0.7, 0.02),
        mTrack("#F7D9C6", 0.66, 0.02),
      ],
      hairs: [
        mTrack("#222026", 0.82, 0.05),
        mTrack("#4B3426", 0.80, 0.04),
        mTrack("#84472B", 0.78, 0.05),
        mTrack("#C99E5C", 0.76, 0.05),
        mTrack("#9BA1AA", 0.75, 0.06),
      ],
      shirts: [
        mTrack("#ECEFF3", 0.78, 0.02),
        mTrack("#BDD6EA", 0.78, 0.02),
        mTrack("#D4624A", 0.80, 0.02),
        mTrack("#4B8B77", 0.80, 0.02),
        mTrack("#D9A84E", 0.78, 0.02),
        mTrack("#7A6CA6", 0.80, 0.02),
        mTrack("#4A7E96", 0.78, 0.02),
      ],
      jackets: [
        mTrack("#28394E", 0.74, 0.06),
        mTrack("#3D444E", 0.76, 0.05),
        mTrack("#6F363B", 0.76, 0.04),
        mTrack("#4A634E", 0.78, 0.04),
        mTrack("#8A6444", 0.74, 0.05),
        mTrack("#3B5D7C", 0.74, 0.05),
      ],
      pants: [
        mTrack("#27303D", 0.84, 0.04),
        mTrack("#3E5875", 0.84, 0.03),
        mTrack("#4A443E", 0.84, 0.03),
        mTrack("#7C705E", 0.82, 0.03),
        mTrack("#23252A", 0.85, 0.04),
      ],
      shoes: [
        mTrack("#242428", 0.62, 0.08),
        mTrack("#5C3D2E", 0.64, 0.06),
        mTrack("#D9DCDF", 0.72, 0.04),
      ],
      bags: [
        mTrack("#5F412D", 0.65, 0.08),
        mTrack("#2F3742", 0.74, 0.06),
        mTrack("#9B4B39", 0.72, 0.05),
        mTrack("#3D6B5E", 0.74, 0.05),
      ],
      hiVis: [
        mTrack("#F28C28", 0.64, 0.04),
        mTrack("#B7DC36", 0.64, 0.04),
      ],
      reflective: mTrack("#DCE6EE", 0.25, 0.65, "#9BB0C4", 0.14),
      hardHatYellow: mTrack("#F2BA26", 0.34, 0.08),
      hardHatWhite: mTrack("#F1F4F7", 0.34, 0.08),
      aprons: [
        mTrack("#2D736D", 0.80, 0.02),
        mTrack("#8C3B44", 0.80, 0.02),
        mTrack("#3C6245", 0.80, 0.02),
      ],
      tie: mTrack("#A32C2C", 0.56, 0.08),
      eyeDark: mTrack("#202226", 0.5, 0.05),
      brassBuckle: mTrack("#C9A24D", 0.3, 0.75),
    },
    dispose: () => {
      geosToDispose.forEach((g) => g.dispose());
      matsToDispose.forEach((m) => m.dispose());
    },
  };

  return pedPoolCache;
}

export function buildPedestrian(_mats: StylizedMaterialSet, seed: number): THREE.Group {
  const pool = getPedestrianPool();
  const { geos, mats } = pool;
  const rand = seededRand(seed);

  const archetypes: CitizenArchetype[] = [
    "resident",
    "office",
    "construction",
    "shop",
    "park_visitor",
  ];
  const archetype = archetypes[Math.abs(seed) % archetypes.length];
  const heightScale = 0.94 + rand() * 0.12; // ~1.62m to 1.82m realistic adult variation
  const widthScale = 0.92 + rand() * 0.16;

  const skinMat = mats.skins[Math.floor(rand() * mats.skins.length)];
  const hairMat = mats.hairs[Math.floor(rand() * mats.hairs.length)];
  const shirtMat = mats.shirts[Math.floor(rand() * mats.shirts.length)];
  const jacketMat = mats.jackets[Math.floor(rand() * mats.jackets.length)];
  const pantsMat = mats.pants[Math.floor(rand() * mats.pants.length)];
  const shoeMat =
    archetype === "office"
      ? mats.shoes[Math.floor(rand() * 2)]
      : mats.shoes[Math.floor(rand() * mats.shoes.length)];
  const bagMat = mats.bags[Math.floor(rand() * mats.bags.length)];

  const isDressVariant =
    (archetype === "resident" || archetype === "park_visitor" || archetype === "office") &&
    rand() > 0.62;
  const hasShortSleeves =
    (archetype === "park_visitor" || archetype === "shop" || archetype === "resident") &&
    !isDressVariant &&
    rand() > 0.48;
  const hasJacket =
    archetype === "office" ||
    (archetype === "resident" && !hasShortSleeves && rand() > 0.42) ||
    (archetype === "park_visitor" && rand() > 0.65);

  const root = new THREE.Group();
  root.scale.set(widthScale, heightScale, widthScale);

  // ---- LOD NEAR: Detailed Articulated Human ----
  const lodNear = new THREE.Group();
  root.add(lodNear);

  const hipsBaseY = 0.86;
  const hipsRoot = new THREE.Group();
  hipsRoot.position.y = hipsBaseY;
  lodNear.add(hipsRoot);

  const pelvisMesh = makeSharedMesh(
    geos.pelvis,
    isDressVariant ? shirtMat : pantsMat,
    true,
    true
  );
  pelvisMesh.position.y = 0.03;
  hipsRoot.add(pelvisMesh);

  const beltMesh = makeSharedMesh(geos.belt, mats.shoes[0], false, true);
  beltMesh.position.y = 0.1;
  hipsRoot.add(beltMesh);

  if (isDressVariant) {
    const skirt = makeSharedMesh(
      geos.skirtFlare,
      archetype === "office" ? jacketMat : shirtMat,
      false,
      true
    );
    skirt.position.y = -0.08;
    hipsRoot.add(skirt);
  }

  // Torso
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 0.1;
  hipsRoot.add(torsoPivot);

  const chest = makeSharedMesh(
    geos.torsoChest,
    archetype === "office" ? mats.shirts[Math.floor(rand() * 2)] : shirtMat,
    true,
    true
  );
  torsoPivot.add(chest);

  const collar = makeSharedMesh(
    geos.collarRing,
    archetype === "office" ? mats.shirts[0] : shirtMat,
    false,
    true
  );
  collar.position.set(0, 0.365, 0.01);
  torsoPivot.add(collar);

  // Archetype layered garments
  if (archetype === "construction") {
    const vestMat = mats.hiVis[Math.floor(rand() * mats.hiVis.length)];
    const vest = makeSharedMesh(geos.jacketShell, vestMat, false, true);
    torsoPivot.add(vest);

    const bandLo = makeSharedMesh(geos.vestStripe, mats.reflective, false, true);
    bandLo.scale.set(1.2, 1, 0.82);
    bandLo.position.y = 0.09;
    torsoPivot.add(bandLo);

    const bandHi = makeSharedMesh(geos.vestStripe, mats.reflective, false, true);
    bandHi.scale.set(1.16, 1, 0.82);
    bandHi.position.y = 0.2;
    torsoPivot.add(bandHi);
  } else if (archetype === "shop") {
    const apronMat = mats.aprons[Math.floor(rand() * mats.aprons.length)];
    const apronBib = makeSharedMesh(geos.apronBib, apronMat, false, true);
    apronBib.position.set(0, 0.22, 0.112);
    apronBib.rotation.x = -0.07;
    torsoPivot.add(apronBib);
    const apronWrapMesh = makeSharedMesh(geos.apronWrap, apronMat, false, true);
    apronWrapMesh.position.set(0, 0.02, 0.008);
    torsoPivot.add(apronWrapMesh);
  } else if (hasJacket) {
    const jacket = makeSharedMesh(geos.jacketShell, jacketMat, false, true);
    torsoPivot.add(jacket);

    ([-1, 1] as const).forEach((side) => {
      const lapel = makeSharedMesh(geos.lapelStrip, jacketMat, false, true);
      lapel.position.set(side * 0.062, 0.22, 0.125);
      lapel.rotation.z = side * -0.18;
      torsoPivot.add(lapel);
    });

    if (archetype === "office") {
      const tie = makeSharedMesh(geos.neckTie, mats.tie, false, true);
      tie.position.set(0, 0.19, 0.128);
      torsoPivot.add(tie);
    }
  }

  // Torso-mounted Bags (backpack or messenger satchel)
  const bagRoll = rand();
  const hasBackpack =
    (archetype === "resident" && bagRoll < 0.42) ||
    (archetype === "park_visitor" && bagRoll < 0.48) ||
    (archetype === "construction" && bagRoll < 0.35);
  const hasSatchel =
    !hasBackpack &&
    ((archetype === "office" && bagRoll < 0.45) ||
      (archetype === "shop" && bagRoll < 0.35) ||
      (archetype === "resident" && bagRoll >= 0.42 && bagRoll < 0.65));

  if (hasBackpack) {
    const pack = makeSharedMesh(geos.backpackBody, bagMat, false, true);
    pack.position.set(0, 0.16, -0.155);
    torsoPivot.add(pack);
    const flap = makeSharedMesh(geos.backpackFlap, bagMat, false, true);
    flap.position.set(0, 0.28, -0.155);
    torsoPivot.add(flap);
    ([-1, 1] as const).forEach((s) => {
      const strap = makeSharedMesh(geos.backpackStrap, mats.shoes[0], false, false);
      strap.position.set(s * 0.095, 0.34, -0.01);
      torsoPivot.add(strap);
    });
  } else if (hasSatchel) {
    const satchel = makeSharedMesh(geos.satchelBody, bagMat, false, true);
    satchel.position.set(-0.175, -0.02, -0.02);
    torsoPivot.add(satchel);
    const strap = makeSharedMesh(geos.satchelStrap, mats.shoes[0], false, false);
    strap.position.set(-0.02, 0.16, 0.12);
    strap.rotation.z = 0.58;
    torsoPivot.add(strap);
  }

  // Head & Neck
  const headPivot = new THREE.Group();
  headPivot.position.y = 0.37;
  torsoPivot.add(headPivot);

  const neckMesh = makeSharedMesh(geos.neck, skinMat, false, true);
  headPivot.add(neckMesh);

  const headMesh = makeSharedMesh(geos.head, skinMat, false, true);
  headMesh.position.y = 0.19;
  headPivot.add(headMesh);

  const nose = makeSharedMesh(geos.nose, skinMat, false, false);
  nose.position.set(0, 0.182, 0.114);
  headPivot.add(nose);

  ([-1, 1] as const).forEach((s) => {
    const eye = makeSharedMesh(geos.eyeDot, mats.eyeDark, false, false);
    eye.position.set(s * 0.042, 0.205, 0.102);
    headPivot.add(eye);
    const ear = makeSharedMesh(geos.ear, skinMat, false, false);
    ear.position.set(s * 0.108, 0.185, -0.005);
    headPivot.add(ear);
  });

  // Hairstyles & Headgear (8 varieties)
  const hairCenterY = 0.195;
  if (archetype === "construction") {
    const hatMat = rand() > 0.35 ? mats.hardHatYellow : mats.hardHatWhite;
    const hatDome = makeSharedMesh(geos.hardHatDome, hatMat, false, true);
    hatDome.position.set(0, hairCenterY + 0.015, 0);
    headPivot.add(hatDome);
    const brim = makeSharedMesh(geos.capBrim, hatMat, false, true);
    brim.position.set(0, hairCenterY + 0.025, 0.055);
    headPivot.add(brim);
    const ridge = makeSharedMesh(geos.hardHatRidge, hatMat, false, false);
    ridge.position.set(0, hairCenterY + 0.145, 0);
    headPivot.add(ridge);
  } else {
    const style =
      archetype === "park_visitor" && rand() > 0.65
        ? 6
        : Math.floor(rand() * 6);
    if (style === 5) {
      // Baseball cap
      const capMat = bagMat;
      const capDome = makeSharedMesh(geos.hairCap, capMat, false, true);
      capDome.position.set(0, hairCenterY + 0.012, 0);
      headPivot.add(capDome);
      const brim = makeSharedMesh(geos.capBrim, capMat, false, true);
      brim.position.set(0, hairCenterY + 0.02, 0.065);
      headPivot.add(brim);
      const hairBack = makeSharedMesh(geos.hairBackDrape, hairMat, false, true);
      hairBack.scale.set(0.85, 0.55, 0.7);
      hairBack.position.set(0, hairCenterY - 0.05, -0.085);
      headPivot.add(hairBack);
    } else if (style === 6) {
      // Park sunhat
      const hatDome = makeSharedMesh(geos.hairCap, mats.shirts[4], false, true);
      hatDome.position.set(0, hairCenterY + 0.015, 0);
      headPivot.add(hatDome);
      const sunBrim = makeSharedMesh(geos.sunHatBrim, mats.shirts[4], false, true);
      sunBrim.position.set(0, hairCenterY + 0.025, 0);
      headPivot.add(sunBrim);
    } else {
      const cap = makeSharedMesh(geos.hairCap, hairMat, false, true);
      cap.position.set(0, hairCenterY + 0.008, -0.004);
      headPivot.add(cap);

      if (style === 0) {
        // Short crop + neat fringe
        const fringe = makeSharedMesh(geos.hairFringe, hairMat, false, false);
        fringe.position.set(0, hairCenterY + 0.075, 0.082);
        headPivot.add(fringe);
      } else if (style === 1) {
        // Side-swept fringe
        const fringe = makeSharedMesh(geos.hairFringe, hairMat, false, false);
        fringe.position.set(0.02, hairCenterY + 0.082, 0.078);
        fringe.rotation.z = -0.22;
        headPivot.add(fringe);
      } else if (style === 2) {
        // Layered shoulder bob
        ([-1, 1] as const).forEach((s) => {
          const sideLock = makeSharedMesh(geos.hairSideLock, hairMat, false, true);
          sideLock.position.set(s * 0.095, hairCenterY - 0.035, 0.01);
          headPivot.add(sideLock);
        });
        const backDrape = makeSharedMesh(geos.hairBackDrape, hairMat, false, true);
        backDrape.position.set(0, hairCenterY - 0.045, -0.088);
        headPivot.add(backDrape);
      } else if (style === 3) {
        // High bun
        const bun = makeSharedMesh(geos.hairBun, hairMat, false, true);
        bun.position.set(0, hairCenterY + 0.115, -0.085);
        headPivot.add(bun);
      } else {
        // Curly voluminous crown
        [
          [-0.06, 0.09, 0.04],
          [0.06, 0.09, 0.04],
          [0, 0.11, -0.02],
          [-0.07, 0.05, -0.06],
          [0.07, 0.05, -0.06],
        ].forEach(([hx, hy, hz]) => {
          const puff = makeSharedMesh(geos.hairCurlPuff, hairMat, false, true);
          puff.position.set(hx, hairCenterY + hy, hz);
          headPivot.add(puff);
        });
      }
    }
  }

  // Arms (Left = +X, Right = -X)
  const sleeveMat = hasJacket ? jacketMat : shirtMat;
  const forearmMat = hasShortSleeves ? skinMat : sleeveMat;

  const armLPivot = new THREE.Group();
  armLPivot.position.set(0.202, 0.31, 0);
  torsoPivot.add(armLPivot);

  const armRPivot = new THREE.Group();
  armRPivot.position.set(-0.202, 0.31, 0);
  torsoPivot.add(armRPivot);

  const elbowLPivot = new THREE.Group();
  elbowLPivot.position.set(0, -0.25, 0);
  armLPivot.add(elbowLPivot);

  const elbowRPivot = new THREE.Group();
  elbowRPivot.position.set(0, -0.25, 0);
  armRPivot.add(elbowRPivot);

  [
    { arm: armLPivot, elbow: elbowLPivot, isRight: false },
    { arm: armRPivot, elbow: elbowRPivot, isRight: true },
  ].forEach(({ arm, elbow, isRight }) => {
    arm.add(makeSharedMesh(geos.shoulderCap, sleeveMat, false, true));
    arm.add(makeSharedMesh(geos.upperArm, sleeveMat, false, true));

    if (hasShortSleeves) {
      const cuff = makeSharedMesh(geos.cuff, sleeveMat, false, false);
      cuff.position.y = -0.21;
      arm.add(cuff);
    }

    elbow.add(makeSharedMesh(geos.elbowSphere, forearmMat, false, true));
    elbow.add(makeSharedMesh(geos.forearm, forearmMat, false, true));

    const hand = makeSharedMesh(geos.hand, skinMat, false, false);
    hand.scale.set(0.82, 1.15, 0.68);
    hand.position.y = -0.235;
    elbow.add(hand);

    if (isRight) {
      if (archetype === "office" && !hasSatchel) {
        const briefcase = makeSharedMesh(geos.briefcaseBody, mats.bags[0], false, true);
        briefcase.position.set(-0.025, -0.32, 0.01);
        elbow.add(briefcase);
      } else if (
        (archetype === "park_visitor" || archetype === "resident") &&
        !hasBackpack &&
        !hasSatchel &&
        rand() > 0.45
      ) {
        const handbag = makeSharedMesh(geos.handbagBody, bagMat, false, true);
        handbag.position.set(-0.02, -0.30, 0.02);
        elbow.add(handbag);
      }
    }
  });

  // Legs (Left = +X, Right = -X) -> exact ground contact at y = 0
  const legLPivot = new THREE.Group();
  legLPivot.position.set(0.088, 0, 0);
  hipsRoot.add(legLPivot);

  const legRPivot = new THREE.Group();
  legRPivot.position.set(-0.088, 0, 0);
  hipsRoot.add(legRPivot);

  const kneeLPivot = new THREE.Group();
  kneeLPivot.position.set(0, -0.4, 0);
  legLPivot.add(kneeLPivot);

  const kneeRPivot = new THREE.Group();
  kneeRPivot.position.set(0, -0.4, 0);
  legRPivot.add(kneeRPivot);

  const ankleLPivot = new THREE.Group();
  ankleLPivot.position.set(0, -0.38, 0);
  kneeLPivot.add(ankleLPivot);

  const ankleRPivot = new THREE.Group();
  ankleRPivot.position.set(0, -0.38, 0);
  kneeRPivot.add(ankleRPivot);

  const legMat = isDressVariant ? skinMat : pantsMat;

  [
    { leg: legLPivot, knee: kneeLPivot, ankle: ankleLPivot },
    { leg: legRPivot, knee: kneeRPivot, ankle: ankleRPivot },
  ].forEach(({ leg, knee, ankle }) => {
    leg.add(makeSharedMesh(geos.thigh, legMat, false, true));
    knee.add(makeSharedMesh(geos.kneeSphere, legMat, false, true));
    knee.add(makeSharedMesh(geos.shin, legMat, false, true));

    const shoeBody = makeSharedMesh(geos.shoeBody, shoeMat, false, true);
    shoeBody.position.set(0, -0.0475, 0.025);
    ankle.add(shoeBody);

    const shoeToe = makeSharedMesh(geos.shoeToe, shoeMat, false, true);
    shoeToe.scale.set(0.96, 0.65, 1.15);
    shoeToe.position.set(0, -0.049, 0.105);
    ankle.add(shoeToe);
  });

  // ---- LOD FAR: Lightweight 5-Part Animated Silhouette (zero shadows) ----
  const lodFar = new THREE.Group();
  lodFar.visible = false;
  root.add(lodFar);

  const farShirtMat =
    archetype === "construction"
      ? mats.hiVis[0]
      : hasJacket
        ? jacketMat
        : shirtMat;
  const farTorso = makeSharedMesh(geos.farTorso, farShirtMat, false, true);
  farTorso.position.y = 0.84;
  lodFar.add(farTorso);

  const farHead = makeSharedMesh(
    geos.farHead,
    archetype === "construction" ? mats.hardHatYellow : skinMat,
    false,
    true
  );
  farHead.position.y = 1.49;
  lodFar.add(farHead);

  const farLegL = makeSharedMesh(geos.farLeg, pantsMat, false, true);
  farLegL.position.set(0.088, 0.82, 0);
  lodFar.add(farLegL);

  const farLegR = makeSharedMesh(geos.farLeg, pantsMat, false, true);
  farLegR.position.set(-0.088, 0.82, 0);
  lodFar.add(farLegR);

  const farArmL = makeSharedMesh(geos.farArm, farShirtMat, false, true);
  farArmL.position.set(0.202, 1.32, 0);
  lodFar.add(farArmL);

  const farArmR = makeSharedMesh(geos.farArm, farShirtMat, false, true);
  farArmR.position.set(-0.202, 1.32, 0);
  lodFar.add(farArmR);

  const rig: PedestrianRig = {
    archetype,
    heightScale,
    hipsBaseY,
    walkPhase: rand() * Math.PI * 2,
    lodNear,
    lodFar,
    hipsRoot,
    torsoPivot,
    headPivot,
    legLPivot,
    legRPivot,
    kneeLPivot,
    kneeRPivot,
    ankleLPivot,
    ankleRPivot,
    armLPivot,
    armRPivot,
    elbowLPivot,
    elbowRPivot,
    farLegL,
    farLegR,
    farArmL,
    farArmR,
  };
  root.userData.pedestrianRig = rig;
  root.userData.skipMerge = true;

  // Apply initial resting stride pose so static renders look alive
  updatePedestrianAnimation(root, rig.walkPhase, 1.0, false);
  return root;
}

export function updatePedestrianAnimation(
  pedestrian: THREE.Object3D,
  walkPhase: number,
  speedFactor = 1.0,
  isFarLod = false
): void {
  const rig = pedestrian.userData.pedestrianRig as PedestrianRig | undefined;
  if (!rig) return;

  rig.lodNear.visible = !isFarLod;
  rig.lodFar.visible = isFarLod;

  const s = Math.sin(walkPhase);
  const c = Math.cos(walkPhase);
  const amp = Math.min(1.0, Math.max(0.25, speedFactor));
  const legAmp = 0.54 * amp;
  const armAmp = 0.42 * amp;

  if (isFarLod) {
    rig.farLegL.rotation.x = -s * legAmp;
    rig.farLegR.rotation.x = s * legAmp;
    rig.farArmL.rotation.x = s * armAmp;
    rig.farArmR.rotation.x = -s * armAmp;
    return;
  }

  // Pelvis vertical bounce & subtle lateral weight shift (keeps ground contact accurate)
  rig.hipsRoot.position.y = rig.hipsBaseY - 0.022 * amp + Math.abs(s) * 0.036 * amp;
  rig.hipsRoot.rotation.z = s * 0.032 * amp;

  // Counter-rotating torso & stabilizing head micro-nod
  rig.torsoPivot.rotation.y = -s * 0.072 * amp;
  rig.headPivot.rotation.y = s * 0.042 * amp;
  rig.headPivot.rotation.x = Math.sin(walkPhase * 2) * 0.024 * amp;

  // Legs: negative X-rot swings forward (+Z); knee positive X-rot bends calf backward (-Z)
  rig.legLPivot.rotation.x = -s * legAmp;
  rig.legRPivot.rotation.x = s * legAmp;

  rig.kneeLPivot.rotation.x =
    (0.06 + Math.max(0, c) * 0.68 + Math.max(0, -s) * 0.16) * amp;
  rig.kneeRPivot.rotation.x =
    (0.06 + Math.max(0, -c) * 0.68 + Math.max(0, s) * 0.16) * amp;

  // Subtle ankle pitch to keep heel-strike & toe-off crisp
  rig.ankleLPivot.rotation.x = -s * 0.14 * amp;
  rig.ankleRPivot.rotation.x = s * 0.14 * amp;

  // Arms: swing opposite to corresponding leg; elbows bend gently forward (-X)
  rig.armLPivot.rotation.x = s * armAmp;
  rig.armRPivot.rotation.x = -s * armAmp;

  rig.elbowLPivot.rotation.x = (-0.18 - Math.max(0, -s) * 0.32) * amp;
  rig.elbowRPivot.rotation.x = (-0.18 - Math.max(0, s) * 0.32) * amp;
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

  if (kind === "pickup") {
    // Render the redesigned procedural pickup directly so legacy /models/vehicle_pickup.glb
    // does not overwrite it; loadGlbTemplate/attachGlbModel remain intact for other assets.
    g.add(buildPickupMesh(mats, pal));
  } else if (kind === "scooter") {
    g.add(buildScooterMesh(mats, pal));
  } else if (kind === "bus") {
    g.add(buildBusMesh(mats, pal));
  } else {
    g.add(buildTramMesh(mats, pal));
  }

  g.userData.skipMerge = true;
  g.updateMatrixWorld(true);
  g.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.receiveShadow = true;
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
      if (child.geometry.boundingBox) {
        _tmpBox.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld);
        _tmpBox.getSize(_tmpSize);
        const maxDim = Math.max(_tmpSize.x, _tmpSize.y, _tmpSize.z);
        // Only major chassis/body parts cast shadows; skip tiny wheels, mirrors, lamps, and trims
        child.castShadow = maxDim >= 0.7;
      } else {
        child.castShadow = false;
      }
    }
  });
  return g;
}

function addPitchedRoof(
  target: THREE.Group,
  width: number,
  depth: number,
  height: number,
  yBase: number,
  roofMat: THREE.Material,
  eaveMat?: THREE.Material
) {
  if (eaveMat) {
    const eaves = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.42, 0.12, depth + 0.42),
      eaveMat
    );
    eaves.position.set(0, yBase + 0.04, 0);
    target.add(eaves);
  }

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
  geom.translate(hw, yBase + (eaveMat ? 0.08 : 0), 0);

  target.add(new THREE.Mesh(geom, roofMat));

  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.14, 0.14, 0.24),
    eaveMat ?? roofMat
  );
  ridge.position.set(0, yBase + height + (eaveMat ? 0.11 : 0.04), 0);
  target.add(ridge);
}

function addHippedRoof(
  target: THREE.Group,
  width: number,
  depth: number,
  height: number,
  yBase: number,
  roofMat: THREE.Material,
  eaveMat: THREE.Material
) {
  const eaves = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.52, 0.14, depth + 0.52),
    eaveMat
  );
  eaves.position.set(0, yBase + 0.07, 0);
  target.add(eaves);

  const hip = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, height, 4), roofMat);
  hip.rotation.y = Math.PI / 4;
  hip.scale.set(width + 0.3, 1, depth + 0.3);
  hip.position.set(0, yBase + 0.12 + height * 0.5, 0);
  target.add(hip);
}

function addChimney(
  target: THREE.Group,
  x: number,
  yBase: number,
  z: number,
  height: number,
  brickMat: THREE.Material,
  capMat: THREE.Material
) {
  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.56, height, 0.56), brickMat);
  stack.position.set(x, yBase + height * 0.5, z);
  target.add(stack);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.7), capMat);
  cap.position.set(x, yBase + height + 0.06, z);
  target.add(cap);
}

function addWindowBay(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  face: "front" | "back" | "left" | "right",
  along: number,
  y: number,
  halfSpan: number,
  winW: number,
  winH: number,
  options: {
    frameMat?: THREE.Material;
    sillMat?: THREE.Material;
    glassMat?: THREE.Material;
    warmLit?: boolean;
    shutters?: THREE.Material;
    mullions?: boolean;
    juliet?: boolean;
  } = {}
) {
  const rotY =
    face === "back" ? Math.PI : face === "right" ? Math.PI / 2 : face === "left" ? -Math.PI / 2 : 0;
  const g = new THREE.Group();
  const frameMat = options.frameMat ?? mats.limestoneLight;
  const sillMat = options.sillMat ?? mats.limestoneLight;
  const glassMat = options.warmLit ? mats.warmGlow : (options.glassMat ?? mats.glassWindow);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.2, winH + 0.2, 0.14), frameMat);
  frame.position.z = 0.04;
  g.add(frame);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.08), glassMat);
  glass.position.z = 0.095;
  g.add(glass);

  if (options.mullions !== false) {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, winH, 0.095), mats.charcoalTrim);
    vBar.position.z = 0.135;
    g.add(vBar);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.05, 0.095), mats.charcoalTrim);
    hBar.position.set(0, winH * 0.12, 0.135);
    g.add(hBar);
  }

  const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.28, 0.1, 0.24), sillMat);
  sill.position.set(0, -winH * 0.5 - 0.09, 0.09);
  g.add(sill);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.26, 0.11, 0.18), sillMat);
  lintel.position.set(0, winH * 0.5 + 0.1, 0.07);
  g.add(lintel);

  if (options.shutters) {
    [-1, 1].forEach((side) => {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.24, winH + 0.04, 0.07), options.shutters!);
      shutter.position.set(side * (winW * 0.5 + 0.24), 0, 0.06);
      g.add(shutter);
    });
  }

  if (options.juliet) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.14, 0.055, 0.055), mats.ironDark);
    rail.position.set(0, -winH * 0.18, 0.2);
    g.add(rail);
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, winH * 0.34, 0.04), mats.ironDark);
      bar.position.set(i * (winW * 0.22), -winH * 0.34, 0.2);
      g.add(bar);
    }
  }

  if (face === "front") g.position.set(along, y, halfSpan);
  else if (face === "back") g.position.set(along, y, -halfSpan);
  else if (face === "right") g.position.set(halfSpan, y, along);
  else g.position.set(-halfSpan, y, along);

  g.rotation.y = rotY;
  target.add(g);
}

function addCantileverBalcony(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  x: number,
  y: number,
  z: number,
  rotY: number,
  width: number,
  depth = 0.95,
  modernGlass = true
) {
  const g = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, depth), mats.limestoneLight);
  slab.position.set(0, 0, depth * 0.5);
  g.add(slab);

  const edgeTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.08, 0.08), mats.charcoalTrim);
  edgeTrim.position.set(0, 0, depth);
  g.add(edgeTrim);

  if (modernGlass) {
    const glassFront = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.72, 0.05), mats.glassTower);
    glassFront.position.set(0, 0.44, depth - 0.05);
    g.add(glassFront);

    [-1, 1].forEach((side) => {
      const glassSide = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, depth - 0.08), mats.glassTower);
      glassSide.position.set(side * (width * 0.5 - 0.05), 0.44, depth * 0.5);
      g.add(glassSide);
    });

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.055, 0.07), mats.metalSteel);
    topRail.position.set(0, 0.82, depth - 0.05);
    g.add(topRail);
  } else {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.065, 0.065), mats.ironDark);
    topRail.position.set(0, 0.74, depth - 0.05);
    g.add(topRail);
    const count = Math.max(4, Math.round(width / 0.55));
    for (let i = 0; i <= count; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.68, 0.055), mats.ironDark);
      post.position.set(-width * 0.47 + (i / count) * (width * 0.94), 0.4, depth - 0.05);
      g.add(post);
    }
  }

  g.position.set(x, y, z);
  g.rotation.y = rotY;
  target.add(g);
}

function addEntrancePortico(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  w: number,
  d: number,
  doorW: number,
  doorH: number,
  withColumns: boolean,
  canopyMat: THREE.Material
) {
  const step = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.95, 0.18, 0.75), mats.plazaStone);
  step.position.set(0, 0.14, d * 0.5 + 0.34);
  target.add(step);

  const surround = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.38, doorH + 0.24, 0.18), mats.limestoneLight);
  surround.position.set(0, doorH * 0.5 + 0.18, d * 0.5 + 0.05);
  target.add(surround);

  const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.1), mats.woodTimber);
  door.position.set(0, doorH * 0.5 + 0.14, d * 0.5 + 0.14);
  target.add(door);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), mats.monumentBrass);
  handle.position.set(doorW * 0.28, doorH * 0.48 + 0.14, d * 0.5 + 0.21);
  target.add(handle);

  const canopyW = Math.min(w * 0.6, doorW + 1.4);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(canopyW, 0.16, 0.95), canopyMat);
  canopy.position.set(0, doorH + 0.36, d * 0.5 + 0.44);
  target.add(canopy);

  if (withColumns) {
    [-1, 1].forEach((side) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, doorH + 0.12, 10), mats.limestoneLight);
      col.position.set(side * (canopyW * 0.42), (doorH + 0.26) * 0.5, d * 0.5 + 0.74);
      target.add(col);
    });
  }

  [-1, 1].forEach((side) => {
    const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.12), mats.warmGlow);
    sconce.position.set(side * (doorW * 0.5 + 0.34), doorH * 0.72, d * 0.5 + 0.14);
    target.add(sconce);
  });
}

function addRooftopGardenDetails(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  w: number,
  d: number,
  roofY: number,
  seed: number,
  withPergola = true
) {
  const rand = seededRand(seed + 41);
  if (withPergola) {
    const pw = Math.min(3.4, w * 0.42);
    const pd = Math.min(2.6, d * 0.38);
    const px = -w * 0.18;
    const pz = -d * 0.14;
    [-pw * 0.45, pw * 0.45].forEach((lx) => {
      [-pd * 0.45, pd * 0.45].forEach((lz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.12), mats.woodTimber);
        post.position.set(px + lx, roofY + 0.58, pz + lz);
        target.add(post);
      });
    });
    for (let i = -2; i <= 2; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.08, 0.14), mats.woodTimber);
      slat.position.set(px, roofY + 1.16, pz + i * (pd * 0.21));
      target.add(slat);
    }
  }

  const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 0.9), mats.metalSteel);
  hvac.position.set(w * 0.22, roofY + 0.26, -d * 0.22);
  target.add(hvac);

  const planter = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.2, w * 0.28), 0.32, 0.75), mats.limestoneLight);
  planter.position.set(w * 0.18, roofY + 0.16, d * 0.22);
  target.add(planter);

  const bush = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.9, w * 0.24), 0.34, 0.52), mats.hedgeGreen);
  bush.position.set(w * 0.18, roofY + 0.42, d * 0.22);
  target.add(bush);

  if (rand() > 0.35) {
    const skylight = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.2, 1.1), mats.glassTower);
    skylight.position.set(-w * 0.12, roofY + 0.1, d * 0.2);
    target.add(skylight);
  }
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
  const pilasterGeo = new THREE.BoxGeometry(0.22, h, 0.22);
  [
    [-w / 2 + 0.08, -d / 2 + 0.08],
    [w / 2 - 0.08, -d / 2 + 0.08],
    [-w / 2 + 0.08, d / 2 - 0.08],
    [w / 2 - 0.08, d / 2 - 0.08],
  ].forEach(([px, pz]) => {
    const pilaster = new THREE.Mesh(pilasterGeo, mats.limestoneLight);
    pilaster.position.set(px, h / 2, pz);
    target.add(pilaster);
  });

  const floors = floorsOverride ?? Math.max(1, Math.round(h / 2.85));
  const floorH = h / floors;
  const colsFront = w >= 9.0 ? 3 : 2;
  const colsSide = d >= 7.8 ? 2 : 1;

  for (let f = 0; f < floors; f++) {
    const y = f * floorH + floorH * 0.54;
    if (f > 0) {
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.18, 0.13, d + 0.18),
        mats.limestoneLight
      );
      band.position.y = f * floorH;
      target.add(band);
    }

    for (let c = 0; c < colsFront; c++) {
      const xOff = (c - (colsFront - 1) * 0.5) * (w / (colsFront + 0.5));
      if (f === 0 && Math.abs(xOff) < 1.15) continue; // keep center clear for door/storefront
      addWindowBay(target, mats, "front", xOff, y, d * 0.5, 0.92, Math.min(1.18, floorH * 0.48), {
        warmLit: (f + c) % 3 === 0,
        juliet: f >= 1 && colsFront === 3 && c === 1,
      });
    }
    for (let c = 0; c < colsFront; c++) {
      const xOff = (c - (colsFront - 1) * 0.5) * (w / (colsFront + 0.5));
      addWindowBay(target, mats, "back", xOff, y, d * 0.5, 0.88, Math.min(1.12, floorH * 0.45));
    }
    for (let c = 0; c < colsSide; c++) {
      const zOff = (c - (colsSide - 1) * 0.5) * (d / (colsSide + 0.65));
      addWindowBay(target, mats, "left", zOff, y, w * 0.5, 0.82, Math.min(1.08, floorH * 0.44));
      addWindowBay(target, mats, "right", zOff, y, w * 0.5, 0.82, Math.min(1.08, floorH * 0.44));
    }
  }

  if (!isShop) {
    addEntrancePortico(target, mats, w, d, 1.05, 1.95, w >= 8.2, mats.slateRoof);
  }
}

export type TownBuildingArchetype =
  | "house_stucco"
  | "house_brick"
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

  if (archetype === "luxury_villa") {
    const isModernPavilion = seed % 2 === 0;
    const w = (isModernPavilion ? 9.6 : 9.4) * scaleMult;
    const d = (isModernPavilion ? 7.6 : 7.8) * scaleMult;
    const gH = 3.25 * scaleMult;
    const uH = 2.85 * scaleMult;

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.7 * scaleMult, 0.3 * scaleMult, d + 0.85 * scaleMult),
      mats.plazaStone
    );
    plinth.position.set(0, 0.15 * scaleMult, 0.1 * scaleMult);
    fallback.add(plinth);

    if (isModernPavilion) {
      // Villa Variant A: Cantilevered Modern Glass, Limestone & Timber Pavilion
      const groundCore = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.64, gH, d * 0.86),
        mats.limestoneLight
      );
      groundCore.position.set(-w * 0.16, 0.3 * scaleMult + gH * 0.5, -d * 0.04);
      fallback.add(groundCore);

      // Double-height glazed living hall facing the terrace
      const glassWall = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.52, gH * 0.84, 0.18 * scaleMult),
        mats.glassTower
      );
      glassWall.position.set(-w * 0.16, 0.3 * scaleMult + gH * 0.48, d * 0.39);
      fallback.add(glassWall);

      const glowInterior = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.48, gH * 0.72, 0.08 * scaleMult),
        mats.warmGlow
      );
      glowInterior.position.set(-w * 0.16, 0.3 * scaleMult + gH * 0.46, d * 0.35);
      fallback.add(glowInterior);

      for (let m = -2; m <= 2; m++) {
        const mullion = new THREE.Mesh(
          new THREE.BoxGeometry(0.08 * scaleMult, gH * 0.86, 0.22 * scaleMult),
          mats.charcoalTrim
        );
        mullion.position.set(-w * 0.16 + m * (w * 0.115), 0.3 * scaleMult + gH * 0.48, d * 0.39);
        fallback.add(mullion);
      }

      // Timber-clad garage & service wing
      const garageWing = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.36, gH * 0.84, d * 0.68),
        mats.woodTimber
      );
      garageWing.position.set(w * 0.32, 0.3 * scaleMult + gH * 0.42, d * 0.08);
      fallback.add(garageWing);

      const garageDoor = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.26, gH * 0.62, 0.14 * scaleMult),
        mats.charcoalTrim
      );
      garageDoor.position.set(w * 0.32, 0.3 * scaleMult + gH * 0.33, d * 0.42);
      fallback.add(garageDoor);

      // Cantilevered upper master suite + timber soffit
      const upperDeck = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.78, uH, d * 0.72),
        mats.stuccoCream
      );
      upperDeck.position.set(w * 0.06, 0.3 * scaleMult + gH + uH * 0.5, -d * 0.06);
      fallback.add(upperDeck);

      const soffit = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.8, 0.14 * scaleMult, d * 0.74),
        mats.woodTimber
      );
      soffit.position.set(w * 0.06, 0.3 * scaleMult + gH + 0.04 * scaleMult, -d * 0.06);
      fallback.add(soffit);

      const upperGlass = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.62, uH * 0.66, 0.16 * scaleMult),
        mats.glassTower
      );
      upperGlass.position.set(w * 0.06, 0.3 * scaleMult + gH + uH * 0.52, d * 0.3);
      fallback.add(upperGlass);

      // Wraparound cantilevered terrace with glass balustrade
      addCantileverBalcony(
        fallback,
        mats,
        -w * 0.04,
        0.3 * scaleMult + gH + 0.05 * scaleMult,
        d * 0.28,
        0,
        w * 0.64,
        1.25 * scaleMult,
        true
      );

      // Deep overhanging charcoal flat roof + rooftop planter terrace
      const roofY = 0.3 * scaleMult + gH + uH;
      const flatRoof = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.9, 0.2 * scaleMult, d * 0.86),
        mats.charcoalTrim
      );
      flatRoof.position.set(w * 0.05, roofY + 0.1 * scaleMult, -d * 0.04);
      fallback.add(flatRoof);

      const skyPergola = new THREE.Group();
      addRooftopGardenDetails(skyPergola, mats, w * 0.75, d * 0.65, roofY + 0.2 * scaleMult, seed, true);
      skyPergola.position.set(w * 0.05, 0, -d * 0.04);
      fallback.add(skyPergola);

      // Side & rear windows
      addWindowBay(fallback, mats, "left", 0, 0.3 * scaleMult + gH * 0.54, w * 0.48, 1.35 * scaleMult, 1.2 * scaleMult, { warmLit: true });
      addWindowBay(fallback, mats, "right", -d * 0.12, 0.3 * scaleMult + gH + uH * 0.5, w * 0.45, 1.4 * scaleMult, 1.1 * scaleMult);
      addWindowBay(fallback, mats, "back", -w * 0.18, 0.3 * scaleMult + gH * 0.52, d * 0.47, 1.2 * scaleMult, 1.15 * scaleMult);
      addWindowBay(fallback, mats, "back", w * 0.16, 0.3 * scaleMult + gH + uH * 0.5, d * 0.42, 1.25 * scaleMult, 1.05 * scaleMult, { warmLit: true });
    } else {
      // Villa Variant B: Stepped Courtyard Contemporary Manor
      const mainBody = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, gH + uH * 0.88, d * 0.72),
        mats.limestoneLight
      );
      mainBody.position.set(-w * 0.1, 0.3 * scaleMult + (gH + uH * 0.88) * 0.5, -d * 0.08);
      fallback.add(mainBody);

      const eastPavilion = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.34, gH * 0.92, d * 0.82),
        mats.stuccoSand
      );
      eastPavilion.position.set(w * 0.32, 0.3 * scaleMult + gH * 0.46, d * 0.02);
      fallback.add(eastPavilion);

      const topH = 0.3 * scaleMult + gH + uH * 0.88;
      // Front double-height columned portico + warm entry
      const entryGroup = new THREE.Group();
      addEntrancePortico(entryGroup, mats, w * 0.68, d * 0.72, 1.2 * scaleMult, 2.1 * scaleMult, true, mats.slateRoof);
      entryGroup.position.set(-w * 0.1, 0.22 * scaleMult, -d * 0.08);
      fallback.add(entryGroup);

      // Tall picture windows on main facade, pavilion, sides & rear
      [-w * 0.3, w * 0.12].forEach((wx, idx) => {
        addWindowBay(fallback, mats, "front", wx, 0.3 * scaleMult + gH * 0.52, d * 0.28, 1.05 * scaleMult, 1.35 * scaleMult, {
          warmLit: idx === 0,
          shutters: mats.sageFacade,
        });
        addWindowBay(fallback, mats, "front", wx, 0.3 * scaleMult + gH + uH * 0.42, d * 0.28, 1.05 * scaleMult, 1.15 * scaleMult, {
          juliet: true,
        });
        addWindowBay(fallback, mats, "back", wx, 0.3 * scaleMult + gH * 0.52, d * 0.44, 1.05 * scaleMult, 1.2 * scaleMult, {
          warmLit: idx === 1,
        });
        addWindowBay(fallback, mats, "back", wx, 0.3 * scaleMult + gH + uH * 0.42, d * 0.44, 1.05 * scaleMult, 1.05 * scaleMult);
      });
      addWindowBay(fallback, mats, "front", w * 0.32, 0.3 * scaleMult + gH * 0.48, d * 0.43, 1.25 * scaleMult, 1.25 * scaleMult, {
        warmLit: true,
      });
      addWindowBay(fallback, mats, "left", -d * 0.08, 0.3 * scaleMult + gH * 0.52, w * 0.46, 1.15 * scaleMult, 1.25 * scaleMult, { shutters: mats.sageFacade });
      addWindowBay(fallback, mats, "left", -d * 0.08, 0.3 * scaleMult + gH + uH * 0.42, w * 0.46, 1.15 * scaleMult, 1.1 * scaleMult);
      addWindowBay(fallback, mats, "right", d * 0.02, 0.3 * scaleMult + gH * 0.48, w * 0.49, 1.2 * scaleMult, 1.2 * scaleMult, { warmLit: true });
      addWindowBay(fallback, mats, "right", -d * 0.08, 0.3 * scaleMult + gH + uH * 0.42, w * 0.26, 1.1 * scaleMult, 1.05 * scaleMult);

      // Upper balcony terrace above east pavilion
      addCantileverBalcony(
        fallback,
        mats,
        w * 0.32,
        0.3 * scaleMult + gH * 0.92,
        -d * 0.02,
        0,
        w * 0.28,
        d * 0.58,
        false
      );

      // Stepped hipped slate roofs + chimney
      const mainRoofGroup = new THREE.Group();
      addHippedRoof(mainRoofGroup, w * 0.72, d * 0.72, 1.75 * scaleMult, topH, mats.slateRoof, mats.limestoneLight);
      mainRoofGroup.position.set(-w * 0.1, 0, -d * 0.08);
      fallback.add(mainRoofGroup);

      const wingRoofGroup = new THREE.Group();
      addHippedRoof(wingRoofGroup, w * 0.34, d * 0.52, 1.05 * scaleMult, 0.3 * scaleMult + gH * 0.92, mats.slateRoof, mats.limestoneLight);
      wingRoofGroup.position.set(w * 0.32, 0, -d * 0.12);
      fallback.add(wingRoofGroup);

      addChimney(fallback, -w * 0.3, topH + 0.35 * scaleMult, -d * 0.22, 1.35 * scaleMult, mats.brickWarm, mats.limestoneLight);
    }

    group.add(fallback);
    return shadowMesh(group);
  }

  if (archetype === "house_stucco") {
    const w = (7.8 + rand() * 0.9) * scaleMult;
    const d = (6.6 + rand() * 0.8) * scaleMult;
    const h = (5.0 + rand() * 0.9) * scaleMult;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.28, d + 0.4), mats.plazaStone);
    plinth.position.y = 0.14;
    fallback.add(plinth);

    const mainWingGroup = new THREE.Group();
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h, d), mats.stuccoCream);
    mainBody.position.y = h * 0.5 + 0.15;
    mainWingGroup.add(mainBody);
    addFacadeTrim(mainWingGroup, w * 0.72, d, h, mats, false, 2);
    mainWingGroup.position.x = -w * 0.14;
    fallback.add(mainWingGroup);

    // Offset stepped living wing creates an L-shaped residential silhouette
    const wingH = h * 0.66;
    const sideWing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, wingH, d * 0.76), mats.stuccoSand);
    sideWing.position.set(w * 0.32, wingH * 0.5 + 0.15, d * 0.1);
    fallback.add(sideWing);

    addWindowBay(fallback, mats, "front", w * 0.32, wingH * 0.54 + 0.15, d * 0.48 + 0.015, 1.0 * scaleMult, 1.1 * scaleMult, {
      shutters: mats.sageFacade,
      warmLit: true,
    });
    addWindowBay(fallback, mats, "right", d * 0.1, wingH * 0.54 + 0.15, w * 0.5 + 0.015, 0.9 * scaleMult, 1.0 * scaleMult);

    const roofMain = new THREE.Group();
    addPitchedRoof(roofMain, w * 0.72, d, 1.45 * scaleMult, h + 0.15, mats.brickTerracotta, mats.limestoneLight);
    roofMain.position.x = -w * 0.14;
    fallback.add(roofMain);

    const roofWing = new THREE.Group();
    addHippedRoof(roofWing, w * 0.36, d * 0.76, 1.05 * scaleMult, wingH + 0.15, mats.brickTerracotta, mats.limestoneLight);
    roofWing.position.set(w * 0.32, 0, d * 0.1);
    fallback.add(roofWing);

    addChimney(fallback, -w * 0.32, h + 0.6, -d * 0.22, 1.25 * scaleMult, mats.brickWarm, mats.limestoneLight);
  } else if (archetype === "house_brick") {
    const w = (7.6 + rand() * 0.8) * scaleMult;
    const d = (7.0 + rand() * 0.8) * scaleMult;
    const h = (6.0 + rand() * 1.1) * scaleMult;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.44, 0.36, d + 0.44), mats.plazaStone);
    plinth.position.y = 0.18;
    fallback.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.brickWarm);
    body.position.y = h * 0.5 + 0.24;
    fallback.add(body);

    // 2-storey projecting limestone bay window on front left
    const bay = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.3, h * 0.76, 0.68 * scaleMult),
      mats.limestoneLight
    );
    bay.position.set(-w * 0.26, h * 0.4 + 0.24, d * 0.5 + 0.28 * scaleMult);
    fallback.add(bay);
    addWindowBay(fallback, mats, "front", -w * 0.26, h * 0.28 + 0.24, d * 0.5 + 0.62 * scaleMult, 0.95 * scaleMult, 1.15 * scaleMult, { warmLit: true });
    addWindowBay(fallback, mats, "front", -w * 0.26, h * 0.72 + 0.24, d * 0.5 + 0.62 * scaleMult, 0.95 * scaleMult, 1.1 * scaleMult);

    addFacadeTrim(fallback, w, d, h, mats, false, 2);

    // Cornice + slate mansard/hipped roof with twin dormers
    addHippedRoof(fallback, w, d, 1.65 * scaleMult, h + 0.24, mats.slateRoof, mats.limestoneLight);
    [-w * 0.22, w * 0.22].forEach((dx) => {
      const dormer = new THREE.Mesh(new THREE.BoxGeometry(1.15 * scaleMult, 0.95 * scaleMult, 1.05 * scaleMult), mats.limestoneLight);
      dormer.position.set(dx, h + 0.78 * scaleMult, d * 0.26);
      fallback.add(dormer);
      const dGlass = new THREE.Mesh(new THREE.BoxGeometry(0.68 * scaleMult, 0.62 * scaleMult, 0.12 * scaleMult), mats.glassWindow);
      dGlass.position.set(dx, h + 0.76 * scaleMult, d * 0.26 + 0.5 * scaleMult);
      fallback.add(dGlass);
    });
    addChimney(fallback, w * 0.32, h + 0.65, -d * 0.2, 1.45 * scaleMult, mats.brickWarm, mats.limestoneLight);
  } else if (archetype === "shop_awning") {
    const w = (8.4 + rand() * 0.9) * scaleMult;
    const d = (7.4 + rand() * 0.8) * scaleMult;
    const floors = rand() > 0.4 ? 3 : 2;
    const gH = 3.15 * scaleMult;
    const upperH = (floors === 3 ? 5.2 : 2.95) * scaleMult;
    const totalH = gH + upperH;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.26, d + 0.4), mats.plazaStone);
    plinth.position.y = 0.13;
    fallback.add(plinth);

    // Dark ground retail podium + upper sage/stucco apartments
    const retailBase = new THREE.Mesh(new THREE.BoxGeometry(w, gH, d), mats.charcoalTrim);
    retailBase.position.y = gH * 0.5 + 0.2;
    fallback.add(retailBase);

    const upperWallMat = rand() > 0.45 ? mats.sageFacade : mats.stuccoCream;
    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, upperH, d - 0.12), upperWallMat);
    upperBody.position.y = gH + upperH * 0.5 + 0.2;
    fallback.add(upperBody);

    // Plate-glass shopfronts flanking recessed center entrance
    [-w * 0.28, w * 0.28].forEach((sx) => {
      const shopGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, gH * 0.68, 0.12), mats.glassTower);
      shopGlass.position.set(sx, gH * 0.46 + 0.2, d * 0.5 + 0.04);
      fallback.add(shopGlass);
      const shopGlow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, gH * 0.56, 0.06), mats.warmGlow);
      shopGlow.position.set(sx, gH * 0.45 + 0.2, d * 0.5 - 0.02);
      fallback.add(shopGlow);
    });

    const shopDoor = new THREE.Mesh(new THREE.BoxGeometry(1.35 * scaleMult, gH * 0.72, 0.14), mats.glassTower);
    shopDoor.position.set(0, gH * 0.42 + 0.2, d * 0.5 + 0.02);
    fallback.add(shopDoor);

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.48 * scaleMult, 0.16), mats.charcoalTrim);
    signBoard.position.set(0, gH - 0.1 * scaleMult, d * 0.5 + 0.12);
    fallback.add(signBoard);
    const signAccent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.16 * scaleMult, 0.06), mats.monumentBrass);
    signAccent.position.set(0, gH - 0.1 * scaleMult, d * 0.5 + 0.21);
    fallback.add(signAccent);

    const awningMat = rand() > 0.5 ? mats.brickTerracotta : mats.busLaneTeal;
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.14, 1.15 * scaleMult), awningMat);
    awning.position.set(0, gH - 0.46 * scaleMult, d * 0.5 + 0.54 * scaleMult);
    awning.rotation.x = 0.28;
    fallback.add(awning);

    // Upper floor windows & balcony
    const upperGroup = new THREE.Group();
    addFacadeTrim(upperGroup, w - 0.12, d - 0.12, upperH, mats, true, floors - 1);
    upperGroup.position.y = gH + 0.2;
    fallback.add(upperGroup);

    addCantileverBalcony(fallback, mats, 0, gH + 0.22, d * 0.45, 0, w * 0.48, 0.85 * scaleMult, false);

    // Cornice + pitched roof or parapet
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.24, d + 0.34), mats.limestoneLight);
    cornice.position.y = totalH + 0.26;
    fallback.add(cornice);
    addPitchedRoof(fallback, w - 0.1, d - 0.1, 1.15 * scaleMult, totalH + 0.36, awningMat, mats.limestoneLight);
  } else if (archetype === "flat_block") {
    const w = (9.4 + rand() * 0.8) * scaleMult;
    const d = (8.2 + rand() * 0.6) * scaleMult;
    const floors = 3 + (seed % 3); // 3 to 5 storeys
    const h = floors * 2.55 * scaleMult;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.3, d + 0.45), mats.plazaStone);
    plinth.position.y = 0.15;
    fallback.add(plinth);

    const wallMat = seed % 3 === 0 ? mats.sageFacade : seed % 3 === 1 ? mats.limestoneLight : mats.stuccoSand;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h * 0.5 + 0.2;
    fallback.add(body);

    // Vertical glazed stair/bay recess for modern articulation
    const bayTower = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, h + 0.4, d + 0.22), mats.charcoalTrim);
    bayTower.position.set(w * 0.22, h * 0.5 + 0.22, 0);
    fallback.add(bayTower);

    addFacadeTrim(fallback, w, d, h, mats, false, floors);

    // Staggered modern glass balconies
    for (let f = 1; f < floors; f++) {
      const bx = f % 2 === 1 ? -w * 0.22 : w * 0.02;
      addCantileverBalcony(fallback, mats, bx, f * (h / floors) + 0.2, d * 0.5, 0, w * 0.34, 0.9 * scaleMult, true);
    }

    // Stepped penthouse + rooftop garden pergola
    const phW = w * 0.62;
    const phD = d * 0.58;
    const phH = 2.1 * scaleMult;
    const penthouse = new THREE.Mesh(new THREE.BoxGeometry(phW, phH, phD), mats.stuccoCream);
    penthouse.position.set(-w * 0.1, h + phH * 0.5 + 0.2, -d * 0.1);
    fallback.add(penthouse);

    const phGlass = new THREE.Mesh(new THREE.BoxGeometry(phW * 0.72, phH * 0.6, 0.14), mats.glassTower);
    phGlass.position.set(-w * 0.1, h + phH * 0.52 + 0.2, -d * 0.1 + phD * 0.5);
    fallback.add(phGlass);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, 0.32, d + 0.32), mats.limestoneLight);
    parapet.position.y = h + 0.34;
    fallback.add(parapet);

    addRooftopGardenDetails(fallback, mats, w * 0.8, d * 0.75, h + 0.45, seed, true);
  } else if (archetype === "brick_tall") {
    const w = 10.0 * scaleMult;
    const d = 8.6 * scaleMult;
    const floors = 4 + (seed % 3); // 4 to 6 storeys
    const gH = 3.1 * scaleMult;
    const upperH = (floors - 1) * 2.55 * scaleMult;
    const totalH = gH + upperH;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.32, d + 0.5), mats.plazaStone);
    plinth.position.y = 0.16;
    fallback.add(plinth);

    // Rusticated limestone ground floor arcade (inset slightly so ground trims & doors stay proud without clipping)
    const groundArcade = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, gH, d + 0.06), mats.limestoneLight);
    groundArcade.position.y = gH * 0.5 + 0.22;
    fallback.add(groundArcade);

    const upperTower = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, d), mats.brickWarm);
    upperTower.position.y = gH + upperH * 0.5 + 0.22;
    fallback.add(upperTower);

    // Projecting front vertical brick-and-stone bay
    const centerBay = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, totalH - 0.4, 0.68 * scaleMult), mats.brickWarm);
    centerBay.position.set(0, totalH * 0.5 + 0.15, d * 0.5 + 0.2 * scaleMult);
    fallback.add(centerBay);

    addFacadeTrim(fallback, w + 0.08, d + 0.08, totalH, mats, false, floors);

    for (let f = 1; f < floors - 1; f++) {
      [-w * 0.29, w * 0.29].forEach((bx) => {
        if ((f + (bx > 0 ? 1 : 0)) % 2 === 0) {
          addCantileverBalcony(fallback, mats, bx, gH + f * (upperH / (floors - 1)) + 0.22, d * 0.5, 0, w * 0.24, 0.82 * scaleMult, false);
        }
      });
    }

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.48, 0.38, d + 0.48), mats.limestoneLight);
    cornice.position.y = totalH + 0.36;
    fallback.add(cornice);

    const crownH = 2.15 * scaleMult;
    const penthouse = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, crownH, d * 0.58), mats.slateRoof);
    penthouse.position.y = totalH + 0.55 + crownH * 0.5;
    fallback.add(penthouse);

    addRooftopGardenDetails(fallback, mats, w * 0.85, d * 0.78, totalH + 0.55, seed, false);
  } else {
    // civic_hall: grand limestone & glass institutional hall with central colonnade & rotunda dome
    const w = 11.2 * scaleMult;
    const d = 8.8 * scaleMult;
    const h = (8.0 + rand() * 1.4) * scaleMult;

    const stairPlinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.45, d + 1.1), mats.plazaStone);
    stairPlinth.position.set(0, 0.22, 0.15);
    fallback.add(stairPlinth);

    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 0.86), mats.limestoneLight);
    mainHall.position.set(0, h * 0.5 + 0.35, -d * 0.04);
    fallback.add(mainHall);

    // Tall glazed flanking wings (distinct depth to eliminate coplanar front/back Z-fighting with mainHall)
    [-w * 0.34, w * 0.34].forEach((wx) => {
      const glassWing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, h * 0.72, d * 0.89), mats.glassTower);
      glassWing.position.set(wx, h * 0.5 + 0.35, -d * 0.04);
      fallback.add(glassWing);
    });

    // Front classical colonnade portico
    const porticoW = w * 0.46;
    const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(porticoW, 0.42, 1.8 * scaleMult), mats.limestoneLight);
    porticoRoof.position.set(0, h * 0.78 + 0.35, d * 0.44);
    fallback.add(porticoRoof);

    const pediment = new THREE.Group();
    addPitchedRoof(pediment, 1.9 * scaleMult, porticoW, 1.1 * scaleMult, h * 0.78 + 0.56, mats.slateRoof, mats.monumentBrass);
    pediment.rotation.y = Math.PI / 2;
    pediment.position.set(0, 0, d * 0.44);
    fallback.add(pediment);

    for (let i = 0; i < 4; i++) {
      const cx = -porticoW * 0.38 + (i / 3) * (porticoW * 0.76);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scaleMult, 0.22 * scaleMult, h * 0.76, 12), mats.limestoneLight);
      col.position.set(cx, h * 0.38 + 0.38, d * 0.51);
      fallback.add(col);
    }

    addFacadeTrim(fallback, w, d * 0.86, h, mats, false, 3);

    // Rooftop drum & brass-crowned glass dome
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.1 * scaleMult, 2.3 * scaleMult, 1.55 * scaleMult, 16), mats.limestoneLight);
    drum.position.set(0, h + 1.05 * scaleMult, -d * 0.06);
    fallback.add(drum);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(2.0 * scaleMult, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      mats.glassTower
    );
    dome.position.set(0, h + 1.8 * scaleMult, -d * 0.06);
    fallback.add(dome);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.24 * scaleMult, 0.9 * scaleMult, 8), mats.monumentBrass);
    finial.position.set(0, h + 4.05 * scaleMult, -d * 0.06);
    fallback.add(finial);
  }

  group.add(fallback);
  shadowMesh(group);
  return mergeStaticBuildingByMaterial(group, mats);
}

export function buildParkBench(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const seat = makeSharedMesh(getSharedBoxGeo(1.7, 0.12, 0.56), mats.woodTimber, true, true);
  seat.position.y = 0.42;
  g.add(seat);

  const back = makeSharedMesh(getSharedBoxGeo(1.7, 0.45, 0.1), mats.woodTimber, true, true);
  back.position.set(0, 0.7, -0.23);
  back.rotation.x = -0.14;
  g.add(back);

  const legGeo = getSharedBoxGeo(0.1, 0.42, 0.5);
  [-0.68, 0.68].forEach((lx) => {
    const leg = makeSharedMesh(legGeo, mats.ironDark, false, true);
    leg.position.set(lx, 0.21, 0);
    g.add(leg);
  });

  return g;
}

function getSharedShrubLeafGeo(styleIdx: number): THREE.BufferGeometry {
  const key = `shrub_leaf_v${styleIdx}`;
  const existing = sharedGeoPool.get(key);
  if (existing) return existing;

  const rand = seededRand(9200 + styleIdx * 53);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + rand() * 0.45;
    const r = i === 0 ? 0.08 : 0.34 + rand() * 0.3;
    const rx = (i === 0 ? 0.48 : 0.32) + rand() * 0.14;
    const ry = (i === 0 ? 0.34 : 0.24) + rand() * 0.1;
    parts.push(
      buildOrganicLeafLobeGeo(
        Math.cos(ang) * r,
        ry * 0.75 + (i === 0 ? 0.16 : rand() * 0.12),
        Math.sin(ang) * r,
        rx,
        ry,
        rx * (0.9 + rand() * 0.2),
        0.35,
        0.7,
        0.95,
        rand,
        0
      )
    );
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  sharedGeoPool.set(key, merged);
  return merged;
}

export function buildShrubCluster(mats: StylizedMaterialSet, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(seed);
  const styleIdx = Math.abs(seed) % 3;

  const leafMat =
    styleIdx === 0
      ? mats.treeLeafLush
      : styleIdx === 1
        ? mats.treeLeafOrnamental
        : mats.treeLeafDeep;
  const shrubMesh = makeSharedMesh(getSharedShrubLeafGeo(styleIdx), leafMat, false, true);
  shrubMesh.scale.set(1.0 + rand() * 0.18, 0.92 + rand() * 0.2, 1.0 + rand() * 0.18);
  shrubMesh.rotation.y = rand() * Math.PI * 2;
  g.add(shrubMesh);

  // Subtle woody stem peeking at base
  const stem = makeSharedMesh(getSharedCylinderGeo(0.05, 0.08, 0.26, 5), mats.barkDark, false, true);
  stem.position.y = 0.13;
  g.add(stem);

  return g;
}

function addArchitecturalWindowGrid(
  target: THREE.Group, mats: StylizedMaterialSet, centerX: number, centerY: number,
  frontZ: number, width: number, height: number, columns: number, rows: number
) {
  const horizontalGap = 0.34;
  const verticalGap = 0.28;
  const paneWidth = (width - horizontalGap * (columns - 1)) / columns;
  const paneHeight = (height - verticalGap * (rows - 1)) / rows;
  if (paneWidth < 0.48 || paneHeight < 0.48) return;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = centerX + (column - (columns - 1) / 2) * (paneWidth + horizontalGap);
      const y = centerY + ((rows - 1) / 2 - row) * (paneHeight + verticalGap);
      const surround = new THREE.Mesh(new THREE.BoxGeometry(paneWidth + 0.2, paneHeight + 0.2, 0.16), mats.limestoneLight);
      surround.position.set(x, y, frontZ);
      target.add(surround);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(paneWidth, paneHeight, 0.075), mats.glassWindow);
      glass.position.set(x, y, frontZ + 0.105);
      target.add(glass);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.055, paneHeight, 0.09), mats.charcoalTrim);
      mullionV.position.set(x, y, frontZ + 0.16);
      target.add(mullionV);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(paneWidth + 0.28, 0.12, 0.28), mats.plazaStone);
      sill.position.set(x, y - paneHeight / 2 - 0.14, frontZ + 0.04);
      target.add(sill);
    }
  }
}

function addDetailedSolarRack(
  target: THREE.Group,
  mats: StylizedMaterialSet,
  x: number,
  yBase: number,
  z: number,
  width: number,
  depth: number,
  tiltX: number,
  options: {
    elevation?: number;
    withFootings?: boolean;
    splitColumns?: number;
    frameMat?: THREE.Material;
  } = {}
) {
  const elev = options.elevation ?? 0.62;
  const frameMat = options.frameMat ?? mats.metalSteel;
  const rackGroup = new THREE.Group();
  rackGroup.position.set(x, yBase, z);

  // Support pedestals, concrete footings & torque rails
  const postXs = width >= 3.2 ? [-width * 0.31, width * 0.31] : [0];
  const halfTiltZ = Math.cos(tiltX) * depth * 0.34;
  const tiltRise = Math.sin(tiltX) * depth * 0.34;
  const frontH = Math.max(0.16, elev - tiltRise);
  const rearH = Math.max(0.24, elev + tiltRise);

  postXs.forEach((px) => {
    if (options.withFootings) {
      const frontPad = makeSharedMesh(getSharedBoxGeo(0.36, 0.1, 0.36), mats.curbStone, false, true);
      frontPad.position.set(px, 0.05, halfTiltZ);
      rackGroup.add(frontPad);
      const rearPad = makeSharedMesh(getSharedBoxGeo(0.36, 0.1, 0.36), mats.curbStone, false, true);
      rearPad.position.set(px, 0.05, -halfTiltZ);
      rackGroup.add(rearPad);
    }

    const frontLeg = makeSharedMesh(getSharedBoxGeo(0.09, frontH, 0.09), mats.ironDark, true, true);
    frontLeg.position.set(px, frontH * 0.5, halfTiltZ);
    rackGroup.add(frontLeg);

    const rearLeg = makeSharedMesh(getSharedBoxGeo(0.09, rearH, 0.09), mats.ironDark, true, true);
    rearLeg.position.set(px, rearH * 0.5, -halfTiltZ);
    rackGroup.add(rearLeg);

    // Angled rafter strut connecting front and rear legs
    const rafter = makeSharedMesh(getSharedBoxGeo(0.075, 0.08, depth * 0.86), frameMat, false, true);
    rafter.position.set(px, elev - 0.075, 0);
    rafter.rotation.x = tiltX;
    rafter.userData.noShadow = true;
    rackGroup.add(rafter);
  });

  // Tilted solar module assembly (anodized frame perimeter + recessed PV cell wafer bed)
  const panelPivot = new THREE.Group();
  panelPivot.position.set(0, elev, 0);
  panelPivot.rotation.x = tiltX;

  // Longitudinal aluminum mounting purlins underneath the module
  [-depth * 0.28, depth * 0.28].forEach((rz) => {
    const rail = makeSharedMesh(getSharedBoxGeo(width + 0.08, 0.055, 0.07), frameMat, false, true);
    rail.position.set(0, -0.055, rz);
    rail.userData.noShadow = true;
    panelPivot.add(rail);
  });

  // Backing tray + raised perimeter aluminum bezel (zero z-fighting)
  const backing = makeSharedMesh(getSharedBoxGeo(width, 0.05, depth), frameMat, true, true);
  backing.position.set(0, -0.015, 0);
  panelPivot.add(backing);

  const rimT = 0.07;
  const rimH = 0.075;
  [-1, 1].forEach((side) => {
    const endCap = makeSharedMesh(getSharedBoxGeo(rimT, rimH, depth + 0.02), frameMat, false, true);
    endCap.position.set(side * (width * 0.5 - rimT * 0.5), 0.015, 0);
    endCap.userData.noShadow = true;
    panelPivot.add(endCap);

    const sideCap = makeSharedMesh(getSharedBoxGeo(width, rimH, rimT), frameMat, false, true);
    sideCap.position.set(0, 0.015, side * (depth * 0.5 - rimT * 0.5));
    sideCap.userData.noShadow = true;
    panelPivot.add(sideCap);
  });

  const cols = options.splitColumns ?? (width >= 3.2 ? 2 : 1);
  const innerW = width - rimT * 2;
  const innerD = depth - rimT * 2;
  const mullionW = 0.055;
  const cellBedW = (innerW - mullionW * (cols - 1)) / cols;

  for (let c = 0; c < cols; c++) {
    const cx = -innerW * 0.5 + cellBedW * 0.5 + c * (cellBedW + mullionW);
    const cellPlate = makeSharedMesh(getSharedBoxGeo(cellBedW, 0.036, innerD), mats.solarPanel, false, true);
    cellPlate.position.set(cx, 0.022, 0);
    cellPlate.userData.noShadow = true;
    panelPivot.add(cellPlate);

    if (c < cols - 1) {
      const divider = makeSharedMesh(getSharedBoxGeo(mullionW, rimH, innerD), frameMat, false, true);
      divider.position.set(cx + cellBedW * 0.5 + mullionW * 0.5, 0.016, 0);
      divider.userData.noShadow = true;
      panelPivot.add(divider);
    }
  }

  rackGroup.add(panelPivot);
  target.add(rackGroup);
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

  // Paving apron tucked beneath adjacent sidewalks (top 0.08 + 0.05 = 0.13 < sidewalk top 0.165)
  const parcelApron = new THREE.Mesh(
    new THREE.BoxGeometry(20.6, 0.08, 20.6),
    facility === "park" ? mats.foliageLush : mats.sidewalkConcrete
  );
  parcelApron.position.y = 0.04;
  parcelApron.userData.isGroundPad = true;
  g.add(parcelApron);

  switch (facility) {
    case "housing": {
      if (facilityLevel >= 3) {
        // Level 3 Housing: Distinct Luxury Villa Enclave with 2 multi-storey villas, resort pool & gated garden
        const estateLawn = new THREE.Mesh(
          new THREE.BoxGeometry(18.4, 0.12, 18.4),
          mats.foliageLush
        );
        estateLawn.position.y = 0.08;
        estateLawn.userData.isGroundPad = true;
        g.add(estateLawn);

        // Two distinct luxury villa styles side-by-side in rear courtyard, facing the central pool terrace
        const villaASeed = seed % 2 === 0 ? seed + 300 : seed + 301; // even -> Modern Pavilion
        const villaBSeed = villaASeed + 1; // odd -> Stepped Courtyard Manor
        const villaA = buildTownBuilding("luxury_villa", mats, villaASeed, 0.65);
        villaA.position.set(-4.65, 0.1, -4.45);
        g.add(villaA);

        const villaB = buildTownBuilding("luxury_villa", mats, villaBSeed, 0.63);
        villaB.position.set(4.65, 0.1, -4.35);
        g.add(villaB);

        // Central travertine pool deck & recessed azure pool
        const poolDeck = new THREE.Mesh(
          new THREE.BoxGeometry(7.6, 0.16, 4.9),
          mats.limestoneLight
        );
        poolDeck.position.set(0, 0.17, 2.75);
        g.add(poolDeck);

        const poolCoping = new THREE.Mesh(
          new THREE.BoxGeometry(5.2, 0.19, 3.25),
          mats.plazaStone
        );
        poolCoping.position.set(-0.35, 0.19, 2.75);
        g.add(poolCoping);

        const poolWater = new THREE.Mesh(
          new THREE.BoxGeometry(4.65, 0.09, 2.75),
          mats.poolWater
        );
        poolWater.position.set(-0.35, 0.27, 2.75);
        g.add(poolWater);

        // Pool chrome ladder
        [-0.18, 0.18].forEach((lz) => {
          const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.55, 6), mats.metalSteel);
          rail.position.set(1.85, 0.45, 2.75 + lz);
          g.add(rail);
        });

        // Poolside loungers & resort parasol umbrella
        [-0.75, 0.65].forEach((lz) => {
          const lounger = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.55), mats.woodTimber);
          lounger.position.set(2.75, 0.33, 2.75 + lz);
          g.add(lounger);
          const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.48), mats.stuccoCream);
          cushion.position.set(2.75, 0.42, 2.75 + lz);
          g.add(cushion);
        });

        const umbrellaPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.85, 6), mats.metalSteel);
        umbrellaPole.position.set(2.75, 1.15, 2.75);
        g.add(umbrellaPole);
        const umbrellaCanopy = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.45, 8), mats.brickTerracotta);
        umbrellaCanopy.position.set(2.75, 2.1, 2.75);
        g.add(umbrellaCanopy);

        // Flagstone garden paths linking villas -> pool court -> main estate gate
        const pathEntry = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.11, 3.8), mats.plazaStone);
        pathEntry.position.set(0, 0.12, 7.05);
        g.add(pathEntry);

        const pathBreezeway = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.11, 6.2), mats.plazaStone);
        pathBreezeway.position.set(0, 0.12, -2.5);
        g.add(pathBreezeway);

        // Ornamental trees & trimmed hedges inside the ±9.2m perimeter
        const treeSW = buildStylizedTree(mats, "metro", 0.74, seed + 353);
        treeSW.position.set(-6.5, 0.12, 5.4);
        g.add(treeSW);

        const treeSE = buildStylizedTree(mats, "gold", 0.68, seed + 359);
        treeSE.position.set(6.5, 0.12, 5.2);
        g.add(treeSE);

        const treeRear = buildStylizedTree(mats, "starter", 0.6, seed + 367);
        treeRear.position.set(0, 0.12, -7.2);
        g.add(treeRear);

        // Low limestone perimeter estate wall + gate piers + trimmed boxwood hedges (strictly inside ±9.1)
        const wallBars: Array<[number, number, number, number]> = [
          [0, -9.05, 18.2, 0.22],
          [-9.05, 0, 0.22, 18.2],
          [9.05, 0, 0.22, 18.2],
          [-5.25, 9.05, 7.7, 0.22],
          [5.25, 9.05, 7.7, 0.22],
        ];
        wallBars.forEach(([wx, wz, ww, wd]) => {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.42, wd), mats.limestoneLight);
          wall.position.set(wx, 0.26, wz);
          g.add(wall);
        });

        // Gate pillars with warm brass gate lanterns
        [-1.4, 1.4].forEach((gx) => {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.05, 0.54), mats.limestoneLight);
          pier.position.set(gx, 0.58, 9.05);
          g.add(pier);
          const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), mats.warmGlow);
          lantern.position.set(gx, 1.22, 9.05);
          g.add(lantern);
        });

        // Trimmed perimeter boxwood hedges tucked inside the estate wall
        const hedgeStrips: Array<[number, number, number, number]> = [
          [-5.0, 8.45, 6.2, 0.48],
          [5.0, 8.45, 6.2, 0.48],
          [-8.5, 2.5, 0.48, 9.5],
          [8.5, 2.5, 0.48, 9.5],
          [0, -8.5, 14.0, 0.48],
        ];
        hedgeStrips.forEach(([hx, hz, hw, hd]) => {
          const hedge = new THREE.Mesh(new THREE.BoxGeometry(hw, 0.58, hd), mats.hedgeGreen);
          hedge.position.set(hx, 0.34, hz);
          g.add(hedge);
        });
      } else if (tier >= 3) {
        // Mature districts use courtyard apartments until a housing block reaches Level 3.
        const yard = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.12, 17.8), mats.foliageOlive);
        yard.position.y = 0.08;
        yard.userData.isGroundPad = true;
        g.add(yard);

        const towerA = buildTownBuilding("brick_tall", mats, seed + 1, 0.86);
        towerA.position.set(-4.3, 0.1, -3.5);
        g.add(towerA);

        const towerB = buildTownBuilding("brick_tall", mats, seed + 19, 0.8);
        towerB.position.set(4.5, 0.1, 3.6);
        towerB.rotation.y = Math.PI;
        g.add(towerB);

        const lowWing = buildTownBuilding("flat_block", mats, seed + 37, 0.7);
        lowWing.position.set(4.6, 0.1, -4.4);
        g.add(lowWing);

        const tree = buildStylizedTree(mats, "metro", 1.0, seed + 71);
        tree.position.set(-4.6, 0.1, 5.2);
        g.add(tree);
      } else {
        // Starter neighbourhood: three varied homes with a shared lawn and garden paths.
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.foliageOlive);
        lawn.position.y = 0.08;
        lawn.userData.isGroundPad = true;
        g.add(lawn);

        const walkPath = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 18.2), mats.plazaStone);
        walkPath.position.set(0, 0.09, 0);
        g.add(walkPath);

        const h1 = buildTownBuilding(seed % 2 === 0 ? "house_stucco" : "house_brick", mats, seed + 3, 0.8);
        h1.position.set(-5.0, 0.1, -4.4);
        h1.rotation.y = Math.PI / 2;
        g.add(h1);

        const h2 = buildTownBuilding(seed % 2 === 0 ? "house_brick" : "house_stucco", mats, seed + 11, 0.78);
        h2.position.set(5.0, 0.1, -3.8);
        h2.rotation.y = -Math.PI / 2;
        g.add(h2);

        const h3 = buildTownBuilding("house_stucco", mats, seed + 29, 0.82);
        h3.position.set(-4.6, 0.1, 4.6);
        h3.rotation.y = Math.PI / 2;
        g.add(h3);

        const t1 = buildStylizedTree(mats, "starter", 1.0, seed + 41);
        t1.position.set(5.0, 0.1, 5.0);
        g.add(t1);

        const t2 = buildStylizedTree(mats, "gold", 0.82, seed + 53);
        t2.position.set(2.4, 0.1, 6.0);
        g.add(t2);
      }

      if (facilityLevel === 2) {
        const annex = buildTownBuilding("flat_block", mats, seed + 83, 0.76);
        annex.position.set(4.7, 0.1, 4.7);
        g.add(annex);

        const pergola = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 2.4), mats.woodTimber);
        pergola.position.set(-1.0, 2.2, 5.4);
        g.add(pergola);
      }
      break;
    }

    case "market": {
      const plaza = new THREE.Mesh(getSharedBoxGeo(18.4, 0.12, 18.4), mats.plazaStone);
      plaza.position.y = 0.08;
      g.add(plaza);

      if (facilityLevel === 1) {
        // Level 1: Neighborhood Corner Grocery Store
        const shopBody = new THREE.Mesh(getSharedBoxGeo(9.2, 3.6, 6.4), mats.brickWarm);
        shopBody.position.set(-1.2, 1.92, -2.6);
        g.add(shopBody);

        const shopBase = new THREE.Mesh(getSharedBoxGeo(9.45, 0.52, 6.65), mats.architecturalConcrete);
        shopBase.position.set(-1.2, 0.38, -2.6);
        g.add(shopBase);

        const parapet = new THREE.Mesh(getSharedBoxGeo(9.55, 0.34, 6.75), mats.charcoalTrim);
        parapet.position.set(-1.2, 3.85, -2.6);
        g.add(parapet);

        // Recessed lit display bay behind translucent storefront glazing
        const interiorBack = new THREE.Mesh(getSharedBoxGeo(5.6, 2.35, 0.14), mats.charcoalTrim);
        interiorBack.position.set(-1.4, 1.48, 0.34);
        g.add(interiorBack);
        const shelfWarm = new THREE.Mesh(getSharedBoxGeo(4.8, 0.38, 0.32), mats.warmGlow);
        shelfWarm.position.set(-1.4, 2.48, 0.52);
        shelfWarm.userData.noShadow = true;
        g.add(shelfWarm);
        [
          [-2.9, mats.brickTerracotta],
          [-1.5, mats.foliageLush],
          [-0.1, mats.monumentBrass],
        ].forEach(([sx, mat]) => {
          const rack = new THREE.Mesh(getSharedBoxGeo(1.05, 1.25, 0.3), mat as THREE.Material);
          rack.position.set(sx as number, 1.02, 0.5);
          rack.userData.noShadow = true;
          g.add(rack);
        });
        const frontGlass = new THREE.Mesh(getSharedBoxGeo(5.5, 2.25, 0.06), mats.storefrontGlass);
        frontGlass.position.set(-1.4, 1.46, 0.66);
        frontGlass.userData.noShadow = true;
        g.add(frontGlass);
        [-4.15, -2.3, -0.5, 1.35].forEach((mx) => {
          const mullion = new THREE.Mesh(getSharedBoxGeo(0.11, 2.3, 0.12), mats.charcoalTrim);
          mullion.position.set(mx, 1.46, 0.67);
          mullion.userData.noShadow = true;
          g.add(mullion);
        });

        // Entry canopy & sign board
        const canopy = new THREE.Mesh(getSharedBoxGeo(6.4, 0.18, 1.5), mats.busLaneTeal);
        canopy.position.set(-1.2, 2.86, 1.32);
        g.add(canopy);
        const signBack = new THREE.Mesh(getSharedBoxGeo(4.2, 0.68, 0.18), mats.charcoalTrim);
        signBack.position.set(-1.2, 3.44, 0.72);
        g.add(signBack);
        const signGlow = new THREE.Mesh(getSharedBoxGeo(3.6, 0.34, 0.08), mats.warmGlow);
        signGlow.position.set(-1.2, 3.44, 0.82);
        signGlow.userData.noShadow = true;
        g.add(signGlow);

        // Side produce display pergola & colorful produce crates
        const pergolaRoof = new THREE.Mesh(getSharedBoxGeo(3.8, 0.14, 3.4), mats.woodTimber);
        pergolaRoof.position.set(5.3, 2.55, -2.0);
        g.add(pergolaRoof);
        [
          [3.7, -3.4],
          [6.9, -3.4],
          [3.7, -0.6],
          [6.9, -0.6],
        ].forEach(([px, pz]) => {
          const post = new THREE.Mesh(getSharedBoxGeo(0.14, 2.45, 0.14), mats.woodTimber);
          post.position.set(px, 1.32, pz);
          g.add(post);
        });
        [
          [4.5, -2.5, mats.brickTerracotta],
          [5.9, -2.5, mats.foliageLush],
          [4.5, -1.2, mats.monumentBrass],
          [5.9, -1.2, mats.stuccoSand],
        ].forEach(([cx, cz, cMat]) => {
          const crate = new THREE.Mesh(getSharedBoxGeo(1.05, 0.65, 0.9), cMat as THREE.Material);
          crate.position.set(cx as number, 0.45, cz as number);
          g.add(crate);
        });

        // Side & rear service details
        addWindowBay(g, mats, "left", -2.6, 1.85, 5.82, 1.8, 1.15, { frameMat: mats.charcoalTrim });
        const rearDoor = new THREE.Mesh(getSharedBoxGeo(1.3, 2.1, 0.14), mats.metalSteel);
        rearDoor.position.set(-1.8, 1.18, -5.84);
        g.add(rearDoor);
        const bin = new THREE.Mesh(getSharedBoxGeo(0.95, 0.95, 0.78), mats.busLaneTeal);
        bin.position.set(0.4, 0.6, -6.3);
        g.add(bin);

        // Front bench, umbrella stall & tree
        const bench = buildParkBench(mats);
        bench.position.set(-4.6, 0.14, 4.4);
        g.add(bench);
        const tree = buildStylizedTree(mats, "metro", 0.92, seed + 61);
        tree.position.set(-6.9, 0.14, 1.8);
        g.add(tree);
      } else if (facilityLevel === 2) {
        // Level 2: Established Local Supermarket with Parking Bays
        const lot = new THREE.Mesh(getSharedBoxGeo(15.4, 0.1, 4.3), mats.asphaltRoad);
        lot.position.set(0.4, 0.12, 4.65);
        lot.userData.isGroundPad = true;
        g.add(lot);
        for (let i = -2; i <= 2; i++) {
          const stripe = new THREE.Mesh(getSharedBoxGeo(0.11, 0.02, 2.8), mats.crosswalkStripe);
          stripe.position.set(0.4 + i * 2.9, 0.18, 4.65);
          stripe.userData.noShadow = true;
          g.add(stripe);
        }

        // Main commercial shell with recessed glazed front bay
        const hallFloor = new THREE.Mesh(getSharedBoxGeo(13.6, 0.24, 6.8), mats.architecturalConcrete);
        hallFloor.position.set(-0.6, 0.22, -3.3);
        g.add(hallFloor);
        const hall = new THREE.Mesh(getSharedBoxGeo(13.56, 4.2, 4.9), mats.architecturalConcrete);
        hall.position.set(-0.58, 2.24, -4.25);
        g.add(hall);
        const brickWing = new THREE.Mesh(getSharedBoxGeo(4.24, 4.45, 7.05), mats.brickWarm);
        brickWing.position.set(-5.3, 2.36, -3.3);
        g.add(brickWing);
        const eastPier = new THREE.Mesh(getSharedBoxGeo(0.7, 4.2, 1.9), mats.architecturalConcrete);
        eastPier.position.set(5.87, 2.24, -0.85);
        g.add(eastPier);
        const fasciaHeader = new THREE.Mesh(getSharedBoxGeo(9.4, 1.15, 2.1), mats.architecturalConcrete);
        fasciaHeader.position.set(1.5, 3.76, -0.9);
        g.add(fasciaHeader);
        const roofCoping = new THREE.Mesh(getSharedBoxGeo(13.9, 0.28, 7.1), mats.slateRoof);
        roofCoping.position.set(-0.6, 4.5, -3.3);
        g.add(roofCoping);

        // Raised illuminated fascia tower
        const fasciaTower = new THREE.Mesh(getSharedBoxGeo(5.8, 1.35, 1.1), mats.charcoalTrim);
        fasciaTower.position.set(0.2, 4.95, -0.35);
        g.add(fasciaTower);
        const signGlow = new THREE.Mesh(getSharedBoxGeo(4.4, 0.56, 0.12), mats.warmGlow);
        signGlow.position.set(0.2, 4.95, 0.22);
        signGlow.userData.noShadow = true;
        g.add(signGlow);
        const signEmblem = new THREE.Mesh(getSharedBoxGeo(0.7, 0.7, 0.14), mats.busLaneTeal);
        signEmblem.position.set(-2.3, 4.95, 0.22);
        signEmblem.rotation.z = Math.PI / 4;
        signEmblem.userData.noShadow = true;
        g.add(signEmblem);

        // Glazed storefront & visible interior shelves
        const interiorBack = new THREE.Mesh(getSharedBoxGeo(8.8, 2.9, 0.15), mats.charcoalTrim);
        interiorBack.position.set(1.2, 1.7, -1.72);
        g.add(interiorBack);
        const interiorGlow = new THREE.Mesh(getSharedBoxGeo(8.2, 0.18, 0.9), mats.warmGlow);
        interiorGlow.position.set(1.2, 2.98, -0.75);
        interiorGlow.userData.noShadow = true;
        g.add(interiorGlow);
        [
          [-1.5, mats.brickTerracotta],
          [0.4, mats.busLaneTeal],
          [2.3, mats.monumentBrass],
          [4.2, mats.foliageLush],
        ].forEach(([ax, mat]) => {
          const aisle = new THREE.Mesh(getSharedBoxGeo(1.15, 1.45, 0.45), mat as THREE.Material);
          aisle.position.set(ax as number, 0.96, -0.75);
          aisle.userData.noShadow = true;
          g.add(aisle);
        });
        const storefront = new THREE.Mesh(getSharedBoxGeo(8.6, 2.85, 0.08), mats.storefrontGlass);
        storefront.position.set(1.2, 1.68, 0.12);
        storefront.userData.noShadow = true;
        g.add(storefront);
        for (let m = 0; m <= 5; m++) {
          const mullion = new THREE.Mesh(getSharedBoxGeo(0.11, 2.9, 0.14), mats.charcoalTrim);
          mullion.position.set(-3.05 + m * 1.7, 1.68, 0.14);
          mullion.userData.noShadow = true;
          g.add(mullion);
        }

        // Entrance canopy + glazed sliding doors
        const canopy = new THREE.Mesh(getSharedBoxGeo(5.2, 0.22, 1.7), mats.woodTimber);
        canopy.position.set(0.2, 3.28, 0.86);
        g.add(canopy);
        const canopyFascia = new THREE.Mesh(getSharedBoxGeo(5.3, 0.24, 0.14), mats.metalSteel);
        canopyFascia.position.set(0.2, 3.28, 1.72);
        g.add(canopyFascia);
        const doorHeader = new THREE.Mesh(getSharedBoxGeo(2.5, 0.16, 0.2), mats.metalSteel);
        doorHeader.position.set(0.2, 2.52, 0.2);
        g.add(doorHeader);
        [-1.02, 0.2, 1.42].forEach((dx) => {
          const doorStile = new THREE.Mesh(getSharedBoxGeo(0.09, 2.32, 0.18), mats.metalSteel);
          doorStile.position.set(dx, 1.36, 0.2);
          g.add(doorStile);
        });
        const slidingDoorGlass = new THREE.Mesh(getSharedBoxGeo(2.35, 2.25, 0.07), mats.storefrontGlass);
        slidingDoorGlass.position.set(0.2, 1.36, 0.22);
        slidingDoorGlass.userData.noShadow = true;
        g.add(slidingDoorGlass);

        // Rear / east loading dock & rooftop HVAC
        const dockApron = new THREE.Mesh(getSharedBoxGeo(2.6, 0.48, 3.4), mats.sidewalkConcrete);
        dockApron.position.set(7.4, 0.36, -3.5);
        g.add(dockApron);
        const dockShutter = new THREE.Mesh(getSharedBoxGeo(0.16, 2.2, 2.2), mats.metalSteel);
        dockShutter.position.set(6.24, 1.68, -3.5);
        g.add(dockShutter);
        const crate = new THREE.Mesh(getSharedBoxGeo(0.95, 0.82, 0.95), mats.woodTimber);
        crate.position.set(7.5, 1.0, -4.4);
        g.add(crate);
        const hvac = new THREE.Mesh(getSharedBoxGeo(1.8, 0.72, 1.4), mats.metalSteel);
        hvac.position.set(-4.2, 4.95, -4.5);
        g.add(hvac);

        // Cart corral & trees
        const corral = new THREE.Mesh(getSharedBoxGeo(1.8, 0.9, 1.1), mats.metalSteel);
        corral.position.set(-5.8, 0.58, 2.0);
        g.add(corral);
        const tree = buildStylizedTree(mats, "metro", 0.95, seed + 61);
        tree.position.set(-7.6, 0.14, 0.4);
        g.add(tree);
      } else {
        // Level 3: Flagship Modern Supermarket (Reference 2 inspired)
        // 1. Customer parking lot + striped bays + wheel stops (clear of z > 7.05 for L3 arrivalWalk & lamps)
        const parkingLot = new THREE.Mesh(getSharedBoxGeo(16.6, 0.1, 4.15), mats.asphaltRoad);
        parkingLot.position.set(0, 0.12, 4.78);
        parkingLot.userData.isGroundPad = true;
        g.add(parkingLot);

        for (let bay = -3; bay <= 3; bay++) {
          const line = new THREE.Mesh(getSharedBoxGeo(0.1, 0.02, 2.75), mats.crosswalkStripe);
          line.position.set(bay * 2.55, 0.18, 4.65);
          line.userData.noShadow = true;
          g.add(line);
        }
        for (let bay = -2; bay <= 2; bay++) {
          const wheelStop = new THREE.Mesh(getSharedBoxGeo(1.45, 0.11, 0.2), mats.curbStone);
          wheelStop.position.set(bay * 2.55 + 1.28, 0.22, 3.38);
          wheelStop.userData.noShadow = true;
          g.add(wheelStop);
        }

        // Front pedestrian promenade + landscaped hedge strips + bollard lights
        const promenade = new THREE.Mesh(getSharedBoxGeo(17.6, 0.14, 2.1), mats.plazaStone);
        promenade.position.set(0, 0.16, 1.75);
        g.add(promenade);
        [-5.8, 5.4].forEach((hx) => {
          const planterCurb = new THREE.Mesh(getSharedBoxGeo(3.6, 0.24, 0.72), mats.limestoneLight);
          planterCurb.position.set(hx, 0.26, 2.48);
          g.add(planterCurb);
          const hedge = new THREE.Mesh(getSharedBoxGeo(3.3, 0.42, 0.48), mats.hedgeGreen);
          hedge.position.set(hx, 0.56, 2.48);
          g.add(hedge);
        });
        [-3.2, 3.2].forEach((bx) => {
          const bollardPost = new THREE.Mesh(getSharedCylinderGeo(0.08, 0.09, 0.68, 8), mats.charcoalTrim);
          bollardPost.position.set(bx, 0.54, 2.45);
          bollardPost.userData.noShadow = true;
          g.add(bollardPost);
          const bollardCap = new THREE.Mesh(getSharedCylinderGeo(0.085, 0.085, 0.14, 8), mats.warmGlow);
          bollardCap.position.set(bx, 0.92, 2.45);
          bollardCap.userData.noShadow = true;
          g.add(bollardCap);
        });

        // 2. Main Supermarket Hall with recessed dark interior shell + solid side/back masonry
        const hallCenterX = -0.35;
        const hallCenterZ = -3.4;
        const hallW = 14.4;
        const hallD = 7.4;
        const hallH = 4.8;

        // Solid floor & recessed rear/side walls leaving front bay open behind glass
        const salesFloor = new THREE.Mesh(getSharedBoxGeo(hallW, 0.24, hallD), mats.architecturalConcrete);
        salesFloor.position.set(hallCenterX, 0.24, hallCenterZ);
        g.add(salesFloor);
        const backWall = new THREE.Mesh(getSharedBoxGeo(hallW - 0.12, hallH, 0.55), mats.architecturalConcrete);
        backWall.position.set(hallCenterX, 0.24 + hallH * 0.5, hallCenterZ - hallD * 0.5 + 0.27);
        g.add(backWall);
        const westWall = new THREE.Mesh(getSharedBoxGeo(0.55, hallH, hallD + 0.04), mats.brickWarm);
        westWall.position.set(hallCenterX - hallW * 0.5 + 0.27, 0.24 + hallH * 0.5, hallCenterZ);
        g.add(westWall);
        const eastWall = new THREE.Mesh(getSharedBoxGeo(0.55, hallH, hallD + 0.04), mats.brickWarm);
        eastWall.position.set(hallCenterX + hallW * 0.5 - 0.27, 0.24 + hallH * 0.5, hallCenterZ);
        g.add(eastWall);

        // Dark interior backdrop wall behind the display floor + glowing ceiling light coves
        const interiorCore = new THREE.Mesh(getSharedBoxGeo(hallW - 1.4, hallH - 0.5, hallD - 2.6), mats.charcoalTrim);
        interiorCore.position.set(hallCenterX, 0.36 + (hallH - 0.5) * 0.5, hallCenterZ - 0.95);
        g.add(interiorCore);

        // Visible interior shelves, produce islands, checkout counters & warm ceiling light strips
        for (let c = 0; c < 4; c++) {
          const lx = -4.6 + c * 2.85;
          const ceilingStrip = new THREE.Mesh(getSharedBoxGeo(1.75, 0.1, 1.3), mats.warmGlow);
          ceilingStrip.position.set(lx, 4.15, -0.65);
          ceilingStrip.userData.noShadow = true;
          g.add(ceilingStrip);
        }
        [
          [-5.2, -0.55, mats.brickTerracotta],
          [-3.1, -0.55, mats.foliageLush],
          [-1.0, -0.55, mats.stuccoSand],
          [1.2, -0.55, mats.busLaneTeal],
          [3.4, -0.55, mats.monumentBrass],
          [5.2, -0.55, mats.brickTerracotta],
        ].forEach(([sx, sz, sMat]) => {
          const shelfBase = new THREE.Mesh(getSharedBoxGeo(1.35, 1.55, 0.52), mats.limestoneLight);
          shelfBase.position.set(sx as number, 1.05, sz as number);
          shelfBase.userData.noShadow = true;
          g.add(shelfBase);
          const shelfGoods = new THREE.Mesh(getSharedBoxGeo(1.22, 1.05, 0.62), sMat as THREE.Material);
          shelfGoods.position.set(sx as number, 1.15, sz as number);
          shelfGoods.userData.noShadow = true;
          g.add(shelfGoods);
        });
        [-2.2, 0.0, 2.2].forEach((cx) => {
          const checkout = new THREE.Mesh(getSharedBoxGeo(1.15, 0.92, 0.45), mats.busLaneTeal);
          checkout.position.set(cx, 0.72, -1.55);
          checkout.userData.noShadow = true;
          g.add(checkout);
        });

        // Front architectural piers (brick + warm wood accent panels) framing the panoramic storefront glass
        const frontZ = hallCenterZ + hallD * 0.5;
        [-7.1, -3.9, 3.2, 6.45].forEach((px, idx) => {
          const pier = new THREE.Mesh(
            getSharedBoxGeo(0.72, hallH + 0.15, 0.68),
            idx === 0 || idx === 3 ? mats.brickWarm : mats.architecturalConcrete
          );
          pier.position.set(px, 0.24 + hallH * 0.5, frontZ);
          g.add(pier);
        });
        // Vertical timber louver panels flanking entrance
        [-5.5, 4.85].forEach((tx) => {
          const cladding = new THREE.Mesh(getSharedBoxGeo(2.4, 0.85, 0.26), mats.woodTimber);
          cladding.position.set(tx, 4.3, frontZ + 0.14);
          g.add(cladding);
        });

        // Expansive panoramic storefront glazing + dark aluminum curtain-wall mullions
        const mainGlass = new THREE.Mesh(getSharedBoxGeo(13.2, 3.45, 0.07), mats.storefrontGlass);
        mainGlass.position.set(hallCenterX, 2.08, frontZ + 0.08);
        mainGlass.userData.noShadow = true;
        g.add(mainGlass);
        for (let m = -6; m <= 6; m++) {
          const vMullion = new THREE.Mesh(getSharedBoxGeo(0.085, 3.5, 0.14), mats.charcoalTrim);
          vMullion.position.set(hallCenterX + m * 1.1, 2.08, frontZ + 0.1);
          vMullion.userData.noShadow = true;
          g.add(vMullion);
        }
        const transomBar = new THREE.Mesh(getSharedBoxGeo(13.3, 0.12, 0.16), mats.charcoalTrim);
        transomBar.position.set(hallCenterX, 2.85, frontZ + 0.1);
        transomBar.userData.noShadow = true;
        g.add(transomBar);

        // 3. Double-Height Glazed Entrance Portal, Illuminated Signage & Overhang Canopy
        const portalX = -0.35;
        const portalTower = new THREE.Mesh(getSharedBoxGeo(6.8, 1.55, 1.4), mats.charcoalTrim);
        portalTower.position.set(portalX, 5.42, frontZ - 0.2);
        g.add(portalTower);
        const portalTimberBand = new THREE.Mesh(getSharedBoxGeo(6.4, 0.35, 1.48), mats.woodTimber);
        portalTimberBand.position.set(portalX, 4.78, frontZ - 0.18);
        g.add(portalTimberBand);

        // Illuminated Supermarket Fascia Sign (warm backlit plaque + teal diamond brand mark)
        const signPlaque = new THREE.Mesh(getSharedBoxGeo(5.8, 0.88, 0.16), mats.charcoalTrim);
        signPlaque.position.set(portalX, 5.45, frontZ + 0.52);
        g.add(signPlaque);
        const signBadge = new THREE.Mesh(getSharedBoxGeo(0.64, 0.64, 0.16), mats.busLaneTeal);
        signBadge.position.set(portalX - 2.15, 5.45, frontZ + 0.6);
        signBadge.rotation.z = Math.PI / 4;
        signBadge.userData.noShadow = true;
        g.add(signBadge);
        const signDot = new THREE.Mesh(getSharedBoxGeo(0.28, 0.28, 0.18), mats.monumentBrass);
        signDot.position.set(portalX - 2.15, 5.45, frontZ + 0.62);
        signDot.userData.noShadow = true;
        g.add(signDot);
        [-0.75, 0.65, 1.95].forEach((bx, idx) => {
          const bar = new THREE.Mesh(getSharedBoxGeo(idx === 0 ? 1.5 : 1.05, 0.34, 0.1), mats.warmGlow);
          bar.position.set(portalX + bx, 5.45, frontZ + 0.62);
          bar.userData.noShadow = true;
          g.add(bar);
        });

        // Cantilevered entrance canopy with brushed steel rim, soffit lights & twin support columns
        const canopy = new THREE.Mesh(getSharedBoxGeo(6.6, 0.22, 1.85), mats.slateRoof);
        canopy.position.set(portalX, 3.62, frontZ + 0.92);
        g.add(canopy);
        const canopyTrim = new THREE.Mesh(getSharedBoxGeo(6.72, 0.14, 1.95), mats.metalSteel);
        canopyTrim.position.set(portalX, 3.66, frontZ + 0.92);
        g.add(canopyTrim);
        const canopySoffit = new THREE.Mesh(getSharedBoxGeo(6.2, 0.08, 1.55), mats.woodTimber);
        canopySoffit.position.set(portalX, 3.49, frontZ + 0.88);
        g.add(canopySoffit);
        [-2.0, 0, 2.0].forEach((lx) => {
          const downlight = new THREE.Mesh(getSharedBoxGeo(0.55, 0.06, 0.35), mats.warmGlow);
          downlight.position.set(portalX + lx, 3.44, frontZ + 1.02);
          downlight.userData.noShadow = true;
          g.add(downlight);
        });
        [-2.85, 2.85].forEach((cx) => {
          const col = new THREE.Mesh(getSharedCylinderGeo(0.11, 0.13, 3.3, 10), mats.metalSteel);
          col.position.set(portalX + cx, 1.85, frontZ + 1.62);
          g.add(col);
        });

        // Automatic double sliding glass entrance doors with slim aluminum frame & warm lobby threshold
        const doorHeader = new THREE.Mesh(getSharedBoxGeo(3.18, 0.16, 0.22), mats.metalSteel);
        doorHeader.position.set(portalX, 2.86, frontZ + 0.22);
        g.add(doorHeader);
        [-1.52, -0.02, 1.52].forEach((dx) => {
          const stile = new THREE.Mesh(getSharedBoxGeo(0.1, 2.55, 0.2), mats.metalSteel);
          stile.position.set(portalX + dx, 1.54, frontZ + 0.22);
          g.add(stile);
        });
        const lobbyGlowStrip = new THREE.Mesh(getSharedBoxGeo(2.5, 0.18, 0.35), mats.warmGlow);
        lobbyGlowStrip.position.set(portalX, 2.74, frontZ - 0.12);
        lobbyGlowStrip.userData.noShadow = true;
        g.add(lobbyGlowStrip);
        const entryGlass = new THREE.Mesh(getSharedBoxGeo(2.92, 2.48, 0.08), mats.storefrontGlass);
        entryGlass.position.set(portalX, 1.52, frontZ + 0.24);
        entryGlass.userData.noShadow = true;
        g.add(entryGlass);
        const sensorBox = new THREE.Mesh(getSharedBoxGeo(1.1, 0.14, 0.16), mats.charcoalTrim);
        sensorBox.position.set(portalX, 2.98, frontZ + 0.32);
        sensorBox.userData.noShadow = true;
        g.add(sensorBox);

        // 4. Rooftop Deck, Parapets, Clerestory Skylight & Screened HVAC Units
        const roofDeck = new THREE.Mesh(getSharedBoxGeo(hallW + 0.2, 0.28, hallD + 0.2), mats.slateRoof);
        roofDeck.position.set(hallCenterX, 5.06, hallCenterZ);
        g.add(roofDeck);
        const roofTrim = new THREE.Mesh(getSharedBoxGeo(hallW + 0.42, 0.24, hallD + 0.42), mats.charcoalTrim);
        roofTrim.position.set(hallCenterX, 5.22, hallCenterZ);
        g.add(roofTrim);

        const skylightMonitor = new THREE.Mesh(getSharedBoxGeo(6.4, 0.56, 2.1), mats.glassTower);
        skylightMonitor.position.set(hallCenterX - 1.2, 5.5, hallCenterZ - 0.1);
        g.add(skylightMonitor);
        [-3.2, -1.2, 0.8].forEach((rx) => {
          const rib = new THREE.Mesh(getSharedBoxGeo(0.14, 0.62, 2.2), mats.charcoalTrim);
          rib.position.set(hallCenterX + rx, 5.52, hallCenterZ - 0.1);
          g.add(rib);
        });

        // Screened rooftop HVAC condensers
        const hvacScreen = new THREE.Mesh(getSharedBoxGeo(3.6, 0.82, 2.4), mats.architecturalConcrete);
        hvacScreen.position.set(4.1, 5.65, -4.6);
        g.add(hvacScreen);
        [-0.75, 0.75].forEach((hx) => {
          const unit = new THREE.Mesh(getSharedBoxGeo(1.15, 0.95, 1.55), mats.metalSteel);
          unit.position.set(4.1 + hx, 5.75, -4.6);
          g.add(unit);
        });

        // 5. East Bakery Pavilion Accent + Side/Rear Facades + Loading Dock
        const eastCanopy = new THREE.Mesh(getSharedBoxGeo(1.65, 0.18, 4.4), mats.monumentBrass);
        eastCanopy.position.set(7.55, 3.05, -2.0);
        g.add(eastCanopy);
        addWindowBay(g, mats, "right", -2.0, 1.85, 6.86, 3.2, 1.75, { frameMat: mats.charcoalTrim, mullions: true });
        [-4.2, 0.2, 4.2].forEach((wx) => {
          addWindowBay(g, mats, "back", wx, 3.65, 7.12, 2.4, 0.95, { frameMat: mats.charcoalTrim });
        });

        // West-side/rear loading dock, roll-up door, dock ramp, crates & waste enclosure
        const loadingPad = new THREE.Mesh(getSharedBoxGeo(2.0, 0.55, 4.4), mats.sidewalkConcrete);
        loadingPad.position.set(-8.15, 0.38, -4.1);
        g.add(loadingPad);
        const dockShutter = new THREE.Mesh(getSharedBoxGeo(0.18, 2.45, 2.6), mats.metalSteel);
        dockShutter.position.set(-7.58, 1.85, -4.2);
        g.add(dockShutter);
        const dockCanopy = new THREE.Mesh(getSharedBoxGeo(1.5, 0.16, 3.1), mats.charcoalTrim);
        dockCanopy.position.set(-8.0, 3.25, -4.2);
        g.add(dockCanopy);
        const dockLight = new THREE.Mesh(getSharedBoxGeo(0.24, 0.16, 0.45), mats.warmGlow);
        dockLight.position.set(-7.7, 3.12, -4.2);
        dockLight.userData.noShadow = true;
        g.add(dockLight);
        const crateStack = new THREE.Mesh(getSharedBoxGeo(0.95, 0.9, 1.15), mats.woodTimber);
        crateStack.position.set(-8.2, 1.1, -5.3);
        g.add(crateStack);
        const wasteBin = new THREE.Mesh(getSharedBoxGeo(1.2, 1.05, 1.1), mats.busLaneTeal);
        wasteBin.position.set(-8.15, 0.65, -1.0);
        g.add(wasteBin);

        // 6. Shopping Cart Shelter + Trees framing the site
        const cartShelterRoof = new THREE.Mesh(getSharedBoxGeo(2.3, 0.12, 1.55), mats.storefrontGlass);
        cartShelterRoof.position.set(-6.9, 1.82, 1.25);
        cartShelterRoof.userData.noShadow = true;
        g.add(cartShelterRoof);
        [-7.95, -5.85].forEach((cx) => {
          const rail = new THREE.Mesh(getSharedBoxGeo(0.1, 1.65, 1.5), mats.metalSteel);
          rail.position.set(cx, 0.98, 1.25);
          g.add(rail);
        });

        const treeW = buildStylizedTree(mats, "metro", 0.94, seed + 61);
        treeW.position.set(-8.0, 0.14, 6.2);
        g.add(treeW);
        const treeE = buildStylizedTree(mats, "gold", 0.96, seed + 79);
        treeE.position.set(7.8, 0.14, 1.8);
        g.add(treeE);
      }
      break;
    }

    case "workshop": {
      const yard = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.charcoalTrim);
      yard.position.y = 0.08;
      g.add(yard);

      const hall = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.6, 8.4), mats.brickWarm);
      hall.position.set(-2.3, 2.4, -3.2);
      g.add(hall);

      // Clean glazed sawtooth roof bays with steel monitors (flush alignment)
      for (let i = -1; i <= 1; i++) {
        const bayX = -2.3 + i * 3.7;
        const monitor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 8.5), mats.slateRoof);
        monitor.position.set(bayX, 5.1, -3.2);
        g.add(monitor);
        const skylight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 8.2), mats.glassTower);
        skylight.position.set(bayX + 1.65, 5.1, -3.2);
        g.add(skylight);
      }

      // Twin industrial stacks
      [-5.6, -3.2].forEach((sx) => {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.54, 5.0, 12), mats.ironDark);
        stack.position.set(sx, 6.1, -5.8);
        g.add(stack);
      });

      const bay = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 3.2), mats.sidewalkConcrete);
      bay.position.set(5.2, 0.68, -2.2);
      g.add(bay);

      [
        [4.6, 1.72, -1.6],
        [5.9, 1.72, -2.6],
        [5.1, 2.6, -2.1],
      ].forEach(([cx, cy, cz]) => {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.86, 1.05), mats.woodTimber);
        crate.position.set(cx, cy, cz);
        g.add(crate);
      });

      const pickup = buildVehicle(mats, "pickup");
      pickup.position.set(3.6, 0.14, 5.0);
      pickup.rotation.y = Math.PI * 0.35;
      g.add(pickup);

      if (facilityLevel >= 2) {
        const annexHall = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.8, 5.2), mats.brickWarm);
        annexHall.position.set(-4.8, 2.0, 4.3);
        g.add(annexHall);
        const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.24, 5.5), mats.slateRoof);
        annexRoof.position.set(-4.8, 4.0, 4.3);
        g.add(annexRoof);
      }
      if (facilityLevel >= 3) {
        addArchitecturalWindowGrid(g, mats, -2.3, 3.1, 1.04, 9.6, 2.6, 5, 2);

        // Full overhead yellow gantry crane spanning the cargo yard
        [1.2, 6.2].forEach((gz) => {
          [-0.4, 7.6].forEach((gx) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.3, 0.28), mats.ironDark);
            leg.position.set(gx, 2.75, gz);
            g.add(leg);
          });
          const rail = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.34, 0.34), mats.monumentBrass);
          rail.position.set(3.6, 5.45, gz);
          g.add(rail);
        });
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 5.4), mats.monumentBrass);
        bridge.position.set(4.2, 5.75, 3.7);
        g.add(bridge);
        const hoist = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.85), mats.charcoalTrim);
        hoist.position.set(4.2, 5.35, 3.7);
        g.add(hoist);

        // Tall flagship stack + material silo + warehouse shutter doors
        const tallStack = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 7.6, 12), mats.metalSteel);
        tallStack.position.set(-0.6, 7.0, -5.8);
        g.add(tallStack);
        const stackCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.45, 12), mats.monumentBrass);
        stackCollar.position.set(-0.6, 10.2, -5.8);
        g.add(stackCollar);

        const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 5.2, 16), mats.metalSteel);
        silo.position.set(6.4, 2.7, -5.8);
        g.add(silo);
        const siloDome = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.9, 16), mats.monumentBrass);
        siloDome.position.set(6.4, 5.75, -5.8);
        g.add(siloDome);

        const shutter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 0.14), mats.metalSteel);
        shutter.position.set(-4.8, 1.32, 6.92);
        g.add(shutter);
      }
      break;
    }

    case "clinic": {
      const grounds = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.foliageLush);
      grounds.position.y = 0.08;
      grounds.userData.isGroundPad = true;
      g.add(grounds);

      const driveApron = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.14, 7.0), mats.plazaStone);
      driveApron.position.set(0, 0.09, 5.2);
      g.add(driveApron);

      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(13.0, 6.8, 7.4), mats.clinicWhite);
      mainWing.position.set(-0.6, 3.5, -2.5);
      g.add(mainWing);

      const glassAtrium = new THREE.Mesh(new THREE.BoxGeometry(5.0, 5.6, 3.4), mats.glassTower);
      glassAtrium.position.set(-0.6, 2.9, 1.9);
      g.add(glassAtrium);

      // Curtain-wall mullions & overhanging entry canopy on the clinic glass atrium
      [-2.1, -0.6, 0.9].forEach((mx) => {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.7, 3.52), mats.limestoneLight);
        mullion.position.set(mx, 2.9, 1.9);
        g.add(mullion);
      });
      [2.1, 4.1].forEach((my) => {
        const transom = new THREE.Mesh(new THREE.BoxGeometry(5.18, 0.14, 3.54), mats.charcoalTrim);
        transom.position.set(-0.6, my, 1.9);
        g.add(transom);
      });
      const atriumRoof = new THREE.Mesh(new THREE.BoxGeometry(5.35, 0.24, 3.85), mats.charcoalTrim);
      atriumRoof.position.set(-0.6, 5.75, 2.05);
      g.add(atriumRoof);

      const upperCore = new THREE.Mesh(new THREE.BoxGeometry(7.0, 2.6, 5.2), mats.clinicWhite);
      upperCore.position.set(-0.6, 8.2, -2.5);
      g.add(upperCore);

      // Ambulance bay canopy
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.34, 3.5), mats.slateRoof);
      canopy.position.set(5.4, 3.1, 2.7);
      g.add(canopy);
      const canopyPost = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.0, 8), mats.metalSteel);
      canopyPost.position.set(7.2, 1.5, 4.0);
      g.add(canopyPost);

      // Rooftop red-cross emblem + helipad circle
      const helipadY = facilityLevel >= 3 ? 12.7 : 9.6;
      const helipad = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.22, 24), mats.charcoalTrim);
      helipad.position.set(-0.6, helipadY, -2.5);
      g.add(helipad);

      const padRing = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 0.24, 24), mats.slateRoof);
      padRing.position.set(-0.6, helipadY + 0.01, -2.5);
      g.add(padRing);

      if (facilityLevel >= 3) {
        [-0.52, 0.52].forEach((hx) => {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 1.75), mats.crosswalkStripe);
          bar.position.set(-0.6 + hx, helipadY + 0.14, -2.5);
          g.add(bar);
        });
        const hCross = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 0.24), mats.crosswalkStripe);
        hCross.position.set(-0.6, helipadY + 0.14, -2.5);
        g.add(hCross);
      } else {
        const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.28, 0.68), mats.protestCrimson);
        crossH.position.set(-0.6, helipadY + 0.15, -2.5);
        g.add(crossH);
        const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 2.3), mats.protestCrimson);
        crossV.position.set(-0.6, helipadY + 0.15, -2.5);
        g.add(crossV);
      }

      // Facade cross sign on white medallion
      const signMedallion = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 0.14), mats.clinicWhite);
      signMedallion.position.set(-0.6, 4.9, 3.62);
      g.add(signMedallion);
      const fCrossH = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.4, 0.22), mats.protestCrimson);
      fCrossH.position.set(-0.6, 4.9, 3.68);
      g.add(fCrossH);
      const fCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.35, 0.22), mats.protestCrimson);
      fCrossV.position.set(-0.6, 4.9, 3.68);
      g.add(fCrossV);

      const tree = buildStylizedTree(mats, "metro", 0.96, seed + 13);
      tree.position.set(-7.2, 0.12, 6.1);
      g.add(tree);

      if (facilityLevel >= 2) {
        const eastWing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 5.4, 8.2), mats.clinicWhite);
        eastWing.position.set(6.35, 2.8, -1.6);
        g.add(eastWing);
        [2.2, 4.0].forEach((gy) => {
          const glassStripe = new THREE.Mesh(new THREE.BoxGeometry(4.32, 0.72, 6.2), mats.glassWindow);
          glassStripe.position.set(6.42, gy, -1.6);
          g.add(glassStripe);
        });
      }
      if (facilityLevel >= 3) {
        addArchitecturalWindowGrid(g, mats, -4.9, 3.3, 1.24, 3.4, 4.4, 2, 2);
        addArchitecturalWindowGrid(g, mats, 3.8, 3.3, 1.24, 3.4, 4.4, 2, 2);
        addArchitecturalWindowGrid(g, mats, -0.6, 8.2, 0.14, 5.8, 1.8, 4, 1);

        // Rear & west wing window bands so the hospital looks detailed from every camera angle
        [-4.2, -0.6, 3.0].forEach((wx) => {
          [2.4, 4.8].forEach((wy) => {
            addWindowBay(g, mats, "back", wx, wy, 6.22, 2.2, 1.25, { mullions: true });
          });
        });
        [-3.8, -1.2].forEach((wz) => {
          [2.4, 4.8].forEach((wy) => {
            addWindowBay(g, mats, "left", wz, wy, 7.12, 1.8, 1.25, { mullions: true });
          });
        });

        const medicalTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.2, 4.6), mats.glassTower);
        medicalTower.position.set(-0.6, 11.0, -2.5);
        g.add(medicalTower);

        for (let ly = 0; ly < 3; ly++) {
          const louver = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.12, 4.9), mats.limestoneLight);
          louver.position.set(-0.6, 9.8 + ly * 1.15, -2.5);
          g.add(louver);
        }

        const emergencyLight = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.45), mats.warmGlow);
        emergencyLight.position.set(5.4, 3.4, 4.4);
        g.add(emergencyLight);
      }
      break;
    }

    case "school": {
      const lawn = new THREE.Mesh(getSharedBoxGeo(18.4, 0.12, 18.4), mats.foliageOlive);
      lawn.position.y = 0.08;
      lawn.userData.isGroundPad = true;
      g.add(lawn);

      if (facilityLevel === 1) {
        // Level 1: Warm Community Schoolhouse
        const walk = new THREE.Mesh(getSharedBoxGeo(3.6, 0.14, 8.2), mats.plazaStone);
        walk.position.set(-1.2, 0.09, 3.8);
        g.add(walk);

        const mainHall = new THREE.Mesh(getSharedBoxGeo(10.2, 4.2, 5.8), mats.brickWarm);
        mainHall.position.set(-1.2, 2.22, -2.5);
        g.add(mainHall);
        const plinth = new THREE.Mesh(getSharedBoxGeo(10.45, 0.52, 6.05), mats.limestoneLight);
        plinth.position.set(-1.2, 0.36, -2.5);
        g.add(plinth);

        const roofGroup = new THREE.Group();
        addPitchedRoof(roofGroup, 10.6, 6.2, 1.65, 4.35, mats.slateRoof, mats.limestoneLight);
        roofGroup.position.set(-1.2, 0, -2.5);
        g.add(roofGroup);

        // Front portico + double entrance doors & steps
        const portico = new THREE.Mesh(getSharedBoxGeo(3.4, 3.2, 1.4), mats.limestoneLight);
        portico.position.set(-1.2, 1.72, 0.9);
        g.add(portico);
        const entryDoor = new THREE.Mesh(getSharedBoxGeo(1.45, 2.05, 0.12), mats.woodTimber);
        entryDoor.position.set(-1.2, 1.24, 1.58);
        g.add(entryDoor);
        const doorGlass = new THREE.Mesh(getSharedBoxGeo(0.95, 0.72, 0.14), mats.glassWindow);
        doorGlass.position.set(-1.2, 1.68, 1.6);
        doorGlass.userData.noShadow = true;
        g.add(doorGlass);
        const doorTransom = new THREE.Mesh(getSharedBoxGeo(1.45, 0.42, 0.14), mats.warmGlow);
        doorTransom.position.set(-1.2, 2.54, 1.6);
        doorTransom.userData.noShadow = true;
        g.add(doorTransom);
        [-2.35, -0.05].forEach((cx) => {
          const col = new THREE.Mesh(getSharedCylinderGeo(0.14, 0.16, 3.05, 8), mats.stuccoCream);
          col.position.set(cx, 1.64, 1.52);
          g.add(col);
        });
        const cupola = new THREE.Mesh(getSharedBoxGeo(1.4, 1.7, 1.4), mats.limestoneLight);
        cupola.position.set(-1.2, 6.55, -2.5);
        g.add(cupola);
        const clockFace = new THREE.Mesh(getSharedCylinderGeo(0.36, 0.36, 0.12, 12), mats.warmGlow);
        clockFace.rotation.x = Math.PI / 2;
        clockFace.position.set(-1.2, 6.75, -1.78);
        clockFace.userData.noShadow = true;
        g.add(clockFace);
        const bellCap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.15, 4), mats.monumentBrass);
        bellCap.rotation.y = Math.PI / 4;
        bellCap.position.set(-1.2, 7.95, -2.5);
        g.add(bellCap);

        addArchitecturalWindowGrid(g, mats, -4.3, 2.35, 0.44, 2.7, 1.8, 2, 1);
        addArchitecturalWindowGrid(g, mats, 1.9, 2.35, 0.44, 2.7, 1.8, 2, 1);
        addWindowBay(g, mats, "left", -2.5, 2.35, 6.32, 2.2, 1.3);
        addWindowBay(g, mats, "right", -2.5, 2.35, 3.92, 2.2, 1.3);

        // Play area, flagpole, bench & tree
        const playPad = new THREE.Mesh(getSharedBoxGeo(4.8, 0.14, 5.4), mats.brickTerracotta);
        playPad.position.set(5.8, 0.09, 3.4);
        g.add(playPad);
        const flagpole = new THREE.Mesh(getSharedCylinderGeo(0.065, 0.09, 4.4, 8), mats.metalSteel);
        flagpole.position.set(-5.4, 2.3, 4.6);
        g.add(flagpole);
        const flag = new THREE.Mesh(getSharedBoxGeo(1.15, 0.7, 0.08), mats.busLaneTeal);
        flag.position.set(-4.82, 4.05, 4.6);
        g.add(flag);
        const bench = buildParkBench(mats);
        bench.position.set(-4.8, 0.14, 2.2);
        g.add(bench);
        const tree = buildStylizedTree(mats, "starter", 1.0, seed + 31);
        tree.position.set(6.4, 0.14, -4.2);
        g.add(tree);
      } else if (facilityLevel === 2) {
        // Level 2: Developed Two-Wing L-Shaped School with Courtyard
        const courtyard = new THREE.Mesh(getSharedBoxGeo(9.6, 0.14, 7.4), mats.plazaStone);
        courtyard.position.set(-2.2, 0.09, 3.5);
        g.add(courtyard);

        // Main 2-story brick academic hall
        const mainHall = new THREE.Mesh(getSharedBoxGeo(11.4, 5.4, 5.4), mats.brickWarm);
        mainHall.position.set(-2.2, 2.82, -4.2);
        g.add(mainHall);
        const band = new THREE.Mesh(getSharedBoxGeo(11.65, 0.28, 5.65), mats.limestoneLight);
        band.position.set(-2.2, 2.9, -4.2);
        g.add(band);
        const mainRoof = new THREE.Group();
        addPitchedRoof(mainRoof, 11.8, 5.8, 1.5, 5.52, mats.slateRoof, mats.limestoneLight);
        mainRoof.position.set(-2.2, 0, -4.2);
        g.add(mainRoof);

        addArchitecturalWindowGrid(g, mats, -5.2, 2.95, -1.46, 4.2, 3.2, 2, 2);
        addArchitecturalWindowGrid(g, mats, 0.8, 2.95, -1.46, 4.2, 3.2, 2, 2);

        // Connected East Science & Library Wing
        const link = new THREE.Mesh(getSharedBoxGeo(2.4, 3.4, 2.6), mats.storefrontGlass);
        link.position.set(3.4, 1.85, -3.5);
        link.userData.noShadow = true;
        g.add(link);
        const eastWing = new THREE.Mesh(getSharedBoxGeo(4.4, 4.4, 7.8), mats.architecturalConcrete);
        eastWing.position.set(5.9, 2.32, -2.1);
        g.add(eastWing);
        const eastParapet = new THREE.Mesh(getSharedBoxGeo(4.65, 0.24, 8.05), mats.charcoalTrim);
        eastParapet.position.set(5.9, 4.62, -2.1);
        g.add(eastParapet);
        const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.glassTower);
        skyDome.position.set(5.9, 4.74, -2.1);
        g.add(skyDome);
        [-4.2, -2.0, 0.2].forEach((wz) => {
          addWindowBay(g, mats, "left", wz, 2.5, -3.72, 1.7, 1.45, { frameMat: mats.charcoalTrim });
        });

        // Clock tower & entrance portico with double doors
        const portico = new THREE.Mesh(getSharedBoxGeo(3.4, 3.4, 1.5), mats.limestoneLight);
        portico.position.set(-2.2, 1.82, -0.95);
        g.add(portico);
        const l2Door = new THREE.Mesh(getSharedBoxGeo(1.5, 2.1, 0.12), mats.woodTimber);
        l2Door.position.set(-2.2, 1.26, -0.2);
        g.add(l2Door);
        const l2Transom = new THREE.Mesh(getSharedBoxGeo(1.5, 0.45, 0.14), mats.warmGlow);
        l2Transom.position.set(-2.2, 2.6, -0.2);
        l2Transom.userData.noShadow = true;
        g.add(l2Transom);
        const cupola = new THREE.Mesh(getSharedBoxGeo(1.5, 2.1, 1.5), mats.limestoneLight);
        cupola.position.set(-2.2, 7.85, -4.2);
        g.add(cupola);
        const clockFace = new THREE.Mesh(getSharedCylinderGeo(0.4, 0.4, 0.14, 12), mats.warmGlow);
        clockFace.rotation.x = Math.PI / 2;
        clockFace.position.set(-2.2, 8.1, -3.42);
        clockFace.userData.noShadow = true;
        g.add(clockFace);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.25, 4), mats.monumentBrass);
        spire.rotation.y = Math.PI / 4;
        spire.position.set(-2.2, 9.52, -4.2);
        g.add(spire);

        // Flagpole, trees & athletic court
        const flagpole = new THREE.Mesh(getSharedCylinderGeo(0.07, 0.09, 4.8, 8), mats.metalSteel);
        flagpole.position.set(-5.8, 2.5, 4.6);
        g.add(flagpole);
        const flag = new THREE.Mesh(getSharedBoxGeo(1.25, 0.75, 0.08), mats.busLaneTeal);
        flag.position.set(-5.18, 4.45, 4.6);
        g.add(flag);

        const court = new THREE.Mesh(getSharedBoxGeo(5.0, 0.15, 5.2), mats.brickTerracotta);
        court.position.set(5.9, 0.09, 4.6);
        g.add(court);
        const centerLine = new THREE.Mesh(getSharedBoxGeo(4.4, 0.02, 0.12), mats.crosswalkStripe);
        centerLine.position.set(5.9, 0.17, 4.6);
        centerLine.userData.noShadow = true;
        g.add(centerLine);

        const tree = buildStylizedTree(mats, "starter", 1.0, seed + 31);
        tree.position.set(-7.1, 0.14, 2.2);
        g.add(tree);
      } else {
        // Level 3: Modern Multi-Wing Architectural Campus (Reference 1 inspired)
        // 1. Landscaped Central Academic Courtyard & Walkways (between West x=-4.9 and East x=+2.1 wings)
        const courtyard = new THREE.Mesh(getSharedBoxGeo(7.6, 0.14, 9.8), mats.plazaStone);
        courtyard.position.set(-1.4, 0.1, 1.4);
        g.add(courtyard);
        const courtEntryBand = new THREE.Mesh(getSharedBoxGeo(2.8, 0.15, 3.2), mats.limestoneLight);
        courtEntryBand.position.set(-1.4, 0.11, 5.6);
        g.add(courtEntryBand);

        // Central courtyard garden planter island, seating & ornamental tree
        const islandCurb = new THREE.Mesh(getSharedBoxGeo(3.2, 0.34, 3.2), mats.limestoneLight);
        islandCurb.position.set(-1.4, 0.25, 2.4);
        g.add(islandCurb);
        const islandTurf = new THREE.Mesh(getSharedBoxGeo(2.7, 0.38, 2.7), mats.foliageLush);
        islandTurf.position.set(-1.4, 0.27, 2.4);
        g.add(islandTurf);
        const courtTree = buildStylizedTree(mats, "gold", 0.88, seed + 47);
        courtTree.position.set(-1.4, 0.44, 2.4);
        g.add(courtTree);

        [-3.4, 0.6].forEach((bx) => {
          const bench = buildParkBench(mats);
          bench.position.set(bx, 0.17, 4.65);
          g.add(bench);
        });

        // Tall brushed-steel flagpole & school banner in open courtyard air
        const flagpole = new THREE.Mesh(getSharedCylinderGeo(0.07, 0.095, 5.6, 8), mats.metalSteel);
        flagpole.position.set(-3.95, 2.9, 2.4);
        g.add(flagpole);
        const flag = new THREE.Mesh(getSharedBoxGeo(1.35, 0.8, 0.08), mats.busLaneTeal);
        flag.position.set(-3.27, 5.2, 2.4);
        g.add(flag);

        // 2. North Main Two-Story Academic Spine (x=-1.5, w=14.0, d=4.8, h=6.2)
        const northX = -1.5;
        const northZ = -5.6;
        const northBase = new THREE.Mesh(getSharedBoxGeo(14.3, 0.56, 5.05), mats.architecturalConcrete);
        northBase.position.set(northX, 0.4, northZ);
        g.add(northBase);
        const northBody = new THREE.Mesh(getSharedBoxGeo(13.88, 5.8, 4.8), mats.brickWarm);
        northBody.position.set(northX, 3.45, northZ);
        g.add(northBody);
        const northFloorBand = new THREE.Mesh(getSharedBoxGeo(14.3, 0.26, 5.05), mats.limestoneLight);
        northFloorBand.position.set(northX, 3.48, northZ);
        g.add(northFloorBand);
        const northCornice = new THREE.Mesh(getSharedBoxGeo(14.4, 0.34, 5.15), mats.charcoalTrim);
        northCornice.position.set(northX, 6.45, northZ);
        g.add(northCornice);
        const northRoof = new THREE.Mesh(getSharedBoxGeo(13.8, 0.36, 4.6), mats.slateRoof);
        northRoof.position.set(northX, 6.72, northZ);
        g.add(northRoof);

        // Continuous rooftop clerestory monitor + screened HVAC equipment
        const clerestory = new THREE.Mesh(getSharedBoxGeo(9.4, 0.72, 1.8), mats.glassTower);
        clerestory.position.set(northX, 7.22, northZ);
        g.add(clerestory);
        const clerestoryCap = new THREE.Mesh(getSharedBoxGeo(9.7, 0.18, 2.05), mats.charcoalTrim);
        clerestoryCap.position.set(northX, 7.64, northZ);
        g.add(clerestoryCap);

        // Vertical architectural concrete piers + brise-soleil window fins along North Spine
        for (let i = -3; i <= 3; i++) {
          if (i === 0) continue;
          const pier = new THREE.Mesh(getSharedBoxGeo(0.45, 5.95, 5.12), mats.architecturalConcrete);
          pier.position.set(northX + i * 2.1, 3.45, northZ);
          g.add(pier);
        }
        // Front & Rear large modern classroom window bands
        addArchitecturalWindowGrid(g, mats, -5.7, 3.45, -3.16, 3.5, 4.3, 2, 2);
        addArchitecturalWindowGrid(g, mats, 2.7, 3.45, -3.16, 3.5, 4.3, 2, 2);
        addArchitecturalWindowGrid(g, mats, northX, 3.45, -8.04, 11.4, 4.3, 5, 2);

        // 3. Central Double-Height Glass Entrance Atrium & Architectural Clock Tower
        const atriumX = -1.4;
        const atriumZ = -2.6;
        const atriumLobbyCore = new THREE.Mesh(getSharedBoxGeo(3.6, 5.6, 2.0), mats.charcoalTrim);
        atriumLobbyCore.position.set(atriumX, 3.05, atriumZ - 0.55);
        g.add(atriumLobbyCore);
        const lobbyStairGlow = new THREE.Mesh(getSharedBoxGeo(2.4, 3.8, 0.2), mats.warmGlow);
        lobbyStairGlow.position.set(atriumX, 2.7, atriumZ + 0.48);
        lobbyStairGlow.userData.noShadow = true;
        g.add(lobbyStairGlow);

        const atriumGlass = new THREE.Mesh(getSharedBoxGeo(4.1, 5.8, 2.4), mats.storefrontGlass);
        atriumGlass.position.set(atriumX, 3.25, atriumZ + 0.1);
        atriumGlass.userData.noShadow = true;
        g.add(atriumGlass);
        [-2.0, -0.7, 0.65, 2.0].forEach((mx) => {
          const mullion = new THREE.Mesh(getSharedBoxGeo(0.14, 5.95, 2.52), mats.charcoalTrim);
          mullion.position.set(atriumX + mx, 3.25, atriumZ + 0.1);
          g.add(mullion);
        });
        [2.2, 4.2].forEach((ty) => {
          const transom = new THREE.Mesh(getSharedBoxGeo(4.25, 0.14, 2.54), mats.charcoalTrim);
          transom.position.set(atriumX, ty, atriumZ + 0.1);
          g.add(transom);
        });

        // Bold cantilevered entrance canopy + steps
        const arrivalSteps = new THREE.Mesh(getSharedBoxGeo(4.8, 0.24, 1.3), mats.limestoneLight);
        arrivalSteps.position.set(atriumX, 0.24, atriumZ + 1.65);
        g.add(arrivalSteps);
        const entryCanopy = new THREE.Mesh(getSharedBoxGeo(4.9, 0.24, 2.0), mats.charcoalTrim);
        entryCanopy.position.set(atriumX, 3.55, atriumZ + 1.8);
        g.add(entryCanopy);
        const canopyLight = new THREE.Mesh(getSharedBoxGeo(3.6, 0.08, 0.45), mats.warmGlow);
        canopyLight.position.set(atriumX, 3.39, atriumZ + 2.0);
        canopyLight.userData.noShadow = true;
        g.add(canopyLight);
        [-2.05, 2.05].forEach((cx) => {
          const col = new THREE.Mesh(getSharedCylinderGeo(0.11, 0.13, 3.25, 8), mats.metalSteel);
          col.position.set(atriumX + cx, 1.82, atriumZ + 2.55);
          g.add(col);
        });

        // Distinctive 4-sided Architectural Clock Tower crowning the entrance
        const towerBase = new THREE.Mesh(getSharedBoxGeo(2.45, 3.4, 2.45), mats.limestoneLight);
        towerBase.position.set(atriumX, 7.85, atriumZ - 0.1);
        g.add(towerBase);
        [
          [-1.18, -1.18],
          [1.18, -1.18],
          [-1.18, 1.18],
          [1.18, 1.18],
        ].forEach(([fx, fz]) => {
          const fin = new THREE.Mesh(getSharedBoxGeo(0.24, 3.55, 0.24), mats.charcoalTrim);
          fin.position.set(atriumX + fx, 7.85, atriumZ - 0.1 + fz);
          g.add(fin);
        });
        // 4 illuminated clock faces with crisp clock hands
        [
          [0, 1.25, 0],
          [0, -1.25, Math.PI],
          [1.25, 0, Math.PI / 2],
          [-1.25, 0, -Math.PI / 2],
        ].forEach(([dx, dz, ry]) => {
          const bezel = new THREE.Mesh(getSharedCylinderGeo(0.56, 0.56, 0.1, 14), mats.charcoalTrim);
          bezel.rotation.x = Math.PI / 2;
          if (ry !== 0) bezel.rotation.z = ry;
          bezel.position.set(atriumX + dx, 8.35, atriumZ - 0.1 + dz);
          g.add(bezel);
          const dial = new THREE.Mesh(getSharedCylinderGeo(0.46, 0.46, 0.13, 14), mats.warmGlow);
          dial.rotation.x = Math.PI / 2;
          if (ry !== 0) dial.rotation.z = ry;
          dial.position.set(atriumX + dx * 1.02, 8.35, atriumZ - 0.1 + dz * 1.02);
          dial.userData.noShadow = true;
          g.add(dial);

          const handGroup = new THREE.Group();
          handGroup.position.set(atriumX + dx * 1.08, 8.35, atriumZ - 0.1 + dz * 1.08);
          handGroup.rotation.y = ry;
          const minuteHand = new THREE.Mesh(getSharedBoxGeo(0.06, 0.34, 0.04), mats.charcoalTrim);
          minuteHand.position.set(0, 0.14, 0);
          minuteHand.userData.noShadow = true;
          handGroup.add(minuteHand);
          const hourHand = new THREE.Mesh(getSharedBoxGeo(0.24, 0.06, 0.04), mats.charcoalTrim);
          hourHand.position.set(0.1, 0, 0);
          hourHand.userData.noShadow = true;
          handGroup.add(hourHand);
          g.add(handGroup);
        });
        const towerLantern = new THREE.Mesh(getSharedBoxGeo(1.75, 0.72, 1.75), mats.glassTower);
        towerLantern.position.set(atriumX, 9.88, atriumZ - 0.1);
        g.add(towerLantern);
        const towerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.4, 4), mats.monumentBrass);
        towerSpire.rotation.y = Math.PI / 4;
        towerSpire.position.set(atriumX, 10.92, atriumZ - 0.1);
        g.add(towerSpire);

        // 4. West Two-Story Classroom Wing with Second-Floor Balcony Loggia
        const westX = -6.7;
        const westZ = 0.0;
        const westWing = new THREE.Mesh(getSharedBoxGeo(3.6, 5.1, 9.0), mats.architecturalConcrete);
        westWing.position.set(westX, 2.68, westZ);
        g.add(westWing);
        const westBand = new THREE.Mesh(getSharedBoxGeo(3.8, 0.24, 9.2), mats.brickWarm);
        westBand.position.set(westX, 2.85, westZ);
        g.add(westBand);
        const westParapet = new THREE.Mesh(getSharedBoxGeo(3.85, 0.28, 9.25), mats.slateRoof);
        westParapet.position.set(westX, 5.32, westZ);
        g.add(westParapet);

        [-2.2, 0.4, 3.0].forEach((wz) => {
          addWindowBay(g, mats, "left", wz, 1.75, 8.52, 1.75, 1.25, { frameMat: mats.charcoalTrim });
          addWindowBay(g, mats, "left", wz, 4.0, 8.52, 1.75, 1.25, { frameMat: mats.charcoalTrim });
          addWindowBay(g, mats, "right", wz, 1.75, -4.88, 1.75, 1.25, { frameMat: mats.charcoalTrim });
        });
        addWindowBay(g, mats, "front", westX, 3.9, 4.52, 2.2, 1.35, { frameMat: mats.charcoalTrim });
        addCantileverBalcony(g, mats, -4.88, 2.85, 0.4, Math.PI / 2, 5.2, 0.85, true);

        // 5. East Two-Story Science & Arts Wing with Studio Glazing & Skylight
        const eastX = 3.8;
        const eastZ = -0.6;
        const eastWing = new THREE.Mesh(getSharedBoxGeo(3.4, 4.85, 8.2), mats.limestoneLight);
        eastWing.position.set(eastX, 2.55, eastZ);
        g.add(eastWing);
        const eastAccent = new THREE.Mesh(getSharedBoxGeo(3.58, 0.45, 8.38), mats.busLaneTeal);
        eastAccent.position.set(eastX, 4.78, eastZ);
        g.add(eastAccent);
        const eastRoof = new THREE.Mesh(getSharedBoxGeo(3.65, 0.24, 8.45), mats.slateRoof);
        eastRoof.position.set(eastX, 5.08, eastZ);
        g.add(eastRoof);
        const eastSkylight = new THREE.Mesh(getSharedBoxGeo(1.8, 0.55, 3.6), mats.glassTower);
        eastSkylight.position.set(eastX, 5.45, eastZ - 0.8);
        g.add(eastSkylight);
        [-2.4, -0.2, 2.0].forEach((wz) => {
          addWindowBay(g, mats, "left", wz, 2.7, -2.08, 1.65, 2.6, { frameMat: mats.charcoalTrim });
        });
        addWindowBay(g, mats, "front", eastX, 2.7, 3.52, 2.1, 2.6, { frameMat: mats.charcoalTrim });

        // Covered Courtyard Colonnade Walkways framing front edge of courtyard
        const colonnadeBeam = new THREE.Mesh(getSharedBoxGeo(7.6, 0.24, 1.4), mats.slateRoof);
        colonnadeBeam.position.set(-1.4, 2.82, 5.3);
        g.add(colonnadeBeam);
        const colonnadeSoffit = new THREE.Mesh(getSharedBoxGeo(7.3, 0.08, 1.15), mats.woodTimber);
        colonnadeSoffit.position.set(-1.4, 2.68, 5.3);
        g.add(colonnadeSoffit);
        [-4.5, -2.6, -0.2, 1.7].forEach((cx) => {
          const post = new THREE.Mesh(getSharedCylinderGeo(0.11, 0.13, 2.65, 8), mats.limestoneLight);
          post.position.set(cx, 1.42, 5.3);
          g.add(post);
        });

        // 6. East Athletic Multi-Sport Court + Hoops + Bleachers + Campus Trees
        const court = new THREE.Mesh(getSharedBoxGeo(3.1, 0.15, 6.6), mats.brickTerracotta);
        court.position.set(7.25, 0.1, 2.2);
        g.add(court);
        const centerLine = new THREE.Mesh(getSharedBoxGeo(2.8, 0.02, 0.1), mats.crosswalkStripe);
        centerLine.position.set(7.25, 0.19, 2.2);
        centerLine.userData.noShadow = true;
        g.add(centerLine);
        [-0.85, 5.25].forEach((hz) => {
          const hoopPost = new THREE.Mesh(getSharedCylinderGeo(0.055, 0.065, 2.35, 6), mats.metalSteel);
          hoopPost.position.set(7.25, 1.28, hz);
          g.add(hoopPost);
          const dir = hz < 2.2 ? 1 : -1;
          const backboard = new THREE.Mesh(getSharedBoxGeo(1.05, 0.72, 0.08), mats.crosswalkStripe);
          backboard.position.set(7.25, 2.4, hz + dir * 0.12);
          g.add(backboard);
          const hoopRim = new THREE.Mesh(getSharedBoxGeo(0.42, 0.055, 0.34), mats.brickTerracotta);
          hoopRim.position.set(7.25, 2.22, hz + dir * 0.3);
          hoopRim.userData.noShadow = true;
          g.add(hoopRim);
        });
        [0.42, 0.76, 1.1].forEach((bh, idx) => {
          const tierStep = new THREE.Mesh(getSharedBoxGeo(0.45, 0.3, 3.2), mats.woodTimber);
          tierStep.position.set(8.55 - idx * 0.25, bh, -3.5);
          g.add(tierStep);
        });
        const bleacher = new THREE.Mesh(getSharedBoxGeo(0.95, 0.34, 3.2), mats.woodTimber);
        bleacher.position.set(7.45, 0.32, -3.5);
        g.add(bleacher);

        const treeNE = buildStylizedTree(mats, "starter", 0.98, seed + 31);
        treeNE.position.set(7.2, 0.14, -6.5);
        g.add(treeNE);
        const treeSW = buildStylizedTree(mats, "metro", 0.92, seed + 53);
        treeSW.position.set(-7.6, 0.14, 5.6);
        g.add(treeSW);
      }
      break;
    }

    case "water_plant": {
      const concretePad = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.12, 18.2), mats.sidewalkConcrete);
      concretePad.position.y = 0.08;
      g.add(concretePad);

      const pumpHouse = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.4, 5.4), mats.limestoneLight);
      pumpHouse.position.set(-4.8, 1.8, -3.5);
      g.add(pumpHouse);
      const pumpRoof = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.26, 5.8), mats.slateRoof);
      pumpRoof.position.set(-4.8, 3.62, -3.5);
      g.add(pumpRoof);

      const tank1 = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 2.2, 24), mats.sidewalkConcrete);
      tank1.position.set(3.7, 1.2, -3.8);
      g.add(tank1);
      const water1 = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 2.3, 24), mats.poolWater);
      water1.position.set(3.7, 1.22, -3.8);
      g.add(water1);

      const tank2 = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 2.0, 24), mats.sidewalkConcrete);
      tank2.position.set(3.7, 1.1, 4.1);
      g.add(tank2);
      const water2 = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 2.1, 24), mats.poolWater);
      water2.position.set(3.7, 1.12, 4.1);
      g.add(water2);

      // Elevated municipal water tower
      const towerLegs = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 5.2, 6), mats.metalSteel);
      towerLegs.position.set(-4.5, 2.7, 4.1);
      g.add(towerLegs);
      const towerBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.6, 2.4, 16), mats.waterFountain);
      towerBowl.position.set(-4.5, 6.2, 4.1);
      g.add(towerBowl);

      if (facilityLevel >= 2) {
        const tank3 = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 2.3, 24), mats.sidewalkConcrete);
        tank3.position.set(-5.0, 1.25, -7.0);
        g.add(tank3);
        const water3 = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 2.4, 24), mats.poolWater);
        water3.position.set(-5.0, 1.27, -7.0);
        g.add(water3);
      }
      if (facilityLevel >= 3) {
        addArchitecturalWindowGrid(g, mats, -4.8, 1.9, -0.76, 5.4, 2.2, 3, 2);
        const upperTowerLegs = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 3.2, 6), mats.metalSteel);
        upperTowerLegs.position.set(-4.5, 8.6, 4.1);
        g.add(upperTowerLegs);
        const crownCap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.6, 16), mats.busLaneTeal);
        crownCap.position.set(-4.5, 10.9, 4.1);
        g.add(crownCap);

        // Clarifier scraper truss bridges + stainless access rails
        [[3.7, -3.8, 3.18, 2.42], [3.7, 4.1, 2.78, 2.22]].forEach(([tx, tz, radius, topY]) => {
          const scraperBridge = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.9, 0.24, 0.42), mats.metalSteel);
          scraperBridge.position.set(tx, topY + 0.14, tz);
          g.add(scraperBridge);
          const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.55, 10), mats.busLaneTeal);
          centerHub.position.set(tx, topY + 0.22, tz);
          g.add(centerHub);

          const railRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.055, 6, 32), mats.metalSteel);
          railRing.rotation.x = Math.PI / 2;
          railRing.position.set(tx, topY + 0.55, tz);
          g.add(railRing);
          for (let postIdx = 0; postIdx < 8; postIdx++) {
            const angle = (postIdx / 8) * Math.PI * 2;
            const railPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.55, 6), mats.metalSteel);
            railPost.position.set(tx + Math.cos(angle) * radius, topY + 0.28, tz + Math.sin(angle) * radius);
            g.add(railPost);
          }
        });

        const transferPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7.6, 10), mats.busLaneTeal);
        transferPipe.rotation.x = Math.PI / 2;
        transferPipe.position.set(7.1, 2.55, 0.15);
        g.add(transferPipe);
        const valveHousing = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.64, 0.72), mats.monumentBrass);
        valveHousing.position.set(7.1, 2.55, 0.15);
        g.add(valveHousing);
      }
      break;
    }

    case "solar_array": {
      const gravelPad = new THREE.Mesh(getSharedBoxGeo(18.4, 0.12, 18.4), mats.outskirtsSoil);
      gravelPad.position.y = 0.08;
      gravelPad.userData.isGroundPad = true;
      g.add(gravelPad);

      // Clean concrete utility spine & perimeter apron
      const serviceApron = new THREE.Mesh(getSharedBoxGeo(5.2, 0.14, 16.4), mats.sidewalkConcrete);
      serviceApron.position.set(-5.6, 0.1, -0.4);
      g.add(serviceApron);

      // Compact inverter / combiner cabinet (L1 sits at -5.2; L2/L3 yield north pad to substation transformer)
      const invZ = facilityLevel >= 2 ? -2.95 : -5.2;
      const inverterCab = new THREE.Mesh(getSharedBoxGeo(3.1, 1.75, 1.85), mats.architecturalConcrete);
      inverterCab.position.set(-5.6, 1.04, invZ);
      g.add(inverterCab);
      const inverterDoor = new THREE.Mesh(getSharedBoxGeo(1.6, 1.28, 0.12), mats.metalSteel);
      inverterDoor.position.set(-5.6, 0.98, invZ + 0.94);
      g.add(inverterDoor);
      const statusBar = new THREE.Mesh(getSharedBoxGeo(0.52, 0.12, 0.12), mats.warmGlow);
      statusBar.position.set(-4.5, 1.54, invZ + 0.94);
      statusBar.userData.noShadow = true;
      g.add(statusBar);

      // Ground-mounted solar racks (L1: 4 racks; L2: 6 racks; L3: 4 ground racks + elevated solar carport)
      const rackCols = [0.0, 5.4];
      const rackRows = facilityLevel === 1 ? [-3.2, 2.2] : facilityLevel === 2 ? [-5.0, -0.1, 4.8] : [-5.0, -0.2];
      rackRows.forEach((rz) => {
        rackCols.forEach((rx) => {
          addDetailedSolarRack(g, mats, rx, 0.14, rz, 4.6, 3.05, 0.36, {
            elevation: 1.32,
            withFootings: true,
            splitColumns: 2,
          });
        });
      });

      // Security perimeter bollards on service side
      [-6.8, -3.0, 1.2, 5.2].forEach((bz) => {
        const post = new THREE.Mesh(getSharedCylinderGeo(0.065, 0.08, 0.9, 6), mats.ironDark);
        post.position.set(-8.5, 0.58, bz);
        post.userData.noShadow = true;
        g.add(post);
      });

      if (facilityLevel >= 2) {
        // Grid-scale BESS battery container(s) with cooling louvers & charge telemetry bars
        const batteryRows = facilityLevel >= 3 ? [-0.35, 2.1] : [0.2, 4.2];
        batteryRows.forEach((bz) => {
          const bess = new THREE.Mesh(getSharedBoxGeo(4.2, 2.05, 1.95), mats.busLaneTeal);
          bess.position.set(-5.6, 1.18, bz);
          g.add(bess);
          const bessFrame = new THREE.Mesh(getSharedBoxGeo(4.35, 0.18, 2.08), mats.charcoalTrim);
          bessFrame.position.set(-5.6, 2.22, bz);
          g.add(bessFrame);
          const ventGrille = new THREE.Mesh(getSharedBoxGeo(1.3, 1.1, 0.1), mats.metalSteel);
          ventGrille.position.set(-6.3, 1.18, bz + 0.98);
          g.add(ventGrille);
          const chargeLed = new THREE.Mesh(getSharedBoxGeo(0.85, 0.12, 0.1), mats.warmGlow);
          chargeLed.position.set(-4.4, 1.75, bz + 0.98);
          chargeLed.userData.noShadow = true;
          g.add(chargeLed);
        });

        // Ribbed step-up substation transformer tank, radiator fins, oil drum & porcelain bushings
        const txZ = -5.85;
        const txBase = new THREE.Mesh(getSharedBoxGeo(3.6, 0.25, 2.8), mats.curbStone);
        txBase.position.set(-5.6, 0.26, txZ);
        g.add(txBase);
        const txTank = new THREE.Mesh(getSharedBoxGeo(2.3, 1.65, 1.65), mats.metalSteel);
        txTank.position.set(-5.6, 1.18, txZ);
        g.add(txTank);
        [-6.9, -4.3].forEach((fx) => {
          const radFin = new THREE.Mesh(getSharedBoxGeo(0.24, 1.35, 1.45), mats.ironDark);
          radFin.position.set(fx, 1.12, txZ);
          g.add(radFin);
        });
        const conservator = new THREE.Mesh(getSharedCylinderGeo(0.32, 0.32, 1.65, 10), mats.metalSteel);
        conservator.rotation.z = Math.PI / 2;
        conservator.position.set(-5.6, 2.38, txZ - 0.35);
        g.add(conservator);
        [-6.2, -5.6, -5.0].forEach((bx) => {
          const bushing = new THREE.Mesh(getSharedCylinderGeo(0.1, 0.14, 0.85, 8), mats.limestoneLight);
          bushing.position.set(bx, 2.42, txZ + 0.32);
          g.add(bushing);
        });
      }

      if (facilityLevel >= 3) {
        // Modern Solar Control & Telemetry Pavilion with glass facade, mullions & rooftop PV canopy
        const pavilionFloor = new THREE.Mesh(getSharedBoxGeo(4.6, 0.22, 3.6), mats.limestoneLight);
        pavilionFloor.position.set(-5.6, 0.24, 5.2);
        g.add(pavilionFloor);
        const pavilionCore = new THREE.Mesh(getSharedBoxGeo(3.8, 2.45, 2.2), mats.charcoalTrim);
        pavilionCore.position.set(-5.6, 1.55, 4.65);
        g.add(pavilionCore);
        const monitorWall = new THREE.Mesh(getSharedBoxGeo(2.6, 1.15, 0.15), mats.warmGlow);
        monitorWall.position.set(-5.6, 1.65, 5.76);
        monitorWall.userData.noShadow = true;
        g.add(monitorWall);
        const pavilionGlass = new THREE.Mesh(getSharedBoxGeo(4.1, 2.35, 1.2), mats.storefrontGlass);
        pavilionGlass.position.set(-5.6, 1.55, 6.2);
        pavilionGlass.userData.noShadow = true;
        g.add(pavilionGlass);
        [-7.62, -5.6, -3.58].forEach((mx) => {
          const pMullion = new THREE.Mesh(getSharedBoxGeo(0.11, 2.4, 0.14), mats.charcoalTrim);
          pMullion.position.set(mx, 1.55, 6.78);
          pMullion.userData.noShadow = true;
          g.add(pMullion);
        });
        const pavilionRoof = new THREE.Mesh(getSharedBoxGeo(4.7, 0.2, 3.8), mats.charcoalTrim);
        pavilionRoof.position.set(-5.6, 2.86, 5.3);
        g.add(pavilionRoof);
        addDetailedSolarRack(g, mats, -5.6, 2.96, 5.3, 4.1, 2.75, 0.24, {
          elevation: 0.56,
          withFootings: false,
          splitColumns: 2,
        });

        // Overhead galvanized cable bridge linking solar racks -> BESS -> substation
        const cableTray = new THREE.Mesh(getSharedBoxGeo(0.45, 0.14, 9.6), mats.ironDark);
        cableTray.position.set(-3.2, 2.65, -0.4);
        g.add(cableTray);
        [-4.8, -0.4, 4.0].forEach((cz) => {
          const trayPost = new THREE.Mesh(getSharedCylinderGeo(0.08, 0.1, 2.55, 8), mats.metalSteel);
          trayPost.position.set(-3.2, 1.4, cz);
          g.add(trayPost);
        });

        // Raised Architectural Solar Carport Canopy (south-east zone)
        const carportPad = new THREE.Mesh(getSharedBoxGeo(9.6, 0.1, 4.0), mats.asphaltRoad);
        carportPad.position.set(2.7, 0.14, 4.8);
        carportPad.userData.isGroundPad = true;
        g.add(carportPad);
        const carportBeam = new THREE.Mesh(getSharedBoxGeo(9.2, 0.24, 0.28), mats.ironDark);
        carportBeam.position.set(2.7, 3.25, 4.8);
        g.add(carportBeam);
        [-1.3, 2.7, 6.7].forEach((px) => {
          const post = new THREE.Mesh(getSharedCylinderGeo(0.12, 0.16, 3.15, 8), mats.metalSteel);
          post.position.set(px, 1.72, 4.8);
          g.add(post);
        });
        [-0.4, 2.7, 5.8].forEach((px) => {
          addDetailedSolarRack(g, mats, px, 3.32, 4.8, 2.85, 3.35, 0.24, {
            elevation: 0.45,
            withFootings: false,
            splitColumns: 1,
          });
        });
      }
      break;
    }

    case "park": {
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.14, 18.4), mats.foliageLush);
      lawn.position.y = 0.08;
      lawn.userData.isGroundPad = true;
      g.add(lawn);

      const pathA = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.17, 2.1), mats.plazaStone);
      pathA.position.y = 0.09;
      g.add(pathA);
      const pathB = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.17, 18.2), mats.plazaStone);
      pathB.position.y = 0.093;
      g.add(pathB);

      const gazeboBase = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.95, 0.35, 8), mats.plazaStone);
      gazeboBase.position.y = 0.25;
      g.add(gazeboBase);

      if (facilityLevel >= 3) {
        // Grand L3 Botanical Glass Conservatory Dome with brass lantern spire & arched footbridge
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, 2.2, 12), mats.limestoneLight);
        drum.position.y = 1.4;
        g.add(drum);
        const glassDrum = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 1.5, 12), mats.glassTower);
        glassDrum.position.y = 1.6;
        g.add(glassDrum);
        const conservatory = new THREE.Mesh(
          new THREE.SphereGeometry(2.65, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
          mats.glassTower
        );
        conservatory.position.set(0, 2.5, 0);
        g.add(conservatory);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.35, 8), mats.monumentBrass);
        spire.position.set(0, 5.7, 0);
        g.add(spire);

        // Arched wooden footbridge spanning the garden pond
        const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 1.25), mats.woodTimber);
        bridgeDeck.position.set(-4.3, 0.5, 0.2);
        g.add(bridgeDeck);
        [-0.52, 0.52].forEach((rz) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.08), mats.woodTimber);
          rail.position.set(-4.3, 0.75, 0.2 + rz);
          g.add(rail);
        });
      } else {
        const gazeboRoof = new THREE.Mesh(new THREE.ConeGeometry(3.05, 1.6, 8), mats.brickTerracotta);
        gazeboRoof.position.y = 3.2;
        g.add(gazeboRoof);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI / 4;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 8), mats.woodTimber);
          pillar.position.set(Math.cos(ang) * 2.0, 1.45, Math.sin(ang) * 2.0);
          g.add(pillar);
        }
      }

      const bench = buildParkBench(mats);
      bench.position.set(3.5, 0.14, 1.8);
      bench.rotation.y = -Math.PI / 2;
      g.add(bench);

      const treeOffsets: Array<[number, number, number]> = [
        [-5.5, -5.3, 1.15],
        [5.5, -5.1, 1.02],
        [-5.1, 5.5, 1.08],
        [5.3, 5.1, 1.2],
        [-6.3, 0.5, 0.84],
        [0.8, -6.1, 0.88],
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
        const pond = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.75, 0.18, 20), mats.poolWater);
        pond.position.set(-4.3, 0.16, 0.2);
        g.add(pond);
        const bench2 = buildParkBench(mats);
        bench2.position.set(-3.4, 0.14, 3.5);
        bench2.rotation.y = Math.PI / 4;
        g.add(bench2);
      }
      break;
    }

    case "recycling": {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.sidewalkConcrete);
      apron.position.y = 0.08;
      g.add(apron);

      const depot = new THREE.Mesh(new THREE.BoxGeometry(10.4, 4.0, 7.6), mats.busLaneTeal);
      depot.position.set(-2.2, 2.1, -2.5);
      g.add(depot);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.35, 8.2), mats.solarPanel);
      roof.position.set(-2.2, 4.25, -2.5);
      g.add(roof);

      [
        [5.5, -4.0, mats.busLaneTeal],
        [5.5, -0.5, mats.foliageLush],
        [5.5, 3.0, mats.monumentBrass],
      ].forEach(([bx, bz, m]) => {
        const bin = new THREE.Mesh(
          new THREE.CylinderGeometry(1.22, 1.32, 2.8, 12),
          m as THREE.Material
        );
        bin.position.set(bx as number, 1.5, bz as number);
        g.add(bin);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.26, 0.65, 12), mats.charcoalTrim);
        cap.position.set(bx as number, 3.22, bz as number);
        g.add(cap);
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.29, 1.29, 0.16, 12), mats.metalSteel);
        collar.position.set(bx as number, 2.3, bz as number);
        g.add(collar);
      });

      const tree = buildStylizedTree(mats, "metro", 1.0, seed + 5);
      tree.position.set(-6.6, 0.1, 5.4);
      g.add(tree);

      if (facilityLevel >= 2) {
        const annex = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.4, 4.4), mats.limestoneLight);
        annex.position.set(-2.2, 1.8, 4.7);
        g.add(annex);
        const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.24, 4.7), mats.charcoalTrim);
        annexRoof.position.set(-2.2, 3.6, 4.7);
        g.add(annexRoof);
        const dockDoor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.14), mats.metalSteel);
        dockDoor.position.set(-2.2, 1.25, 6.92);
        g.add(dockDoor);
        const silo4 = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.42, 4.2, 12), mats.brickTerracotta);
        silo4.position.set(5.5, 2.2, 6.2);
        g.add(silo4);
        const cap4 = new THREE.Mesh(new THREE.ConeGeometry(1.36, 0.72, 12), mats.charcoalTrim);
        cap4.position.set(5.5, 4.65, 6.2);
        g.add(cap4);
      }
      if (facilityLevel >= 3) {
        addArchitecturalWindowGrid(g, mats, -2.2, 2.5, 1.36, 8.6, 2.4, 4, 2);
        const digester = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.95, 4.6, 16), mats.monumentBrass);
        digester.position.set(1.6, 2.4, 4.7);
        g.add(digester);
        const digesterDome = new THREE.Mesh(
          new THREE.SphereGeometry(1.8, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
          mats.charcoalTrim
        );
        digesterDome.position.set(1.6, 4.7, 4.7);
        g.add(digesterDome);
        const chute = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.72, 1.15), mats.ironDark);
        chute.position.set(3.1, 4.6, -0.5);
        g.add(chute);
      }
      break;
    }

    case "transit_hub": {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.12, 18.4), mats.asphaltRoad);
      bay.position.y = 0.08;
      g.add(bay);

      const platform = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.32, 6.0), mats.plazaStone);
      platform.position.set(0, 0.2, -2.4);
      g.add(platform);

      const shelter = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.32, 5.2), mats.busLaneTeal);
      shelter.position.set(0, 3.6, -2.4);
      g.add(shelter);

      const glassWall = new THREE.Mesh(new THREE.BoxGeometry(10.8, 2.4, 0.18), mats.glassTower);
      glassWall.position.set(0, 1.6, -4.4);
      g.add(glassWall);

      [-4.8, 0, 4.8].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.4, 10), mats.metalSteel);
        post.position.set(px, 1.9, -2.4);
        g.add(post);
      });

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.68, 4.2, 0.68), mats.monumentBrass);
      pylon.position.set(-6.5, 2.2, 1.4);
      g.add(pylon);

      const bus = buildVehicle(mats, "bus");
      bus.position.set(1.2, 0.14, 3.7);
      bus.rotation.y = Math.PI / 2;
      g.add(bus);

      if (facilityLevel >= 2) {
        const southIsland = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.28, 3.2), mats.plazaStone);
        southIsland.position.set(0, 0.18, 6.1);
        g.add(southIsland);
        const shelterEast = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.28, 3.6), mats.monumentBrass);
        shelterEast.position.set(0, 3.4, 5.9);
        g.add(shelterEast);
        const bus2 = buildVehicle(mats, "bus");
        bus2.position.set(-4.0, 0.14, 1.6);
        bus2.rotation.y = -Math.PI / 2;
        g.add(bus2);
      }
      if (facilityLevel >= 3) {
        [-0.52, 0.52].forEach((tz) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(17.8, 0.08, 0.09), mats.metalSteel);
          rail.position.set(0, 0.14, -6.8 + tz);
          g.add(rail);
        });
        [-6.8, 6.8].forEach((mx) => {
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.6, 8), mats.ironDark);
          mast.position.set(mx, 2.4, -7.8);
          g.add(mast);
        });
        const catenaryWire = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.06, 0.06), mats.metalSteel);
        catenaryWire.position.set(0, 4.5, -6.8);
        g.add(catenaryWire);

        const terminalBoard = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.35, 0.22), mats.charcoalTrim);
        terminalBoard.position.set(-5.4, 4.55, -4.1);
        g.add(terminalBoard);
        const boardFace = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 0.08), mats.warmGlow);
        boardFace.position.set(-5.4, 4.55, -3.96);
        g.add(boardFace);
        const boardHeader = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.22, 0.28), mats.monumentBrass);
        boardHeader.position.set(-5.4, 5.34, -4.1);
        g.add(boardHeader);

        // Articulated glazed skybridge concourse with steel trusses & roof trim
        const skyBridge = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.9, 9.0), mats.glassTower);
        skyBridge.position.set(4.1, 5.05, 1.7);
        g.add(skyBridge);
        const bridgeFloor = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.26, 9.3), mats.charcoalTrim);
        bridgeFloor.position.set(4.1, 4.0, 1.7);
        g.add(bridgeFloor);
        const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 9.35), mats.busLaneTeal);
        bridgeRoof.position.set(4.1, 6.1, 1.7);
        g.add(bridgeRoof);
        for (let rz = -3.6; rz <= 3.6; rz += 1.8) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(4.02, 2.0, 0.16), mats.charcoalTrim);
          rib.position.set(4.1, 5.05, 1.7 + rz);
          g.add(rib);
        }

        const tramCar = buildVehicle(mats, "tram");
        tramCar.position.set(0.4, 0.14, -6.8);
        tramCar.rotation.y = Math.PI / 2;
        g.add(tramCar);
      }
      break;
    }
  }

  // Full-upgrade site finish kept strictly inside ±9.2m parcel perimeter (clear of sidewalks)
  if (facilityLevel >= 3) {
    const curbSegments: Array<[number, number, number, number]> = [
      [0, -9.15, 18.4, 0.2], [0, 9.15, 18.4, 0.2],
      [-9.15, 0, 0.2, 18.4], [9.15, 0, 0.2, 18.4],
    ];
    curbSegments.forEach(([x, z, width, depth]) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, depth), mats.curbStone);
      curb.position.set(x, 0.13, z);
      g.add(curb);
    });

    if (facility !== "housing" && facility !== "park") {
      const arrivalWalk = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.1, 1.45), mats.sidewalkConcrete);
      arrivalWalk.position.set(0, 0.12, 8.1);
      g.add(arrivalWalk);
      for (let seam = -4; seam <= 4; seam++) {
        const joint = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 1.25), mats.curbStone);
        joint.position.set(seam * 1.18, 0.175, 8.1);
        g.add(joint);
      }
      [-4.6, 4.6].forEach((x, index) => {
        const planter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.38, 1.05), mats.limestoneLight);
        planter.position.set(x, 0.26, 8.15);
        g.add(planter);
        const planting = buildShrubCluster(mats, seed + 910 + index);
        planting.scale.set(0.5, 0.4, 0.5);
        planting.position.set(x, 0.45, 8.15);
        g.add(planting);
      });
      [-6.8, 6.8].forEach((x) => {
        const lamp = buildStreetLamp(mats);
        lamp.position.set(x, 0.16, 7.1);
        g.add(lamp);
      });
    }
  }

  // Architectural entrance level bollards (1 = L1, 2 = L2, 3 = L3) inside ±9.2m boundary
  for (let lvlIdx = 0; lvlIdx < facilityLevel; lvlIdx++) {
    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.78 + lvlIdx * 0.18, 8),
      facilityLevel === 3 ? mats.monumentBrass : facilityLevel === 2 ? mats.busLaneTeal : mats.metalSteel
    );
    bollard.position.set(-8.2 + lvlIdx * 0.9, 0.48 + lvlIdx * 0.09, 8.45);
    g.add(bollard);
  }

  if (hasSolarRoof) {
    if (facility === "housing" && facilityLevel >= 3) {
      addDetailedSolarRack(g, mats, -4.65, 4.3, -4.45, 2.6, 1.55, 0.18, {
        elevation: 0.38,
        withFootings: false,
        splitColumns: 1,
      });
    } else if (facility === "housing") {
      addDetailedSolarRack(g, mats, 0, 7.42, -2.2, 4.1, 2.45, 0.24, {
        elevation: 0.48,
        withFootings: false,
        splitColumns: 2,
      });
    } else if (facility === "market") {
      if (facilityLevel === 1) {
        addDetailedSolarRack(g, mats, -1.2, 4.02, -3.1, 4.4, 2.4, 0.24, {
          elevation: 0.48,
          withFootings: false,
          splitColumns: 2,
        });
      } else if (facilityLevel === 2) {
        addDetailedSolarRack(g, mats, -0.5, 4.62, -3.9, 5.4, 2.6, 0.24, {
          elevation: 0.5,
          withFootings: false,
          splitColumns: 2,
        });
      } else {
        [-3.6, 1.2].forEach((sx) => {
          addDetailedSolarRack(g, mats, sx, 5.2, -5.3, 4.0, 2.2, 0.24, {
            elevation: 0.48,
            withFootings: false,
            splitColumns: 2,
          });
        });
      }
    } else if (facility === "school") {
      if (facilityLevel === 1) {
        addDetailedSolarRack(g, mats, 1.6, 4.95, -1.2, 3.4, 1.75, 0.42, {
          elevation: 0.42,
          withFootings: false,
          splitColumns: 2,
        });
      } else if (facilityLevel === 2) {
        addDetailedSolarRack(g, mats, 5.9, 4.74, 0.25, 3.3, 2.1, 0.24, {
          elevation: 0.46,
          withFootings: false,
          splitColumns: 2,
        });
      } else {
        addDetailedSolarRack(g, mats, -6.7, 5.46, -1.6, 2.6, 3.2, 0.22, {
          elevation: 0.48,
          withFootings: false,
          splitColumns: 1,
        });
        addDetailedSolarRack(g, mats, 3.8, 5.2, 2.1, 2.5, 2.1, 0.22, {
          elevation: 0.44,
          withFootings: false,
          splitColumns: 1,
        });
      }
    }
  }

  shadowMesh(g);
  return mergeStaticBuildingByMaterial(g, mats);
}

export function buildMonumentObelisk(mats: StylizedMaterialSet): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 2.8), mats.plazaStone);
  base.position.y = 0.42;
  g.add(base);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 1.9), mats.limestoneLight);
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