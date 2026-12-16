import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceDay,
  appendCouncilHistory,
  applyChronicleResolution,
  applyWorldCommands,
  attemptAddVehicles,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptHireWorkers,
  attemptRepairFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  buildJudgePresetSave,
  buildPowerCrisisDemoSave,
  computeCityEconomySummary,
  computeTransitFromState,
  createDefaultRealmSave,
  evaluateSynergy,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  getFacilityOperationalReport,
  getFacilityRepairCost,
  hydrateRealmSave,
  importRealmSaveJson,
  resolveCouncilDeliberation,
  validateFacilityUpgrade,
  WEATHER_CATALOG,
} from "../src/state/cityStore.ts";
import { calculatePlayerReward, deriveDeterministicSeed, mulberry32 } from "../src/state/rewardRules.ts";
import { buildBoundedWorldSnapshot } from "../src/ai/deliberationSchema.ts";
import {
  buildOfflineCouncilPackage,
  buildOfflineResolutionNarrative,
  generateOfflineAdvisorTurn,
} from "../src/ai/offlineCouncilDeck.ts";
import type {
  CouncilAdvisorId,
  CouncilConversationTurn,
  CouncilDeliberationPackage,
  CouncilOption,
} from "../src/types/city.ts";
import { buildGraphicsWorldSnapshot } from "../src/world/graphicsContract.ts";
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

