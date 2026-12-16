import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StylizedMaterialSet } from "./MaterialLibrary";

export type TreeSpecies =
  | "broadleaf"
  | "dense_park"
  | "tall_narrow"
  | "ornamental"
  | "autumn";

interface TreeShape {
  trunkHeight: number;
  clusters: Array<[number, number, number, number, number, number]>;
}

interface TreeTemplateData {
  species: TreeSpecies;
  nearBark: THREE.BufferGeometry;
  nearFoliage: THREE.BufferGeometry;
  farBark: THREE.BufferGeometry;
  farFoliage: THREE.BufferGeometry;
}

interface TreeBatchMeta {
  template: TreeTemplateData;
  barkMat: THREE.Material;
  foliageMat: THREE.Material;
  tintHex: number;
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

export interface TreeBatchCollection {
  groups: TreeBatchGroup[];
  lastCameraX: number;
  lastCameraZ: number;
}

const TREE_SHAPES: Record<TreeSpecies, TreeShape> = {
  broadleaf: {
    trunkHeight: 2.45,
    clusters: [
      [0, 3.05, 0, 1.05, 0.8, 0.95],
      [-0.62, 3.45, 0.1, 0.82, 0.72, 0.82],
      [0.58, 3.4, -0.12, 0.88, 0.76, 0.85],
      [0, 4.12, -0.08, 0.78, 0.72, 0.76],
      [-0.28, 2.95, 0.52, 0.72, 0.64, 0.68],
    ],
  },
  dense_park: {
    trunkHeight: 2.6,
    clusters: [
      [0, 3.1, 0, 1.15, 0.82, 1.08],
      [-0.68, 3.45, 0.06, 0.82, 0.78, 0.82],
      [0.66, 3.5, -0.1, 0.86, 0.8, 0.86],
      [0.05, 4.2, -0.08, 0.84, 0.78, 0.84],
      [0.18, 2.96, 0.58, 0.78, 0.67, 0.74],
      [-0.2, 3.55, -0.67, 0.77, 0.7, 0.76],
    ],
  },
  tall_narrow: {
    trunkHeight: 2.85,
    clusters: [
      [0, 3.35, 0, 0.65, 0.76, 0.64],
      [-0.12, 3.95, 0.05, 0.66, 0.78, 0.67],
      [0.1, 4.55, -0.04, 0.6, 0.72, 0.61],
      [0, 5.08, 0, 0.47, 0.6, 0.49],
    ],
  },
  ornamental: {
    trunkHeight: 2.15,
    clusters: [
      [0, 2.95, 0, 0.92, 0.8, 0.9],
      [-0.44, 3.35, 0.08, 0.64, 0.61, 0.65],
      [0.43, 3.32, -0.04, 0.64, 0.62, 0.65],
      [0.02, 3.87, 0, 0.68, 0.63, 0.68],
    ],
  },
  autumn: {
    trunkHeight: 2.45,
    clusters: [
      [0, 3.05, 0, 1.02, 0.78, 0.98],
      [-0.58, 3.43, 0.04, 0.8, 0.7, 0.8],
      [0.59, 3.4, -0.1, 0.83, 0.72, 0.82],
      [0.04, 4.08, -0.03, 0.74, 0.68, 0.73],
      [0.18, 2.95, 0.55, 0.71, 0.62, 0.69],
    ],
  },
};

const templatePool = new Map<string, TreeTemplateData>();
let treePoolRefCount = 0;

function seededRand(seed: number): () => number {
  let state = (Math.abs(seed) % 2147483646) + 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function mergeOrThrow(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!merged) {
    throw new Error("Unable to merge procedural tree geometry");
  }
  return merged;
}

function createSegment(
  start: THREE.Vector3,
  end: THREE.Vector3,
  baseRadius: number,
  tipRadius: number,
  radialSegments: number
): THREE.BufferGeometry {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(
    tipRadius,
    baseRadius,
    length,
    radialSegments
  );
  const position = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  geometry.applyMatrix4(new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1)));
  return geometry;
}

