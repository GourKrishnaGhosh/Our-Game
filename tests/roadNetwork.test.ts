import assert from "node:assert/strict";
import test from "node:test";
import { deriveCityAlerts } from "../src/state/cityAlerts.ts";
import {
  advanceDay,
  attemptBuildRoadPath,
  attemptConstructFacility,
  attemptRemoveRoadPath,
  computeTransitFromState,
  createDefaultRealmSave,
  evaluateParcelInfrastructure,
  getFacilityOperationalReport,
  getParcelRoadAccess,
  getRegionRoadAnalysis,
  getRegionRoads,
  validateFacilityConstruction,
  validateRoadRemoval,
} from "../src/state/cityStore.ts";
import {
  analyzeRoadNetwork,
  buildRoadPathSegments,
  findShortestRoadRoute,
  getRoadClassificationGuide,
  isPlazaInteriorEdge,
  makeRoadEdgeId,
  makeRoadNodeKey,
  ROAD_CATEGORY_SPECS,
  roadNodeToWorld,
  worldToNearestRoadNode,
} from "../src/state/roadNetwork.ts";

test("Road snapping, straight corridors, L-bends, and boundary placement", () => {
  // Boundary node snapping & clamping
  const nw = worldToNearestRoadNode(-999, -999);
  assert.deepEqual(nw, { rLine: 0, cLine: 0 });
  const se = worldToNearestRoadNode(999, 999);
  assert.deepEqual(se, { rLine: 12, cLine: 12 });
  const centerWorld = roadNodeToWorld(6, 6);
  assert.deepEqual(centerWorld, { x: 0, z: 0 });
  assert.deepEqual(worldToNearestRoadNode(centerWorld.x + 3.2, centerWorld.z - 2.9), {
    rLine: 6,
    cLine: 6,
  });

  // Town Square interior edges are protected
  assert.equal(isPlazaInteriorEdge("h", 6, 5), true);
  assert.equal(isPlazaInteriorEdge("h", 6, 6), true);
  assert.equal(isPlazaInteriorEdge("v", 6, 5), true);
  assert.equal(isPlazaInteriorEdge("v", 6, 6), true);
  assert.equal(isPlazaInteriorEdge("h", 5, 5), false);

  // L-bend path auto-routes around Town Square interior when possible
  const aroundPlaza = buildRoadPathSegments(
    { rLine: 5, cLine: 6 },
    { rLine: 6, cLine: 7 },
    "local"
  );
  assert.equal(aroundPlaza.blockedReason, null);
  assert.equal(aroundPlaza.segments.length, 2);
  assert.ok(
    aroundPlaza.segments.every((s) => !isPlazaInteriorEdge(s.orientation, s.line, s.pos))
  );

  // Straight road placement along northern boundary (rLine = 0)
  const save = createDefaultRealmSave({ name: "RoadTester" });
  const startCash = save.regions.sunlit_valley.metrics.cash;
  const built = attemptBuildRoadPath(
    save,
    { rLine: 0, cLine: 0 },
    { rLine: 0, cLine: 3 },
    "collector"
  );
  assert.equal(built.ok, true);
  assert.equal(built.cost, 3 * ROAD_CATEGORY_SPECS.collector.cost);
  assert.equal(
    built.save.regions.sunlit_valley.metrics.cash,
    startCash - built.cost
  );

  const roads = getRegionRoads(built.save.regions.sunlit_valley);
  assert.ok(roads.some((r) => r.id === makeRoadEdgeId("h", 0, 0) && r.category === "collector"));
  assert.ok(roads.some((r) => r.id === makeRoadEdgeId("h", 0, 2) && r.category === "collector"));
});