test("Damaged facilities contribute only half of their environmental output", () => {
  const base = createDefaultRealmSave();
  const openParcels = base.regions.sunlit_valley.grid
    .filter(
      (block) =>
        block.unlocked &&
        block.quarter !== "civic_square" &&
        block.facility === "none"
    )
    .slice(0, 2);
  assert.equal(openParcels.length, 2, "Expected two open parcels for the comparison");

  const intactSave = structuredClone(base);
  const damagedSave = structuredClone(base);

  for (const [save, damaged] of [
    [intactSave, false],
    [damagedSave, true],
  ] as const) {
    const region = save.regions.sunlit_valley;
    region.environment.greenery = 50;
    region.environment.pollution = 50;
    region.grid = region.grid.map((block) =>
      openParcels.some(
        (parcel) => block.row === parcel.row && block.col === parcel.col
      )
        ? { ...block, facility: "park", facilityLevel: 1, damaged }
        : block
    );
  }

  const intactAfter = advanceDay(intactSave).regions.sunlit_valley.environment;
  const damagedAfter = advanceDay(damagedSave).regions.sunlit_valley.environment;

  // Environment meters are integer-valued, so compare two parks to make
  // the half-output difference observable after rounding.
  assert.equal(
    intactAfter.greenery - damagedAfter.greenery,
    1,
    "two damaged parks should provide half the greenery output of two intact parks"
  );
  assert.equal(
    damagedAfter.pollution - intactAfter.pollution,
    2,
    "two damaged parks should remove half as much pollution as two intact parks"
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

function buildSyntheticPackage(
  deliberationId: string,
  deltasByAdvisor: Record<
    CouncilAdvisorId,
    { env: number; health: number; pros: number; order: number; difficulty?: 1 | 2 | 3; cost?: number; upkeep?: number }
  >
): CouncilDeliberationPackage {
  const mkOpt = (
    advisorId: CouncilAdvisorId,
    idx: number,
    d: { env: number; health: number; pros: number; order: number; difficulty?: 1 | 2 | 3; cost?: number; upkeep?: number }
  ): CouncilOption => ({
    id: `${advisorId}_opt_${idx}`,
    advisorId,
    label: `${advisorId} Policy ${idx}`,
    explanation: `Synthetic test option ${idx} for ${advisorId}.`,
    chronicleSnippet: `Enacted ${advisorId} policy ${idx}.`,
    meterDeltas: {
      environment: d.env,
      publicHealth: d.health,
      prosperity: d.pros,
      order: d.order,
    },
    secondaryEffects: {
      constructFacility: "none",
      weatherShift: "unchanged",
      cashProjectCost: d.cost ?? 0,
    },
    rewardInput: {
      category: "governance",
      difficulty: d.difficulty ?? 1,
      estimatedCost: d.cost ?? 0,
      recurringUpkeepImpact: d.upkeep ?? 0,
    },
  });

  const makeAdvisor = (id: CouncilAdvisorId, name: string) => {
    const primary = mkOpt(id, 1, deltasByAdvisor[id]);
    const neutral = { env: 1, health: 1, pros: 1, order: 1 };
    return {
      id,
      name,
      perspective: `${name} perspective`,
      socraticQuestions: [`Question for ${name}?`],
      options: [
        primary,
        mkOpt(id, 2, neutral),
        mkOpt(id, 3, neutral),
        mkOpt(id, 4, neutral),
      ] as [CouncilOption, CouncilOption, CouncilOption, CouncilOption],
    };
  };

  return {
    deliberationId,
    schemaVersion: 2,
    question: "How should we steer the city today?",
    normalizedQuestion: "how should we steer the city today",
    contextKey: "test_ctx",
    councilContext: "Sunlit Valley Test Council",
    situationSummary: "Synthetic deliberation test situation.",
    chronicleEcho: null,
    source: "offline_fallback",
    offlineMode: true,
    createdAt: 1_700_000_000_000,
    advisors: [
      makeAdvisor("guild", "The Guild"),
      makeAdvisor("commons", "The Commons"),
      makeAdvisor("directorate", "The Directorate"),
    ],
  };
}

test("Test N: resolveCouncilDeliberation validates exact 3 advisors, rejects duplicates atomically, and sums raw deltas pre-clamp", () => {
  const initial = createDefaultRealmSave();
  initial.regions.sunlit_valley.coreMeters = {
    environment: 95,
    publicHealth: 50,
    prosperity: 50,
    order: 50,
  };
  const pkg = buildSyntheticPackage("delib_test_valid_1", {
    guild: { env: 8, health: 1, pros: 4, order: 2 },
    commons: { env: 5, health: 4, pros: 1, order: 2 },
    directorate: { env: -4, health: 2, pros: 2, order: 3 },
  });

  // Invalid missing advisor selection -> rejected atomically
  const missing = resolveCouncilDeliberation(initial, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: "guild_opt_1",
      commons: "commons_opt_1",
    } as Record<CouncilAdvisorId, string>,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.reward?.reasonCode, "REJECTED_INVALID");
  assert.equal(missing.save.playerWallet.balance, 0);

  // Swapped advisor option ID -> rejected atomically
  const swapped = resolveCouncilDeliberation(initial, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: "commons_opt_1",
      commons: "commons_opt_1",
      directorate: "directorate_opt_1",
    },
  });
  assert.equal(swapped.ok, false);
  assert.equal(swapped.reward?.reasonCode, "REJECTED_INVALID");

  // Valid resolution sums raw deltas BEFORE clamping: 95 + (8 + 5 - 4) = 104 -> clamped 100
  const okRes = resolveCouncilDeliberation(initial, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: "guild_opt_1",
      commons: "commons_opt_1",
      directorate: "directorate_opt_1",
    },
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.meters?.combinedRawDeltas.environment, 9);
  assert.equal(okRes.meters?.afterBaseClamp.environment, 100);
  assert.ok(okRes.save.playerWallet.balance >= 40);
  assert.equal(okRes.save.regions.sunlit_valley.chronicle[0]?.kind, "decree");

  // Duplicate submission -> REJECTED_DUPLICATE, zero double credit
  const dupRes = resolveCouncilDeliberation(okRes.save, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: "guild_opt_1",
      commons: "commons_opt_1",
      directorate: "directorate_opt_1",
    },
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.reward?.reasonCode, "REJECTED_DUPLICATE");
  assert.equal(dupRes.save.playerWallet.balance, okRes.save.playerWallet.balance);
});