function createTreeParts(
  species: TreeSpecies,
  lod: "near" | "far"
): { bark: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
  const shape = TREE_SHAPES[species];
  const isNear = lod === "near";
  const branchCount = isNear ? 4 : 2;
  const barkParts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(
      isNear ? 0.085 : 0.08,
      isNear ? 0.19 : 0.17,
      shape.trunkHeight,
      isNear ? 9 : 6
    ),
  ];

  barkParts[0].translate(0, shape.trunkHeight / 2, 0);

  for (let i = 0; i < branchCount; i++) {
    const angle = (i / branchCount) * Math.PI * 2;
    const start = new THREE.Vector3(
      Math.cos(angle) * 0.04,
      shape.trunkHeight * (0.54 + (i % 2) * 0.12),
      Math.sin(angle) * 0.04
    );
    const end = new THREE.Vector3(
      Math.cos(angle) * 0.72,
      shape.trunkHeight + 0.48 + (i % 2) * 0.12,
      Math.sin(angle) * 0.72
    );
    barkParts.push(
      createSegment(start, end, isNear ? 0.085 : 0.075, 0.025, isNear ? 7 : 5)
    );
  }

  const clusters = shape.clusters.slice(
    0,
    isNear ? shape.clusters.length : Math.min(3, shape.clusters.length)
  );
  const foliageParts = clusters.map(([x, y, z, sx, sy, sz]) => {
    const geometry = new THREE.IcosahedronGeometry(1, isNear ? 1 : 0);
    geometry.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion(),
        new THREE.Vector3(sx, sy, sz)
      )
    );
    return geometry;
  });

  return {
    bark: mergeOrThrow(barkParts),
    foliage: mergeOrThrow(foliageParts),
  };
}

function getTreeTemplate(species: TreeSpecies): TreeTemplateData {
  const existing = templatePool.get(species);
  if (existing) return existing;

  const near = createTreeParts(species, "near");
  const far = createTreeParts(species, "far");
  const template = {
    species,
    nearBark: near.bark,
    nearFoliage: near.foliage,
    farBark: far.bark,
    farFoliage: far.foliage,
  };
  templatePool.set(species, template);
  return template;
}

export function retainTreeAssetPool(): void {
  treePoolRefCount++;
}

export function releaseTreeAssetPool(): void {
  treePoolRefCount = Math.max(0, treePoolRefCount - 1);
  if (treePoolRefCount > 0) return;
  templatePool.forEach((template) => {
    template.nearBark.dispose();
    template.nearFoliage.dispose();
    template.farBark.dispose();
    template.farFoliage.dispose();
  });
  templatePool.clear();
}

export function buildStylizedTree(
  mats: Pick<StylizedMaterialSet, "woodTimber" | "canopyLush" | "canopyOlive" | "canopyGold">,
  variant: "starter" | "metro" | "gold" = "starter",
  scale = 1,
  seed = 1
): THREE.Group {
  const rand = seededRand(seed);
  const species: TreeSpecies =
    variant === "gold"
      ? "autumn"
      : variant === "metro"
        ? Math.abs(seed) % 3 === 0
          ? "tall_narrow"
          : "dense_park"
        : Math.abs(seed) % 4 === 0
          ? "ornamental"
          : "broadleaf";
  const template = getTreeTemplate(species);
  const foliageMat =
    species === "autumn" || species === "ornamental"
      ? mats.canopyGold
      : species === "tall_narrow"
        ? mats.canopyOlive
        : mats.canopyLush;
  const tints =
    species === "autumn"
      ? [0xffffff, 0xffe6bd, 0xf6d8a9]
      : species === "ornamental"
        ? [0xffffff, 0xf4f2dc, 0xe7efcf]
        : [0xffffff, 0xf0f4e3, 0xe3edda];
  const tintHex = tints[Math.abs(seed) % tints.length];

  const group = new THREE.Group();
  group.rotation.y = rand() * Math.PI * 2;
  group.scale.setScalar(scale);
  const bark = new THREE.Mesh(template.nearBark, mats.woodTimber);
  bark.userData.isSharedGeometry = true;
  bark.userData.noHitTest = true;
  bark.castShadow = true;
  bark.receiveShadow = true;
  const foliage = new THREE.Mesh(template.nearFoliage, foliageMat);
  foliage.userData.isSharedGeometry = true;
  foliage.userData.noHitTest = true;
  foliage.castShadow = true;
  foliage.receiveShadow = true;
  group.add(bark, foliage);
  group.userData.isTree = true;
  group.userData.treeBatchMeta = {
    template,
    barkMat: mats.woodTimber,
    foliageMat,
    tintHex,
  } satisfies TreeBatchMeta;
  return group;
}

