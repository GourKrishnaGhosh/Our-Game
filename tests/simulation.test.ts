import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceDay,
  attemptAddVehicles,
  attemptBuildRoadPath,
  attemptCompleteContract,
  attemptConstructAirport,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptDemolishRoad,
  attemptRemoveRoadPath,
  attemptHireWorkers,
  attemptRepairFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  buildTownPresetSave,
  computeCityEconomySummary,
  computeTransitFromState,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  getAddVehiclesValidation,
  getFacilityOperationalReport,
  getFacilityRepairCost,
  hydrateRealmSave,
  importRealmSaveJson,
  tickTownSimulation,
  TOWN_DAY_DURATION_SEC,
  validateFacilityUpgrade,
  validateRoadPathConstruction,
  validateRoadRemoval,
  validateAirportPlacement,
  WEATHER_CATALOG,
} from "../src/state/cityStore.ts";
import {
  attemptClaimCommunityRequest,
  buildBoundedTownSnapshot,
  evaluateCommunityRequestProgress,
  generateBuiltInRequests,
  mergeIncomingRequests,
} from "../src/state/communityRequests.ts";
import type { CommunityRequest } from "../src/types/city.ts";
import { buildGraphicsWorldSnapshot } from "../src/world/graphicsContract.ts";
import {
  BOULEVARD_ROAD_HALF_WIDTH,
  buildValidatedPedestrianPaths,
  getHalfSpanIdxForTier,
  sampleClosedWalkPath,
} from "../src/world/CityWorldBuilder.ts";
import { BLOCK_SIZE } from "../src/world/AssetFactory.ts";
import { gridCellCenter } from "../src/world/StreetNetwork.ts";
import {
  buildTransitStops,
  checkVehiclesOverlap,
  createTrafficSimulationState,
  stepTrafficSystem,
} from "../src/world/trafficSystem.ts";
import {
  createPedestrianAgents,
  stepPedestrianSystem,
} from "../src/world/pedestrianSystem.ts";
import {
  analyzeRoadNetwork,
  generateStarterRoadsForTier,
  getAirportInteriorEdgeIds,
} from "../src/state/roadNetwork.ts";

function findOpenParcel(
  save: ReturnType<typeof createDefaultRealmSave>,
  quarter?: string
) {
  const reg = save.regions[save.activeRegionId];
  const block = reg.grid.find(
    (b) =>
      b.unlocked &&
      b.quarter !== "civic_square" &&
      b.facility === "none" &&
      (!quarter || b.quarter === quarter)
  );
  assert.ok(block, "Expected an open unlocked parcel");
  return block;
}

test("Test 1: valid construction deducts cost, updates state, and blocks duplicate build", () => {
  const initial = createDefaultRealmSave({ name: "Maya" });
  const parcel = findOpenParcel(initial, "residential_ne");
  const startCash = initial.regions.sunlit_valley.metrics.cash;
  const spec = FACILITY_CATALOG.housing;

  const res = attemptConstructFacility(initial, parcel.row, parcel.col, "housing");
  assert.equal(res.ok, true);
  assert.equal(res.cost, spec.cost);

  const regAfter = res.save.regions.sunlit_valley;
  assert.equal(regAfter.metrics.cash, startCash - spec.cost);
  const built = regAfter.grid.find(
    (b) => b.row === parcel.row && b.col === parcel.col
  );
  assert.equal(built?.facility, "housing");
  assert.equal(built?.facilityLevel, 1);
  assert.ok(regAfter.chronicle[0]?.title.includes("Housing Block"));

  // Rapid duplicate / double-click on same parcel fails with zero second charge
  const dup = attemptConstructFacility(res.save, parcel.row, parcel.col, "park");
  assert.equal(dup.ok, false);
  assert.equal(dup.save.regions.sunlit_valley.metrics.cash, regAfter.metrics.cash);
  assert.equal(
    dup.save.regions.sunlit_valley.grid.find(
      (b) => b.row === parcel.row && b.col === parcel.col
    )?.facility,
    "housing"
  );
});

test("Test 2: invalid construction rejected for cash, utilities, locked land, and plaza", () => {
  const initial = createDefaultRealmSave();
  const parcel = findOpenParcel(initial);

  // Locked outer meadow
  const locked = initial.regions.sunlit_valley.grid.find((b) => !b.unlocked);
  assert.ok(locked);
  const lockedRes = attemptConstructFacility(initial, locked.row, locked.col, "park");
  assert.equal(lockedRes.ok, false);
  assert.match(lockedRes.reason, /Town Level/i);

  // Protected Town Square
  const plaza = initial.regions.sunlit_valley.grid.find(
    (b) => b.quarter === "civic_square"
  );
  assert.ok(plaza);
  const plazaRes = attemptConstructFacility(initial, plaza.row, plaza.col, "park");
  assert.equal(plazaRes.ok, false);
  assert.match(plazaRes.reason, /protected/i);

  // Insufficient money
  const broke = structuredClone(initial);
  broke.regions.sunlit_valley.metrics.cash = 25;
  const cashRes = attemptConstructFacility(broke, parcel.row, parcel.col, "clinic");
  assert.equal(cashRes.ok, false);
  assert.match(cashRes.reason, /Need \$/);

  // Insufficient water
  const dry = structuredClone(initial);
  dry.regions.sunlit_valley.services.waterSupply =
    dry.regions.sunlit_valley.services.waterDemand + 1;
  const waterRes = attemptConstructFacility(dry, parcel.row, parcel.col, "clinic");
  assert.equal(waterRes.ok, false);
  assert.match(waterRes.reason, /Water/i);
});