test("Test O: Thriving Synergy enforces all 6 exact boundary conditions", () => {
  // Eligible boundary: N=12, positiveCount=3, minDelta=-2, spread=10, minBase=46, recovery=false
  const eligible = evaluateSynergy(
    { environment: 8, publicHealth: 3, prosperity: 3, order: -2 },
    { environment: 58, publicHealth: 53, prosperity: 53, order: 46 },
    false
  );
  assert.equal(eligible.eligible, true);
  assert.equal(eligible.bonusPerMeter, 3);

  // Condition 1 fail: N=11 < 12
  assert.equal(
    evaluateSynergy(
      { environment: 7, publicHealth: 3, prosperity: 3, order: -2 },
      { environment: 57, publicHealth: 53, prosperity: 53, order: 48 },
      false
    ).eligible,
    false
  );

  // Condition 2 fail: positiveCount=2 < 3
  assert.equal(
    evaluateSynergy(
      { environment: 8, publicHealth: 6, prosperity: 0, order: -1 },
      { environment: 58, publicHealth: 56, prosperity: 50, order: 49 },
      false
    ).eligible,
    false
  );

  // Condition 3 fail: minDelta=-3 < -2
  assert.equal(
    evaluateSynergy(
      { environment: 7, publicHealth: 5, prosperity: 5, order: -3 },
      { environment: 57, publicHealth: 55, prosperity: 55, order: 47 },
      false
    ).eligible,
    false
  );

  // Condition 4 fail: spread = 18 - (-1) = 19 > 18
  assert.equal(
    evaluateSynergy(
      { environment: 18, publicHealth: 1, prosperity: 1, order: -1 },
      { environment: 68, publicHealth: 51, prosperity: 51, order: 49 },
      false
    ).eligible,
    false
  );

  // Condition 5 fail: minBase = 45 <= 45
  assert.equal(
    evaluateSynergy(
      { environment: 8, publicHealth: 3, prosperity: 3, order: -2 },
      { environment: 58, publicHealth: 53, prosperity: 53, order: 45 },
      false
    ).eligible,
    false
  );

  // Condition 6 fail: recoveryTurnRequired = true
  assert.equal(
    evaluateSynergy(
      { environment: 8, publicHealth: 3, prosperity: 3, order: -2 },
      { environment: 58, publicHealth: 53, prosperity: 53, order: 50 },
      true
    ).eligible,
    false
  );
});

test("Test P: seeded crisis determinism and Compound Collapse damage, 50% output penalty, repair, and recovery clearing", () => {
  const base = createDefaultRealmSave();
  // Trigger Compound Collapse: push environment & publicHealth below 25 (min < 15 -> severity 3)
  base.regions.sunlit_valley.coreMeters = {
    environment: 14,
    publicHealth: 22,
    prosperity: 50,
    order: 50,
  };
  const collapsePkg = buildSyntheticPackage("delib_collapse_1", {
    guild: { env: 0, health: 0, pros: 0, order: 0 },
    commons: { env: 0, health: 0, pros: 0, order: 0 },
    directorate: { env: 0, health: 0, pros: 0, order: 0 },
  });

  const res1 = resolveCouncilDeliberation(base, collapsePkg, {
    deliberationId: collapsePkg.deliberationId,
    selections: {
      guild: "guild_opt_1",
      commons: "commons_opt_1",
      directorate: "directorate_opt_1",
    },
  });
  const res2 = resolveCouncilDeliberation(base, collapsePkg, {
    deliberationId: collapsePkg.deliberationId,
    selections: {
      guild: "guild_opt_1",
      commons: "commons_opt_1",
      directorate: "directorate_opt_1",
    },
  });

  assert.equal(res1.ok, true);
  assert.equal(res1.disasters?.compoundCollapseTriggered, true);
  assert.equal(res1.disasters?.severity, 3);
  assert.equal(res1.disasters?.recoveryTurnRequired, true);
  assert.ok((res1.disasters?.damagedParcels.length ?? 0) >= 1);
  // Deterministic replay produces identical seed, severity, and damaged coordinates
  assert.deepEqual(res1.disasters, res2.disasters);

  // Damaged parcel runs at <= 50% output & reduces city housing/capacity
  const damagedInfo = res1.disasters!.damagedParcels[0];
  const damagedBlock = res1.save.regions.sunlit_valley.grid.find(
    (b) => b.row === damagedInfo.row && b.col === damagedInfo.col
  )!;
  assert.equal(damagedBlock.damaged, true);
  const dmgReport = getFacilityOperationalReport(res1.save.regions.sunlit_valley, damagedBlock);
  assert.equal(dmgReport.operationalStatus, "damaged");
  assert.ok(dmgReport.efficiencyPct <= 50);

  // Repair facility deducts exact 0.35 * cost and clears damaged flag
  const richCollapse = structuredClone(res1.save);
  richCollapse.regions.sunlit_valley.metrics.cash = 1000;
  const expectedCost = getFacilityRepairCost(damagedInfo.facility as Exclude<typeof damagedInfo.facility, "none">);
  const repaired = attemptRepairFacility(richCollapse, damagedInfo.row, damagedInfo.col);
  assert.equal(repaired.ok, true);
  assert.equal(repaired.cost, expectedCost);
  assert.equal(repaired.save.regions.sunlit_valley.metrics.cash, 1000 - expectedCost);
  const repairedBlock = repaired.save.regions.sunlit_valley.grid.find(
    (b) => b.row === damagedInfo.row && b.col === damagedInfo.col
  )!;
  assert.equal(repairedBlock.damaged, false);

  // Recovery turn stays active on advanceDay while >=2 meters <25, then clears once <2 meters <25
  const stillBroken = advanceDay(repaired.save);
  assert.equal(stillBroken.regions.sunlit_valley.recoveryTurnRequired, true);
  stillBroken.regions.sunlit_valley.coreMeters.environment = 32;
  const recovered = advanceDay(stillBroken);
  assert.equal(recovered.regions.sunlit_valley.recoveryTurnRequired, false);

  // Verify crisis probability seed helper & zero probability at meter >= 30
  const seedA = deriveDeterministicSeed(12345, 2, "delib_x", "disaster");
  const seedB = deriveDeterministicSeed(12345, 2, "delib_x", "disaster");
  assert.equal(seedA, seedB);
  assert.equal(mulberry32(seedA)(), mulberry32(seedB)());
});

