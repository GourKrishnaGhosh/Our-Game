import * as THREE from "three";
import type { WeatherType } from "../types/city";
import {
  buildHelicopter,
  buildPassengerJet,
  buildPropellerAircraft,
  type AircraftRig,
  type AirportLayoutAnchors,
  type AirportMaterialSet,
  type AviationCraftKind,
} from "./AirportAssets";

export const MAX_ACTIVE_AIRCRAFT = 6;
export const MAX_ACTIVE_HELICOPTERS = 5;

export type AviationFlightState =
  | "parked"
  | "preparing"
  | "taxiing"
  | "taking_off"
  | "flying"
  | "approaching"
  | "landing"
  | "returning_to_parking";

export interface BuiltAirportInstance {
  id: string;
  level: 1 | 2;
  centerX: number;
  centerZ: number;
  rotationY: number;
  anchors: AirportLayoutAnchors;
}

interface WorldAirportData {
  id: string;
  level: 1 | 2;
  centerX: number;
  centerZ: number;
  gateWorld: Array<{ pos: THREE.Vector3; yaw: number }>;
  taxiOutWorld: THREE.Vector3[];
  taxiReturnWorld: THREE.Vector3[];
  runwayStartWorld: THREE.Vector3;
  runwayEndWorld: THREE.Vector3;
  runwayDir: THREE.Vector3;
  runwayYaw: number;
  helipadsWorld: THREE.Vector3[];
  detailGroup: THREE.Group;
  atcRadarPivot: THREE.Object3D | null;
  detailHidden: boolean;
}

interface AviationActor {
  kind: AviationCraftKind;
  isHelicopter: boolean;
  mesh: THREE.Group;
  rig: AircraftRig;
  airport: WorldAirportData;
  gateIdx: number;
  helipadIdx: number;
  state: AviationFlightState;
  stateTimer: number;
  stateDuration: number;
  rpm01: number;
  waypointIdx: number;
  routePoints: THREE.Vector3[];
  cruiseAlt: number;
  cruiseSpeed: number;
  yaw: number;
  pitch: number;
  roll: number;
  baseY: number;
}

const _tmpPos = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _localVec = new THREE.Vector3();

function localToWorldVec(
  local: THREE.Vector3,
  cx: number,
  cz: number,
  rotY: number
): THREE.Vector3 {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return new THREE.Vector3(
    cx + local.x * cos + local.z * sin,
    local.y,
    cz - local.x * sin + local.z * cos
  );
}

function normalizeAngleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Pure frame-rate independent angular update helper for rotors & propellers.
 */
export function stepRotorSpin(
  currentAngle: number,
  rpm01: number,
  maxRadiansPerSec: number,
  dt: number
): number {
  if (rpm01 <= 0.001 || dt <= 0) return currentAngle;
  return (currentAngle + maxRadiansPerSec * rpm01 * dt) % (Math.PI * 2);
}

function disposeActorMesh(root: THREE.Object3D) {
  root.traverse((child) => {
    if (child.userData.isSharedGeometry) return;
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
    }
  });
}

export interface AviationSystemController {
  syncAirports: (builtAirports: BuiltAirportInstance[]) => void;
  update: (
    dt: number,
    camX: number,
    camY: number,
    camZ: number,
    weather: WeatherType,
    isPreviewMode: boolean
  ) => void;
  getActiveCounts: () => { aircraft: number; helicopters: number };
  dispose: () => void;
}

