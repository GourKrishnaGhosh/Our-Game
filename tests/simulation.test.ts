import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceDay,
  appendCouncilHistory,
  appendTownMemoryEntry,
  applyChronicleResolution,
  applyWorldCommands,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptHireStaff,
  attemptMoveFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  computeTransitFromState,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  getNextTierRequirements,
  importRealmSaveJson,
  reconcileTownProjects,
  simulateWhatIfAction,
  tickRegionEconomySecond,
  validateFacilityUpgrade,
} from "../src/state/cityStore.ts";
import {
  BOULEVARD_ROAD_HALF_WIDTH,
  buildValidatedPedestrianPaths,
  getCameraBoundsForTier,
  getGraphicsQualityProfile,
  getHalfSpanIdxForTier,
  GRAPHICS_QUALITY_STORAGE_KEY,
  loadGraphicsQualitySetting,
  resolveInitialAutoQuality,
  sampleClosedWalkPath,
  saveGraphicsQualitySetting,
} from "../src/world/CityWorldBuilder.ts";
import { generateTownProjectTemplates } from "../src/state/townPlanner.ts";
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
  const housingPlot = findOpenParcel(save, "residential_ne");
  const built = attemptConstructFacility(save, housingPlot.row, housingPlot.col, "housing");
  assert.equal(built.ok, true);
  save = built.save;
  save = appendCouncilHistory(save, [
    { role: "governor", message: "Inspect water grid", day: 1, focusAdvisor: "directorate" },
  ]);

  const json = exportRealmSaveJson(save);
  const parsed = JSON.parse(json) as ReturnType<typeof createDefaultRealmSave>;
  // Simulate legacy save missing workforce, transit, councilHistory, and facilityLevel,
  // plus an unlocked parcel missing facility entirely (must default to "none", never preset buildings)
  const legacyRegion = parsed.regions.sunlit_valley as unknown as Record<string, unknown>;
  delete legacyRegion.workforce;
  delete legacyRegion.transit;
  delete legacyRegion.councilHistory;
  parsed.regions.sunlit_valley.grid = parsed.regions.sunlit_valley.grid.map((b) => {
    const copy = { ...b } as Record<string, unknown>;
    delete copy.facilityLevel;
    if (b.row === 4 && b.col === 4) {
      delete copy.facility;
    }
    return copy as typeof b;
  });

  const restored = importRealmSaveJson(JSON.stringify(parsed));
  assert.ok(restored);
  assert.ok(restored.regions.sunlit_valley.workforce);
  assert.ok(restored.regions.sunlit_valley.transit);
  assert.ok(Array.isArray(restored.regions.sunlit_valley.councilHistory));
  const restoredHousing = restored.regions.sunlit_valley.grid.find(
    (b) => b.row === housingPlot.row && b.col === housingPlot.col
  );
  assert.equal(restoredHousing?.facility, "housing");
  assert.equal(restoredHousing?.facilityLevel, 1);

  const missingFacilityParcel = restored.regions.sunlit_valley.grid.find(
    (b) => b.row === 4 && b.col === 4
  );
  assert.equal(missingFacilityParcel?.facility, "none");
  assert.equal(
    restored.regions.sunlit_valley.grid.filter((b) => b.facility !== "none").length,
    1
  );
});