test("Test Q: calculatePlayerReward matches exact worked examples and isolates playerWallet from Treasury", () => {
  const mkRewardOpt = (difficulty: 1 | 2 | 3, upkeep = 0): CouncilOption => ({
    id: `o_${difficulty}`,
    advisorId: "guild",
    label: "Opt",
    explanation: "Exp",
    chronicleSnippet: "Snip",
    meterDeltas: { environment: 1, publicHealth: 1, prosperity: 1, order: 1 },
    rewardInput: {
      category: "economy",
      difficulty,
      estimatedCost: 0,
      recurringUpkeepImpact: upkeep,
    },
  });

  // Worked Example 1: $113 STANDARD_PAYOUT
  const ex1 = calculatePlayerReward({
    selectedOptions: [mkRewardOpt(2, 1), mkRewardOpt(2, 1), mkRewardOpt(2, 0)],
    prosperityAfterDisasters: 65,
    validatedProjectCost: 200,
    synergyEligible: true,
    compoundCollapseTriggered: false,
  });
  assert.equal(ex1.finalReward, 113);
  assert.equal(ex1.reasonCode, "STANDARD_PAYOUT");

  // Worked Example 2: $64 STANDARD_PAYOUT
  const ex2 = calculatePlayerReward({
    selectedOptions: [mkRewardOpt(1, 1), mkRewardOpt(1, 1), mkRewardOpt(1, 0)],
    prosperityAfterDisasters: 50,
    validatedProjectCost: 80,
    synergyEligible: false,
    compoundCollapseTriggered: false,
  });
  assert.equal(ex2.finalReward, 64);
  assert.equal(ex2.reasonCode, "STANDARD_PAYOUT");

  // Worked Example 3: $40 COLLAPSE_REDUCED (floor clamp during Compound Collapse)
  const ex3 = calculatePlayerReward({
    selectedOptions: [mkRewardOpt(1, 0), mkRewardOpt(1, 0), mkRewardOpt(1, 0)],
    prosperityAfterDisasters: 20,
    validatedProjectCost: 0,
    synergyEligible: false,
    compoundCollapseTriggered: true,
  });
  assert.equal(ex3.finalReward, 40);
  assert.equal(ex3.reasonCode, "COLLAPSE_REDUCED");

  // Strict isolation check: resolving offline package credits playerWallet without adding stipend to municipal cash
  const save = createDefaultRealmSave();
  const startTreasury = save.regions.sunlit_valley.metrics.cash;
  const pkg = buildOfflineCouncilPackage({
    question: "How can we balance housing and transit today?",
    snapshot: buildBoundedWorldSnapshot(save.regions.sunlit_valley, save.regions.sunlit_valley.coreMeters),
    deliberationId: "delib_isolation_check",
  });
  const res = resolveCouncilDeliberation(save, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: pkg.advisors[0].options[0].id,
      commons: pkg.advisors[1].options[0].id,
      directorate: pkg.advisors[2].options[0].id,
    },
  });
  assert.equal(res.ok, true);
  assert.ok(res.save.playerWallet.balance >= 40);
  // Municipal cash can only stay same or decrease by validated project cost, never receive player stipend
  assert.ok(res.save.regions.sunlit_valley.metrics.cash <= startTreasury);
});

test("Test R: v2 to v3 save migration preserves city data and initializes Stage 3 fields", () => {
  const v3 = createDefaultRealmSave({ name: "LegacyMayor" });
  const v2Raw = JSON.parse(exportRealmSaveJson(v3)) as Record<string, unknown>;
  v2Raw.version = 2;
  delete v2Raw.playerWallet;
  const reg = (v2Raw.regions as Record<string, Record<string, unknown>>).sunlit_valley;
  delete reg.coreMeters;
  delete reg.recoveryTurnRequired;
  delete reg.simSeed;

  const migrated = hydrateRealmSave(v2Raw);
  assert.ok(migrated);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.governor.name, "LegacyMayor");
  assert.deepEqual(migrated.regions.sunlit_valley.coreMeters, {
    environment: 50,
    publicHealth: 50,
    prosperity: 50,
    order: 50,
  });
  assert.equal(migrated.regions.sunlit_valley.recoveryTurnRequired, false);
  assert.ok(migrated.regions.sunlit_valley.simSeed > 0);
  assert.equal(migrated.playerWallet.balance, 0);
});