export function createAviationSystem(
  scene: THREE.Scene,
  airMats: AirportMaterialSet
): AviationSystemController {
  const aviationGroup = new THREE.Group();
  scene.add(aviationGroup);

  let airports: WorldAirportData[] = [];
  let actors: AviationActor[] = [];
  let lastLodCamX = Number.NaN;
  let lastLodCamZ = Number.NaN;

  const buildCircuitRoute = (
    runwayStart: THREE.Vector3,
    runwayEnd: THREE.Vector3,
    runwayDir: THREE.Vector3,
    cruiseAlt: number,
    sideSign: 1 | -1,
    radiusOut: number
  ): THREE.Vector3[] => {
    const right = new THREE.Vector3(-runwayDir.z, 0, runwayDir.x).multiplyScalar(sideSign);
    const p1 = runwayEnd.clone().addScaledVector(runwayDir, 45).add(new THREE.Vector3(0, cruiseAlt * 0.55, 0));
    const p2 = runwayEnd.clone().addScaledVector(runwayDir, 85).addScaledVector(right, radiusOut * 0.65).add(new THREE.Vector3(0, cruiseAlt, 0));
    const p3 = runwayStart.clone().addScaledVector(runwayDir, 25).addScaledVector(right, radiusOut).add(new THREE.Vector3(0, cruiseAlt, 0));
    const p4 = runwayStart.clone().addScaledVector(runwayDir, -75).addScaledVector(right, radiusOut * 0.7).add(new THREE.Vector3(0, cruiseAlt, 0));
    const p5 = runwayStart.clone().addScaledVector(runwayDir, -85).add(new THREE.Vector3(0, cruiseAlt * 0.58, 0));
    const p6 = runwayStart.clone().addScaledVector(runwayDir, -38).add(new THREE.Vector3(0, 12, 0));
    return [p1, p2, p3, p4, p5, p6];
  };

  const buildHeliRoute = (
    pad: THREE.Vector3,
    variant: "heli_passenger" | "heli_utility" | "heli_emergency",
    slotIdx: number
  ): THREE.Vector3[] => {
    const alt = variant === "heli_utility" ? 26 : variant === "heli_emergency" ? 31 : 35;
    const angle0 = slotIdx * 1.65;
    const rad = variant === "heli_emergency" ? 105 : variant === "heli_utility" ? 88 : 118;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < 5; k++) {
      const a = angle0 + (k * Math.PI * 2) / 5;
      pts.push(
        new THREE.Vector3(
          pad.x * 0.4 + Math.cos(a) * rad,
          alt + (k % 2) * 3.5,
          pad.z * 0.4 + Math.sin(a) * rad
        )
      );
    }
    return pts;
  };

  const clearActors = () => {
    for (let i = 0; i < actors.length; i++) {
      aviationGroup.remove(actors[i].mesh);
      disposeActorMesh(actors[i].mesh);
    }
    actors = [];
  };

  const syncAirports = (builtAirports: BuiltAirportInstance[]) => {
    clearActors();
    lastLodCamX = Number.NaN;
    lastLodCamZ = Number.NaN;

    airports = builtAirports.map((b) => {
      const gateWorld = b.anchors.gateSpotsLocal.map((g) => ({
        pos: localToWorldVec(g.pos, b.centerX, b.centerZ, b.rotationY),
        yaw: g.yaw + b.rotationY,
      }));
      const taxiOutWorld = b.anchors.taxiOutRouteLocal.map((p) =>
        localToWorldVec(p, b.centerX, b.centerZ, b.rotationY)
      );
      const taxiReturnWorld = b.anchors.taxiReturnRouteLocal.map((p) =>
        localToWorldVec(p, b.centerX, b.centerZ, b.rotationY)
      );
      const runwayStartWorld = localToWorldVec(
        b.anchors.runwayStartLocal,
        b.centerX,
        b.centerZ,
        b.rotationY
      );
      const runwayEndWorld = localToWorldVec(
        b.anchors.runwayEndLocal,
        b.centerX,
        b.centerZ,
        b.rotationY
      );
      const runwayDir = runwayEndWorld.clone().sub(runwayStartWorld);
      runwayDir.y = 0;
      if (runwayDir.lengthSq() > 0.001) runwayDir.normalize();
      else runwayDir.set(1, 0, 0);
      const runwayYaw = Math.atan2(runwayDir.x, runwayDir.z);

      const helipadsWorld = b.anchors.helipadsLocal.map((h) =>
        localToWorldVec(h, b.centerX, b.centerZ, b.rotationY)
      );

      return {
        id: b.id,
        level: b.level,
        centerX: b.centerX,
        centerZ: b.centerZ,
        gateWorld,
        taxiOutWorld,
        taxiReturnWorld,
        runwayStartWorld,
        runwayEndWorld,
        runwayDir,
        runwayYaw,
        helipadsWorld,
        detailGroup: b.anchors.detailGroup,
        atcRadarPivot: b.anchors.atcRadarPivot,
        detailHidden: false,
      };
    });

    let aircraftCount = 0;
    let heliCount = 0;

    for (let aIdx = 0; aIdx < airports.length; aIdx++) {
      const ap = airports[aIdx];
      const planeKinds: AviationCraftKind[] =
        ap.level >= 2 ? ["jet", "prop_plane", "jet"] : ["prop_plane", "jet"];

      for (let g = 0; g < planeKinds.length; g++) {
        if (aircraftCount >= MAX_ACTIVE_AIRCRAFT) break;
        const kind = planeKinds[g];
        const mesh =
          kind === "jet"
            ? buildPassengerJet(airMats, aircraftCount)
            : buildPropellerAircraft(airMats);
        const rig = mesh.userData.aviationRig as AircraftRig;
        const gateIdx = g % ap.gateWorld.length;
        const gate = ap.gateWorld[gateIdx];
        const cruiseAlt = kind === "jet" ? 48 + (g % 2) * 7 : 38;
        const cruiseSpeed = kind === "jet" ? 30 : 22;
        const routePoints = buildCircuitRoute(
          ap.runwayStartWorld,
          ap.runwayEndWorld,
          ap.runwayDir,
          cruiseAlt,
          g % 2 === 0 ? 1 : -1,
          120 + g * 22
        );

        // Stagger initial phases so players immediately see parked, flying & taxiing traffic!
        let initState: AviationFlightState = "parked";
        let initTimer = 0;
        let initDuration = 3.5;
        let initRpm = 0;
        let initPos = gate.pos.clone();
        let initYaw = gate.yaw;
        let initWaypoint = 0;

        if (g === 0) {
          initState = "flying";
          initRpm = 1;
          initWaypoint = 1;
          initPos = routePoints[0].clone();
          _tmpDir.subVectors(routePoints[1], initPos);
          initYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
        } else if (g === 1) {
          initState = "preparing";
          initDuration = 2.6;
          initRpm = 0.35;
        } else {
          initState = "taxiing";
          initRpm = 0.85;
          initPos = ap.taxiOutWorld[0].clone();
          _tmpDir.subVectors(ap.taxiOutWorld[1], initPos);
          initYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
        }

        mesh.position.copy(initPos);
        mesh.rotation.set(0, initYaw, 0);
        aviationGroup.add(mesh);

        actors.push({
          kind,
          isHelicopter: false,
          mesh,
          rig,
          airport: ap,
          gateIdx,
          helipadIdx: 0,
          state: initState,
          stateTimer: initTimer,
          stateDuration: initDuration,
          rpm01: initRpm,
          waypointIdx: initWaypoint,
          routePoints,
          cruiseAlt,
          cruiseSpeed,
          yaw: initYaw,
          pitch: 0,
          roll: 0,
          baseY: gate.pos.y,
        });
        aircraftCount++;
      }

      const heliVariants: Array<"heli_passenger" | "heli_utility" | "heli_emergency"> =
        ap.level >= 2
          ? ["heli_passenger", "heli_utility", "heli_emergency"]
          : ["heli_passenger"];

      for (let h = 0; h < heliVariants.length; h++) {
        if (heliCount >= MAX_ACTIVE_HELICOPTERS) break;
        const variant = heliVariants[h];
        const mesh = buildHelicopter(variant, airMats);
        const rig = mesh.userData.aviationRig as AircraftRig;
        const padIdx = h % ap.helipadsWorld.length;
        const pad = ap.helipadsWorld[padIdx];
        const routePoints = buildHeliRoute(pad, variant, heliCount);

        let initState: AviationFlightState = "preparing";
        let initRpm = 0.3;
        let initPos = pad.clone();
        let initWaypoint = 0;
        let initYaw = ap.runwayYaw;

        if (h === 0) {
          initState = "flying";
          initRpm = 1;
          initWaypoint = 1;
          initPos = routePoints[0].clone();
          _tmpDir.subVectors(routePoints[1], initPos);
          initYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
        } else if (h === 2) {
          initState = "parked";
          initRpm = 0;
        }

        mesh.position.copy(initPos);
        mesh.rotation.set(0, initYaw, 0);
        aviationGroup.add(mesh);

        actors.push({
          kind: variant,
          isHelicopter: true,
          mesh,
          rig,
          airport: ap,
          gateIdx: 0,
          helipadIdx: padIdx,
          state: initState,
          stateTimer: 0,
          stateDuration: h === 2 ? 3.5 : 2.6,
          rpm01: initRpm,
          waypointIdx: initWaypoint,
          routePoints,
          cruiseAlt: routePoints[0].y,
          cruiseSpeed: variant === "heli_emergency" ? 21 : variant === "heli_utility" ? 16 : 18,
          yaw: initYaw,
          pitch: 0,
          roll: 0,
          baseY: pad.y,
        });
        heliCount++;
      }
    }
  };

  const moveToward = (
    pos: THREE.Vector3,
    target: THREE.Vector3,
    speed: number,
    dt: number,
    arrivalDist: number
  ): boolean => {
    _tmpDir.subVectors(target, pos);
    const dist = _tmpDir.length();
    if (dist <= arrivalDist || dist < 0.001) {
      return true;
    }
    const step = Math.min(dist, speed * dt);
    pos.addScaledVector(_tmpDir, step / dist);
    return dist - step <= arrivalDist;
  };

  const update = (
    dt: number,
    camX: number,
    camY: number,
    camZ: number,
    weather: WeatherType,
    isPreviewMode: boolean
  ) => {
    aviationGroup.visible = !isPreviewMode;
    if (isPreviewMode || airports.length === 0) return;

    // 1. Airport LOD + Rotating ATC Radar (only check LOD when camera moves > 3m)
    const checkLod =
      !Number.isFinite(lastLodCamX) ||
      (camX - lastLodCamX) ** 2 + (camZ - lastLodCamZ) ** 2 > 9;
    if (checkLod) {
      lastLodCamX = camX;
      lastLodCamZ = camZ;
    }

    const hideDetailSq = 195 * 195;
    const showDetailSq = 182 * 182;

    for (let i = 0; i < airports.length; i++) {
      const ap = airports[i];
      if (checkLod) {
        const dx = ap.centerX - camX;
        const dz = ap.centerZ - camZ;
        const dSq = dx * dx + dz * dz;
        if (!ap.detailHidden && dSq > hideDetailSq) {
          ap.detailHidden = true;
          ap.detailGroup.visible = false;
        } else if (ap.detailHidden && dSq < showDetailSq) {
          ap.detailHidden = false;
          ap.detailGroup.visible = true;
        }
      }
      if (ap.atcRadarPivot && !ap.detailHidden) {
        ap.atcRadarPivot.rotation.y = (ap.atcRadarPivot.rotation.y + 1.35 * dt) % (Math.PI * 2);
      }
    }

    const weatherSpeedMult =
      weather === "storm" || weather === "flooding" ? 0.65 : weather === "rain" ? 0.85 : 1.0;
    const farAnimSq = 185 * 185;

    // 2. Finite-State Flight + Frame-Rate Independent Rotor/Propeller Updates
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      const pos = a.mesh.position;
      a.stateTimer += dt;

      let targetYaw = a.yaw;
      let targetPitch = 0;
      let targetRoll = 0;

      if (a.isHelicopter) {
        const pad = a.airport.helipadsWorld[a.helipadIdx];

        switch (a.state) {
          case "parked": {
            a.rpm01 = Math.max(0, a.rpm01 - dt * 0.45);
            pos.copy(pad);
            if (a.stateTimer >= a.stateDuration) {
              a.state = "preparing";
              a.stateTimer = 0;
              a.stateDuration = 2.4;
            }
            break;
          }
          case "preparing": {
            a.rpm01 = Math.min(1, a.rpm01 + dt * 0.45);
            pos.copy(pad);
            if (a.stateTimer >= a.stateDuration && a.rpm01 >= 0.95) {
              a.state = "taking_off";
              a.stateTimer = 0;
              a.stateDuration = 2.6;
            }
            break;
          }
          case "taking_off": {
            a.rpm01 = 1;
            const climbY = pad.y + 14.0;
            _tmpPos.set(pad.x, climbY, pad.z);
            targetPitch = -0.1;
            if (moveToward(pos, _tmpPos, 6.2 * weatherSpeedMult, dt, 0.5)) {
              a.state = "flying";
              a.stateTimer = 0;
              a.waypointIdx = 0;
            }
            break;
          }
          case "flying": {
            a.rpm01 = 1;
            const wp = a.routePoints[a.waypointIdx];
            _tmpDir.subVectors(wp, pos);
            targetYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
            const yawErr = normalizeAngleDiff(targetYaw, a.yaw);
            targetRoll = THREE.MathUtils.clamp(-yawErr * 0.45, -0.35, 0.35);
            targetPitch = -0.14;
            if (moveToward(pos, wp, a.cruiseSpeed * weatherSpeedMult, dt, 3.2)) {
              a.waypointIdx++;
              if (a.waypointIdx >= a.routePoints.length) {
                a.state = "approaching";
                a.stateTimer = 0;
              }
            }
            break;
          }
          case "approaching": {
            a.rpm01 = 1;
            _tmpPos.set(pad.x, pad.y + 13.5, pad.z);
            _tmpDir.subVectors(_tmpPos, pos);
            if (_tmpDir.x * _tmpDir.x + _tmpDir.z * _tmpDir.z > 1.5) {
              targetYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
            }
            targetPitch = 0.08;
            if (moveToward(pos, _tmpPos, 13.5 * weatherSpeedMult, dt, 1.0)) {
              a.state = "landing";
              a.stateTimer = 0;
            }
            break;
          }
          case "landing": {
            a.rpm01 = Math.max(0.65, a.rpm01 - dt * 0.12);
            targetPitch = 0.04;
            if (moveToward(pos, pad, 5.2, dt, 0.12)) {
              pos.copy(pad);
              a.state = "parked";
              a.stateTimer = 0;
              a.stateDuration = 4.0;
            }
            break;
          }
        }
      } else {
        // Fixed-Wing Aircraft (Passenger Jet / Propeller Aircraft)
        const gate = a.airport.gateWorld[a.gateIdx];
        const ap = a.airport;

        switch (a.state) {
          case "parked": {
            a.rpm01 = Math.max(0, a.rpm01 - dt * 0.5);
            pos.copy(gate.pos);
            targetYaw = gate.yaw;
            if (a.stateTimer >= a.stateDuration) {
              a.state = "preparing";
              a.stateTimer = 0;
              a.stateDuration = 2.4;
            }
            break;
          }
          case "preparing": {
            a.rpm01 = Math.min(1, a.rpm01 + dt * 0.45);
            pos.copy(gate.pos);
            targetYaw = gate.yaw;
            if (a.stateTimer >= a.stateDuration && a.rpm01 >= 0.9) {
              a.state = "taxiing";
              a.stateTimer = 0;
              a.waypointIdx = 0;
            }
            break;
          }
          case "taxiing": {
            a.rpm01 = 0.85;
            const wp = ap.taxiOutWorld[a.waypointIdx];
            _tmpDir.subVectors(wp, pos);
            if (_tmpDir.lengthSq() > 0.25) targetYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
            if (moveToward(pos, wp, 9.0, dt, 0.8)) {
              a.waypointIdx++;
              if (a.waypointIdx >= ap.taxiOutWorld.length) {
                a.state = "taking_off";
                a.stateTimer = 0;
                a.stateDuration = 0;
              }
            }
            break;
          }
          case "taking_off": {
            a.rpm01 = 1;
            const totalRunLen = ap.runwayStartWorld.distanceTo(ap.runwayEndWorld);
            const distFromStart = pos.distanceTo(ap.runwayStartWorld);
            const tRun = Math.min(1, distFromStart / Math.max(1, totalRunLen));
            const speed = 11 + tRun * 18;
            targetYaw = ap.runwayYaw;

            _localVec.copy(ap.runwayEndWorld);
            if (tRun > 0.62) {
              _localVec.y = a.baseY + (tRun - 0.62) * 26;
              targetPitch = -0.22;
            }
            if (moveToward(pos, _localVec, speed * weatherSpeedMult, dt, 1.5)) {
              a.state = "flying";
              a.stateTimer = 0;
              a.waypointIdx = 0;
            }
            break;
          }
          case "flying": {
            a.rpm01 = 1;
            const wp = a.routePoints[a.waypointIdx];
            _tmpDir.subVectors(wp, pos);
            targetYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
            const yawErr = normalizeAngleDiff(targetYaw, a.yaw);
            targetRoll = THREE.MathUtils.clamp(-yawErr * 0.55, -0.45, 0.45);
            const climbSlope = THREE.MathUtils.clamp(_tmpDir.y / Math.max(8, _tmpDir.length()), -0.25, 0.28);
            targetPitch = -climbSlope;

            if (moveToward(pos, wp, a.cruiseSpeed * weatherSpeedMult, dt, 4.5)) {
              a.waypointIdx++;
              if (a.waypointIdx >= a.routePoints.length) {
                a.state = "approaching";
                a.stateTimer = 0;
              }
            }
            break;
          }
          case "approaching": {
            a.rpm01 = 0.92;
            _tmpPos.copy(ap.runwayStartWorld);
            _tmpPos.y = a.baseY + 0.2;
            _tmpDir.subVectors(_tmpPos, pos);
            targetYaw = ap.runwayYaw;
            targetPitch = 0.08;
            if (moveToward(pos, _tmpPos, 21.0 * weatherSpeedMult, dt, 1.6)) {
              a.state = "landing";
              a.stateTimer = 0;
            }
            break;
          }
          case "landing": {
            a.rpm01 = 0.72;
            targetYaw = ap.runwayYaw;
            const exitPoint = ap.taxiReturnWorld[0];
            if (moveToward(pos, exitPoint, 15.0, dt, 1.0)) {
              a.state = "returning_to_parking";
              a.stateTimer = 0;
              a.waypointIdx = 1;
            }
            break;
          }
          case "returning_to_parking": {
            a.rpm01 = 0.68;
            const dest =
              a.waypointIdx < ap.taxiReturnWorld.length
                ? ap.taxiReturnWorld[a.waypointIdx]
                : gate.pos;
            _tmpDir.subVectors(dest, pos);
            if (_tmpDir.lengthSq() > 0.25) targetYaw = Math.atan2(_tmpDir.x, _tmpDir.z);
            if (moveToward(pos, dest, 9.5, dt, 0.8)) {
              a.waypointIdx++;
              if (a.waypointIdx > ap.taxiReturnWorld.length) {
                pos.copy(gate.pos);
                a.state = "parked";
                a.stateTimer = 0;
                a.stateDuration = 4.5;
              }
            }
            break;
          }
        }
      }

      // Smooth attitude interpolation
      const rotAlpha = 1 - Math.exp(-5.5 * dt);
      a.yaw += normalizeAngleDiff(targetYaw, a.yaw) * rotAlpha;
      a.pitch += (targetPitch - a.pitch) * rotAlpha;
      a.roll += (targetRoll - a.roll) * rotAlpha;
      a.mesh.rotation.order = "YXZ";
      a.mesh.rotation.set(a.pitch, a.yaw, a.roll);

      // Retract landing gear while airborne
      if (a.rig.gearGroup) {
        a.rig.gearGroup.visible = pos.y < a.baseY + 4.5;
      }

      // Distance check for rotor/propeller micro-animations (Section 11)
      const dxC = pos.x - camX;
      const dyC = pos.y - camY;
      const dzC = pos.z - camZ;
      const isFar = dxC * dxC + dyC * dyC + dzC * dzC > farAnimSq;

      if (!isFar) {
        if (a.rig.mainRotorPivot) {
          a.rig.mainRotorPivot.rotation.y = stepRotorSpin(
            a.rig.mainRotorPivot.rotation.y,
            a.rpm01,
            24.0,
            dt
          );
          if (a.rig.mainBlurDisc) {
            a.rig.mainBlurDisc.visible = a.rpm01 > 0.65;
          }
        }
        if (a.rig.tailRotorPivot) {
          a.rig.tailRotorPivot.rotation.x = stepRotorSpin(
            a.rig.tailRotorPivot.rotation.x,
            a.rpm01,
            34.0,
            dt
          );
        }
        for (let p = 0; p < a.rig.propellerPivots.length; p++) {
          const piv = a.rig.propellerPivots[p];
          piv.rotation.z = stepRotorSpin(piv.rotation.z, a.rpm01, 32.0, dt);
        }
        for (let d = 0; d < a.rig.propBlurDiscs.length; d++) {
          a.rig.propBlurDiscs[d].visible = a.rpm01 > 0.65;
        }
      }
    }
  };

  return {
    syncAirports,
    update,
    getActiveCounts: () => {
      let aircraft = 0;
      let helicopters = 0;
      for (let i = 0; i < actors.length; i++) {
        if (actors[i].isHelicopter) helicopters++;
        else aircraft++;
      }
      return { aircraft, helicopters };
    },
    dispose: () => {
      clearActors();
      scene.remove(aviationGroup);
    },
  };
}