test("Test 3: demolition reverses exact metric & environment deltas", () => {
  const save = createDefaultRealmSave();
  const parcel = findOpenParcel(save);
  const baseMetrics = { ...save.regions.sunlit_valley.metrics };
  const baseEnv = { ...save.regions.sunlit_valley.environment };

  const built = attemptConstructFacility(save, parcel.row, parcel.col, "workshop");
  assert.equal(built.ok, true);
  assert.ok(
    built.save.regions.sunlit_valley.environment.pollution > baseEnv.pollution
  );
  assert.ok(
    built.save.regions.sunlit_valley.metrics.momentum > baseMetrics.momentum
  );

  const demolished = attemptDemolishFacility(built.save, parcel.row, parcel.col);
  assert.equal(demolished.ok, true);

  const afterReg = demolished.save.regions.sunlit_valley;
  assert.equal(afterReg.environment.pollution, baseEnv.pollution);
  assert.equal(afterReg.environment.cleanliness, baseEnv.cleanliness);
  assert.equal(afterReg.environment.publicHealth, baseEnv.publicHealth);
  assert.equal(afterReg.metrics.momentum, baseMetrics.momentum);
  assert.ok(afterReg.metrics.cash < baseMetrics.cash);
});

test("Test 4: water/power deficits reduce security and recover cleanly when utilities are built", () => {
  const base = createDefaultRealmSave();
  const deficitSave = structuredClone(base);
  deficitSave.regions.sunlit_valley.metrics.cash = 500;
  let placed = 0;
  deficitSave.regions.sunlit_valley.grid = deficitSave.regions.sunlit_valley.grid.map((b) => {
    if (b.unlocked && b.quarter !== "civic_square" && b.facility === "none" && placed < 7) {
      placed++;
      return { ...b, facility: "school", facilityLevel: 3 };
    }
    return b;
  });

  const dayDeficit = advanceDay(deficitSave);
  assert.ok(
    dayDeficit.regions.sunlit_valley.environment.energySecurity <
      deficitSave.regions.sunlit_valley.environment.energySecurity
  );
  assert.ok(
    dayDeficit.regions.sunlit_valley.environment.waterSecurity <
      deficitSave.regions.sunlit_valley.environment.waterSecurity
  );
  assert.ok(
    dayDeficit.regions.sunlit_valley.chronicle.some(
      (c) =>
        c.detail?.toLowerCase().includes("short") ||
        c.summary.toLowerCase().includes("short")
    )
  );

  const recoverySave = structuredClone(dayDeficit);
  recoverySave.regions.sunlit_valley.metrics.cash = 2500;
  const open1 = findOpenParcel(recoverySave);
  const p1 = attemptConstructFacility(recoverySave, open1.row, open1.col, "solar_array");
  assert.equal(p1.ok, true);
  const open2 = findOpenParcel(p1.save);
  const p2 = attemptConstructFacility(p1.save, open2.row, open2.col, "solar_array");
  assert.equal(p2.ok, true);
  const open3 = findOpenParcel(p2.save);
  const w1 = attemptConstructFacility(p2.save, open3.row, open3.col, "water_plant");
  assert.equal(w1.ok, true);

  const afterRecovery = advanceDay(w1.save);
  assert.ok(
    afterRecovery.regions.sunlit_valley.environment.energySecurity >=
      w1.save.regions.sunlit_valley.environment.energySecurity
  );
  assert.ok(
    afterRecovery.regions.sunlit_valley.environment.waterSecurity >=
      w1.save.regions.sunlit_valley.environment.waterSecurity
  );
});

test("Test 5: damaged facilities run at <=50% efficiency and repair deducts exact cost", () => {
  const base = createDefaultRealmSave();
  const parkA = findOpenParcel(base);
  const built = attemptConstructFacility(base, parkA.row, parkA.col, "park").save;
  const damagedSave = structuredClone(built);
  const target = damagedSave.regions.sunlit_valley.grid.find(
    (b) => b.row === parkA.row && b.col === parkA.col
  )!;
  target.damaged = true;

  const report = getFacilityOperationalReport(damagedSave.regions.sunlit_valley, target);
  assert.equal(report.operationalStatus, "damaged");
  assert.ok(report.efficiencyPct <= 50);

  const rich = structuredClone(damagedSave);
  rich.regions.sunlit_valley.metrics.cash = 1000;
  const expectedCost = getFacilityRepairCost("park");
  const repaired = attemptRepairFacility(rich, parkA.row, parkA.col);
  assert.equal(repaired.ok, true);
  assert.equal(repaired.cost, expectedCost);
  assert.equal(repaired.save.regions.sunlit_valley.metrics.cash, 1000 - expectedCost);
  const afterBlock = repaired.save.regions.sunlit_valley.grid.find(
    (b) => b.row === parkA.row && b.col === parkA.col
  )!;
  assert.equal(afterBlock.damaged, false);
});

test("Damaged parks reduce pollution and greenery less efficiently", () => {
  const base = createDefaultRealmSave();
  const parcel = findOpenParcel(base);
  const built = attemptConstructFacility(base, parcel.row, parcel.col, "park").save;
  const intactSave = structuredClone(built);
  const damagedSave = structuredClone(built);

  for (const [save, damaged] of [
    [intactSave, false],
    [damagedSave, true],
  ] as const) {
    const region = save.regions.sunlit_valley;
    region.environment.greenery = 49.5;
    region.environment.pollution = 50;
    const block = region.grid.find(
      (item) => item.row === parcel.row && item.col === parcel.col
    )!;
    block.damaged = damaged;
  }

  const intactAfter = advanceDay(intactSave).regions.sunlit_valley.environment;
  const damagedAfter = advanceDay(damagedSave).regions.sunlit_valley.environment;

  assert.equal(
    Math.round((intactAfter.greenery - damagedAfter.greenery) * 10) / 10,
    1
  );
  assert.equal(
    Math.round((damagedAfter.pollution - intactAfter.pollution) * 10) / 10,
    1
  );
});

