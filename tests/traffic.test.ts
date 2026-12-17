import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptBuyBus,
  attemptConstructFacility,
  attemptToggleBusStop,
  createDefaultRealmSave,
  getRegionRoadAnalysis,
} from "../src/state/cityStore.ts";
import {
  computeDesiredFleetCounts,
  createTrafficSimulation,
  getIntersectionLightState,
  stepTrafficSimulation,
  syncTrafficNetworkAndFleet,
  type TrafficVehicleState,
} from "../src/world/trafficSimulation.ts";

test("Traffic: vehicles stay on road graph for 60s with zero map-edge teleporting", () => {
  const save = createDefaultRealmSave({ name: "TrafficTester" });
  const region = save.regions[save.activeRegionId];
  const sim = createTrafficSimulation(region);

  assert.ok(sim.graph.orderedEdges.length > 0);
  assert.ok(sim.vehicles.length >= 6);
  // Empty starter city has zero bus stops until a transit_hub is constructed or a Bus Stop is placed
  assert.equal(sim.graph.busStops.length, 0);

  // Constructing a connected transit_hub adds exactly 1 Transit Hub stop
  const hubParcel = region.grid.find((b) => b.row === 7 && b.col === 7)!;
  const withHub = attemptConstructFacility(save, hubParcel.row, hubParcel.col, "transit_hub");
  assert.equal(withHub.ok, true);
  const hubSim = createTrafficSimulation(withHub.save.regions[withHub.save.activeRegionId]);
  assert.equal(hubSim.graph.busStops.length, 1);

  const dt = 0.05;
  const maxStep = 22 * dt + 0.5;
  const prevPos = new Map(sim.vehicles.map((v) => [v.id, { x: v.x, z: v.z }]));

  for (let step = 0; step < 1200; step++) {
    stepTrafficSimulation(sim, dt);
    for (const v of sim.vehicles) {
      const prev = prevPos.get(v.id);
      assert.ok(prev);
      const moved = Math.hypot(v.x - prev.x, v.z - prev.z);
      assert.ok(
        moved <= maxStep,
        `Vehicle ${v.id} jumped ${moved.toFixed(2)}m in one ${dt}s step (possible edge teleport)`
      );
      assert.ok(sim.graph.edgesById.has(v.edgeId), `Vehicle ${v.id} left road graph`);
      prevPos.set(v.id, { x: v.x, z: v.z });
    }
  }
});

test("Traffic: trailing vehicles detect traffic ahead, decelerate, and never overlap", () => {
  const save = createDefaultRealmSave({ name: "QueueTester" });
  const region = save.regions[save.activeRegionId];
  const sim = createTrafficSimulation(region);
  const testEdge = sim.graph.orderedEdges.find((e) => e.length >= 20);
  assert.ok(testEdge);

  const lead: TrafficVehicleState = {
    id: "test_lead",
    kind: "pickup",
    edgeId: testEdge.edgeId,
    nextEdgeId: null,
    distAlong: 18,
    speed: 0,
    maxSpeed: 12,
    vehicleLength: 3.4,
    laneOffset: 1.45,
    x: 0,
    z: 0,
    yaw: testEdge.yaw,
    targetYaw: testEdge.yaw,
    dwellTimer: 99,
    lastStoppedBusStopId: null,
    stopCooldown: 0,
    active: true,
    waitingAtLight: false,
    waitingInTraffic: false,
    dwellingAtBusStop: false,
    turnSeed: 1,
  };
  lead.kind = "bus";
  lead.dwellTimer = 99;
  lead.vehicleLength = 4.9;

  const trailer: TrafficVehicleState = {
    id: "test_trailer",
    kind: "pickup",
    edgeId: testEdge.edgeId,
    nextEdgeId: null,
    distAlong: 5,
    speed: 12,
    maxSpeed: 12.8,
    vehicleLength: 3.4,
    laneOffset: 1.45,
    x: 0,
    z: 0,
    yaw: testEdge.yaw,
    targetYaw: testEdge.yaw,
    dwellTimer: 0,
    lastStoppedBusStopId: null,
    stopCooldown: 0,
    active: true,
    waitingAtLight: false,
    waitingInTraffic: false,
    dwellingAtBusStop: false,
    turnSeed: 2,
  };

  sim.vehicles = [lead, trailer];

  for (let i = 0; i < 100; i++) {
    stepTrafficSimulation(sim, 0.05);
    const centerGap = lead.distAlong - trailer.distAlong;
    const minNonOverlap = lead.vehicleLength * 0.5 + trailer.vehicleLength * 0.5;
    assert.ok(
      centerGap >= minNonOverlap + 1.8,
      `Following gap collapsed to ${centerGap.toFixed(2)}m (< ${minNonOverlap + 1.8})`
    );
  }

  assert.equal(trailer.waitingInTraffic, true);
  assert.ok(trailer.speed < 0.2, `Expected trailing vehicle to stop, speed=${trailer.speed}`);
});

