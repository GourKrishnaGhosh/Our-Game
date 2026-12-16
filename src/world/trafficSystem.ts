import type {
  GraphicsBuildingEntity,
  GraphicsVehicleEntity,
} from "../types/graphics";

export type VehicleKind = GraphicsVehicleEntity["vehicleType"];

export interface TransitStop {
  id: string;
  axis: "x" | "z";
  laneCoord: number;
  position: number;
}

export function buildTransitStops(
  buildings: readonly GraphicsBuildingEntity[],
  vehicles: readonly GraphicsVehicleEntity[]
): TransitStop[] {
  const stops = new Map<string, TransitStop>();
  const busRoutes = vehicles.filter(
    (vehicle) =>
      vehicle.vehicleType === "bus" || vehicle.vehicleType === "tram"
  );

  for (const building of buildings) {
    if (
      building.constructionStatus !== "built" ||
      building.facilityType !== "transit_hub"
    ) {
      continue;
    }

    for (const vehicle of busRoutes) {
      const { axis, laneCoord, roadExtent } = vehicle.route;
      const perpendicular = axis === "x" ? building.position.z : building.position.x;
      if (Math.abs(perpendicular - laneCoord) > 18) continue;

      const position = axis === "x" ? building.position.x : building.position.z;
      if (Math.abs(position) > roadExtent - 4) continue;

      const id = `${building.instanceId}:${axis}:${laneCoord}`;
      stops.set(id, { id, axis, laneCoord, position });
    }
  }

  return Array.from(stops.values());
}

export interface VehicleDimensions {
  halfLength: number;
  halfWidth: number;
}

export const VEHICLE_DIMENSIONS: Record<VehicleKind, VehicleDimensions> = {
  scooter: { halfLength: 0.9, halfWidth: 0.48 },
  pickup: { halfLength: 2.05, halfWidth: 0.95 },
  bus: { halfLength: 3.05, halfWidth: 1.05 },
  tram: { halfLength: 3.65, halfWidth: 1.0 },
};

export interface TrafficTurnArc {
  cornerX: number;
  cornerZ: number;
  startX: number;
  startZ: number;
  ctrlX: number;
  ctrlZ: number;
  endX: number;
  endZ: number;
  targetAxis: "x" | "z";
  targetLaneCoord: number;
  targetDir: 1 | -1;
  progress: number;
  duration: number;
}

export interface TrafficVehicleState {
  instanceId: string;
  kind: VehicleKind;
  axis: "x" | "z";
  laneCoord: number;
  dir: 1 | -1;
  x: number;
  z: number;
  yaw: number;
  baseSpeed: number;
  currentSpeed: number;
  roadExtent: number;
  corridor: "boulevard" | "collector";
  operationalState: GraphicsVehicleEntity["operationalState"];
  phaseOffset: number;
  turnArc: TrafficTurnArc | null;
  lastTurnCornerKey: string | null;
  stuckDuration?: number;
  dwellRemaining: number;
  lastStopId: string | null;
}

const BLOCK_SPACING = 28;

export function yawForDirection(axis: "x" | "z", dir: 1 | -1): number {
  if (axis === "x") return dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  return dir > 0 ? 0 : Math.PI;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, Math.max(0, alpha));
}

/**
 * Checks whether two vehicles' 2D oriented footprints overlap (with optional safety margin).
 */