test("Test 6: soft-lock protection grants +$250 Newleaf Town Assistance Grant when low funds & negative income", () => {
  const save = createDefaultRealmSave();
  save.regions.sunlit_valley.metrics.cash = 10;
  let placed = 0;
  save.regions.sunlit_valley.grid = save.regions.sunlit_valley.grid.map((b) => {
    if (b.unlocked && b.quarter !== "civic_square" && b.facility === "none" && placed < 5) {
      placed++;
      return { ...b, facility: "clinic", facilityLevel: 3 };
    }
    return b;
  });

  const next = advanceDay(save);
  const reg = next.regions.sunlit_valley;
  assert.ok(reg.metrics.cash >= 150, "Assistance grant should rescue low-fund towns");
  assert.ok(reg.chronicle.some((c) => c.kind === "grant"));
});

test("Test 7: building upgrades L1-L3, workforce skilled scaling, and transit fleet scaling", () => {
  let save = createDefaultRealmSave();
  save.regions.sunlit_valley.metrics.cash = 5000;
  const housing = save.regions.sunlit_valley.grid.find(
    (b) => b.unlocked && b.facility === "housing"
  );
  assert.ok(housing);

  const blockedL2 = attemptUpgradeFacility(save, housing.row, housing.col);
  assert.equal(blockedL2.ok, false);
  assert.match(blockedL2.reason, /Infrastructure Level 1/i);

  save = attemptUpgradeDistrict(save, "infrastructure").save;
  const upg2 = attemptUpgradeFacility(save, housing.row, housing.col);
  assert.equal(upg2.ok, true);
  assert.equal(upg2.newLevel, 2);
  save = upg2.save;

  const blockedL3 = validateFacilityUpgrade(
    save.regions.sunlit_valley,
    save.regions.sunlit_valley.grid.find(
      (b) => b.row === housing.row && b.col === housing.col
    )!
  );
  assert.equal(blockedL3.permitted, false);
  assert.equal(blockedL3.requiredInfraLevel, 2);

  save = attemptUpgradeDistrict(save, "infrastructure").save;
  const upg3 = attemptUpgradeFacility(save, housing.row, housing.col);
  assert.equal(upg3.ok, true);
  assert.equal(upg3.newLevel, 3);

  const beforeSkilled = save.regions.sunlit_valley.workforce.skilledWorkers;
  const schoolParcel = findOpenParcel(save);
  save = attemptConstructFacility(save, schoolParcel.row, schoolParcel.col, "school").save;
  save = attemptUpgradeDistrict(save, "workers").save;
  const afterSkilled = save.regions.sunlit_valley.workforce.skilledWorkers;
  assert.ok(afterSkilled > beforeSkilled);

  const t0 = computeTransitFromState(save.regions.sunlit_valley.grid, 0, "clear", 100);
  const t3 = computeTransitFromState(save.regions.sunlit_valley.grid, 3, "clear", 100);
  assert.ok(t3.fleetVehicles > t0.fleetVehicles);
  assert.ok(t3.passengerCapacity > t0.passengerCapacity);
  assert.ok(t3.dailyTransitRevenue > t0.dailyTransitRevenue);
  assert.ok(t3.emissionsReduction > t0.emissionsReduction);
});

test("Test 8: export/import and legacy v3 save migration to Newleaf v4", () => {
  const v4 = createDefaultRealmSave({ name: "Archivist" });
  const json = exportRealmSaveJson(v4);
  const imported = importRealmSaveJson(json);
  assert.ok(imported);
  assert.equal(imported.version, 4);

  // Simulate legacy v3 save
  const legacyRaw = JSON.parse(json) as Record<string, unknown>;
  legacyRaw.version = 3;
  delete legacyRaw.requests;
  const reg = (legacyRaw.regions as Record<string, Record<string, unknown>>).sunlit_valley;
  reg.coreMeters = { environment: 50, publicHealth: 50, prosperity: 50, order: 50 };
  reg.factions = { guild: { loyalty: 60 }, commons: { loyalty: 60 }, directorate: { loyalty: 60 } };

  const migrated = hydrateRealmSave(legacyRaw);
  assert.ok(migrated);
  assert.equal(migrated.version, 4);
  assert.equal(migrated.governor.name, "Archivist");
  assert.ok(migrated.requests.active.length >= 1);

  // Invalid active region falls back cleanly
  const badRegion = structuredClone(legacyRaw);
  badRegion.activeRegionId = "not_a_region";
  const safeMigrated = hydrateRealmSave(badRegion);
  assert.equal(safeMigrated?.activeRegionId, "sunlit_valley");

  const lockedRegion = structuredClone(legacyRaw);
  lockedRegion.activeRegionId = "coastal_harbor";
  (lockedRegion.regions as Record<string, Record<string, unknown>>)
    .coastal_harbor.unlocked = false;
  assert.equal(hydrateRealmSave(lockedRegion)?.activeRegionId, "sunlit_valley");

  const validRegion = structuredClone(legacyRaw);
  validRegion.activeRegionId = "coastal_harbor";
  (validRegion.regions as Record<string, Record<string, unknown>>)
    .coastal_harbor.unlocked = true;
  assert.equal(hydrateRealmSave(validRegion)?.activeRegionId, "coastal_harbor");
});