export function batchTreeInstances(
  root: THREE.Group,
  scaleNeutralizedNodes: ReadonlySet<THREE.Object3D> = new Set()
): TreeBatchCollection {
  const groups = new Map<
    string,
    {
      meta: TreeBatchMeta;
      entries: Array<{ matrix: THREE.Matrix4; color: THREE.Color; x: number; z: number }>;
    }
  >();
  const treeNodes: THREE.Object3D[] = [];

  root.traverse((object) => {
    if (!object.userData.isTree) return;
    const meta = object.userData.treeBatchMeta as TreeBatchMeta | undefined;
    if (!meta) return;

    const path: THREE.Object3D[] = [];
    let node: THREE.Object3D | null = object;
    while (node && node !== root) {
      path.unshift(node);
      node = node.parent;
    }

    const matrix = new THREE.Matrix4();
    path.forEach((pathNode) => {
      pathNode.updateMatrix();
      const localMatrix = pathNode.matrix.clone();
      if (scaleNeutralizedNodes.has(pathNode)) {
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        localMatrix.decompose(position, rotation, scale);
        localMatrix.compose(position, rotation, new THREE.Vector3(1, 1, 1));
      }
      matrix.multiply(localMatrix);
    });
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, rotation, scale);
    matrix.compose(position, rotation, scale);

    const key = `${meta.template.species}|${meta.barkMat.uuid}|${meta.foliageMat.uuid}`;
    let group = groups.get(key);
    if (!group) {
      group = { meta, entries: [] };
      groups.set(key, group);
    }
    group.entries.push({
      matrix,
      color: new THREE.Color(meta.tintHex),
      x: position.x,
      z: position.z,
    });
    treeNodes.push(object);
  });

  treeNodes.forEach((node) => node.removeFromParent());
  const batchGroups: TreeBatchGroup[] = [];

  groups.forEach(({ meta, entries }) => {
    const capacity = entries.length;
    const nearBark = new THREE.InstancedMesh(meta.template.nearBark, meta.barkMat, capacity);
    const nearFoliage = new THREE.InstancedMesh(
      meta.template.nearFoliage,
      meta.foliageMat,
      capacity
    );
    const farBark = new THREE.InstancedMesh(meta.template.farBark, meta.barkMat, capacity);
    const farFoliage = new THREE.InstancedMesh(
      meta.template.farFoliage,
      meta.foliageMat,
      capacity
    );
    const instances = entries.map((entry, index) => {
      nearBark.setMatrixAt(index, entry.matrix);
      nearFoliage.setMatrixAt(index, entry.matrix);
      nearBark.setColorAt(index, entry.color);
      nearFoliage.setColorAt(index, entry.color);

      const hiddenPosition = new THREE.Vector3();
      const hiddenRotation = new THREE.Quaternion();
      entry.matrix.decompose(hiddenPosition, hiddenRotation, new THREE.Vector3());
      const hidden = new THREE.Matrix4().compose(
        hiddenPosition,
        hiddenRotation,
        new THREE.Vector3(0.0001, 0.0001, 0.0001)
      );
      farBark.setMatrixAt(index, hidden);
      farFoliage.setMatrixAt(index, hidden);
      farBark.setColorAt(index, entry.color);
      farFoliage.setColorAt(index, entry.color);
      return { ...entry, isFar: false };
    });

    [nearBark, nearFoliage, farBark, farFoliage].forEach((mesh, index) => {
      mesh.userData.isSharedGeometry = true;
      mesh.frustumCulled = false;
      mesh.castShadow = index < 2;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      root.add(mesh);
    });
    batchGroups.push({ nearBark, nearFoliage, farBark, farFoliage, instances });
  });

  return {
    groups: batchGroups,
    lastCameraX: Number.NaN,
    lastCameraZ: Number.NaN,
  };
}

export function updateTreeBatchLod(
  collection: TreeBatchCollection,
  cameraPosition: THREE.Vector3
): void {
  if (
    Number.isFinite(collection.lastCameraX) &&
    Math.hypot(
      cameraPosition.x - collection.lastCameraX,
      cameraPosition.z - collection.lastCameraZ
    ) < 1.5
  ) {
    return;
  }
  collection.lastCameraX = cameraPosition.x;
  collection.lastCameraZ = cameraPosition.z;

  const hiddenScale = new THREE.Vector3(0.0001, 0.0001, 0.0001);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let changed = false;

  collection.groups.forEach((group) => {
    group.instances.forEach((instance, index) => {
      const distance = Math.hypot(
        cameraPosition.x - instance.x,
        cameraPosition.z - instance.z
      );
      const useFar = instance.isFar ? distance > 68 : distance > 82;
      if (useFar === instance.isFar) return;
      instance.isFar = useFar;
      instance.matrix.decompose(position, rotation, scale);
      const hidden = new THREE.Matrix4().compose(
        position,
        rotation,
        useFar ? hiddenScale : scale
      );
      const activeBark = useFar ? group.farBark : group.nearBark;
      const activeFoliage = useFar ? group.farFoliage : group.nearFoliage;
      const inactiveBark = useFar ? group.nearBark : group.farBark;
      const inactiveFoliage = useFar ? group.nearFoliage : group.farFoliage;
      activeBark.setMatrixAt(index, instance.matrix);
      activeFoliage.setMatrixAt(index, instance.matrix);
      inactiveBark.setMatrixAt(index, hidden);
      inactiveFoliage.setMatrixAt(index, hidden);
      changed = true;
    });
  });

  if (changed) {
    collection.groups.forEach((group) => {
      group.nearBark.instanceMatrix.needsUpdate = true;
      group.nearFoliage.instanceMatrix.needsUpdate = true;
      group.farBark.instanceMatrix.needsUpdate = true;
      group.farFoliage.instanceMatrix.needsUpdate = true;
    });
  }
}