export function checkVehiclesOverlap(
  a: Pick<TrafficVehicleState, "x" | "z" | "yaw" | "kind">,
  b: Pick<TrafficVehicleState, "x" | "z" | "yaw" | "kind">,
  margin = 0.25
): boolean {
  const dimA = VEHICLE_DIMENSIONS[a.kind];
  const dimB = VEHICLE_DIMENSIONS[b.kind];
  const dx = b.x - a.x;
  const dz = b.z - a.z;

  // Quick bounding radius reject
  const maxR =
    Math.hypot(dimA.halfLength, dimA.halfWidth) +
    Math.hypot(dimB.halfLength, dimB.halfWidth) +
    margin;
  if (dx * dx + dz * dz > maxR * maxR) return false;

  // Separating Axis Theorem on 4 normals (2 for A, 2 for B)
  // Vehicle local +Z is forward along yaw: forward = (sin(yaw), cos(yaw)), right = (cos(yaw), -sin(yaw))
  const axes: Array<[number, number]> = [
    [Math.sin(a.yaw), Math.cos(a.yaw)],
    [Math.cos(a.yaw), -Math.sin(a.yaw)],
    [Math.sin(b.yaw), Math.cos(b.yaw)],
    [Math.cos(b.yaw), -Math.sin(b.yaw)],
  ];

  const aF: [number, number] = [Math.sin(a.yaw), Math.cos(a.yaw)];
  const aR: [number, number] = [Math.cos(a.yaw), -Math.sin(a.yaw)];
  const bF: [number, number] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const bR: [number, number] = [Math.cos(b.yaw), -Math.sin(b.yaw)];

  for (const [nx, nz] of axes) {
    const projA =
      Math.abs(aF[0] * nx + aF[1] * nz) * (dimA.halfLength + margin * 0.5) +
      Math.abs(aR[0] * nx + aR[1] * nz) * (dimA.halfWidth + margin * 0.5);
    const projB =
      Math.abs(bF[0] * nx + bF[1] * nz) * (dimB.halfLength + margin * 0.5) +
      Math.abs(bR[0] * nx + bR[1] * nz) * (dimB.halfWidth + margin * 0.5);
    const dist = Math.abs(dx * nx + dz * nz);
    if (dist >= projA + projB) {
      return false;
    }
  }

  return true;
}

export function createTrafficSimulationState(
  contractVehicles: GraphicsVehicleEntity[],
  previous?: TrafficVehicleState[]
): TrafficVehicleState[] {
  const prevById = new Map<string, TrafficVehicleState>();
  for (const v of previous ?? []) {
    prevById.set(v.instanceId, v);
  }

  const states: TrafficVehicleState[] = contractVehicles.map((cv, idx) => {
    const existing = prevById.get(cv.instanceId);
    if (
      existing &&
      existing.kind === cv.vehicleType &&
      existing.roadExtent === cv.route.roadExtent
    ) {
      return {
        ...existing,
        baseSpeed: cv.route.speed,
        operationalState: cv.operationalState,
        corridor: cv.route.corridor,
        dwellRemaining: existing.dwellRemaining ?? 0,
        lastStopId: existing.lastStopId ?? null,
      };
    }

    const axis = cv.route.axis;
    const laneCoord = cv.route.laneCoord;
    const dir = cv.route.direction;
    const x = axis === "x" ? cv.position.x : laneCoord;
    const z = axis === "z" ? cv.position.z : laneCoord;
    return {
      instanceId: cv.instanceId,
      kind: cv.vehicleType,
      axis,
      laneCoord,
      dir,
      x,
      z,
      yaw: yawForDirection(axis, dir),
      baseSpeed: cv.route.speed,
      currentSpeed: cv.route.speed * 0.7,
      roadExtent: cv.route.roadExtent,
      corridor: cv.route.corridor,
      operationalState: cv.operationalState,
      phaseOffset: idx * 0.9,
      turnArc: null,
      lastTurnCornerKey: null,
      dwellRemaining: 0,
      lastStopId: null,
    };
  });

  // De-conflict any vehicles spawned overlapping each other
  const loopExtent = (v: TrafficVehicleState) => Math.max(BLOCK_SPACING, v.roadExtent);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < states.length; i++) {
      for (let j = i + 1; j < states.length; j++) {
        const a = states[i];
        const b = states[j];
        if (!checkVehiclesOverlap(a, b, 2.2)) continue;
        const dimA = VEHICLE_DIMENSIONS[a.kind];
        const dimB = VEHICLE_DIMENSIONS[b.kind];
        const shift = dimA.halfLength + dimB.halfLength + 4.5;
        const ext = loopExtent(b);
        if (b.axis === "x") {
          b.x += b.dir * shift;
          if (b.x > ext) b.x -= ext * 2;
          if (b.x < -ext) b.x += ext * 2;
        } else {
          b.z += b.dir * shift;
          if (b.z > ext) b.z -= ext * 2;
          if (b.z < -ext) b.z += ext * 2;
        }
      }
    }
  }

  return states;
}

