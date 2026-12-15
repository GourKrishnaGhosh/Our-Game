import * as THREE from "three";
import type { StylizedMaterialSet } from "./MaterialLibrary";

export const PROVISIONAL_CELL_SIZE = 28;
export const GRID_DIM = 12;

export interface StreetNode {
  id: string;
  x: number;
  z: number;
  kind: "square_corner" | "junction" | "terminal";
}

export interface StreetSegment {
  id: string;
  fromId: string;
  toId: string;
  width: number;
  sidewalkWidth: number;
  hasDashes: boolean;
  isPrimary: boolean;
}

export interface JunctionSpec {
  id: string;
  nodeId: string;
  x: number;
  z: number;
  radius: number;
  segmentIds: string[];
}

export interface StreetNetworkData {
  cellSize: number;
  gridDim: number;
  nodes: StreetNode[];
  segments: StreetSegment[];
  junctions: JunctionSpec[];
  group: THREE.Group;
  dispose: () => void;
}

export interface StreetNetworkOptions {
  squareBounds: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    centerX: number;
    centerZ: number;
  };
  previewTier: 1 | 2 | 3 | 4;
}

export function gridCellCenter(row: number, col: number, cellSize = PROVISIONAL_CELL_SIZE): { x: number; z: number } {
  const half = (GRID_DIM - 1) * 0.5;
  return {
    x: (col - half) * cellSize,
    z: (row - half) * cellSize,
  };
}

export function isCellUnlockedForTier(row: number, col: number, tier: 1 | 2 | 3 | 4): boolean {
  const halfSpan = tier === 1 ? 3 : tier === 2 ? 4 : tier === 3 ? 5 : 6;
  const minIdx = 6 - halfSpan;
  const maxIdx = 6 + halfSpan - 1;
  return row >= minIdx && row <= maxIdx && col >= minIdx && col <= maxIdx;
}

