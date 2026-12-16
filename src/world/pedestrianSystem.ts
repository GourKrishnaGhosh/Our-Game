import type { CityRegionState } from "../types/city";
import { gridCellCenter, PROVISIONAL_CELL_SIZE } from "./StreetNetwork";

export interface PedNode {
  id: string;
  x: number;
  z: number;
  kind: "plaza" | "sidewalk" | "destination";
  neighbors: string[];
}

export interface PedestrianAgentState {
  id: string;
  x: number;
  z: number;
  yaw: number;
  currentNodeId: string;
  targetNodeId: string;
  destinationQueue: string[];
  speed: number;
  walkPhase: number;
  waitTimer: number;
  isWaiting: boolean;
  crossingRoad: boolean;
}

const BLOCK_SIZE = PROVISIONAL_CELL_SIZE;
const SIDEWALK_INSET = 10.15; // Sits along parcel concrete apron edge, cleanly off asphalt
const ROAD_HALF_WIDTH = 3.1;

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(bx - ax, bz - az);
}

/**
 * Builds a connected pedestrian walkway graph across the central Civic Plaza
 * and the sidewalk perimeters of unlocked built neighborhoods & parks.
 */
export function buildPedestrianGraph(region: CityRegionState): {
  nodes: Map<string, PedNode>;
  destinationIds: string[];
} {
  const nodes = new Map<string, PedNode>();
  const destinationIds: string[] = [];

  const addNode = (id: string, x: number, z: number, kind: PedNode["kind"]) => {
    if (!nodes.has(id)) {
      nodes.set(id, { id, x, z, kind, neighbors: [] });
    }
    if (kind === "destination" || kind === "plaza") {
      if (!destinationIds.includes(id)) destinationIds.push(id);
    }
  };

  const connect = (aId: string, bId: string) => {
    const a = nodes.get(aId);
    const b = nodes.get(bId);
    if (!a || !b || aId === bId) return;
    if (!a.neighbors.includes(bId)) a.neighbors.push(bId);
    if (!b.neighbors.includes(aId)) b.neighbors.push(aId);
  };

  // 1. Central Plaza promenade rings (completely car-free, safely outside fountain radius 4.2)
  const plazaRing: Array<[string, number, number]> = [
    ["plaza_nw", -11.2, -11.2],
    ["plaza_n", 0, -11.2],
    ["plaza_ne", 11.2, -11.2],
    ["plaza_e", 11.2, 0],
    ["plaza_se", 11.2, 11.2],
    ["plaza_s", 0, 11.2],
    ["plaza_sw", -11.2, 11.2],
    ["plaza_w", -11.2, 0],
  ];
  plazaRing.forEach(([id, x, z]) => addNode(id, x, z, "plaza"));
  for (let i = 0; i < plazaRing.length; i++) {
    connect(plazaRing[i][0], plazaRing[(i + 1) % plazaRing.length][0]);
  }

  const outerPlaza: Array<[string, number, number]> = [
    ["outer_nw", -24.15, -24.15],
    ["outer_n", 0, -24.15],
    ["outer_ne", 24.15, -24.15],
    ["outer_e", 24.15, 0],
    ["outer_se", 24.15, 24.15],
    ["outer_s", 0, 24.15],
    ["outer_sw", -24.15, 24.15],
    ["outer_w", -24.15, 0],
  ];
  outerPlaza.forEach(([id, x, z]) => addNode(id, x, z, "sidewalk"));
  for (let i = 0; i < outerPlaza.length; i++) {
    connect(outerPlaza[i][0], outerPlaza[(i + 1) % outerPlaza.length][0]);
  }
  // Connect cardinal plaza gates cleanly
  connect("plaza_n", "outer_n");
  connect("plaza_e", "outer_e");
  connect("plaza_s", "outer_s");
  connect("plaza_w", "outer_w");

  // 2. Sidewalk loops around unlocked outer blocks (adjacent to ±28 boulevards and inner ring)
  const builtBlocks = region.grid.filter(
    (b) =>
      b.unlocked &&
      b.quarter !== "civic_square" &&
      b.facility !== "none" &&
      Math.max(Math.abs(b.row - 5.5), Math.abs(b.col - 5.5)) <= 3.5
  );

  for (const block of builtBlocks) {
    const { x, z } = gridCellCenter(block.row, block.col, BLOCK_SIZE);
    const prefix = `b_${block.row}_${block.col}`;
    const corners: Array<[string, number, number, PedNode["kind"]]> = [
      [`${prefix}_nw`, x - SIDEWALK_INSET, z - SIDEWALK_INSET, "sidewalk"],
      [`${prefix}_ne`, x + SIDEWALK_INSET, z - SIDEWALK_INSET, "sidewalk"],
      [`${prefix}_se`, x + SIDEWALK_INSET, z + SIDEWALK_INSET, "destination"],
      [`${prefix}_sw`, x - SIDEWALK_INSET, z + SIDEWALK_INSET, "sidewalk"],
    ];
    corners.forEach(([id, cx, cz, kind]) => addNode(id, cx, cz, kind));
    connect(`${prefix}_nw`, `${prefix}_ne`);
    connect(`${prefix}_ne`, `${prefix}_se`);
    connect(`${prefix}_se`, `${prefix}_sw`);
    connect(`${prefix}_sw`, `${prefix}_nw`);
  }

  // 3. Connect adjacent sidewalk corners via orthogonal crosswalks ONLY (never diagonal across roads!)
  const nodeList = Array.from(nodes.values());
  for (let i = 0; i < nodeList.length; i++) {
    const a = nodeList[i];
    if (a.kind === "plaza") continue;
    for (let j = i + 1; j < nodeList.length; j++) {
      const b = nodeList[j];
      if (b.kind === "plaza") continue;
      const dx = Math.abs(b.x - a.x);
      const dz = Math.abs(b.z - a.z);
      // Orthogonal crosswalk jump (~7.7 units across road/sidewalk gap) or short sidewalk bridge (~7.7)
      const isHorizontalCross = dz < 0.8 && dx > 4.0 && dx <= 9.2;
      const isVerticalCross = dx < 0.8 && dz > 4.0 && dz <= 9.2;
      if (isHorizontalCross || isVerticalCross) {
        connect(a.id, b.id);
      }
    }
  }

  return { nodes, destinationIds };
}

