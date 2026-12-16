import * as THREE from "three";
import type { CityBlock } from "../types/city";

const GRID_DIM = 12;
const DEFAULT_BLOCK_SIZE = 28;

export type GrassParcel = Pick<
  CityBlock,
  "row" | "col" | "quarter" | "unlocked" | "kind" | "facility"
>;

export interface GrassPlacement {
  x: number;
  z: number;
  height: number;
  width: number;
  rotation: number;
  hue: number;
  saturation: number;
  lightness: number;
}

function createSeededRandom(seed: number): () => number {
  let state = (Math.abs(Math.trunc(seed)) % 2_147_483_646) + 1;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
}

/**
 * Creates deterministic blade positions only on unlocked, empty green parcels.
 * The inset keeps blades away from road/sidewalk edges and parcel boundaries.
 */
export function generateGrassPlacements(
  parcels: readonly GrassParcel[],
  seed: number,
  bladesPerParcel = 28,
  blockSize = DEFAULT_BLOCK_SIZE
): GrassPlacement[] {
  const count = Math.max(0, Math.floor(bladesPerParcel));
  if (count === 0 || blockSize <= 0) return [];

  const random = createSeededRandom(seed);
  const inset = Math.min(5.6, blockSize * 0.2);
  const halfSpan = Math.max(0, blockSize * 0.5 - inset);
  const placements: GrassPlacement[] = [];

  for (const parcel of parcels) {
    if (
      !parcel.unlocked ||
      parcel.facility !== "none" ||
      parcel.quarter === "civic_square" ||
      parcel.kind === "transit"
    ) {
      continue;
    }

    const centerX = (parcel.col - (GRID_DIM - 1) * 0.5) * blockSize;
    const centerZ = (parcel.row - (GRID_DIM - 1) * 0.5) * blockSize;

    for (let blade = 0; blade < count; blade += 1) {
      placements.push({
        x: centerX + (random() * 2 - 1) * halfSpan,
        z: centerZ + (random() * 2 - 1) * halfSpan,
        height: 0.58 + random() * 0.62,
        width: 0.72 + random() * 0.58,
        rotation: random() * Math.PI,
        hue: 0.245 + random() * 0.055,
        saturation: 0.5 + random() * 0.24,
        lightness: 0.27 + random() * 0.17,
      });
    }
  }

  return placements;
}

function createBladeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        -0.5, 0, 0,
        0.5, 0, 0,
        0.2, 0.48, 0.025,
        0, 1, 0.075,
      ],
      3
    )
  );
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * One instanced draw call for all vacant-lot grass in the current region.
 * Grass does not cast shadows and is not individually animated, keeping the
 * vegetation cost predictable on lower-end hardware.
 */
export function buildParcelGrassMesh(
  parcels: readonly GrassParcel[],
  seed: number,
  bladesPerParcel = 28
): THREE.InstancedMesh | null {
  const placements = generateGrassPlacements(parcels, seed, bladesPerParcel);
  if (placements.length === 0) return null;

  const geometry = createBladeGeometry();
  const material = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();

  placements.forEach((placement, index) => {
    transform.position.set(placement.x, 0.055, placement.z);
    transform.rotation.set(0, placement.rotation, 0);
    transform.scale.set(
      0.085 * placement.width,
      placement.height,
      0.085 * placement.width
    );
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    color.setHSL(placement.hue, placement.saturation, placement.lightness);
    mesh.setColorAt(index, color);
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;
  mesh.name = "newleaf-vacant-parcel-grass";
  return mesh;
}