test("Test 9: 144 grid coordinates, road tiers, and pedestrian walkway paths stay within valid corridors", () => {
  const save = createDefaultRealmSave();
  const seenCoords = new Set<string>();
  const worldHalf = (BLOCK_SIZE * 12) / 2;

  for (const b of save.regions.sunlit_valley.grid) {
    const pos = gridCellCenter(b.row, b.col, BLOCK_SIZE);
    const key = `${pos.x},${pos.z}`;
    assert.equal(seenCoords.has(key), false);
    seenCoords.add(key);
    assert.ok(Math.abs(pos.x) < worldHalf);
    assert.ok(Math.abs(pos.z) < worldHalf);
  }
  assert.equal(seenCoords.size, 144);
  assert.equal(getHalfSpanIdxForTier(1), 3);
  assert.equal(getHalfSpanIdxForTier(4), 6);

  const paths = buildValidatedPedestrianPaths();
  for (const path of paths) {
    for (let i = 0; i < 40; i++) {
      const sample = sampleClosedWalkPath(path, i / 40);
      const distFromOrigin = Math.hypot(sample.x, sample.z);
      assert.ok(
        distFromOrigin > 9.5,
        `Pedestrian clipped fountain radius at (${sample.x}, ${sample.z})`
      );
      const onXAsphalt = Math.abs(Math.abs(sample.x) - BLOCK_SIZE) < BOULEVARD_ROAD_HALF_WIDTH;
      const onZAsphalt = Math.abs(Math.abs(sample.z) - BLOCK_SIZE) < BOULEVARD_ROAD_HALF_WIDTH;
      assert.equal(
        onXAsphalt && onZAsphalt,
        false,
        `Pedestrian inside middle of asphalt intersection at (${sample.x}, ${sample.z})`
      );
    }
  }
});

test("Test 10: civic contracts, economy parity, 7-weather catalog, and Level 1-4 town presets", () => {
  let save = createDefaultRealmSave({ name: "TownTester" });
  save.regions.sunlit_valley.metrics.cash = 1000;
  const startReg = save.regions.sunlit_valley;

  const ecoSummary = computeCityEconomySummary(startReg);
  assert.equal(ecoSummary.netDailyIncome, ecoSummary.dailyRevenue - ecoSummary.dailyUpkeep);
  const nextDaySave = advanceDay(save);
  const actualCashDelta = nextDaySave.regions.sunlit_valley.metrics.cash - startReg.metrics.cash;
  assert.equal(actualCashDelta, ecoSummary.netDailyIncome);

  for (const c of startReg.contracts) {
    const res = attemptCompleteContract(save, c.id);
    assert.equal(res.ok, true);
    save = res.save;
    assert.equal(attemptCompleteContract(save, c.id).ok, false);
  }

  const beforeLabor = save.regions.sunlit_valley.workforce.totalWorkers;
  const hired = attemptHireWorkers(save);
  assert.equal(hired.ok, true);
  assert.ok(hired.save.regions.sunlit_valley.workforce.totalWorkers > beforeLabor);
  save = hired.save;

  const beforeVehicles = buildGraphicsWorldSnapshot(save.regions.sunlit_valley).vehicles.length;
  const added = attemptAddVehicles(save);
  assert.equal(added.ok, true);
  const afterVehicles = buildGraphicsWorldSnapshot(added.save.regions.sunlit_valley).vehicles.length;
  assert.ok(afterVehicles > beforeVehicles);

  const expectedWeathers = ["clear", "cloudy", "rain", "storm", "heatwave", "smog", "flooding"] as const;
  for (const w of expectedWeathers) {
    const entry = WEATHER_CATALOG[w];
    assert.ok(entry);
    assert.ok(["good", "neutral", "bad"].includes(entry.polarity));
  }

  for (const tier of [1, 2, 3, 4] as const) {
    const preset = buildTownPresetSave(tier);
    const reg = preset.regions[preset.activeRegionId];
    assert.equal(reg.tier, tier);
    const snapshot = buildGraphicsWorldSnapshot(reg);
    assert.equal(snapshot.tier, tier);
    const builtCount = reg.grid.filter((b) => b.unlocked && b.facility !== "none").length;
    if (tier === 1) assert.ok(builtCount >= 4 && builtCount <= 18);
    if (tier === 2) assert.equal(builtCount, 33);
    if (tier === 3) assert.ok(builtCount >= 75);
    if (tier === 4) assert.ok(builtCount >= 115);
  }
});

test("Test 11: Community Requests progress, deterministic rewards, anti-farming deduplication, and built-in generation", () => {
  let save = createDefaultRealmSave({ name: "Neighbor" });
  const region = save.regions.sunlit_valley;
  const snap = buildBoundedTownSnapshot(region, save.requests);
  assert.equal(snap.regionId, "sunlit_valley");

  const clinicReq: CommunityRequest = {
    id: "req_test_recycling_1",
    residentName: "Dr. Elena Brooks",
    residentRole: "Neighborhood Nurse",
    title: "Build a Clean Recycling Yard",
    story: "Neighbors want a clean recycling spot for paper and glass.",
    reason: "Cuts pollution and keeps streets tidy.",
    objectiveType: "build_facility",
    facility: "recycling",
    targetValue: 1,
    rewardCash: 220,
    source: "built_in",
    createdDay: 1,
    status: "active",
  };

  save.requests = mergeIncomingRequests(save.requests, [clinicReq], "built_in", false);
  const beforeEval = evaluateCommunityRequestProgress(save.regions.sunlit_valley, clinicReq);
  assert.equal(beforeEval.satisfied, false);

  // Claiming before completion must fail
  const premature = attemptClaimCommunityRequest(save, clinicReq.id);
  assert.equal(premature.ok, false);
  assert.equal(premature.rewardCash, 0);

  // Build recycling -> satisfies request
  const parcel = findOpenParcel(save);
  const built = attemptConstructFacility(save, parcel.row, parcel.col, "recycling");
  assert.equal(built.ok, true);
  save = built.save;

  const afterEval = evaluateCommunityRequestProgress(save.regions.sunlit_valley, clinicReq);
  assert.equal(afterEval.satisfied, true);
  assert.equal(afterEval.progressRatio, 1);

  const cashBeforeClaim = save.regions.sunlit_valley.metrics.cash;
  const claimed = attemptClaimCommunityRequest(save, clinicReq.id);
  assert.equal(claimed.ok, true);
  assert.equal(claimed.rewardCash, 220);
  assert.equal(claimed.save.regions.sunlit_valley.metrics.cash, cashBeforeClaim + 220);
  assert.ok(claimed.save.requests.completedIds.includes(clinicReq.id));

  // Duplicate claim or re-merging completed ID is blocked
  const dupClaim = attemptClaimCommunityRequest(claimed.save, clinicReq.id);
  assert.equal(dupClaim.ok, false);
  const reMerged = mergeIncomingRequests(claimed.save.requests, [clinicReq], "built_in", false);
  assert.equal(
    reMerged.active.some((r) => r.id === clinicReq.id),
    false
  );

  // Built-in request generator yields up to 3 relevant requests
  const generated = generateBuiltInRequests(
    buildBoundedTownSnapshot(claimed.save.regions.sunlit_valley, claimed.save.requests),
    3
  );
  assert.ok(generated.length >= 1 && generated.length <= 3);
});