function findPathBfs(
  nodes: Map<string, PedNode>,
  startId: string,
  goalId: string
): string[] {
  if (startId === goalId) return [];
  const visited = new Set<string>([startId]);
  const parent = new Map<string, string>();
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const node = nodes.get(curr);
    if (!node) continue;
    for (const nextId of node.neighbors) {
      if (visited.has(nextId)) continue;
      visited.add(nextId);
      parent.set(nextId, curr);
      if (nextId === goalId) {
        const path: string[] = [];
        let trace: string | undefined = goalId;
        while (trace && trace !== startId) {
          path.unshift(trace);
          trace = parent.get(trace);
        }
        return path;
      }
      queue.push(nextId);
    }
  }
  return [];
}

function isSegmentCrossingRoad(ax: number, az: number, bx: number, bz: number): boolean {
  const midX = (ax + bx) * 0.5;
  const midZ = (az + bz) * 0.5;
  // Exclude central car-free civic square (-24..+24)
  if (Math.abs(midX) < 24.5 && Math.abs(midZ) < 24.5) return false;
  const modX = Math.abs(midX % BLOCK_SIZE);
  const modZ = Math.abs(midZ % BLOCK_SIZE);
  const nearRoadLineX = modX < ROAD_HALF_WIDTH || modX > BLOCK_SIZE - ROAD_HALF_WIDTH;
  const nearRoadLineZ = modZ < ROAD_HALF_WIDTH || modZ > BLOCK_SIZE - ROAD_HALF_WIDTH;
  return nearRoadLineX || nearRoadLineZ;
}

export function createPedestrianAgents(
  region: CityRegionState,
  count = 18
): {
  graph: { nodes: Map<string, PedNode>; destinationIds: string[] };
  agents: PedestrianAgentState[];
} {
  const graph = buildPedestrianGraph(region);
  const nodeIds = Array.from(graph.nodes.keys());
  const dests = graph.destinationIds.length > 0 ? graph.destinationIds : nodeIds;
  const agents: PedestrianAgentState[] = [];

  for (let i = 0; i < count; i++) {
    const startId = dests[i % dests.length];
    const startNode = graph.nodes.get(startId)!;
    const goalId = dests[(i * 5 + 3) % dests.length];
    const path = findPathBfs(graph.nodes, startId, goalId);
    const nextId = path[0] ?? startNode.neighbors[0] ?? startId;
    const nextNode = graph.nodes.get(nextId) ?? startNode;

    agents.push({
      id: `ped_${i}`,
      x: startNode.x,
      z: startNode.z,
      yaw: Math.atan2(nextNode.x - startNode.x, nextNode.z - startNode.z),
      currentNodeId: startId,
      targetNodeId: nextId,
      destinationQueue: path.slice(1),
      speed: 3.1 + (i % 4) * 0.45,
      walkPhase: (i % 6) * (Math.PI / 3),
      waitTimer: 0,
      isWaiting: false,
      crossingRoad: false,
    });
  }

  return { graph, agents };
}