test("Test H: building levels L1-L3 gated by infrastructure, workforce skilled scaling, and transit fleet scaling", () => {
  let save = createDefaultRealmSave();
  save.regions.sunlit_valley.metrics.cash = 5000;
  const housingPlot = findOpenParcel(save, "residential_ne");
  const builtHousing = attemptConstructFacility(save, housingPlot.row, housingPlot.col, "housing");
  assert.equal(builtHousing.ok, true);
  save = builtHousing.save;

  const housing = save.regions.sunlit_valley.grid.find(
    (b) => b.row === housingPlot.row && b.col === housingPlot.col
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

test("Test N: facility relocation preserves level/deltas, rejects invalid targets, and logs memory", () => {
  let save = createDefaultRealmSave({ name: "Mover" });
  save.regions.sunlit_valley.metrics.cash = 3000;
  save = attemptUpgradeDistrict(save, "infrastructure").save;
  const src = findOpenParcel(save);
  save = attemptConstructFacility(save, src.row, src.col, "housing").save;
  save = attemptUpgradeFacility(save, src.row, src.col).save;

  const dst = findOpenParcel(save);
  const cashBeforeMove = save.regions.sunlit_valley.metrics.cash;
  const moved = attemptMoveFacility(save, src.row, src.col, dst.row, dst.col);
  assert.equal(moved.ok, true);
  assert.ok(moved.cost > 0);

  const afterReg = moved.save.regions.sunlit_valley;
  assert.equal(afterReg.metrics.cash, cashBeforeMove - moved.cost);
  assert.equal(
    afterReg.grid.find((b) => b.row === src.row && b.col === src.col)?.facility,
    "none"
  );
  const dstBlock = afterReg.grid.find((b) => b.row === dst.row && b.col === dst.col);
  assert.equal(dstBlock?.facility, "housing");
  assert.equal(dstBlock?.facilityLevel, 2);
  assert.ok((afterReg.townMemory ?? []).some((m) => m.kind === "move"));

  // Reject locked outskirts parcel
  const locked = afterReg.grid.find((b) => !b.unlocked)!;
  const badMove = attemptMoveFacility(moved.save, dst.row, dst.col, locked.row, locked.col);
  assert.equal(badMove.ok, false);
});

test("Test O: Demo Mode waives purchase costs cleanly without altering real treasury on toggle-off", () => {
  const initial = createDefaultRealmSave({ name: "DemoTester" });
  const baseCash = initial.regions.sunlit_valley.metrics.cash;
  let demoSave = { ...initial, judgeDemoMode: true };

  // Can hire staff and build expensive facilities with $0 cost
  const staffed = attemptHireStaff(demoSave);
  assert.equal(staffed.ok, true);
  assert.equal(staffed.cost, 0);
  demoSave = staffed.save;

  const open = findOpenParcel(demoSave);
  const built = attemptConstructFacility(demoSave, open.row, open.col, "school");
  assert.equal(built.ok, true);
  assert.equal(built.cost, 0);
  assert.equal(built.save.regions.sunlit_valley.metrics.cash, baseCash);

  // Toggling Demo Mode off restores normal cash enforcement immediately
  const normalAgain = {
    ...built.save,
    judgeDemoMode: false,
    regions: {
      ...built.save.regions,
      sunlit_valley: {
        ...built.save.regions.sunlit_valley,
        metrics: { ...built.save.regions.sunlit_valley.metrics, cash: 5 },
      },
    },
  };
  const rejected = attemptHireStaff(normalAgain);
  assert.equal(rejected.ok, false);
});

test("Test P: territory requirements, dynamic camera bounds per tier, 1s economy ticks, projects & what-if simulation", () => {
  let save = createDefaultRealmSave({ name: "ScopeTester" });
  const reg = save.regions.sunlit_valley;

  const req1 = getNextTierRequirements(reg);
  assert.equal(req1.currentTier, 1);
  assert.equal(req1.nextTier, 2);
  assert.ok(req1.requirements.length >= 2);

  // Camera bounds widen with unlocked territory tier
  const b1 = getCameraBoundsForTier(1);
  const b2 = getCameraBoundsForTier(2);
  const b4 = getCameraBoundsForTier(4);
  assert.ok(b2.panHalf > b1.panHalf);
  assert.ok(b4.panHalf > b2.panHalf);
  assert.ok(b4.maxZoom > b1.maxZoom);

  // Continuous 1s economy ticks advance realTimeSeconds and accrue treasury deterministically
  const startCash = reg.metrics.cash;
  const startSec = reg.realTimeSeconds ?? 0;
  let ticked = save;
  for (let i = 0; i < 15; i++) {
    ticked = tickRegionEconomySecond(ticked, 1);
  }
  assert.equal(ticked.regions.sunlit_valley.realTimeSeconds, startSec + 15);
  assert.notEqual(ticked.regions.sunlit_valley.metrics.cash, startCash);

  // What-If simulator does zero mutation while predicting net/sec delta
  const regBeforeWhatIf = JSON.stringify(ticked.regions.sunlit_valley);
  const simRes = simulateWhatIfAction(ticked.regions.sunlit_valley, { kind: "buy_bus" });
  assert.equal(JSON.stringify(ticked.regions.sunlit_valley), regBeforeWhatIf);
  assert.ok(simRes.metrics.length >= 4);

  // Town projects reconcile step progress automatically + memory appends cleanly
  const tpl = generateTownProjectTemplates(reg)[0];
  assert.ok(tpl);
  const reconciled = reconcileTownProjects({ ...reg, townProjects: [tpl] });
  assert.equal(reconciled.length, 1);

  const mem = appendTownMemoryEntry(reg.townMemory, {
    day: reg.dayCount,
    kind: "advice",
    summary: "Checked utilities",
    detail: "Solar capacity sufficient.",
  });
  assert.equal(mem[0].summary, "Checked utilities");
});

test("Test Q: new starter city has 32 empty buildable parcels, Town Square, starter roads, and viable baseline", () => {
  const save = createDefaultRealmSave({ name: "Founder" });

  for (const reg of Object.values(save.regions)) {
    const plazaParcels = reg.grid.filter((b) => b.quarter === "civic_square");
    const unlockedBuildable = reg.grid.filter(
      (b) => b.unlocked && b.quarter !== "civic_square"
    );
    const builtParcels = reg.grid.filter((b) => b.facility !== "none");

    assert.equal(plazaParcels.length, 4);
    assert.equal(unlockedBuildable.length, 32);
    assert.equal(builtParcels.length, 0);
    assert.ok(unlockedBuildable.every((b) => b.facility === "none" && b.facilityLevel === undefined));
    assert.ok((reg.roads ?? []).length > 0);
    assert.equal(reg.roadNetwork?.connectedSegments, reg.roads?.length);

    // Day-1 contracts and missions do not reference nonexistent preset buildings
    assert.equal(reg.contracts.length, 2);
    assert.ok(
      reg.contracts.every((c) => !/Water Station/i.test(c.title) && !/Water Station/i.test(c.description))
    );
  }

  const starter = save.regions.sunlit_valley;
  assert.equal(starter.metrics.cash, 650);
  assert.equal(starter.population.total, 20);
  assert.equal(starter.population.housingCapacity, 24);
  assert.equal(starter.population.jobsAvailable, 14);
  assert.equal(starter.population.employed, 14);
  assert.ok((starter.economy?.netPerDay ?? 0) > 0);
  assert.ok((starter.services?.waterSupply ?? 0) > (starter.services?.waterDemand ?? 0));
  assert.ok((starter.services?.powerSupply ?? 0) > (starter.services?.powerDemand ?? 0));
});

test("Test R: graphics quality presets (Auto, Low, Medium, High) adapt resolution, shadows, grass, and LOD", () => {
  const low = getGraphicsQualityProfile("low");
  const med = getGraphicsQualityProfile("medium");
  const high = getGraphicsQualityProfile("high");

  assert.ok(low.maxDpr <= med.maxDpr && med.maxDpr <= high.maxDpr);
  assert.ok(low.shadowMapSize < med.shadowMapSize && med.shadowMapSize < high.shadowMapSize);
  assert.ok(low.grassDensity < med.grassDensity && med.grassDensity < high.grassDensity);
  assert.ok(low.vegNearDist < med.vegNearDist && med.vegNearDist < high.vegNearDist);
  assert.ok(low.treeFarDist < med.treeFarDist && med.treeFarDist < high.treeFarDist);
  assert.ok(low.pedFarDist < med.pedFarDist && med.pedFarDist < high.pedFarDist);
  assert.equal(low.treeCastShadow, false);
  assert.equal(high.softShadows, true);

  assert.equal(resolveInitialAutoQuality(true), "low");
  assert.equal(resolveInitialAutoQuality(false, { hardwareConcurrency: 4, deviceMemory: 8 }), "medium");
  assert.equal(resolveInitialAutoQuality(false, { hardwareConcurrency: 8, deviceMemory: 4 }), "medium");
  assert.equal(resolveInitialAutoQuality(false, { hardwareConcurrency: 8, deviceMemory: 16 }), "high");

  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
  try {
    assert.equal(loadGraphicsQualitySetting(), "auto");
    saveGraphicsQualitySetting("medium");
    assert.equal(store.get(GRAPHICS_QUALITY_STORAGE_KEY), "medium");
    assert.equal(loadGraphicsQualitySetting(), "medium");
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  }
});