export function buildStreetNetwork(
  mats: StylizedMaterialSet,
  options: StreetNetworkOptions
): StreetNetworkData {
  const { squareBounds: sq, previewTier } = options;
  const roadCorridorOffset = 3.5;
  const mainW = previewTier >= 3 ? 9.2 : 8.4;
  const secW = 6.4;
  const laneW = 5.2;

  const halfGridSpan = (GRID_DIM * PROVISIONAL_CELL_SIZE) * 0.5;
  const southJuncX = sq.centerX + 4;
  const southJuncZ = sq.bottom + 24;
  const northCorridorZ = sq.top - 38;

  const rawNodes: StreetNode[] = [
    { id: "sq_nw", x: sq.left - roadCorridorOffset, z: sq.top - roadCorridorOffset, kind: "square_corner" },
    { id: "sq_ne", x: sq.right + roadCorridorOffset, z: sq.top - roadCorridorOffset, kind: "square_corner" },
    { id: "sq_se", x: sq.right + roadCorridorOffset, z: sq.bottom + roadCorridorOffset, kind: "square_corner" },
    { id: "sq_sw", x: sq.left - roadCorridorOffset, z: sq.bottom + roadCorridorOffset, kind: "square_corner" },

    { id: "j_south_main", x: southJuncX, z: sq.bottom + roadCorridorOffset, kind: "junction" },
    { id: "j_south_cross", x: southJuncX, z: southJuncZ, kind: "junction" },
    { id: "j_sw_cross", x: sq.left - roadCorridorOffset, z: southJuncZ, kind: "junction" },
    { id: "j_se_cross", x: sq.right + roadCorridorOffset, z: southJuncZ, kind: "junction" },

    { id: "j_nw_north", x: sq.left - roadCorridorOffset, z: northCorridorZ, kind: "junction" },
    { id: "j_ne_north", x: sq.right + roadCorridorOffset, z: northCorridorZ, kind: "junction" },
    { id: "j_mid_north", x: sq.centerX, z: northCorridorZ, kind: "junction" },

    { id: "t_west_mid", x: -halfGridSpan, z: sq.bottom + roadCorridorOffset, kind: "terminal" },
    { id: "t_east_mid", x: halfGridSpan, z: sq.bottom + roadCorridorOffset, kind: "terminal" },
    { id: "t_west_south", x: -halfGridSpan, z: southJuncZ, kind: "terminal" },
    { id: "t_east_south", x: halfGridSpan, z: southJuncZ, kind: "terminal" },
    { id: "t_south_end", x: southJuncX, z: halfGridSpan, kind: "terminal" },
    { id: "t_north_west", x: -halfGridSpan, z: northCorridorZ, kind: "terminal" },
    { id: "t_north_east", x: halfGridSpan, z: northCorridorZ, kind: "terminal" },
    { id: "t_north_top", x: sq.centerX, z: -halfGridSpan, kind: "terminal" },
    { id: "t_west_top", x: sq.left - roadCorridorOffset, z: -halfGridSpan, kind: "terminal" },
    { id: "t_east_top", x: sq.right + roadCorridorOffset, z: -halfGridSpan, kind: "terminal" },
  ];

  const nodeMap = new Map<string, StreetNode>();
  rawNodes.forEach((n) => nodeMap.set(n.id, n));

  const segments: StreetSegment[] = [
    { id: "s_sq_n", fromId: "sq_nw", toId: "sq_ne", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_sq_sw", fromId: "sq_sw", toId: "j_south_main", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_sq_se", fromId: "j_south_main", toId: "sq_se", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_sq_w", fromId: "sq_nw", toId: "sq_sw", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_sq_e", fromId: "sq_ne", toId: "sq_se", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },

    { id: "s_south_1", fromId: "j_south_main", toId: "j_south_cross", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_south_2", fromId: "j_south_cross", toId: "t_south_end", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_cross_w", fromId: "j_sw_cross", toId: "j_south_cross", width: mainW * 0.92, sidewalkWidth: 1.7, hasDashes: true, isPrimary: true },
    { id: "s_cross_e", fromId: "j_south_cross", toId: "j_se_cross", width: mainW * 0.92, sidewalkWidth: 1.7, hasDashes: true, isPrimary: true },

    { id: "s_w_drop", fromId: "sq_sw", toId: "j_sw_cross", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_e_drop", fromId: "sq_se", toId: "j_se_cross", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_mid_w", fromId: "t_west_mid", toId: "sq_sw", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_mid_e", fromId: "sq_se", toId: "t_east_mid", width: mainW, sidewalkWidth: 1.8, hasDashes: true, isPrimary: true },
    { id: "s_bot_w", fromId: "t_west_south", toId: "j_sw_cross", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_bot_e", fromId: "j_se_cross", toId: "t_east_south", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },

    { id: "s_w_up", fromId: "j_nw_north", toId: "sq_nw", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_e_up", fromId: "j_ne_north", toId: "sq_ne", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_top_w", fromId: "t_west_top", toId: "j_nw_north", width: laneW, sidewalkWidth: 1.4, hasDashes: false, isPrimary: false },
    { id: "s_top_e", fromId: "j_ne_north", toId: "t_east_top", width: laneW, sidewalkWidth: 1.4, hasDashes: false, isPrimary: false },
    { id: "s_n_1", fromId: "t_north_west", toId: "j_nw_north", width: laneW, sidewalkWidth: 1.4, hasDashes: false, isPrimary: false },
    { id: "s_n_2", fromId: "j_nw_north", toId: "j_mid_north", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_n_3", fromId: "j_mid_north", toId: "j_ne_north", width: secW, sidewalkWidth: 1.6, hasDashes: false, isPrimary: false },
    { id: "s_n_4", fromId: "j_ne_north", toId: "t_north_east", width: laneW, sidewalkWidth: 1.4, hasDashes: false, isPrimary: false },
    { id: "s_n_spine", fromId: "j_mid_north", toId: "t_north_top", width: laneW, sidewalkWidth: 1.4, hasDashes: false, isPrimary: false },
  ];

  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  for (const seg of segments) {
    const a = nodeMap.get(seg.fromId);
    const b = nodeMap.get(seg.toId);
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const segGroup = new THREE.Group();
    segGroup.position.set((a.x + b.x) * 0.5, 0, (a.z + b.z) * 0.5);
    segGroup.rotation.y = Math.atan2(dx, dz);

    const walk = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(seg.width + seg.sidewalkWidth * 2, 0.06, len)),
      mats.sidewalkConcrete
    );
    walk.position.y = 0.03;
    walk.receiveShadow = true;
    segGroup.add(walk);

    const road = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(seg.width, 0.09, len)),
      mats.asphaltRoad
    );
    road.position.y = 0.045;
    road.receiveShadow = true;
    segGroup.add(road);

    if (seg.hasDashes && len > 8) {
      const dashCount = Math.floor((len - 4) / 14);
      for (let i = 0; i < dashCount; i++) {
        const dash = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.18, 0.1, 3.6)),
          mats.stuccoCream
        );
        dash.position.set(0, 0.05, -len * 0.5 + 7 + i * 14);
        segGroup.add(dash);
      }
    }

    group.add(segGroup);
  }

  const junctions: JunctionSpec[] = [];
  for (const node of rawNodes) {
    if (node.kind === "terminal") continue;
    const connected = segments.filter((s) => s.fromId === node.id || s.toId === node.id);
    if (connected.length < 2) continue;

    const maxRoadW = Math.max(...connected.map((s) => s.width));
    const maxWalkW = Math.max(...connected.map((s) => s.width + s.sidewalkWidth * 2));
    const radius = maxRoadW * 0.52;

    junctions.push({
      id: `junc_${node.id}`,
      nodeId: node.id,
      x: node.x,
      z: node.z,
      radius,
      segmentIds: connected.map((c) => c.id),
    });

    const jWalk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(maxWalkW * 0.52, maxWalkW * 0.54, 0.062, 18)),
      mats.sidewalkConcrete
    );
    jWalk.position.set(node.x, 0.031, node.z);
    jWalk.receiveShadow = true;
    group.add(jWalk);

    const jRoad = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius * 1.02, 0.092, 18)),
      mats.asphaltRoad
    );
    jRoad.position.set(node.x, 0.046, node.z);
    jRoad.receiveShadow = true;
    group.add(jRoad);
  }

  return {
    cellSize: PROVISIONAL_CELL_SIZE,
    gridDim: GRID_DIM,
    nodes: rawNodes,
    segments,
    junctions,
    group,
    dispose: () => geometries.forEach((g) => g.dispose()),
  };
}