export interface CrosswalkPedestrianObstacle {
  x: number;
  z: number;
  crossingRoad: boolean;
}

export interface TrafficStepOptions {
  dt: number;
  weatherSpeedMult: number;
  transitReliability: number;
  simSpeedMultiplier?: number;
  pedestrians?: CrosswalkPedestrianObstacle[];
  transitStops?: readonly TransitStop[];
}

function getIntersectionLines(roadExtent: number): number[] {
  const lines: number[] = [];
  const steps = Math.max(1, Math.round(roadExtent / BLOCK_SPACING));
  for (let k = -steps; k <= steps; k++) {
    lines.push(k * BLOCK_SPACING);
  }
  return lines;
}

/**
 * Advances all traffic vehicles smoothly for dt seconds while preventing
 * same-lane rear-ending and cross-traffic intersection overlaps.
 */
export function stepTrafficSystem(
  vehicles: TrafficVehicleState[],
  options: TrafficStepOptions
): void {
  const {
    dt,
    weatherSpeedMult,
    transitReliability,
    simSpeedMultiplier = 1,
    pedestrians = [],
    transitStops = [],
  } = options;

  if (simSpeedMultiplier <= 0 || dt <= 0 || vehicles.length === 0) return;

  const effectiveDt = Math.min(0.05, dt) * simSpeedMultiplier;
  const transitScale = 0.68 + 0.32 * (Math.max(0, Math.min(100, transitReliability)) / 100);
  const loopExtent = vehicles[0].roadExtent;
  const loopLen = loopExtent * 2;
  const lines = getIntersectionLines(loopExtent);

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const dimV = VEHICLE_DIMENSIONS[v.kind];
    if (v.dwellRemaining > 0) {
      v.dwellRemaining = Math.max(0, v.dwellRemaining - effectiveDt);
      v.currentSpeed = 0;
      continue;
    }

    if (v.lastStopId) {
      const lastStop = transitStops.find((stop) => stop.id === v.lastStopId);
      const distanceFromLastStop =
        lastStop && lastStop.axis === v.axis &&
        Math.abs(lastStop.laneCoord - v.laneCoord) < 0.5
          ? Math.abs((v.axis === "x" ? v.x : v.z) - lastStop.position)
          : Infinity;
      if (distanceFromLastStop > 10) v.lastStopId = null;
    }

    const brownoutMult = v.operationalState === "paused_brownout" ? 0.25 : 1.0;
    const cruiseSpeed = Math.max(
      1.8,
      v.baseSpeed * transitScale * weatherSpeedMult * brownoutMult
    );

    // Handle active smooth curved corner turn if turning
    if (v.turnArc) {
      const arc = v.turnArc;
      // Check if exit lane ahead is occupied before finishing turn
      let blockedInTurn = false;
      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue;
        const other = vehicles[j];
        const dist = Math.hypot(other.x - v.x, other.z - v.z);
        const minSafe =
          dimV.halfLength + VEHICLE_DIMENSIONS[other.kind].halfLength + 1.8;
        if (dist < minSafe) {
          // Only yield if other is in front of our current heading
          const fx = Math.sin(v.yaw);
          const fz = Math.cos(v.yaw);
          const dot = (other.x - v.x) * fx + (other.z - v.z) * fz;
          if (dot > -0.5) {
            blockedInTurn = true;
            break;
          }
        }
      }

      const speedFactor = blockedInTurn ? 0.0 : Math.min(0.85, cruiseSpeed / 12);
      arc.progress = Math.min(1, arc.progress + (effectiveDt * speedFactor) / arc.duration);

      const t = arc.progress;
      const omt = 1 - t;
      const nextX = omt * omt * arc.startX + 2 * omt * t * arc.ctrlX + t * t * arc.endX;
      const nextZ = omt * omt * arc.startZ + 2 * omt * t * arc.ctrlZ + t * t * arc.endZ;
      const dx = nextX - v.x;
      const dz = nextZ - v.z;

      if (Math.hypot(dx, dz) > 0.001) {
        const targetYaw = Math.atan2(dx, dz);
        v.yaw = lerpAngle(v.yaw, targetYaw, 10 * effectiveDt);
      }

      // Guard position update against hard overlap
      const candidate = { ...v, x: nextX, z: nextZ };
      let overlaps = false;
      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue;
        if (checkVehiclesOverlap(candidate, vehicles[j], 0.35)) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        v.x = nextX;
        v.z = nextZ;
        v.currentSpeed = speedFactor * 10;
      } else {
        v.currentSpeed = 0;
      }

      if (arc.progress >= 1) {
        v.axis = arc.targetAxis;
        v.laneCoord = arc.targetLaneCoord;
        v.dir = arc.targetDir;
        v.yaw = yawForDirection(v.axis, v.dir);
        v.turnArc = null;
      }
      continue;
    }

    // 1. Check same-lane leader ahead
    const curPos = v.axis === "x" ? v.x : v.z;
    let upcomingStop: TransitStop | null = null;
    let upcomingStopDistance = Infinity;
    if (v.kind === "bus" || v.kind === "tram") {
      for (const stop of transitStops) {
        if (
          stop.id === v.lastStopId ||
          stop.axis !== v.axis ||
          Math.abs(stop.laneCoord - v.laneCoord) > 0.5
        ) {
          continue;
        }

        let distance = (stop.position - curPos) * v.dir;
        if (distance < -0.5) distance += loopLen;
        if (distance >= -0.5 && distance < upcomingStopDistance) {
          upcomingStop = stop;
          upcomingStopDistance = Math.max(0, distance);
        }
      }
    }

    let minLaneGap = Infinity;
    for (let j = 0; j < vehicles.length; j++) {
      if (i === j) continue;
      const other = vehicles[j];
      if (other.turnArc) {
        // Check if turning vehicle is still laterally close to our lane
        const latDist = v.axis === "x" ? Math.abs(other.z - v.z) : Math.abs(other.x - v.x);
        if (latDist > dimV.halfWidth + VEHICLE_DIMENSIONS[other.kind].halfWidth + 0.6) {
          continue;
        }
      } else if (other.axis !== v.axis || Math.abs(other.laneCoord - v.laneCoord) > 1.35) {
        continue;
      }
      const otherPos = v.axis === "x" ? other.x : other.z;
      const rawDelta = (otherPos - curPos) * v.dir;
      const delta =
        !other.turnArc && other.dir === v.dir
          ? (rawDelta + loopLen) % loopLen
          : rawDelta;
      if (delta > 0.05) {
        const edgeGap = delta - (dimV.halfLength + VEHICLE_DIMENSIONS[other.kind].halfLength);
        if (edgeGap < minLaneGap) {
          minLaneGap = edgeGap;
        }
      }
    }

    let targetSpeed = cruiseSpeed;
    if (minLaneGap < 2.4) {
      targetSpeed = 0;
    } else if (minLaneGap < 9.5) {
      targetSpeed = Math.min(targetSpeed, cruiseSpeed * ((minLaneGap - 2.4) / 7.1));
    }

    if (upcomingStop && upcomingStopDistance < 18) {
      targetSpeed = Math.min(
        targetSpeed,
        cruiseSpeed * Math.max(0, (upcomingStopDistance - 0.1) / 18)
      );
    }

    // 2. Check upcoming intersections for cross-traffic AND boulevard right turns
    for (const line of lines) {
      if (line === 0 && Math.abs(v.laneCoord) < BLOCK_SPACING) continue;
      const distToLine = (line - curPos) * v.dir;
      if (distToLine <= 0 || distToLine > dimV.halfLength + 11.5) continue;

      const crossX = v.axis === "x" ? line : v.laneCoord;
      const crossZ = v.axis === "x" ? v.laneCoord : line;

      // Pedestrians actively crossing near this intersection crosswalk
      for (const ped of pedestrians) {
        if (!ped.crossingRoad) continue;
        const pDist = Math.hypot(ped.x - crossX, ped.z - crossZ);
        if (pDist < 7.5 && distToLine < dimV.halfLength + 9.0) {
          targetSpeed = 0;
        }
      }

      // Check perpendicular or turning vehicles near the intersection box
      const interHalf = 6.2;
      for (let j = 0; j < vehicles.length; j++) {
        if (i === j) continue;
        const other = vehicles[j];
        const otherDim = VEHICLE_DIMENSIONS[other.kind];
        const distOtherToBox = Math.hypot(other.x - crossX, other.z - crossZ);

        // Is other already inside or very close to this intersection box?
        const otherInBox =
          Math.abs(other.x - crossX) < interHalf + otherDim.halfLength &&
          Math.abs(other.z - crossZ) < interHalf + otherDim.halfLength;

        const otherApproaching =
          !other.turnArc &&
          other.axis !== v.axis &&
          Math.abs((other.axis === "x" ? other.z : other.x) - line) < interHalf + 2.0 &&
          ((crossX - other.x) * (other.axis === "x" ? other.dir : 0) +
            (crossZ - other.z) * (other.axis === "z" ? other.dir : 0)) > 0 &&
          distOtherToBox < otherDim.halfLength + 10.5;

        if (otherInBox || otherApproaching) {
          const myDistToCenter = Math.hypot(crossX - v.x, crossZ - v.z) - dimV.halfLength;
          const otherDistToCenter = distOtherToBox - otherDim.halfLength;
          const otherHasRightOfWay =
            otherInBox ||
            otherDistToCenter < myDistToCenter - 0.5 ||
            (Math.abs(otherDistToCenter - myDistToCenter) <= 0.5 &&
              other.instanceId < v.instanceId);

          if (otherHasRightOfWay && distToLine < dimV.halfLength + 8.5) {
            if (distToLine <= dimV.halfLength + 5.2) {
              targetSpeed = 0;
            } else {
              targetSpeed = Math.min(targetSpeed, cruiseSpeed * 0.35);
            }
          }
        }
      }

      // Optional smooth corner turning for boulevard pickups/scooters around the central square ring (±28, ±28)
      const cornerKey = `${Math.round(crossX)}:${Math.round(crossZ)}`;
      const onBoulevardRing =
        v.kind !== "tram" &&
        v.corridor === "boulevard" &&
        Math.abs(Math.abs(v.laneCoord) - BLOCK_SPACING) < 2.2 &&
        Math.abs(Math.abs(line) - BLOCK_SPACING) < 1.0;

      if (
        onBoulevardRing &&
        targetSpeed > 2.0 &&
        v.lastTurnCornerKey !== cornerKey &&
        distToLine >= 3.2 &&
        distToLine <= 4.4
      ) {
        // Turn cleanly inward around the central square (clock/counter-clockwise along boulevard)
        const shouldTurn = ((Math.round(v.phaseOffset * 10) + Math.abs(Math.round(line))) % 3) === 0;
        if (shouldTurn) {
          const nextAxis: "x" | "z" = v.axis === "x" ? "z" : "x";
          // Right-hand turn direction onto perpendicular boulevard
          const nextDir: 1 | -1 = v.axis === "x" ? (v.dir > 0 ? 1 : -1) : v.dir > 0 ? -1 : 1;
          const nextLaneCoord =
            line + (nextAxis === "x" ? (nextDir > 0 ? 1.45 : -1.45) : nextDir > 0 ? -1.45 : 1.45);
          const startX = v.x;
          const startZ = v.z;
          const ctrlX = v.axis === "x" ? nextLaneCoord : v.laneCoord;
          const ctrlZ = v.axis === "x" ? v.laneCoord : nextLaneCoord;
          const endX = nextAxis === "x" ? line + nextDir * 4.2 : nextLaneCoord;
          const endZ = nextAxis === "z" ? line + nextDir * 4.2 : nextLaneCoord;

          v.lastTurnCornerKey = cornerKey;
          v.turnArc = {
            cornerX: crossX,
            cornerZ: crossZ,
            startX,
            startZ,
            ctrlX,
            ctrlZ,
            endX,
            endZ,
            targetAxis: nextAxis,
            targetLaneCoord: nextLaneCoord,
            targetDir: nextDir,
            progress: 0,
            duration: 0.72,
          };
          break;
        }
      }
    }

    if (v.turnArc) continue;

    // Smooth acceleration & braking
    const accel = targetSpeed < v.currentSpeed ? 28 : 14;
    if (v.currentSpeed < targetSpeed) {
      v.currentSpeed = Math.min(targetSpeed, v.currentSpeed + accel * effectiveDt);
    } else {
      v.currentSpeed = Math.max(targetSpeed, v.currentSpeed - accel * effectiveDt);
    }

    // Proposed movement & strict 2D bounding-box anti-overlap verification
    const step = v.currentSpeed * effectiveDt;
    let nextX = v.x + (v.axis === "x" ? v.dir * step : 0);
    let nextZ = v.z + (v.axis === "z" ? v.dir * step : 0);
    let wrapped = false;
    const arrivingAtStop =
      upcomingStop !== null && upcomingStopDistance <= step + 0.15;
    if (arrivingAtStop && upcomingStop) {
      if (v.axis === "x") nextX = upcomingStop.position;
      else nextZ = upcomingStop.position;
    }

    if (!arrivingAtStop && v.axis === "x") {
      if (nextX > loopExtent) {
        nextX = -loopExtent;
        wrapped = true;
      } else if (nextX < -loopExtent) {
        nextX = loopExtent;
        wrapped = true;
      }
    } else if (!arrivingAtStop) {
      if (nextZ > loopExtent) {
        nextZ = -loopExtent;
        wrapped = true;
      } else if (nextZ < -loopExtent) {
        nextZ = loopExtent;
        wrapped = true;
      }
    }

    const candidate = { ...v, x: nextX, z: nextZ };
    let wouldCollide = false;
    for (let j = 0; j < vehicles.length; j++) {
      if (i === j) continue;
      if (checkVehiclesOverlap(candidate, vehicles[j], 0.45)) {
        wouldCollide = true;
        break;
      }
    }

    if (!wouldCollide) {
      v.x = nextX;
      v.z = nextZ;
      v.stuckDuration = 0;
      if (arrivingAtStop && upcomingStop) {
        v.dwellRemaining = 2.2;
        v.lastStopId = upcomingStop.id;
        v.currentSpeed = 0;
      }
      if (wrapped) {
        v.lastTurnCornerKey = null;
      }
    } else {
      v.currentSpeed = 0;
      v.stuckDuration = (v.stuckDuration ?? 0) + effectiveDt;
      if (v.stuckDuration > 1.8) {
        // Anti-deadlock recovery: safely nudge forward along lane if clear
        const nudge = v.dir * 2.2;
        const testX = v.axis === "x" ? v.x + nudge : v.x;
        const testZ = v.axis === "z" ? v.z + nudge : v.z;
        const nudgeCandidate = { ...v, x: testX, z: testZ };
        let nudgeBlocked = false;
        for (let j = 0; j < vehicles.length; j++) {
          if (i === j) continue;
          if (checkVehiclesOverlap(nudgeCandidate, vehicles[j], 0.2)) {
            nudgeBlocked = true;
            break;
          }
        }
        if (!nudgeBlocked) {
          if (v.axis === "x") v.x = testX;
          else v.z = testZ;
          v.stuckDuration = 0;
        } else {
          v.stuckDuration = 1.0;
        }
      }
    }

    v.yaw = lerpAngle(v.yaw, yawForDirection(v.axis, v.dir), 12 * effectiveDt);
  }
}