test("All 4 road categories, upgrades, intersection classification, and transit bonuses", () => {
  let save = createDefaultRealmSave({ name: "CategoryTester" });

  // Build an isolated Local road on line 1, then branch into corner, T-junction, and 4-way
  const leg1 = attemptBuildRoadPath(
    save,
    { rLine: 1, cLine: 1 },
    { rLine: 1, cLine: 3 },
    "local"
  );
  assert.equal(leg1.ok, true);
  save = leg1.save;

  let analysis = getRegionRoadAnalysis(save.regions.sunlit_valley);
  assert.equal(analysis.nodes.get(makeRoadNodeKey(1, 1))?.junctionKind, "dead_end");
  assert.equal(analysis.nodes.get(makeRoadNodeKey(1, 2))?.junctionKind, "straight");

  // Turn 90 degrees at (1,1) -> corner
  const cornerLeg = attemptBuildRoadPath(
    save,
    { rLine: 1, cLine: 1 },
    { rLine: 2, cLine: 1 },
    "collector"
  );
  assert.equal(cornerLeg.ok, true);
  save = cornerLeg.save;
  analysis = getRegionRoadAnalysis(save.regions.sunlit_valley);
  assert.equal(analysis.nodes.get(makeRoadNodeKey(1, 1))?.junctionKind, "corner");

  // Branch north from (1,2) to (0,2) -> T-junction at (1,2)
  const tLeg = attemptBuildRoadPath(
    save,
    { rLine: 1, cLine: 2 },
    { rLine: 0, cLine: 2 },
    "boulevard"
  );
  assert.equal(tLeg.ok, true);
  save = tLeg.save;
  analysis = getRegionRoadAnalysis(save.regions.sunlit_valley);
  assert.equal(analysis.nodes.get(makeRoadNodeKey(1, 2))?.junctionKind, "t_junction");

  // Extend south from (1,2) to (2,2) -> 4-way intersection at (1,2)
  const fourLeg = attemptBuildRoadPath(
    save,
    { rLine: 1, cLine: 2 },
    { rLine: 2, cLine: 2 },
    "transit"
  );
  assert.equal(fourLeg.ok, true);
  save = fourLeg.save;
  analysis = getRegionRoadAnalysis(save.regions.sunlit_valley);
  assert.equal(analysis.nodes.get(makeRoadNodeKey(1, 2))?.junctionKind, "four_way");

  // Distinct widths & categories preserved at the 4-way intersection
  const node12 = analysis.nodes.get(makeRoadNodeKey(1, 2));
  assert.equal(node12?.arms.west?.category, "local");
  assert.equal(node12?.arms.north?.category, "boulevard");
  assert.equal(node12?.arms.south?.category, "transit");

  // Upgrading a connected Tier-1 road segment to Transit Corridor boosts transit capacity & reliability
  const beforeTransit = computeTransitFromState(
    save.regions.sunlit_valley.grid,
    0,
    "clear",
    "none",
    100,
    analysis.summary
  );
  const transitUpgrade = attemptBuildRoadPath(
    save,
    { rLine: 5, cLine: 3 },
    { rLine: 5, cLine: 9 },
    "transit"
  );
  assert.equal(transitUpgrade.ok, true);
  const afterAnalysis = getRegionRoadAnalysis(transitUpgrade.save.regions.sunlit_valley);
  const afterTransit = computeTransitFromState(
    transitUpgrade.save.regions.sunlit_valley.grid,
    0,
    "clear",
    "none",
    100,
    afterAnalysis.summary
  );
  assert.ok(afterTransit.passengerCapacity > beforeTransit.passengerCapacity);
  assert.ok(afterTransit.reliability >= beforeTransit.reliability);
});

test("Disconnected network detection, shortest route calculation, and reconnection", () => {
  let save = createDefaultRealmSave({ name: "GraphTester" });

  // Build an isolated road strip at rLine=1, cLine 4..6 (separated from starter grid at rLine >= 3)
  const island = attemptBuildRoadPath(
    save,
    { rLine: 1, cLine: 4 },
    { rLine: 1, cLine: 6 },
    "local"
  );
  assert.equal(island.ok, true);
  save = island.save;

  let reg = save.regions.sunlit_valley;
  let analysis = getRegionRoadAnalysis(reg);
  assert.equal(analysis.summary.disconnectedSegments, 2);
  assert.equal(
    analysis.disconnectedSegmentIds.has(makeRoadEdgeId("h", 1, 4)),
    true
  );

  // Shortest route from Town Square perimeter (5,5) to (1,6) is unreachable while disconnected
  const routeBefore = findShortestRoadRoute(
    getRegionRoads(reg),
    { rLine: 5, cLine: 5 },
    { rLine: 1, cLine: 6 }
  );
  assert.equal(routeBefore.reachable, false);

  // Disconnected road alert surfaces in HUD alerts
  const alertsBefore = deriveCityAlerts(reg, 4);
  assert.ok(alertsBefore.some((a) => a.id === "disconnected_roads"));

  // Build connecting bridge from (3,4) to (1,4)
  const bridge = attemptBuildRoadPath(
    save,
    { rLine: 3, cLine: 4 },
    { rLine: 1, cLine: 4 },
    "collector"
  );
  assert.equal(bridge.ok, true);
  save = bridge.save;
  reg = save.regions.sunlit_valley;
  analysis = getRegionRoadAnalysis(reg);
  assert.equal(analysis.summary.disconnectedSegments, 0);

  const routeAfter = findShortestRoadRoute(
    getRegionRoads(reg),
    { rLine: 5, cLine: 5 },
    { rLine: 1, cLine: 6 }
  );
  assert.equal(routeAfter.reachable, true);
  assert.ok(routeAfter.distanceBlocks > 0);
  assert.ok(routeAfter.edgeIds.includes(makeRoadEdgeId("h", 1, 5)));

  // Demolishing the bridge segment refunds salvage and disconnects the northern strip again
  const cashBeforeDemolish = reg.metrics.cash;
  const removalCheck = validateRoadRemoval(reg, { rLine: 3, cLine: 4 }, { rLine: 2, cLine: 4 });
  assert.equal(removalCheck.permitted, true);
  assert.ok(removalCheck.refund > 0);

  const removed = attemptRemoveRoadPath(
    save,
    { rLine: 3, cLine: 4 },
    { rLine: 2, cLine: 4 }
  );
  assert.equal(removed.ok, true);
  assert.equal(
    removed.save.regions.sunlit_valley.metrics.cash,
    cashBeforeDemolish + removalCheck.refund
  );
  const analysisAfterDemolish = getRegionRoadAnalysis(removed.save.regions.sunlit_valley);
  assert.ok(analysisAfterDemolish.summary.disconnectedSegments >= 2);
});

