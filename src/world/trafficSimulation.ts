import { getRegisteredBusStopSegmentIds } from "../state/cityStore";
import {
  analyzeRoadNetwork,
  getEdgeEndpoints,
  makeRoadNodeKey,
  ROAD_CELL_SIZE,
  roadNodeToWorld,
  type RoadNetworkAnalysis,
} from "../state/roadNetwork";
import type { CityRegionState, RoadCategory } from "../types/city";

export type VehicleKind = "pickup" | "scooter" | "bus" | "tram";
export type SignalColor = "green" | "yellow" | "red";

export interface DirectedRoadEdge {
  edgeId: string;
  segId: string;
  category: RoadCategory;
  orientation: "h" | "v";
  fromKey: string;
  toKey: string;
  fromR: number;
  fromC: number;
  toR: number;
  toC: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  fx: number;
  fz: number;
  rightX: number;
  rightZ: number;
  yaw: number;
  length: number;
}

export interface BusStopSpot {
  id: string;
  segId: string;
  edgeId: string;
  distAlong: number;
  x: number;
  z: number;
  curbX: number;
  curbZ: number;
  yaw: number;
  label: string;
}

export interface TrafficSignalIntersection {
  nodeKey: string;
  rLine: number;
  cLine: number;
  x: number;
  z: number;
  isFourWay: boolean;
}

export interface TrafficVehicleState {
  id: string;
  kind: VehicleKind;
  edgeId: string;
  nextEdgeId: string | null;
  distAlong: number;
  speed: number;
  maxSpeed: number;
  vehicleLength: number;
  laneOffset: number;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  dwellTimer: number;
  lastStoppedBusStopId: string | null;
  stopCooldown: number;
  active: boolean;
  waitingAtLight: boolean;
  waitingInTraffic: boolean;
  dwellingAtBusStop: boolean;
  turnSeed: number;
}

export interface TrafficNetworkGraph {
  edgesById: Map<string, DirectedRoadEdge>;
  outgoingByNode: Map<string, DirectedRoadEdge[]>;
  signalNodes: Map<string, TrafficSignalIntersection>;
  busStopsByEdgeId: Map<string, BusStopSpot>;
  busStops: BusStopSpot[];
  orderedEdges: DirectedRoadEdge[];
}

export interface TrafficSimulationState {
  simTime: number;
  graph: TrafficNetworkGraph;
  vehicles: TrafficVehicleState[];
  nextVehicleSeq: number;
}

export interface TrafficStepModifiers {
  transitReliability?: number;
  protestActive?: boolean;
  weather?: CityRegionState["environment"]["weather"];
  powerDeficit?: boolean;
}

const SIGNAL_CYCLE_SEC = 14.0;
const MIN_FOLLOWING_CLEARANCE = 2.4;

function getVehicleDimensions(kind: VehicleKind): {
  length: number;
  baseSpeed: number;
  laneOffset: number;
} {
  switch (kind) {
    case "bus":
      return { length: 4.9, baseSpeed: 12.2, laneOffset: 1.55 };
    case "tram":
      return { length: 5.6, baseSpeed: 14.5, laneOffset: 0.0 };
    case "scooter":
      return { length: 1.9, baseSpeed: 14.2, laneOffset: 1.35 };
    case "pickup":
    default:
      return { length: 3.4, baseSpeed: 12.8, laneOffset: 1.45 };
  }
}