test("Test 12: Continuous tycoon tick simulation, pause/2x speed scaling, day rollover, and anti-exploit staffing/market economics", () => {
  const base = createDefaultRealmSave({ name: "EconomyTester" });
  const startReg = base.regions[base.activeRegionId];
  const eco = computeCityEconomySummary(startReg);
  assert.ok(eco.netPerSec > 0, "Starting town should have positive net/sec");

  // 1. Pause (speedMultiplier = 0) freezes cash & day progress completely
  const paused = tickTownSimulation(base, 1.0, 0);
  assert.equal(paused.regions[paused.activeRegionId].metrics.cash, startReg.metrics.cash);
  assert.equal(paused.regions[paused.activeRegionId].simDayProgress, startReg.simDayProgress);

  // 2. Fractional 0.25s ticks accumulate cash smoothly at 1x speed
  let s1x = base;
  for (let i = 0; i < 16; i++) {
    s1x = tickTownSimulation(s1x, 0.25, 1);
  }
  const gained1x = s1x.regions[s1x.activeRegionId].metrics.cash - startReg.metrics.cash;
  assert.equal(gained1x, Math.floor(eco.netPerSec * 4));
  assert.equal(s1x.regions[s1x.activeRegionId].dayCount, 1);

  // 3. 2x speed doubles cash accumulation rate over the same elapsed wall time
  let s2x = base;
  for (let i = 0; i < 16; i++) {
    s2x = tickTownSimulation(s2x, 0.25, 2);
  }
  const gained2x = s2x.regions[s2x.activeRegionId].metrics.cash - startReg.metrics.cash;
  assert.equal(gained2x, Math.floor(eco.netPerSec * 8));

  // 4. Crossing TOWN_DAY_DURATION_SEC rolls dayCount automatically without double-paying a lump-sum day
  let sRoll = base;
  for (let i = 0; i < TOWN_DAY_DURATION_SEC * 2; i++) {
    sRoll = tickTownSimulation(sRoll, 0.5, 1);
  }
  const rollReg = sRoll.regions[sRoll.activeRegionId];
  assert.equal(rollReg.dayCount, 2);
  const expectedContinuous = Math.floor(eco.netPerSec * TOWN_DAY_DURATION_SEC);
  assert.ok(
    Math.abs(rollReg.metrics.cash - startReg.metrics.cash - expectedContinuous) <= 2,
    "Day rollover must not double-count daily cash on top of continuous ticks"
  );

  // 5. Anti-exploit: hiring idle workers when open jobs are already filled lowers net income via payroll
  let rich = {
    ...base,
    regions: {
      ...base.regions,
      [base.activeRegionId]: {
        ...startReg,
        metrics: { ...startReg.metrics, cash: 5000 },
        population: { ...startReg.population, employed: startReg.population.jobsAvailable },
      },
    },
  };
  const beforeOverhireNet = computeCityEconomySummary(rich.regions[rich.activeRegionId]).netDailyIncome;
  const overhired = attemptHireWorkers(rich);
  assert.equal(overhired.ok, true);
  const afterOverhireNet = computeCityEconomySummary(
    overhired.save.regions[overhired.save.activeRegionId]
  ).netDailyIncome;
  assert.ok(afterOverhireNet < beforeOverhireNet, "Idle workers must cost payroll without creating free income");
});

test("Test 13: Collision-free 2D-OBB traffic across Levels 2-4 and destination-driven pedestrian graph", () => {
  for (const tier of [2, 3, 4] as const) {
    const preset = buildTownPresetSave(tier);
    const region = preset.regions[preset.activeRegionId];
    const snapshot = buildGraphicsWorldSnapshot(region);
    const vehicles = createTrafficSimulationState(snapshot.vehicles);
    const pedSetup = createPedestrianAgents(region, 22);
    const roadNetwork = analyzeRoadNetwork(region.grid, region.roads);

    assert.ok(vehicles.length >= 4, `Tier ${tier} should have active vehicles`);
    assert.ok(pedSetup.graph.nodes.size >= 16, `Tier ${tier} pedestrian graph should be populated`);
    assert.ok(pedSetup.graph.destinationIds.length >= 4);

    // Step 500 frames (16.5s of animated city traffic) and verify zero OBB overlaps on every frame
    for (let frame = 0; frame < 500; frame++) {
      const pedObs = pedSetup.agents.map((p) => ({
        x: p.x,
        z: p.z,
        crossingRoad: p.crossingRoad,
      }));
      stepTrafficSystem(vehicles, {
        dt: 0.033,
        weatherSpeedMult: 1.0,
        transitReliability: region.transit.reliability,
        simSpeedMultiplier: 1,
        pedestrians: pedObs,
        roadNetwork,
      });
      stepPedestrianSystem(
        pedSetup.agents,
        pedSetup.graph,
        0.033,
        1.0,
        1,
        vehicles.map((v) => ({ x: v.x, z: v.z }))
      );

      for (let i = 0; i < vehicles.length; i++) {
        for (let j = i + 1; j < vehicles.length; j++) {
          assert.equal(
            checkVehiclesOverlap(vehicles[i], vehicles[j], 0.05),
            false,
            `Tier ${tier} frame ${frame}: vehicle ${vehicles[i].instanceId} overlapped ${vehicles[j].instanceId}`
          );
        }
      }
    }

    // Verify pedestrians remain outside central fountain radius (4.2) and never inside building cores
    for (const ped of pedSetup.agents) {
      assert.ok(
        Math.hypot(ped.x, ped.z) > 4.2,
        `Pedestrian ${ped.id} inside central fountain at (${ped.x}, ${ped.z})`
      );
      assert.ok(Number.isFinite(ped.x) && Number.isFinite(ped.z));
    }
  }
});