export interface VehicleHazard {
  x: number;
  z: number;
}

export function stepPedestrianSystem(
  agents: PedestrianAgentState[],
  graph: { nodes: Map<string, PedNode>; destinationIds: string[] },
  dt: number,
  weatherPedMult: number,
  simSpeedMultiplier = 1,
  vehicles: VehicleHazard[] = []
): void {
  if (simSpeedMultiplier <= 0 || dt <= 0 || graph.nodes.size === 0) return;

  const effectiveDt = Math.min(0.05, dt) * simSpeedMultiplier * Math.max(0.2, weatherPedMult);
  const dests = graph.destinationIds;

  for (let i = 0; i < agents.length; i++) {
    const p = agents[i];

    if (p.waitTimer > 0) {
      p.waitTimer = Math.max(0, p.waitTimer - effectiveDt);
      p.isWaiting = true;
      p.crossingRoad = false;
      continue;
    }

    const target = graph.nodes.get(p.targetNodeId);
    const current = graph.nodes.get(p.currentNodeId);
    if (!target || !current) {
      const fallbackId = dests[i % dests.length];
      const fallback = graph.nodes.get(fallbackId);
      if (fallback) {
        p.currentNodeId = fallback.id;
        p.targetNodeId = fallback.neighbors[0] ?? fallback.id;
        p.x = fallback.x;
        p.z = fallback.z;
      }
      continue;
    }

    const willCross = isSegmentCrossingRoad(current.x, current.z, target.x, target.z);
    const dToCurrent = dist2(p.x, p.z, current.x, current.z);
    const dToTarget = dist2(p.x, p.z, target.x, target.z);

    // Yield at curb before stepping onto a road crosswalk if a vehicle is near
    if (willCross && dToCurrent < 1.6) {
      let vehicleTooClose = false;
      const midX = (current.x + target.x) * 0.5;
      const midZ = (current.z + target.z) * 0.5;
      for (const veh of vehicles) {
        if (dist2(veh.x, veh.z, midX, midZ) < 10.2) {
          vehicleTooClose = true;
          break;
        }
      }
      if (vehicleTooClose) {
        p.isWaiting = true;
        p.crossingRoad = false;
        continue;
      }
    }

    p.crossingRoad = willCross && dToCurrent > 0.6 && dToTarget > 0.6;
    p.isWaiting = false;

    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const remain = Math.hypot(dx, dz);
    const step = p.speed * effectiveDt;

    if (remain <= step + 0.08) {
      p.x = target.x;
      p.z = target.z;
      p.currentNodeId = target.id;
      p.crossingRoad = false;

      if (p.destinationQueue.length > 0) {
        p.targetNodeId = p.destinationQueue.shift()!;
      } else {
        // Brief pause when arriving at a park, shop, or plaza point
        if (target.kind === "destination" || target.kind === "plaza") {
          p.waitTimer = 0.65 + ((i * 37) % 10) * 0.12;
        }
        const seedIdx = Math.abs(
          Math.round(p.x + p.z + i * 7 + p.walkPhase * 3)
        );
        const nextGoal = dests[(seedIdx + 1) % dests.length];
        const path = findPathBfs(graph.nodes, target.id, nextGoal);
        if (path.length > 0) {
          p.targetNodeId = path[0];
          p.destinationQueue = path.slice(1);
        } else if (target.neighbors.length > 0) {
          p.targetNodeId = target.neighbors[seedIdx % target.neighbors.length];
        }
      }
    } else if (remain > 0.001) {
      p.x += (dx / remain) * step;
      p.z += (dz / remain) * step;
      p.yaw = Math.atan2(dx, dz);
      p.walkPhase += effectiveDt * p.speed * 2.4;
    }
  }
}