test("Save hydration rejects invalid or locked active regions and preserves valid selections", () => {
  const base = createDefaultRealmSave();
  const raw = JSON.parse(exportRealmSaveJson(base)) as Record<string, unknown>;
  raw.activeRegionId = "not_a_region";
  const invalidRegionSave = hydrateRealmSave(raw);
  assert.ok(invalidRegionSave);
  assert.equal(invalidRegionSave.activeRegionId, "sunlit_valley");

  const lockedRegionRaw = structuredClone(raw);
  lockedRegionRaw.activeRegionId = "coastal_harbor";
  (lockedRegionRaw.regions as Record<string, Record<string, unknown>>)
    .coastal_harbor.unlocked = false;
  const lockedRegionSave = hydrateRealmSave(lockedRegionRaw);
  assert.ok(lockedRegionSave);
  assert.equal(lockedRegionSave.activeRegionId, "sunlit_valley");

  const validRegionRaw = structuredClone(raw);
  validRegionRaw.activeRegionId = "coastal_harbor";
  (validRegionRaw.regions as Record<string, Record<string, unknown>>)
    .coastal_harbor.unlocked = true;
  const validRegionSave = hydrateRealmSave(validRegionRaw);
  assert.ok(validRegionSave);
  assert.equal(validRegionSave.activeRegionId, "coastal_harbor");
});

test("Test S: graphics world contract exposes coreMeters, foliageHealth, skyState, and damaged building state", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;
  reg.coreMeters = { environment: 28, publicHealth: 40, prosperity: 55, order: 26 };
  reg.recoveryTurnRequired = true;
  const built = reg.grid.find((b) => b.unlocked && b.facility !== "none")!;
  built.damaged = true;

  const snapshot = buildGraphicsWorldSnapshot(reg);
  assert.equal(snapshot.recoveryActive, true);
  assert.equal(snapshot.skyState, "crisis");
  assert.equal(snapshot.foliageHealth, "wilted");
  assert.equal(snapshot.activeDisaster, "compound_collapse");
  const entity = snapshot.buildings.find((b) => b.row === built.row && b.col === built.col);
  assert.equal(entity?.damaged, true);
  assert.equal(entity?.buildingCondition, "damaged");
  assert.equal(entity?.operationalStatus, "damaged");
});