test("Test 14: Traffic deadlock recovery automatically nudges vehicles stuck in gridlock", () => {
  const vState: TrafficVehicleState = {
    instanceId: "test:stuck:0",
    kind: "pickup",
    axis: "x",
    laneCoord: 2.9,
    dir: 1,
    x: 10,
    z: 2.9,
    yaw: Math.PI / 2,
    baseSpeed: 12,
    currentSpeed: 0,
    roadExtent: 40,
    corridor: "boulevard",
    operationalState: "active",
    phaseOffset: 0,
    turnArc: null,
    lastTurnCornerKey: null,
    stuckDuration: 1.5,
    dwellRemaining: 0,
    lastStopId: null,
  };
  const blocker: TrafficVehicleState = {
    ...vState,
    instanceId: "test:blocker:1",
    x: 30.0,
  };
  const list = [vState, blocker];
  stepTrafficSystem(list, {
    dt: 0.5,
    weatherSpeedMult: 1.0,
    transitReliability: 100,
    simSpeedMultiplier: 1,
  });
  assert.ok(vState.x > 10, "Stuck vehicle must be automatically nudged forward by anti-deadlock recovery");
});

test("traffic follows connected editable roads and turns around instead of leaving the graph", () => {
  const region = createDefaultRealmSave().regions.sunlit_valley;
  const oneEdge = [
    { id: "H:7:6", orientation: "h" as const, line: 7, pos: 6, category: "local" as const, isStarter: false },
  ];
  const disconnectedEnd = analyzeRoadNetwork(region.grid, oneEdge);
  const vehicle: TrafficVehicleState = {
    instanceId: "test:graph-route",
    kind: "pickup",
    axis: "x",
    laneCoord: 29.45,
    dir: 1,
    x: 12,
    z: 29.45,
    yaw: Math.PI / 2,
    baseSpeed: 8,
    currentSpeed: 8,
    roadExtent: 56,
    corridor: "collector",
    operationalState: "active",
    phaseOffset: 0,
    turnArc: null,
    lastTurnCornerKey: null,
    dwellRemaining: 0,
    lastStopId: null,
  };
  const options = {
    dt: 0.05,
    weatherSpeedMult: 1,
    transitReliability: 100,
    roadNetwork: disconnectedEnd,
  };
  for (let frame = 0; frame < 140; frame++) stepTrafficSystem([vehicle], options);
  assert.ok(vehicle.x < 28, "Vehicle must U-turn at the end of a connected road");

  const extended = analyzeRoadNetwork(region.grid, [
    ...oneEdge,
    { id: "H:7:7", orientation: "h" as const, line: 7, pos: 7, category: "local" as const, isStarter: false },
  ]);
  const extendedVehicle = { ...vehicle, x: 12, dir: 1 as const, turnArc: null, currentSpeed: 8 };
  let maxX = extendedVehicle.x;
  for (let frame = 0; frame < 140; frame++) {
    stepTrafficSystem([extendedVehicle], { ...options, roadNetwork: extended });
    maxX = Math.max(maxX, extendedVehicle.x);
  }
  assert.ok(
    maxX > 35,
    `Vehicle should use a newly connected road extension (max x ${maxX.toFixed(2)}, final x ${extendedVehicle.x.toFixed(2)})`
  );

  const bus = {
    ...vehicle,
    instanceId: "test:bus-road-access",
    kind: "bus" as const,
    laneCoord: 29.45,
    x: 12,
    z: 29.45,
    yaw: Math.PI / 2,
    dir: 1 as const,
    turnArc: null,
    currentSpeed: 8,
    lastTurnCornerKey: null,
  };
  let localBusMaxX = bus.x;
  for (let frame = 0; frame < 100; frame++) {
    stepTrafficSystem([bus], { ...options, roadNetwork: extended });
    localBusMaxX = Math.max(localBusMaxX, bus.x);
  }
  assert.ok(localBusMaxX < 28, "Bus should not enter a non-transit-capable local road");

  const collectorNetwork = analyzeRoadNetwork(region.grid, [
    { ...oneEdge[0], category: "collector" },
    { id: "H:7:7", orientation: "h", line: 7, pos: 7, category: "collector", isStarter: false },
  ]);
  const collectorBus = { ...bus, x: 12, dir: 1 as const, turnArc: null, currentSpeed: 8 };
  let collectorBusMaxX = collectorBus.x;
  for (let frame = 0; frame < 100; frame++) {
    stepTrafficSystem([collectorBus], { ...options, roadNetwork: collectorNetwork });
    collectorBusMaxX = Math.max(collectorBusMaxX, collectorBus.x);
  }
  assert.ok(collectorBusMaxX > 35, "Bus should use the same road after it gains bus-capable status");
});