test("Traffic: vehicles respect red intersection lights and buses dwell ONLY at explicit stops", () => {
  const save = createDefaultRealmSave({ name: "SignalBusTester" });
  const region = save.regions[save.activeRegionId];
  const sim = createTrafficSimulation(region);

  const sigEdge = sim.graph.orderedEdges.find((e) => sim.graph.signalNodes.has(e.toKey));
  assert.ok(sigEdge, "Expected at least one signalized intersection edge");

  while (true) {
    const light = getIntersectionLightState(sigEdge.toKey, sim.simTime);
    const facing = sigEdge.orientation === "h" ? light.ew : light.ns;
    if (facing === "red") break;
    sim.simTime += 0.5;
  }

  const stopLineDist = Math.max(4, sigEdge.length - 4.2);
  const car: TrafficVehicleState = {
    id: "sig_car",
    kind: "pickup",
    edgeId: sigEdge.edgeId,
    nextEdgeId: null,
    distAlong: Math.max(0.5, stopLineDist - 5.5),
    speed: 10,
    maxSpeed: 12.8,
    vehicleLength: 3.4,
    laneOffset: 1.45,
    x: 0,
    z: 0,
    yaw: sigEdge.yaw,
    targetYaw: sigEdge.yaw,
    dwellTimer: 0,
    lastStoppedBusStopId: null,
    stopCooldown: 0,
    active: true,
    waitingAtLight: false,
    waitingInTraffic: false,
    dwellingAtBusStop: false,
    turnSeed: 3,
  };
  sim.vehicles = [car];

  for (let i = 0; i < 30; i++) {
    stepTrafficSimulation(sim, 0.05);
  }
  assert.equal(car.waitingAtLight, true);
  assert.ok(car.distAlong <= stopLineDist + 0.5, "Vehicle crossed red stop line");
  assert.ok(car.speed < 1.0, `Expected vehicle to brake for red light, speed=${car.speed}`);

  // Buy a bus + explicitly place a bus stop on a connected Collector+ road not already serving a stop
  const bought = attemptBuyBus(save).save;
  const boughtRegion = bought.regions[bought.activeRegionId];
  const analysis = getRegionRoadAnalysis(boughtRegion);
  const existingStopSegs = new Set(sim.graph.busStops.map((s) => s.segId));
  const baseStopCount = sim.graph.busStops.length;
  const eligibleEdge = boughtRegion.roads?.find(
    (r) =>
      !existingStopSegs.has(r.id) &&
      analysis.connectedSegmentIds.has(r.id) &&
      (r.category === "collector" || r.category === "boulevard" || r.category === "transit")
  );
  assert.ok(eligibleEdge);

  const placedStop = attemptToggleBusStop(bought, eligibleEdge.id);
  assert.equal(placedStop.ok, true);
  assert.equal(placedStop.action, "add");

  const updatedRegion = placedStop.save.regions[placedStop.save.activeRegionId];
  const counts = computeDesiredFleetCounts(updatedRegion);
  assert.ok(counts.bus >= 1);

  syncTrafficNetworkAndFleet(sim, updatedRegion);
  assert.ok(sim.vehicles.some((v) => v.kind === "bus"));
  assert.equal(sim.graph.busStops.length, baseStopCount + 1, "Expected 1 newly added explicit bus stop");

  const stop = sim.graph.busStops.find((s) => s.segId === eligibleEdge.id)!;
  assert.ok(stop);
  const bus = sim.vehicles.find((v) => v.kind === "bus")!;
  bus.edgeId = stop.edgeId;
  bus.distAlong = Math.max(0.5, stop.distAlong - 3.0);
  bus.speed = 6;
  bus.dwellTimer = 0;
  bus.stopCooldown = 0;
  bus.lastStoppedBusStopId = null;

  let observedDwell = false;
  for (let i = 0; i < 40; i++) {
    stepTrafficSimulation(sim, 0.05);
    if (bus.dwellingAtBusStop && bus.speed === 0) {
      observedDwell = true;
      break;
    }
  }
  assert.equal(observedDwell, true, "Bus failed to stop and dwell at bus stop");

  for (let i = 0; i < 50; i++) {
    stepTrafficSimulation(sim, 0.05);
  }
  assert.equal(bus.dwellingAtBusStop, false);
  assert.ok(bus.speed > 1.0, "Bus failed to depart after dwell timer expired");

  // Removing the explicit stop restores baseline stop count
  const removedStop = attemptToggleBusStop(placedStop.save, eligibleEdge.id);
  assert.equal(removedStop.ok, true);
  assert.equal(removedStop.action, "remove");
  syncTrafficNetworkAndFleet(sim, removedStop.save.regions[removedStop.save.activeRegionId]);
  assert.equal(sim.graph.busStops.length, baseStopCount);
});