test("Strict parcel road adjacency enforces build access, offline efficiency, revenue penalty, and alerts", () => {
  // Construct a scenario where parcel (3,3) has no road touching it, and parcel (3,8) only touches an isolated road
  const save = createDefaultRealmSave({ name: "AccessTester" });

  // Remove all 4 edges bordering parcel (3,3): H:3:3, H:4:3, V:3:3, V:4:3
  const strip33 = structuredClone(save);
  const reg = strip33.regions.sunlit_valley;
  const edgesAround33 = new Set([
    makeRoadEdgeId("h", 3, 3),
    makeRoadEdgeId("h", 4, 3),
    makeRoadEdgeId("v", 3, 3),
    makeRoadEdgeId("v", 4, 3),
  ]);
  reg.roads = getRegionRoads(reg).filter((s) => !edgesAround33.has(s.id));

  // Parcel (3,3) is visually 1 block away from r=4/c=4, but has NO adjacent road edge
  const access33 = getParcelRoadAccess(reg, 3, 3);
  assert.equal(access33.hasAdjacentRoad, false);
  assert.equal(access33.isConnectedToNetwork, false);
  assert.equal(access33.accessStatus, "no_road");

  const parcel33 = reg.grid.find((b) => b.row === 3 && b.col === 3)!;
  const infra33 = evaluateParcelInfrastructure(reg, parcel33);
  assert.equal(infra33.roadTier, "No Road Access");
  const buildCheck33 = validateFacilityConstruction(reg, parcel33, "housing");
  assert.equal(buildCheck33.permitted, false);
  assert.match(buildCheck33.reason ?? "", /No road access/i);

  const attemptNoRoad = attemptConstructFacility(strip33, 3, 3, "housing");
  assert.equal(attemptNoRoad.ok, false);

  // Now isolate parcel (3,8) so its bordering road H:3:8 exists, but all connections to Town Square are severed
  const isolatedSave = structuredClone(save);
  const isoReg = isolatedSave.regions.sunlit_valley;
  const severEdgesFor38 = new Set([
    makeRoadEdgeId("h", 3, 7),
    makeRoadEdgeId("h", 4, 7),
    makeRoadEdgeId("h", 4, 8),
    makeRoadEdgeId("v", 8, 3),
    makeRoadEdgeId("v", 9, 3),
  ]);
  isoReg.roads = getRegionRoads(isoReg).filter((s) => !severEdgesFor38.has(s.id));
  const access38 = getParcelRoadAccess(isoReg, 3, 8);
  assert.equal(access38.hasAdjacentRoad, true);
  assert.equal(access38.isConnectedToNetwork, false);
  assert.equal(access38.accessStatus, "disconnected_road");

  const parcel38 = isoReg.grid.find((b) => b.row === 3 && b.col === 8)!;
  const buildCheck38 = validateFacilityConstruction(isoReg, parcel38, "housing");
  assert.equal(buildCheck38.permitted, false);
  assert.match(buildCheck38.reason ?? "", /disconnected/i);

  // If a building already exists on a parcel whose road connection is later removed:
  // construct a market on (3,4), then demolish all 4 edges bordering (3,4): H:3:4, H:4:4, V:4:3, V:5:3
  const builtMarket = attemptConstructFacility(save, 3, 4, "market");
  assert.equal(builtMarket.ok, true);
  let builtSave = structuredClone(builtMarket.save);
  for (const [a, b] of [
    [{ rLine: 3, cLine: 4 }, { rLine: 3, cLine: 5 }],
    [{ rLine: 4, cLine: 4 }, { rLine: 4, cLine: 5 }],
    [{ rLine: 3, cLine: 4 }, { rLine: 4, cLine: 4 }],
    [{ rLine: 3, cLine: 5 }, { rLine: 4, cLine: 5 }],
  ] as const) {
    const rm = attemptRemoveRoadPath(builtSave, a, b);
    assert.equal(rm.ok, true);
    builtSave = rm.save;
  }
  const builtReg = builtSave.regions.sunlit_valley;
  const market34 = builtReg.grid.find((b) => b.row === 3 && b.col === 4)!;
  assert.equal(market34.facility, "market");

  const report = getFacilityOperationalReport(builtReg, market34);
  assert.equal(report.operationalStatus, "offline");
  assert.equal(report.efficiencyPct, 30);

  const alerts = deriveCityAlerts(builtReg, 4);
  assert.ok(alerts.some((a) => a.id === "unconnected_buildings"));

  // Advance day and verify net daily cash delta is lower than fully connected baseline
  const baselineNext = advanceDay(builtMarket.save);
  const disconnectedNext = advanceDay(builtSave);
  const baselineDelta =
    baselineNext.regions.sunlit_valley.metrics.cash -
    builtMarket.save.regions.sunlit_valley.metrics.cash;
  const disconnectedDelta =
    disconnectedNext.regions.sunlit_valley.metrics.cash -
    builtReg.metrics.cash;
  assert.ok(disconnectedDelta < baselineDelta);

  // Verify analyzeRoadNetwork directly reports the offline built building
  const finalAnalysis = analyzeRoadNetwork(builtReg.grid, getRegionRoads(builtReg));
  assert.ok(finalAnalysis.summary.unconnectedBuiltBuildings >= 1);
});