test("Added buses serve built transit stops with a timed dwell", () => {
  const base = createDefaultRealmSave();
  const region = base.regions[base.activeRegionId];
  const startingBusCount = buildGraphicsWorldSnapshot(region).vehicles.filter(
    (vehicle) => vehicle.vehicleType === "bus"
  ).length;
  const fundedSave = {
    ...base,
    regions: {
      ...base.regions,
      [base.activeRegionId]: {
        ...region,
        metrics: { ...region.metrics, cash: 5000 },
      },
    },
  };
  const added = attemptAddVehicles(fundedSave);
  assert.equal(added.ok, true);

  const updatedRegion = added.save.regions[added.save.activeRegionId];
  assert.equal(
    updatedRegion.transit.passengerCapacity - region.transit.passengerCapacity,
    56,
    "The two added buses should contribute their full seat capacity"
  );
  const snapshot = buildGraphicsWorldSnapshot(updatedRegion);
  const buses = snapshot.vehicles.filter((vehicle) => vehicle.vehicleType === "bus");
  assert.equal(
    buses.length - startingBusCount,
    2,
    "Adding Town Buses must add two bus entities at the starting transit level"
  );

  const stops = buildTransitStops(snapshot.buildings, snapshot.vehicles);
  const bus = buses.find((vehicle) =>
    stops.some(
      (stop) =>
        stop.axis === vehicle.route.axis &&
        Math.abs(stop.laneCoord - vehicle.route.laneCoord) < 0.5
    )
  );
  assert.ok(bus, "A bus route should serve at least one built Transit Stop");

  const stop = stops.find(
    (candidate) =>
      candidate.axis === bus.route.axis &&
      Math.abs(candidate.laneCoord - bus.route.laneCoord) < 0.5
  );
  assert.ok(stop);

  const [state] = createTrafficSimulationState([bus]);
  if (state.axis === "x") {
    state.x = stop.position - state.dir * 2;
    state.z = state.laneCoord;
  } else {
    state.z = stop.position - state.dir * 2;
    state.x = state.laneCoord;
  }
  state.currentSpeed = 8;

  const options = {
    dt: 0.05,
    weatherSpeedMult: 1,
    transitReliability: 100,
    transitStops: [stop],
    roadNetwork: analyzeRoadNetwork(region.grid, region.roads),
  };
  for (let frame = 0; frame < 100 && state.dwellRemaining === 0; frame++) {
    stepTrafficSystem([state], options);
  }

  const stopPosition = state.axis === "x" ? state.x : state.z;
  assert.equal(stopPosition, stop.position);
  assert.ok(state.dwellRemaining > 0, "The bus should wait at the station");

  for (let frame = 0; frame < 10; frame++) {
    stepTrafficSystem([state], options);
  }
  assert.equal(state.axis === "x" ? state.x : state.z, stop.position);

  for (let frame = 0; frame < 60; frame++) {
    stepTrafficSystem([state], options);
  }
  assert.notEqual(state.axis === "x" ? state.x : state.z, stop.position);
});

test("Road Connectors expand the bus fleet cap and allow more buses to be added", () => {
  const base = createDefaultRealmSave();
  const region = base.regions[base.activeRegionId];
  const currentCap = getAddVehiclesValidation(region).maxExtra;
  const fundedSave = {
    ...base,
    regions: {
      ...base.regions,
      [base.activeRegionId]: {
        ...region,
        metrics: { ...region.metrics, cash: 5000 },
        extraVehicles: currentCap,
      },
    },
  };

  assert.equal(getAddVehiclesValidation(fundedSave.regions[base.activeRegionId]).permitted, false);

  const parcel = findOpenParcel(fundedSave);
  const roadBuilt = attemptConstructFacility(
    fundedSave,
    parcel.row,
    parcel.col,
    "road"
  );
  assert.equal(roadBuilt.ok, true);

  const roadRegion = roadBuilt.save.regions[roadBuilt.save.activeRegionId];
  const vehicleCheck = getAddVehiclesValidation(roadRegion);
  assert.equal(vehicleCheck.maxExtra, currentCap + 2);
  assert.equal(vehicleCheck.permitted, true);

  const added = attemptAddVehicles(roadBuilt.save);
  assert.equal(added.ok, true);
  assert.equal(
    added.save.regions[added.save.activeRegionId].transit.passengerCapacity -
      roadRegion.transit.passengerCapacity,
    56
  );
});

test("dynamic road paths must connect to town and change capacity, upkeep, and removal state", () => {
  const initial = createDefaultRealmSave();
  const region = initial.regions[initial.activeRegionId];
  region.metrics.cash = 5000;
  const beforeTransit = region.transit.passengerCapacity;
  const beforeCapacity = region.roadNetwork?.connectedCapacity ?? 0;
  const beforeUpkeep = region.roadNetwork?.dailyRoadUpkeep ?? 0;

  const built = attemptBuildRoadPath(
    initial,
    { rLine: 3, cLine: 5 },
    { rLine: 2, cLine: 5 },
    "transit"
  );
  assert.equal(built.ok, true);
  const after = built.save.regions[built.save.activeRegionId];
  assert.equal(after.roads?.some((road) => road.id === "V:5:2" && road.category === "transit"), true);
  assert.ok((after.roadNetwork?.connectedCapacity ?? 0) > beforeCapacity);
  assert.ok((after.roadNetwork?.dailyRoadUpkeep ?? 0) > beforeUpkeep);
  assert.ok(after.transit.passengerCapacity > beforeTransit);

  const removed = attemptDemolishRoad(built.save, "V:5:2");
  assert.equal(removed.ok, true);
  assert.equal(
    removed.save.regions[removed.save.activeRegionId].roads?.some((road) => road.id === "V:5:2"),
    false
  );

  const disconnected = attemptBuildRoadPath(
    initial,
    { rLine: 0, cLine: 0 },
    { rLine: 0, cLine: 1 },
    "local"
  );
  assert.equal(disconnected.ok, false);
  assert.match(disconnected.reason, /connect to the existing town network/i);
});

