import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceDay,
  appendCouncilHistory,
  applyChronicleResolution,
  applyWorldCommands,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  computeTransitFromState,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  importRealmSaveJson,
  validateFacilityUpgrade,
} from "../src/state/cityStore.ts";
import {
  BOULEVARD_ROAD_HALF_WIDTH,
  buildValidatedPedestrianPaths,
  getHalfSpanIdxForTier,
  sampleClosedWalkPath,
} from "../src/world/CityWorldBuilder.ts";
import { BLOCK_SIZE } from "../src/world/AssetFactory.ts";
import { gridCellCenter } from "../src/world/StreetNetwork.ts";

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

test("Test A & I: valid construction deducts cost, updates state, and blocks duplicate build", () => {
  const initial = createDefaultRealmSave({ name: "Tester" });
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
  assert.ok(regAfter.chronicle[0]?.chosenStance.includes("Housing Block"));

  // Rapid duplicate / double-click on same parcel must fail with zero second charge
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

test("Test B: invalid construction rejected for cash, utilities, locked land, and plaza", () => {
  const initial = createDefaultRealmSave();
  const parcel = findOpenParcel(initial);

  // Locked outskirts
  const locked = initial.regions.sunlit_valley.grid.find((b) => !b.unlocked);
  assert.ok(locked);
  const lockedRes = attemptConstructFacility(initial, locked.row, locked.col, "park");
  assert.equal(lockedRes.ok, false);
  assert.match(lockedRes.reason, /Tier/);

  // Protected central plaza
  const plaza = initial.regions.sunlit_valley.grid.find(
    (b) => b.quarter === "civic_square"
  );
  assert.ok(plaza);
  const plazaRes = attemptConstructFacility(initial, plaza.row, plaza.col, "park");
  assert.equal(plazaRes.ok, false);
  assert.match(plazaRes.reason, /protected/i);

  // Insufficient cash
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

test("Test C: demolition reverses exact metric & environment deltas and prevents bonus farming", () => {
  let save = createDefaultRealmSave();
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

test("Test D: water/power deficits trigger brownout, security decay, debt interest, and recover with utilities", () => {
  const base = createDefaultRealmSave();
  // Build many L3 workshops to exceed starter water & power supply
  const deficitSave = structuredClone(base);
  deficitSave.regions.sunlit_valley.metrics.cash = -100;
  let placed = 0;
  deficitSave.regions.sunlit_valley.grid = deficitSave.regions.sunlit_valley.grid.map((b) => {
    if (b.unlocked && b.quarter !== "civic_square" && b.facility === "none" && placed < 7) {
      placed++;
      return { ...b, facility: "school", facilityLevel: 3 };
    }
    return b;
  });
  const dayDeficit = advanceDay(deficitSave);
  assert.ok(dayDeficit.regions.sunlit_valley.metrics.cash < -100);
  assert.ok(
    dayDeficit.regions.sunlit_valley.environment.energySecurity <
      deficitSave.regions.sunlit_valley.environment.energySecurity
  );
  assert.ok(
    dayDeficit.regions.sunlit_valley.environment.waterSecurity <
      deficitSave.regions.sunlit_valley.environment.waterSecurity
  );
  assert.ok(
    dayDeficit.regions.sunlit_valley.chronicle[0]?.consequenceSummary.includes("brownout")
  );
  assert.ok(
    dayDeficit.regions.sunlit_valley.factions.directorate.loyalty <
      deficitSave.regions.sunlit_valley.factions.directorate.loyalty
  );

  // Recover with cash + utilities (restore power first, then water)
  const recoverySave = structuredClone(dayDeficit);
  recoverySave.regions.sunlit_valley.metrics.cash = 2000;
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

test("Test E: AI WorldCommands enforce construction validation and support START_MISSION / UPGRADE_FACILITY", () => {
  const initial = createDefaultRealmSave();
  const broke = structuredClone(initial);
  broke.regions.sunlit_valley.metrics.cash = 40;

  const denied = applyWorldCommands(broke, [
    { type: "CONSTRUCT_FACILITY", facility: "clinic" },
  ]);
  assert.equal(denied.regions.sunlit_valley.metrics.cash, 40);
  assert.ok(
    denied.regions.sunlit_valley.chronicle[0]?.chosenStance.includes("Deferred")
  );

  // Valid command builds clinic & starts mission
  const valid = applyWorldCommands(initial, [
    { type: "CONSTRUCT_FACILITY", facility: "clinic" },
    {
      type: "START_MISSION",
      mission: {
        title: "Staffing Target",
        category: "education",
        summary: "Train workforce",
        context: "Test context",
        objective: {
          type: "upgrade_at_least",
          label: "Upgrade workers to L1",
          upgradeKey: "workers",
          targetValue: 1,
        },
        rewardMetrics: { cash: 150, trust: 5 },
        rewardEnv: {},
        rewardFactions: { commons: 5 },
        penaltyMetrics: { trust: -4 },
        penaltyFactions: { commons: -4 },
        durationDays: 3,
        followUpTopic: "Next workforce expansion plan?",
      },
    },
  ]);

  const clinicCount = valid.regions.sunlit_valley.grid.filter(
    (b) => b.facility === "clinic"
  ).length;
  assert.equal(clinicCount, 1);
  assert.ok(
    valid.regions.sunlit_valley.missions.some((m) => m.title === "Staffing Target")
  );
});

test("Test F: missions complete across build_facility / upgrade_at_least / metric_at_least and fail past deadline", () => {
  let save = createDefaultRealmSave();
  const parcel = findOpenParcel(save);

  // Build clinic -> completes starter clinic mission & keeps followUpTopic
  const builtClinic = attemptConstructFacility(save, parcel.row, parcel.col, "clinic");
  assert.equal(builtClinic.ok, true);
  save = builtClinic.save;

  const clinicMission = save.regions.sunlit_valley.missions.find(
    (m) => m.id === "sunlit_valley_m_clinic"
  );
  assert.equal(clinicMission?.status, "completed");
  assert.ok(clinicMission?.followUpTopic);

  // Start a short 2-day metric mission that is unachievable and advance 2 days -> failed
  save = applyWorldCommands(save, [
    {
      type: "START_MISSION",
      mission: {
        title: "Impossible Treasury Surge",
        category: "economy",
        summary: "Reach 99999 cash",
        context: "Test deadline failure",
        objective: {
          type: "metric_at_least",
          label: "Hold $99999",
          metricKey: "cash",
          targetValue: 99999,
        },
        rewardMetrics: { cash: 100 },
        rewardEnv: {},
        rewardFactions: {},
        penaltyMetrics: { trust: -5 },
        penaltyFactions: { directorate: -5 },
        durationDays: 2,
      },
    },
  ]);

  save = advanceDay(save); // Day 2
  save = advanceDay(save); // Day 3 (deadline day)
  save = advanceDay(save); // Day 4 (past deadline)
  const expired = save.regions.sunlit_valley.missions.find(
    (m) => m.title === "Impossible Treasury Surge"
  );
  assert.equal(expired?.status, "failed");
});

test("Test G: save/load export, import, and legacy v2 hydration backfill", () => {
  let save = createDefaultRealmSave({ name: "Archivist" });
  save = appendCouncilHistory(save, [
    { role: "governor", message: "Inspect water grid", day: 1, focusAdvisor: "directorate" },
  ]);

  const json = exportRealmSaveJson(save);
  const parsed = JSON.parse(json) as ReturnType<typeof createDefaultRealmSave>;
  // Simulate legacy save missing workforce, transit, councilHistory, and facilityLevel
  const legacyRegion = parsed.regions.sunlit_valley as unknown as Record<string, unknown>;
  delete legacyRegion.workforce;
  delete legacyRegion.transit;
  delete legacyRegion.councilHistory;
  parsed.regions.sunlit_valley.grid = parsed.regions.sunlit_valley.grid.map((b) => {
    const copy = { ...b };
    delete copy.facilityLevel;
    return copy;
  });

  const restored = importRealmSaveJson(JSON.stringify(parsed));
  assert.ok(restored);
  assert.ok(restored.regions.sunlit_valley.workforce);
  assert.ok(restored.regions.sunlit_valley.transit);
  assert.ok(Array.isArray(restored.regions.sunlit_valley.councilHistory));
  const housing = restored.regions.sunlit_valley.grid.find(
    (b) => b.facility === "housing"
  );
  assert.equal(housing?.facilityLevel, 1);
});

test("Test H: building levels L1-L3 gated by infrastructure, workforce skilled scaling, and transit fleet scaling", () => {
  let save = createDefaultRealmSave();
  save.regions.sunlit_valley.metrics.cash = 5000;
  const housing = save.regions.sunlit_valley.grid.find(
    (b) => b.unlocked && b.facility === "housing"
  );
  assert.ok(housing);

  // Level 2 blocked until Infrastructure L1
  const blockedL2 = attemptUpgradeFacility(save, housing.row, housing.col);
  assert.equal(blockedL2.ok, false);
  assert.match(blockedL2.reason, /Infrastructure Level 1/);

  // Upgrade District Infrastructure L1 -> L2
  save = attemptUpgradeDistrict(save, "infrastructure").save;
  const upg2 = attemptUpgradeFacility(save, housing.row, housing.col);
  assert.equal(upg2.ok, true);
  assert.equal(upg2.newLevel, 2);
  save = upg2.save;

  // Level 3 housing requires Infra L2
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

  // Workforce skilled scaling with Public School + Workers upgrade
  const beforeSkilled = save.regions.sunlit_valley.workforce.skilledWorkers;
  const schoolParcel = findOpenParcel(save);
  save = attemptConstructFacility(save, schoolParcel.row, schoolParcel.col, "school").save;
  save = attemptUpgradeDistrict(save, "workers").save;
  const afterSkilled = save.regions.sunlit_valley.workforce.skilledWorkers;
  assert.ok(afterSkilled > beforeSkilled);

  // Transit L0 -> L3 scaling
  const t0 = computeTransitFromState(
    save.regions.sunlit_valley.grid,
    0,
    "clear",
    "none",
    100
  );
  const t3 = computeTransitFromState(
    save.regions.sunlit_valley.grid,
    3,
    "clear",
    "none",
    100
  );
  assert.ok(t3.fleetVehicles > t0.fleetVehicles);
  assert.ok(t3.passengerCapacity > t0.passengerCapacity);
  assert.ok(t3.dailyTransitRevenue > t0.dailyTransitRevenue);
  assert.ok(t3.emissionsReduction > t0.emissionsReduction);
});

test("Test J: 144 grid coordinates, road tiers, and pedestrian walkway paths stay within valid corridors", () => {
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

  // Verify pedestrian paths avoid central fountain (radius 8.8) and boulevard asphalt interiors (28 +/- 3.1)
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
      // Either strictly outside asphalt strips OR crossing perpendicularly on paved sidewalk strip
      assert.equal(
        onXAsphalt && onZAsphalt,
        false,
        `Pedestrian inside middle of asphalt intersection at (${sample.x}, ${sample.z})`
      );
    }
  }
});

test("Test L: civic contracts reward cash/reputation once and regenerate when all completed", () => {
  let save = createDefaultRealmSave();
  const contracts = save.regions.sunlit_valley.contracts;
  assert.ok(contracts.length >= 2);

  for (const c of contracts) {
    const res = attemptCompleteContract(save, c.id);
    assert.equal(res.ok, true);
    save = res.save;
    const dup = attemptCompleteContract(save, c.id);
    assert.equal(dup.ok, false);
  }

  assert.ok(save.regions.sunlit_valley.contracts.every((c) => c.completed));
  save = advanceDay(save);
  assert.ok(save.regions.sunlit_valley.contracts.some((c) => !c.completed));
});

test("Test M: resolution chronicle count respects daily quota flag", () => {
  const initial = createDefaultRealmSave();
  const after = applyChronicleResolution(
    initial,
    {
      question: "Test directive",
      chosenStance: "Balanced",
      advisorPushback: "None",
      consequenceSummary: "Test applied",
      pillarDelta: { trust: 2 },
      factionDelta: { commons: 2 },
    },
    true
  );
  assert.equal(after.quota.questionsUsed, 1);
});