test("Road upgrades never silently downgrade stronger roads and guide covers all 4 tiers", () => {
  let save = createDefaultRealmSave({ name: "UpgradeGuardTester" });
  const guide = getRoadClassificationGuide();
  assert.equal(guide.length, 4);
  assert.deepEqual(
    guide.map((g) => g.category),
    ["local", "collector", "boulevard", "transit"]
  );

  // Pave a Boulevard segment along row line 2, cols 3..5
  const blvd = attemptBuildRoadPath(
    save,
    { rLine: 2, cLine: 3 },
    { rLine: 2, cLine: 5 },
    "boulevard"
  );
  assert.equal(blvd.ok, true);
  save = blvd.save;

  // Attempt to pave a Local road straight across the same Boulevard corridor (lines 2, cols 3..6)
  const localAttempt = attemptBuildRoadPath(
    save,
    { rLine: 2, cLine: 3 },
    { rLine: 2, cLine: 6 },
    "local"
  );
  assert.equal(localAttempt.ok, true);
  // Only the unbuilt segment (cLine 5..6) was charged; existing boulevard segments kept "boulevard"
  assert.equal(localAttempt.cost, ROAD_CATEGORY_SPECS.local.cost);
  const roadsAfter = getRegionRoads(localAttempt.save.regions.sunlit_valley);
  assert.equal(
    roadsAfter.find((r) => r.id === makeRoadEdgeId("h", 2, 3))?.category,
    "boulevard"
  );
  assert.equal(
    roadsAfter.find((r) => r.id === makeRoadEdgeId("h", 2, 4))?.category,
    "boulevard"
  );
  assert.equal(
    roadsAfter.find((r) => r.id === makeRoadEdgeId("h", 2, 5))?.category,
    "local"
  );

  // Dragging exclusively over equal/higher segments rejects cleanly with 0 cost
  const pureDowngrade = attemptBuildRoadPath(
    localAttempt.save,
    { rLine: 2, cLine: 3 },
    { rLine: 2, cLine: 5 },
    "collector"
  );
  assert.equal(pureDowngrade.ok, false);
});