test("Test T: appliedChanges telemetry emits accurate diffs for meters, treasury outlays, facility builds, stipends, and collapse damage", () => {
  const save = createDefaultRealmSave({ name: "TelemetryTest" });
  save.regions.sunlit_valley.metrics.cash = 100;
  save.regions.sunlit_valley.coreMeters = {
    environment: 20,
    publicHealth: 20,
    prosperity: 50,
    order: 20,
  };
  const snap = buildBoundedWorldSnapshot(save.regions.sunlit_valley, save.regions.sunlit_valley.coreMeters);

  const mkOpt = (
    advisorId: CouncilAdvisorId,
    id: string,
    label: string,
    meterDeltas: { environment: number; publicHealth: number; prosperity: number; order: number },
    cashProjectCost: number,
    constructFacility: "none" | "park" = "none"
  ): CouncilOption => ({
    id,
    advisorId,
    label,
    explanation: "Deterministic telemetry verification option.",
    chronicleSnippet: `Chronicle note for ${label}.`,
    meterDeltas,
    secondaryEffects: { constructFacility, weatherShift: "unchanged", cashProjectCost },
    rewardInput: { category: "governance", difficulty: 2, estimatedCost: 80, recurringUpkeepImpact: 2 },
  });

  const pkg: CouncilDeliberationPackage = {
    deliberationId: "delib_telemetry_test",
    schemaVersion: 2,
    question: "How do we stabilize the city and track real diffs?",
    normalizedQuestion: "how do we stabilize the city and track real diffs",
    contextKey: "ctx_telemetry",
    councilContext: "Telemetry Test",
    situationSummary: "Telemetry check.",
    chronicleEcho: null,
    source: "offline_fallback",
    offlineMode: true,
    createdAt: Date.now(),
    advisors: [
      {
        id: "guild",
        name: "The Guild",
        perspective: "Budget view.",
        socraticQuestions: ["Q1"],
        options: [
          mkOpt("guild", "g1", "Build Civic Park", { environment: 2, publicHealth: 1, prosperity: 0, order: 0 }, 50, "park"),
          mkOpt("guild", "g2", "Defer Expensive Project", { environment: 0, publicHealth: 0, prosperity: 1, order: 0 }, 999, "none"),
          mkOpt("guild", "g3", "Option 3", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("guild", "g4", "Option 4", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
        ],
      },
      {
        id: "commons",
        name: "The Commons",
        perspective: "Health view.",
        socraticQuestions: ["Q2"],
        options: [
          mkOpt("commons", "c1", "Low Impact", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("commons", "c2", "Option 2", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("commons", "c3", "Option 3", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("commons", "c4", "Option 4", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
        ],
      },
      {
        id: "directorate",
        name: "The Directorate",
        perspective: "Order view.",
        socraticQuestions: ["Q3"],
        options: [
          mkOpt("directorate", "d1", "Minimal Oversight", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("directorate", "d2", "Option 2", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("directorate", "d3", "Option 3", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
          mkOpt("directorate", "d4", "Option 4", { environment: 0, publicHealth: 0, prosperity: 0, order: 0 }, 0),
        ],
      },
    ],
  };

  assert.equal(snap.regionId, "sunlit_valley");
  const res = resolveCouncilDeliberation(save, pkg, {
    deliberationId: pkg.deliberationId,
    selections: { guild: "g1", commons: "c1", directorate: "d1" },
  });
  assert.equal(res.ok, true);
  const changes = res.appliedChanges ?? [];
  assert.ok(changes.length >= 6);

  // Must emit all 4 core meter diffs
  assert.equal(changes.filter((c) => c.kind === "meter").length, 4);
  // Must emit personal governor stipend separate from treasury
  const walletDiff = changes.find((c) => c.kind === "wallet");
  assert.ok(walletDiff);
  assert.equal(walletDiff?.deltaText, `+$${res.reward?.finalReward}`);
  // Must report Municipal Treasury diff
  const treasuryDiff = changes.find((c) => c.kind === "treasury" && c.label === "Municipal Treasury");
  assert.ok(treasuryDiff);
  // Must emit Compound Collapse notice since 3 meters are at <=22
  assert.equal(res.disasters?.compoundCollapseTriggered, true);
  assert.ok(changes.some((c) => c.kind === "collapse"));
});

test("Test U: adaptive offline conversation engine preserves question, prior turns, player replies, 12 options, and honest offline disclosure", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;
  const snap = buildBoundedWorldSnapshot(reg, reg.coreMeters);
  const question = "How can we cut factory smog without hurting household cash reserves?";
  const budget = {
    targetCalls: 5,
    maxCalls: 10,
    geminiCallsUsed: 0,
    offlineFallbackCount: 1,
    budgetExhausted: false,
  };

  const turns: CouncilConversationTurn[] = [
    {
      id: "t0",
      turnIndex: 0,
      speaker: "player",
      speakerName: "Governor",
      message: question,
      source: "offline_fallback",
      createdAt: Date.now(),
    },
  ];

  const guildTurn = generateOfflineAdvisorTurn({
    sessionId: "sess_u",
    question,
    advisorId: "guild",
    turns,
    snapshot: snap,
    budget,
  });
  assert.equal(guildTurn.offlineMode, true);
  assert.equal(guildTurn.source, "offline_fallback");
  assert.ok(guildTurn.statement.includes("Sunlit Valley"));
  assert.equal(guildTurn.suggestedReplies.length, 3);

  turns.push(
    {
      id: "t1",
      turnIndex: 1,
      speaker: "guild",
      speakerName: guildTurn.advisorName,
      message: guildTurn.statement,
      followUpQuestion: guildTurn.followUpQuestion,
      suggestedReplies: guildTurn.suggestedReplies,
      source: "offline_fallback",
      createdAt: Date.now(),
    },
    {
      id: "t2",
      turnIndex: 2,
      speaker: "player",
      speakerName: "Governor",
      message: "Keep municipal spending frugal and shield residential clinics first.",
      source: "offline_fallback",
      createdAt: Date.now(),
    }
  );

  const commonsTurn = generateOfflineAdvisorTurn({
    sessionId: "sess_u",
    question,
    advisorId: "commons",
    turns,
    playerResponse: "Keep municipal spending frugal and shield residential clinics first.",
    snapshot: snap,
    budget,
  });
  assert.ok(commonsTurn.statement.includes("Guild"));
  assert.ok(commonsTurn.followUpQuestion.toLowerCase().includes("restrained") || commonsTurn.followUpQuestion.toLowerCase().includes("spending"));

  const pkg = buildOfflineCouncilPackage({
    question,
    snapshot: snap,
    turns,
    deliberationId: "delib_local_u",
  });
  assert.equal(pkg.advisors.length, 3);
  assert.equal(pkg.advisors.reduce((s, a) => s + a.options.length, 0), 12);
  assert.ok(pkg.chronicleEcho?.includes("Keep municipal spending frugal"));

  const res = resolveCouncilDeliberation(save, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: pkg.advisors[0].options[0].id,
      commons: pkg.advisors[1].options[0].id,
      directorate: pkg.advisors[2].options[0].id,
    },
  });
  assert.equal(res.ok, true);

  const narr = buildOfflineResolutionNarrative({
    question,
    turns,
    selectedOptions: {
      guild: pkg.advisors[0].options[0].label,
      commons: pkg.advisors[1].options[0].label,
      directorate: pkg.advisors[2].options[0].label,
    },
    appliedChanges: res.appliedChanges ?? [],
    resolution: res,
    regionName: reg.name,
  });
  assert.equal(narr.source, "local_fallback");
  assert.ok(narr.offlineDisclosure?.toLowerCase().includes("not gemini"));
  assert.ok(narr.nextStep.length > 10);
});

test("Test V: tycoon actions (hire workers, add vehicles, schools upgrade), economy parity, 7-weather catalog, and judge showcase presets", () => {
  let save = createDefaultRealmSave({ name: "TycoonTester" });
  save.regions.sunlit_valley.metrics.cash = 1000;
  const startReg = save.regions.sunlit_valley;

  // 1. Economy summary netDailyIncome equals actual advanceDay cash delta when solvent
  const ecoSummary = computeCityEconomySummary(startReg);
  assert.equal(ecoSummary.netDailyIncome, ecoSummary.dailyRevenue - ecoSummary.dailyUpkeep);
  const nextDaySave = advanceDay(save);
  const actualCashDelta = nextDaySave.regions.sunlit_valley.metrics.cash - startReg.metrics.cash;
  assert.equal(actualCashDelta, ecoSummary.netDailyIncome);

  // 2. Hire Workers increases hiredWorkers, totalWorkers, and skilledWorkers
  const beforeLabor = startReg.workforce.totalWorkers;
  const hired = attemptHireWorkers(save);
  assert.equal(hired.ok, true);
  assert.ok((hired.hiredCount ?? 0) > 0);
  assert.equal(hired.save.regions.sunlit_valley.hiredWorkers, hired.hiredCount);
  assert.ok(hired.save.regions.sunlit_valley.workforce.totalWorkers > beforeLabor);
  save = hired.save;

  // 3. Add Vehicles scales transit.fleetVehicles and graphics vehicle contracts
  const beforeFleet = save.regions.sunlit_valley.transit.fleetVehicles;
  const beforeVehicles = buildGraphicsWorldSnapshot(save.regions.sunlit_valley).vehicles.length;
  const added = attemptAddVehicles(save);
  assert.equal(added.ok, true);
  assert.ok(added.save.regions.sunlit_valley.extraVehicles > 0);
  assert.ok(added.save.regions.sunlit_valley.transit.fleetVehicles > beforeFleet);
  const afterVehicles = buildGraphicsWorldSnapshot(added.save.regions.sunlit_valley).vehicles.length;
  assert.ok(afterVehicles > beforeVehicles);
  save = added.save;

  // 4. Upgrade Schools raises upgrades.schools and skilledWorkers
  const beforeSkilled = save.regions.sunlit_valley.workforce.skilledWorkers;
  const schooled = attemptUpgradeDistrict(save, "schools");
  assert.equal(schooled.ok, true);
  assert.equal(schooled.save.regions.sunlit_valley.upgrades.schools, 1);
  assert.ok(schooled.save.regions.sunlit_valley.workforce.skilledWorkers > beforeSkilled);

  // 5. All 7 weather types have complete metadata, polarity, and speed multipliers
  const expectedWeathers = ["clear", "cloudy", "rain", "storm", "heatwave", "smog", "flooding"] as const;
  for (const w of expectedWeathers) {
    const entry = WEATHER_CATALOG[w];
    assert.ok(entry);
    assert.ok(["good", "neutral", "bad"].includes(entry.polarity));
    assert.ok(entry.trafficSpeedMult > 0 && entry.trafficSpeedMult <= 1.2);
    assert.ok(entry.summary.length > 8);
  }

  // 6. Judge preset cities build cleanly across Tiers 1..4
  for (const tier of [1, 2, 3, 4] as const) {
    const preset = buildJudgePresetSave(tier);
    const active = preset.regions[preset.activeRegionId];
    assert.equal(active.tier, tier);
    assert.equal(preset.judgeDemoMode, true);
    assert.ok(active.metrics.cash > 0);
  }
});

test("Test W: Power brownout crisis triggers genuine deficit, throttles facility output, and resolves via Solar Microgrid construction", () => {
  // 1. Generate crisis save
  const crisisSave = buildPowerCrisisDemoSave();
  const reg = crisisSave.regions[crisisSave.activeRegionId];

  // 2. Verify genuine power deficit
  const powerSurplus = reg.services.powerSupply - reg.services.powerDemand;
  assert.ok(powerSurplus < 0, `Expected negative power surplus, got ${powerSurplus}`);

  // 3. Verify workshop at (4,5) is brownout throttled
  const workshop = reg.grid.find((b) => b.row === 4 && b.col === 5);
  assert.ok(workshop);
  const reportBefore = getFacilityOperationalReport(reg, workshop);
  assert.equal(reportBefore.operationalStatus, "brownout");
  assert.ok(reportBefore.efficiencyPct <= 72);

  // 4. Build offline council package for grid power triage
  const pkg = buildOfflineCouncilPackage({
    question: "How should we resolve our urgent electric power deficit and restore full factory output?",
    snapshot: buildBoundedWorldSnapshot(reg, reg.coreMeters),
    deliberationId: "delib_crisis_triage_test",
  });

  // 5. Advisor 0 (The Guild) option 2 is Solar Microgrid with constructFacility: 'solar_array'
  const solarOpt = pkg.advisors[0].options[2];
  assert.equal(solarOpt.secondaryEffects?.constructFacility, "solar_array");
  assert.equal(solarOpt.secondaryEffects?.cashProjectCost, 0);
  assert.equal(solarOpt.rewardInput.estimatedCost, 260);

  // 6. Execute resolution with the Solar Microgrid plan
  const treasuryBefore = reg.metrics.cash;
  const res = resolveCouncilDeliberation(crisisSave, pkg, {
    deliberationId: pkg.deliberationId,
    selections: {
      guild: solarOpt.id,
      commons: pkg.advisors[1].options[0].id,
      directorate: pkg.advisors[2].options[0].id,
    },
  });
  assert.equal(res.ok, true);

  // 7. Verify Treasury cash was debited the exact project outlays ($260 facility + secondary outlays)
  const afterReg = res.save.regions[res.save.activeRegionId];
  const expectedTotalCost =
    260 +
    (pkg.advisors[1].options[0].secondaryEffects?.cashProjectCost ?? 0) +
    (pkg.advisors[2].options[0].secondaryEffects?.cashProjectCost ?? 0);
  assert.equal(afterReg.metrics.cash, treasuryBefore - expectedTotalCost);

  // 8. Verify a Solar Array now exists on the grid
  const builtSolar = afterReg.grid.find((b) => b.facility === "solar_array");
  assert.ok(builtSolar, "Expected a Solar Array to be constructed on the grid");

  // 9. Advance day or recalculate services to verify power surplus recovered
  const afterAdvanced = advanceDay(res.save);
  const advancedReg = afterAdvanced.regions[afterAdvanced.activeRegionId];
  const newPowerSurplus = advancedReg.services.powerSupply - advancedReg.services.powerDemand;
  assert.ok(newPowerSurplus > 0, `Expected positive power surplus after solar build, got ${newPowerSurplus}`);

  // 10. Verify the power bottleneck is gone and workshop efficiency improves.
  // A separate staffing bottleneck may remain after the new solar array consumes workers.
  const workshopAfter = advancedReg.grid.find((b) => b.row === 4 && b.col === 5);
  assert.ok(workshopAfter);
  const reportAfter = getFacilityOperationalReport(advancedReg, workshopAfter);
  assert.notEqual(reportAfter.operationalStatus, "brownout");
  assert.ok(
    reportAfter.efficiencyPct > reportBefore.efficiencyPct,
    `Expected workshop efficiency to improve above ${reportBefore.efficiencyPct}%, got ${reportAfter.efficiencyPct}%`
  );
});