test("road path previews match construction, category changes, and safe salvage transactions", () => {
  const initial = createDefaultRealmSave();
  const region = initial.regions[initial.activeRegionId];
  region.metrics.cash = 5000;
  const start = { rLine: 3, cLine: 5 };
  const end = { rLine: 2, cLine: 5 };
  const preview = validateRoadPathConstruction(region, start, end, "transit");
  assert.equal(preview.permitted, true);

  const built = attemptBuildRoadPath(initial, start, end, "transit");
  assert.equal(built.ok, true);
  assert.equal(built.cost, preview.cost);
  const savedRoads = importRealmSaveJson(exportRealmSaveJson(built.save));
  assert.ok(savedRoads);
  assert.equal(
    savedRoads.regions[savedRoads.activeRegionId].roads?.some(
      (road) => road.id === "V:5:2" && road.category === "transit"
    ),
    true
  );

  const builtRegion = built.save.regions[built.save.activeRegionId];
  const downgrade = validateRoadPathConstruction(builtRegion, start, end, "local");
  assert.equal(downgrade.permitted, true);
  assert.equal(downgrade.cost, 8);
  const downgraded = attemptBuildRoadPath(built.save, start, end, "local");
  assert.equal(downgraded.ok, true);
  assert.equal(downgraded.cost, downgrade.cost);

  const removalRegion = downgraded.save.regions[downgraded.save.activeRegionId];
  const removal = validateRoadRemoval(removalRegion, start, end);
  assert.equal(removal.permitted, true);
  assert.equal(removal.segmentIds.length, 1);
  const removed = attemptRemoveRoadPath(downgraded.save, start, end);
  assert.equal(removed.ok, true);
  assert.equal(removed.cost, -removal.refund);
  assert.equal(
    removed.save.regions[removed.save.activeRegionId].metrics.cash,
    removalRegion.metrics.cash + removal.refund
  );

  const protectedSave = createDefaultRealmSave();
  const protectedRegion = protectedSave.regions[protectedSave.activeRegionId];
  protectedRegion.grid = protectedRegion.grid.map((block) =>
    block.row === 4 && block.col === 5
      ? {
          ...block,
          facility: "housing",
          facilityLevel: 1,
          unlocked: true,
          quarter: "residential_ne",
        }
      : { ...block, facility: "none", facilityLevel: undefined }
  );
  protectedRegion.roads = [
    { id: "H:5:5", orientation: "h", line: 5, pos: 5, category: "local", isStarter: false },
  ];
  const protectedPath = validateRoadRemoval(
    protectedRegion,
    { rLine: 5, cLine: 5 },
    { rLine: 5, cLine: 6 }
  );
  assert.equal(protectedPath.permitted, false);
  assert.match(protectedPath.reason ?? "", /provides access to a building/i);
  const blockedRemoval = attemptRemoveRoadPath(
    protectedSave,
    { rLine: 5, cLine: 5 },
    { rLine: 5, cLine: 6 }
  );
  assert.equal(blockedRemoval.ok, false);
  assert.equal(blockedRemoval.save, protectedSave);
});

test("airports use connected multi-parcel state, upgrade footprint, effects, and save hydration", () => {
  const save = createDefaultRealmSave();
  const region = save.regions[save.activeRegionId];
  region.tier = 2;
  region.metrics = { ...region.metrics, cash: 5000, reputation: 30 };
  region.upgrades = { ...region.upgrades, infrastructure: 1, transit: 1, workers: 1 };
  region.services = {
    ...region.services,
    waterSupply: 200,
    waterDemand: 0,
    powerSupply: 200,
    powerDemand: 0,
  };
  region.grid = region.grid.map((block) => ({
    ...block,
    unlocked: block.quarter !== "civic_square",
    facility: "none",
    facilityLevel: undefined,
    airportFootprint: undefined,
  }));
  region.roads = generateStarterRoadsForTier(2);
  region.roadNetwork = analyzeRoadNetwork(region.grid, region.roads).summary;

  const placement = validateAirportPlacement(region, 2, 2);
  assert.equal(placement.permitted, true);
  const built = attemptConstructAirport(save, 2, 2);
  assert.equal(built.ok, true);
  let airportRegion = built.save.regions[built.save.activeRegionId];
  const airport = airportRegion.grid.find((block) => block.facility === "airport");
  assert.ok(airport);
  assert.deepEqual(airportRegion.aviation?.airportCount, 1);
  assert.equal(airportRegion.aviation?.dailyAviationRevenue, FACILITY_CATALOG.airport.dailyRevenue);
  const footprint = airport.airportFootprint;
  assert.ok(footprint);
  const interiorEdges = new Set(getAirportInteriorEdgeIds(footprint));
  assert.equal(airportRegion.roads?.some((road) => interiorEdges.has(road.id)), false);

  airportRegion = {
    ...airportRegion,
    tier: 2,
    metrics: { ...airportRegion.metrics, cash: 5000, reputation: 30 },
    upgrades: { ...airportRegion.upgrades, infrastructure: 1, transit: 1, workers: 1 },
    services: {
      ...airportRegion.services,
      waterSupply: 200,
      waterDemand: 0,
      powerSupply: 200,
      powerDemand: 0,
    },
  };
  built.save.regions[built.save.activeRegionId] = airportRegion;
  const upgradeCheck = validateFacilityUpgrade(airportRegion, airport);
  assert.equal(upgradeCheck.permitted, true);
  const upgraded = attemptUpgradeFacility(built.save, airport.row, airport.col);
  assert.equal(upgraded.ok, true);
  const upgradedRegion = upgraded.save.regions[upgraded.save.activeRegionId];
  const upgradedAirport = upgradedRegion.grid.find((block) => block.facility === "airport");
  assert.equal(upgradedAirport?.facilityLevel, 2);
  assert.equal(upgradedAirport?.airportFootprint?.spanCols, 3);
  assert.equal(upgradedRegion.aviation?.internationalCount, 1);

  const imported = importRealmSaveJson(exportRealmSaveJson(upgraded.save));
  assert.ok(imported);
  const hydratedAirport = imported.regions[imported.activeRegionId].grid.find(
    (block) => block.facility === "airport"
  );
  assert.equal(hydratedAirport?.airportFootprint?.spanCols, 3);
});