export function normalizeAngleDelta(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function getIntersectionLightState(
  nodeKey: string,
  simTime: number
): { ns: SignalColor; ew: SignalColor } {
  const parts = nodeKey.split(",");
  const r = Number(parts[0]) || 0;
  const c = Number(parts[1]) || 0;
  const phaseOffset = (((r * 3 + c * 5) % 4) + 4) % 4;
  const t = (((simTime + phaseOffset * 3.5) % SIGNAL_CYCLE_SEC) + SIGNAL_CYCLE_SEC) % SIGNAL_CYCLE_SEC;

  if (t < 5.2) return { ns: "green", ew: "red" };
  if (t < 6.6) return { ns: "yellow", ew: "red" };
  if (t < 7.0) return { ns: "red", ew: "red" };
  if (t < 12.2) return { ns: "red", ew: "green" };
  if (t < 13.6) return { ns: "red", ew: "yellow" };
  return { ns: "red", ew: "red" };
}

export function buildTrafficNetworkGraph(
  region: CityRegionState,
  analysis?: RoadNetworkAnalysis
): TrafficNetworkGraph {
  const roadAnalysis = analysis ?? analyzeRoadNetwork(region.grid, region.roads);
  const activeIds =
    roadAnalysis.connectedSegmentIds.size > 0
      ? roadAnalysis.connectedSegmentIds
      : new Set(roadAnalysis.segmentsById.keys());

  const edgesById = new Map<string, DirectedRoadEdge>();
  const outgoingByNode = new Map<string, DirectedRoadEdge[]>();
  const orderedEdges: DirectedRoadEdge[] = [];

  const sortedSegIds = Array.from(activeIds).sort();
  for (const segId of sortedSegIds) {
    const seg = roadAnalysis.segmentsById.get(segId);
    if (!seg) continue;
    const [a, b] = getEdgeEndpoints(seg);
    const pA = roadNodeToWorld(a.rLine, a.cLine);
    const pB = roadNodeToWorld(b.rLine, b.cLine);
    const keyA = makeRoadNodeKey(a.rLine, a.cLine);
    const keyB = makeRoadNodeKey(b.rLine, b.cLine);

    const pushDir = (
      dirTag: "fwd" | "rev",
      fromCoord: typeof a,
      toCoord: typeof b,
      fromK: string,
      toK: string,
      sx: number,
      sz: number,
      ex: number,
      ez: number
    ) => {
      const dx = ex - sx;
      const dz = ez - sz;
      const length = Math.hypot(dx, dz) || ROAD_CELL_SIZE;
      const fx = dx / length;
      const fz = dz / length;
      // Right-hand perpendicular in XZ plane when +Y is up: forward x up = (-fz, fx)
      const rightX = -fz;
      const rightZ = fx;
      const yaw = Math.atan2(fx, fz);
      const edge: DirectedRoadEdge = {
        edgeId: `${segId}:${dirTag}`,
        segId,
        category: seg.category,
        orientation: seg.orientation,
        fromKey: fromK,
        toKey: toK,
        fromR: fromCoord.rLine,
        fromC: fromCoord.cLine,
        toR: toCoord.rLine,
        toC: toCoord.cLine,
        startX: sx,
        startZ: sz,
        endX: ex,
        endZ: ez,
        fx,
        fz,
        rightX,
        rightZ,
        yaw,
        length,
      };
      edgesById.set(edge.edgeId, edge);
      orderedEdges.push(edge);
      const list = outgoingByNode.get(fromK);
      if (list) list.push(edge);
      else outgoingByNode.set(fromK, [edge]);
    };

    pushDir("fwd", a, b, keyA, keyB, pA.x, pA.z, pB.x, pB.z);
    pushDir("rev", b, a, keyB, keyA, pB.x, pB.z, pA.x, pA.z);
  }

  const signalNodes = new Map<string, TrafficSignalIntersection>();
  roadAnalysis.nodes.forEach((node, key) => {
    if (node.junctionKind === "four_way" || node.junctionKind === "t_junction") {
      const w = roadNodeToWorld(node.rLine, node.cLine);
      signalNodes.set(key, {
        nodeKey: key,
        rLine: node.rLine,
        cLine: node.cLine,
        x: w.x,
        z: w.z,
        isFourWay: node.junctionKind === "four_way",
      });
    }
  });

  // Collect bus stops ONLY from connected transit hubs and player-placed busStopSegmentIds
  const busStopsByEdgeId = new Map<string, BusStopSpot>();
  const busStops: BusStopSpot[] = [];
  const usedSegStops = new Set<string>();

  const registerStopOnSeg = (segId: string, label: string, preferFwd = true) => {
    if (usedSegStops.has(segId)) return;
    const edge =
      edgesById.get(`${segId}:${preferFwd ? "fwd" : "rev"}`) ??
      edgesById.get(`${segId}:fwd`) ??
      edgesById.get(`${segId}:rev`);
    if (!edge) return;
    usedSegStops.add(segId);
    const distAlong = edge.length * 0.5;
    const stopX = edge.startX + edge.fx * distAlong + edge.rightX * 1.55;
    const stopZ = edge.startZ + edge.fz * distAlong + edge.rightZ * 1.55;
    const curbX = edge.startX + edge.fx * distAlong + edge.rightX * 3.45;
    const curbZ = edge.startZ + edge.fz * distAlong + edge.rightZ * 3.45;
    const spot: BusStopSpot = {
      id: `stop_${edge.edgeId}`,
      segId,
      edgeId: edge.edgeId,
      distAlong,
      x: stopX,
      z: stopZ,
      curbX,
      curbZ,
      yaw: edge.yaw,
      label,
    };
    busStopsByEdgeId.set(edge.edgeId, spot);
    busStops.push(spot);
  };

  const hubAdjacentIds = new Set<string>();
  for (const b of region.grid) {
    if (!b.unlocked || b.facility !== "transit_hub") continue;
    [
      `H:${b.row}:${b.col}`,
      `H:${b.row + 1}:${b.col}`,
      `V:${b.col}:${b.row}`,
      `V:${b.col + 1}:${b.row}`,
    ].forEach((id) => hubAdjacentIds.add(id));
  }

  const registeredIds = getRegisteredBusStopSegmentIds(region, roadAnalysis);
  let customIdx = 1;
  for (const segId of registeredIds) {
    const seg = roadAnalysis.segmentsById.get(segId);
    if (!seg) continue;
    const label = hubAdjacentIds.has(segId)
      ? "Transit Hub Stop"
      : `Bus Stop ${customIdx++}`;
    registerStopOnSeg(segId, label, (seg.line + seg.pos) % 2 === 0);
  }

  return {
    edgesById,
    outgoingByNode,
    signalNodes,
    busStopsByEdgeId,
    busStops,
    orderedEdges,
  };
}

export function computeDesiredFleetCounts(region: CityRegionState): Record<VehicleKind, number> {
  const purchasedBuses = Math.max(
    0,
    region.purchasedBuses ?? region.transit?.purchasedBuses ?? 0
  );
  const hubLevels = region.grid
    .filter((b) => b.unlocked && b.facility === "transit_hub")
    .reduce((sum, b) => sum + (b.facilityLevel ?? 1), 0);

  const pickupCount = region.tier >= 3 ? 5 : 4;
  const scooterCount = region.tier >= 2 ? 3 : 2;
  const hasTransitService =
    purchasedBuses > 0 || region.upgrades.transit >= 1 || hubLevels > 0;
  const busCount = hasTransitService
    ? Math.min(
        12,
        Math.max(purchasedBuses, region.upgrades.transit >= 1 ? 1 : 0) +
          (region.upgrades.transit >= 2 ? 1 : 0) +
          Math.min(2, hubLevels)
      )
    : 0;
  const tramCount =
    region.upgrades.transit >= 4 ? 2 : region.upgrades.transit >= 3 ? 1 : 0;

  return {
    pickup: pickupCount,
    scooter: scooterCount,
    bus: busCount,
    tram: tramCount,
  };
}

function chooseEdgeForSpawn(
  kind: VehicleKind,
  graph: TrafficNetworkGraph,
  index: number
): DirectedRoadEdge | null {
  if (graph.orderedEdges.length === 0) return null;

  let pool = graph.orderedEdges;
  if (kind === "tram") {
    const tramEdges = pool.filter(
      (e) => e.category === "transit" || e.category === "boulevard"
    );
    if (tramEdges.length > 0) pool = tramEdges;
  } else if (kind === "bus") {
    const busEdges = pool.filter(
      (e) => e.category !== "local"
    );
    if (busEdges.length > 0) pool = busEdges;
  }

  return pool[index % pool.length] ?? null;
}

export function chooseNextOutgoingEdge(
  kind: VehicleKind,
  currentEdge: DirectedRoadEdge,
  graph: TrafficNetworkGraph,
  turnSeed: number
): DirectedRoadEdge | null {
  const candidates = graph.outgoingByNode.get(currentEdge.toKey) ?? [];
  if (candidates.length === 0) return null;

  const nonReverse = candidates.filter((c) => c.toKey !== currentEdge.fromKey);
  const pool = nonReverse.length > 0 ? nonReverse : candidates;

  if (kind === "tram") {
    const preferred = pool.filter(
      (c) => c.category === "transit" || c.category === "boulevard"
    );
    const activePool = preferred.length > 0 ? preferred : pool;
    // Trams prefer continuing straight if available
    const straight = activePool.find((c) => c.orientation === currentEdge.orientation);
    if (straight) return straight;
    return activePool[turnSeed % activePool.length] ?? activePool[0];
  }

  if (kind === "bus") {
    const busPriority = pool.filter(
      (c) => c.category === "transit" || c.category === "boulevard" || c.category === "collector"
    );
    const activePool = busPriority.length > 0 ? busPriority : pool;
    return activePool[turnSeed % activePool.length] ?? activePool[0];
  }

  return pool[turnSeed % pool.length] ?? pool[0];
}

function updateVehicleWorldCoords(
  v: TrafficVehicleState,
  edge: DirectedRoadEdge,
  dt?: number
) {
  const offset = v.kind === "tram" ? 0 : v.laneOffset;
  const targetX = edge.startX + edge.fx * v.distAlong + edge.rightX * offset;
  const targetZ = edge.startZ + edge.fz * v.distAlong + edge.rightZ * offset;
  if (dt && dt > 0) {
    const posAlpha = 1 - Math.exp(-13.5 * dt);
    const dx = targetX - v.x;
    const dz = targetZ - v.z;
    const stepX = dx * posAlpha;
    const stepZ = dz * posAlpha;
    const stepDist = Math.hypot(stepX, stepZ);
    const maxStep = Math.max(1.25, v.maxSpeed * dt * 1.65);
    if (stepDist > maxStep && stepDist > 1e-6) {
      const scale = maxStep / stepDist;
      v.x += stepX * scale;
      v.z += stepZ * scale;
    } else {
      v.x += stepX;
      v.z += stepZ;
    }
  } else {
    v.x = targetX;
    v.z = targetZ;
  }
  v.targetYaw = edge.yaw;
}

function createTrafficVehicle(
  id: string,
  kind: VehicleKind,
  edge: DirectedRoadEdge,
  distAlong: number,
  graph: TrafficNetworkGraph,
  seed: number
): TrafficVehicleState {
  const dims = getVehicleDimensions(kind);
  const next = chooseNextOutgoingEdge(kind, edge, graph, seed + 1);
  const v: TrafficVehicleState = {
    id,
    kind,
    edgeId: edge.edgeId,
    nextEdgeId: next?.edgeId ?? null,
    distAlong,
    speed: dims.baseSpeed * 0.65,
    maxSpeed: dims.baseSpeed,
    vehicleLength: dims.length,
    laneOffset: dims.laneOffset,
    x: 0,
    z: 0,
    yaw: edge.yaw,
    targetYaw: edge.yaw,
    dwellTimer: 0,
    lastStoppedBusStopId: null,
    stopCooldown: 0,
    active: true,
    waitingAtLight: false,
    waitingInTraffic: false,
    dwellingAtBusStop: false,
    turnSeed: seed,
  };
  updateVehicleWorldCoords(v, edge);
  return v;
}

export function createTrafficSimulation(
  region: CityRegionState,
  analysis?: RoadNetworkAnalysis
): TrafficSimulationState {
  const graph = buildTrafficNetworkGraph(region, analysis);
  const counts = computeDesiredFleetCounts(region);
  const vehicles: TrafficVehicleState[] = [];
  let seq = 1;

  const kinds: VehicleKind[] = ["pickup", "scooter", "bus", "tram"];
  const edgeUsedOffsets = new Map<string, number>();

  for (const kind of kinds) {
    const count = counts[kind];
    for (let i = 0; i < count; i++) {
      const edge = chooseEdgeForSpawn(kind, graph, seq * 3 + i * 5);
      if (!edge) continue;
      const prevCountOnEdge = edgeUsedOffsets.get(edge.edgeId) ?? 0;
      edgeUsedOffsets.set(edge.edgeId, prevCountOnEdge + 1);
      // Stagger initial distance along edge to guarantee non-overlapping spawn
      const distAlong = Math.max(
        3.5,
        Math.min(edge.length - 5.5, 5.0 + prevCountOnEdge * 9.5)
      );
      vehicles.push(
        createTrafficVehicle(`veh_${kind}_${seq}`, kind, edge, distAlong, graph, seq * 7 + i)
      );
      seq++;
    }
  }

  return {
    simTime: 0,
    graph,
    vehicles,
    nextVehicleSeq: seq,
  };
}

export function syncTrafficNetworkAndFleet(
  sim: TrafficSimulationState,
  region: CityRegionState,
  analysis?: RoadNetworkAnalysis
): void {
  const nextGraph = buildTrafficNetworkGraph(region, analysis);
  sim.graph = nextGraph;

  const desired = computeDesiredFleetCounts(region);
  const kept: TrafficVehicleState[] = [];
  const countsByKind: Record<VehicleKind, number> = {
    pickup: 0,
    scooter: 0,
    bus: 0,
    tram: 0,
  };

  for (const v of sim.vehicles) {
    if (countsByKind[v.kind] >= desired[v.kind]) continue;
    let edge: DirectedRoadEdge | undefined = nextGraph.edgesById.get(v.edgeId);
    if (!edge) {
      edge = chooseEdgeForSpawn(v.kind, nextGraph, sim.nextVehicleSeq++) ?? undefined;
      if (!edge) continue;
      v.edgeId = edge.edgeId;
      v.distAlong = Math.min(edge.length - 4, 6);
      v.yaw = edge.yaw;
      v.nextEdgeId = chooseNextOutgoingEdge(v.kind, edge, nextGraph, v.turnSeed)?.edgeId ?? null;
    } else if (!v.nextEdgeId || !nextGraph.edgesById.has(v.nextEdgeId)) {
      v.nextEdgeId = chooseNextOutgoingEdge(v.kind, edge, nextGraph, v.turnSeed)?.edgeId ?? null;
    }
    updateVehicleWorldCoords(v, edge);
    kept.push(v);
    countsByKind[v.kind]++;
  }

  const kinds: VehicleKind[] = ["pickup", "scooter", "bus", "tram"];
  for (const kind of kinds) {
    while (countsByKind[kind] < desired[kind] && nextGraph.orderedEdges.length > 0) {
      const candidateIdx = sim.nextVehicleSeq * 3 + countsByKind[kind] * 5;
      const candidateEdge = chooseEdgeForSpawn(kind, nextGraph, candidateIdx);
      if (!candidateEdge) break;

      // Pick a clear spot near edge start away from existing vehicles
      const occupiedStart = kept.some(
        (other) => other.edgeId === candidateEdge.edgeId && other.distAlong < 11
      );
      const spawnDist = occupiedStart ? candidateEdge.length * 0.55 : 4.5;
      const seq = sim.nextVehicleSeq++;
      kept.push(
        createTrafficVehicle(`veh_${kind}_${seq}`, kind, candidateEdge, spawnDist, nextGraph, seq * 11)
      );
      countsByKind[kind]++;
    }
  }

  sim.vehicles = kept;
}

export function stepTrafficSimulation(
  sim: TrafficSimulationState,
  dtRaw: number,
  modifiers: TrafficStepModifiers = {}
): void {
  const dt = Math.max(0, Math.min(0.1, dtRaw));
  if (dt <= 0 || sim.graph.orderedEdges.length === 0) return;

  sim.simTime += dt;

  const reliabilityScale =
    0.68 + 0.32 * (Math.max(0, Math.min(100, modifiers.transitReliability ?? 65)) / 100);
  const protestScale = modifiers.protestActive ? 0.58 : 1.0;
  const w = modifiers.weather ?? "clear";
  const weatherScale =
    w === "storm" || w === "flooding" ? 0.52 : w === "rain" ? 0.8 : 1.0;
  const speedModifier = reliabilityScale * protestScale * weatherScale;

  // Spatial bucket lookup per edge for O(1) following-distance checks
  const vehiclesByEdge = new Map<string, TrafficVehicleState[]>();
  for (const v of sim.vehicles) {
    const bucket = vehiclesByEdge.get(v.edgeId);
    if (bucket) bucket.push(v);
    else vehiclesByEdge.set(v.edgeId, [v]);
  }
  vehiclesByEdge.forEach((list) => {
    list.sort((a, b) => a.distAlong - b.distAlong);
  });

  for (const v of sim.vehicles) {
    const edge = sim.graph.edgesById.get(v.edgeId);
    if (!edge) {
      v.active = false;
      continue;
    }

    if (v.kind === "tram" && modifiers.powerDeficit) {
      v.active = false;
      v.speed = 0;
      continue;
    }
    v.active = true;

    v.waitingAtLight = false;
    v.waitingInTraffic = false;
    v.dwellingAtBusStop = false;

    if (v.stopCooldown > 0) {
      v.stopCooldown = Math.max(0, v.stopCooldown - dt);
    }

    // Smooth yaw toward current edge direction
    const yawDiff = normalizeAngleDelta(v.targetYaw, v.yaw);
    const turnAlpha = 1 - Math.exp(-10.5 * dt);
    v.yaw += yawDiff * turnAlpha;

    // 1. Handle active bus dwell at bus stop
    if (v.kind === "bus" && v.dwellTimer > 0) {
      v.dwellTimer = Math.max(0, v.dwellTimer - dt);
      v.speed = 0;
      v.dwellingAtBusStop = true;
      updateVehicleWorldCoords(v, edge, dt);
      continue;
    }

    let targetMaxSpeed = v.maxSpeed * speedModifier;
    let closestAheadDistGap = Infinity;

    // 2. Same-edge vehicle-ahead detection (matching lane direction)
    const edgeList = vehiclesByEdge.get(v.edgeId) ?? [];
    for (const other of edgeList) {
      if (other.id === v.id || !other.active) continue;
      // Ignore opposing-direction vehicles (Wait: vehiclesByEdge uses directed edgeId, so all are same direction!
      // Only exempt scooter-vs-tram if tram tracks exist strictly centered while scooter uses right lane? Wait: keep safety check across all non-tram on lane, or different lanes.)
      if ((v.kind === "tram") !== (other.kind === "tram")) continue;
      const centerDelta = other.distAlong - v.distAlong;
      if (centerDelta <= 0) continue;
      const minGap = v.vehicleLength * 0.5 + other.vehicleLength * 0.5 + MIN_FOLLOWING_CLEARANCE;
      const gap = centerDelta - minGap;
      if (gap < closestAheadDistGap) {
        closestAheadDistGap = gap;
      }
      break; // sorted ascending, first one ahead is nearest
    }

    // 3. Look ahead onto chosen next outgoing edge so vehicles don't pile onto intersection exits
    const nextEdge = v.nextEdgeId ? sim.graph.edgesById.get(v.nextEdgeId) : null;
    if (nextEdge && edge.length - v.distAlong < 10.5) {
      const nextList = vehiclesByEdge.get(nextEdge.edgeId) ?? [];
      for (const other of nextList) {
        if (!other.active) continue;
        if ((v.kind === "tram") !== (other.kind === "tram")) continue;
        const centerDelta = edge.length - v.distAlong + other.distAlong;
        const minGap = v.vehicleLength * 0.5 + other.vehicleLength * 0.5 + MIN_FOLLOWING_CLEARANCE;
        const gap = centerDelta - minGap;
        if (gap < closestAheadDistGap) {
          closestAheadDistGap = gap;
        }
        break;
      }
    }

    // 4. Intersection traffic signal stop line check
    const sigNode = sim.graph.signalNodes.get(edge.toKey);
    if (sigNode) {
      const light = getIntersectionLightState(sigNode.nodeKey, sim.simTime);
      const facingColor = edge.orientation === "h" ? light.ew : light.ns;
      const stopLineDist = Math.max(4, edge.length - 4.2);
      const distToStop = stopLineDist - v.distAlong;
      // Stop on red or yellow when approaching before having crossed the stop line
      if ((facingColor === "red" || facingColor === "yellow") && distToStop >= -0.6 && distToStop <= 9.5) {
        v.waitingAtLight = true;
        if (distToStop <= 0.65) {
          targetMaxSpeed = 0;
        } else {
          const brakeRatio = Math.max(0, (distToStop - 0.55) / 9.0);
          const brakeSpeed = Math.min(targetMaxSpeed, brakeRatio * v.maxSpeed * 0.88);
          targetMaxSpeed = Math.min(targetMaxSpeed, Math.max(0, brakeSpeed));
        }
      }
    }

    // 5. Bus stop check for buses
    if (v.kind === "bus" && v.stopCooldown <= 0) {
      const stop = sim.graph.busStopsByEdgeId.get(edge.edgeId);
      if (stop && stop.id !== v.lastStoppedBusStopId) {
        const distToStop = stop.distAlong - v.distAlong;
        if (distToStop >= -0.4 && distToStop <= 8.0) {
          if (distToStop <= 0.45) {
            v.distAlong = stop.distAlong;
            v.speed = 0;
            v.dwellTimer = 1.8;
            v.dwellingAtBusStop = true;
            v.lastStoppedBusStopId = stop.id;
            v.stopCooldown = 4.0;
            updateVehicleWorldCoords(v, edge, dt);
            continue;
          } else {
            const approachSpeed = Math.max(2.0, (distToStop / 8.0) * v.maxSpeed * 0.75);
            targetMaxSpeed = Math.min(targetMaxSpeed, approachSpeed);
          }
        }
      }
    }

    // 6. Apply traffic-ahead braking/stopping cap
    if (Number.isFinite(closestAheadDistGap)) {
      if (closestAheadDistGap <= 0.1) {
        targetMaxSpeed = 0;
        v.waitingInTraffic = true;
      } else if (closestAheadDistGap < 9.0) {
        const followCap = (closestAheadDistGap / 9.0) * v.maxSpeed * speedModifier;
        if (followCap < targetMaxSpeed) {
          targetMaxSpeed = followCap;
          if (closestAheadDistGap < 2.5) v.waitingInTraffic = true;
        }
      }
    }

    // Smooth acceleration / braking
    const accelRate = 11.5;
    const decelRate = 26.0;
    if (v.speed < targetMaxSpeed) {
      v.speed = Math.min(targetMaxSpeed, v.speed + accelRate * dt);
    } else if (v.speed > targetMaxSpeed) {
      v.speed = Math.max(targetMaxSpeed, v.speed - decelRate * dt);
    }

    // Advance along edge and enforce hard non-overlap clamp
    let nextDist = v.distAlong + v.speed * dt;
    if (Number.isFinite(closestAheadDistGap) && v.speed * dt > closestAheadDistGap) {
      nextDist = v.distAlong + Math.max(0, closestAheadDistGap);
      if (closestAheadDistGap <= 0.15) v.speed = 0;
    }

    // Transition cleanly to next connected edge at destination node (no map-edge teleporting!)
    if (nextDist >= edge.length) {
      const overshoot = Math.max(0, nextDist - edge.length);
      const chosenNext =
        (v.nextEdgeId ? sim.graph.edgesById.get(v.nextEdgeId) : null) ??
        chooseNextOutgoingEdge(v.kind, edge, sim.graph, v.turnSeed);
      if (chosenNext) {
        v.turnSeed = (v.turnSeed + 3) % 997;
        v.edgeId = chosenNext.edgeId;
        v.distAlong = Math.min(chosenNext.length * 0.4, overshoot);
        v.lastStoppedBusStopId =
          sim.graph.busStopsByEdgeId.get(chosenNext.edgeId)?.id === v.lastStoppedBusStopId
            ? null
            : v.lastStoppedBusStopId;
        const afterNext = chooseNextOutgoingEdge(v.kind, chosenNext, sim.graph, v.turnSeed + 1);
        v.nextEdgeId = afterNext?.edgeId ?? null;
        updateVehicleWorldCoords(v, chosenNext, dt);
      } else {
        v.distAlong = Math.max(0, edge.length - 1);
        v.speed = 0;
        updateVehicleWorldCoords(v, edge, dt);
      }
    } else {
      v.distAlong = nextDist;
      updateVehicleWorldCoords(v, edge, dt);
    }
  }
}
