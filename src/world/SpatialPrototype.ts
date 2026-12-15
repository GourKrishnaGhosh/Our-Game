
import * as THREE from "three";
import type { CityRegionState } from "../types/city";
import type { StylizedMaterialSet } from "./MaterialLibrary";
import {
  buildStreetNetwork,
  GRID_DIM,
  gridCellCenter,
  isCellUnlockedForTier,
  PROVISIONAL_CELL_SIZE,
} from "./StreetNetwork";

export interface SpatialPrototypeResult {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  dispose: () => void;
}

export function buildSpatialPrototype(
  region: CityRegionState,
  mats: StylizedMaterialSet,
  previewTierOverride?: 1 | 2 | 3 | 4 | null
): SpatialPrototypeResult {
  const effectiveTier: 1 | 2 | 3 | 4 =
    previewTierOverride ?? region.tier;

  const isActualRegionTier = effectiveTier === region.tier;

  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Provisional central square reference footprint (50 x 38)
  const sqW = 50;
  const sqD = 38;
  const sqCenterX = -3;
  const sqCenterZ = -10;

  const squareBounds = {
    left: sqCenterX - sqW * 0.5,
    right: sqCenterX + sqW * 0.5,
    top: sqCenterZ - sqD * 0.5,
    bottom: sqCenterZ + sqD * 0.5,
    centerX: sqCenterX,
    centerZ: sqCenterZ,
  };

  // Central square placeholder base
  const sqPad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(sqW, 0.16, sqD)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: "#7C9A5E",
        roughness: 0.85,
      })
    )
  );

  sqPad.position.set(sqCenterX, 0.08, sqCenterZ);
  sqPad.receiveShadow = true;
  group.add(sqPad);

  // Central square border
  const sqBorder = new THREE.LineSegments(
    trackGeo(
      new THREE.EdgesGeometry(
        new THREE.BoxGeometry(sqW, 0.22, sqD)
      )
    ),
    trackMat(
      new THREE.LineBasicMaterial({
        color: "#FFF3C4",
      })
    )
  );

  sqBorder.position.set(sqCenterX, 0.12, sqCenterZ);
  group.add(sqBorder);

  // Fountain placeholder
  const fountainPlaceholder = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.2, 3.5, 1.1, 16)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: "#89B4C8",
        roughness: 0.4,
      })
    )
  );

  fountainPlaceholder.position.set(sqCenterX, 0.65, sqCenterZ);
  group.add(fountainPlaceholder);

  // Connected road network and junctions
  const streetNet = buildStreetNetwork(mats, {
    squareBounds,
    previewTier: effectiveTier,
  });

  group.add(streetNet.group);

  // Grid materials
  const unlockedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#4F9D69",
      transparent: true,
      opacity: 0.24,
      roughness: 0.8,
    })
  );

  const lockedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#6B7280",
      transparent: true,
      opacity: 0.1,
      roughness: 0.9,
    })
  );

  const unlockedWire = trackMat(
    new THREE.LineBasicMaterial({
      color: "#A7F3D0",
    })
  );

  const lockedWire = trackMat(
    new THREE.LineBasicMaterial({
      color: "#4B5563",
    })
  );

  // Shared grid geometries
  const cellPadSize = PROVISIONAL_CELL_SIZE - 1.5;

  const cellBoxGeo = trackGeo(
    new THREE.BoxGeometry(cellPadSize, 0.08, cellPadSize)
  );

  const cellEdgesGeo = trackGeo(
    new THREE.EdgesGeometry(cellBoxGeo)
  );

  const unlockedCapGeo = trackGeo(
    new THREE.BoxGeometry(
      cellPadSize * 0.45,
      0.45,
      cellPadSize * 0.45
    )
  );

  // Build all 144 grid cells
  for (let row = 0; row < GRID_DIM; row++) {
    for (let col = 0; col < GRID_DIM; col++) {
      const { x, z } = gridCellCenter(
        row,
        col,
        PROVISIONAL_CELL_SIZE
      );

      const gridCell = region.grid?.[row * GRID_DIM + col];

      // Actual region tier uses saved unlock state.
      // Hypothetical previews use the selected tier window.
      const unlocked = isActualRegionTier
        ? Boolean(gridCell?.unlocked)
        : isCellUnlockedForTier(row, col, effectiveTier);

      const cellRow = gridCell?.row ?? row;
      const cellCol = gridCell?.col ?? col;

      // Cell tile
      const cellTile = new THREE.Mesh(
        cellBoxGeo,
        unlocked ? unlockedMat : lockedMat
      );

      cellTile.position.set(x, 0.04, z);

      cellTile.userData = {
        row: cellRow,
        col: cellCol,
      };

      group.add(cellTile);

      // Every cell remains selectable, including plaza-overlapping cells.
      hitMeshes.push(cellTile);

      // Cell outline
      const wire = new THREE.LineSegments(
        cellEdgesGeo,
        unlocked ? unlockedWire : lockedWire
      );

      wire.position.set(x, 0.05, z);
      group.add(wire);

      // Unlocked cell marker
      if (unlocked) {
        const marker = new THREE.Mesh(
          unlockedCapGeo,
          unlockedMat
        );

        marker.position.set(x, 0.3, z);

        marker.userData = {
          row: cellRow,
          col: cellCol,
        };

        group.add(marker);
        hitMeshes.push(marker);
      }
    }
  }

  return {
    group,
    hitMeshes,

    dispose: () => {
      streetNet.dispose();

      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}
