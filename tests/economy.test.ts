import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptBuyBus,
  attemptHireStaff,
  attemptUpgradeRoadBatch,
  computeRegionEconomy,
  createDefaultRealmSave,
  SECONDS_PER_GAME_DAY,
  tickRegionEconomySecond,
  validateBuyBus,
  validateHireStaff,
} from "../src/state/cityStore.ts";

test("Economy: continuous 1s ticking accrues exact fractional remainder and triggers silent cycle rollovers", () => {
  let save = createDefaultRealmSave({ name: "TreasuryTester" });
  const initialReg = save.regions[save.activeRegionId];
  const initialCash = initialReg.metrics.cash;
  const initialCycle = initialReg.dayCount;
  const econ = computeRegionEconomy(initialReg);

  assert.equal(SECONDS_PER_GAME_DAY, 30);
  assert.ok(Math.abs(econ.netPerSec - econ.netPerDay / SECONDS_PER_GAME_DAY) < 0.02);

  // Tick 29 individual seconds: cash + remainder must match 29 * netPerSec and cycle remains 1
  for (let i = 0; i < SECONDS_PER_GAME_DAY - 1; i++) {
    save = tickRegionEconomySecond(save, 1);
  }
  const beforeRollover = save.regions[save.activeRegionId];
  assert.equal(beforeRollover.dayCount, initialCycle);
  assert.equal(beforeRollover.realTimeSeconds, SECONDS_PER_GAME_DAY - 1);

  const accruedAfter29 =
    beforeRollover.metrics.cash - initialCash + (beforeRollover.cashRemainder ?? 0);
  const expectedAfter29 = econ.netPerSec * (SECONDS_PER_GAME_DAY - 1);
  assert.ok(
    Math.abs(accruedAfter29 - expectedAfter29) < 0.05,
    `Expected ~${expectedAfter29.toFixed(3)}, got ${accruedAfter29.toFixed(3)}`
  );

  // Tick 30th second -> crosses cycle boundary without adding an extra Next-Day lump sum
  const cashBefore30 = beforeRollover.metrics.cash;
  save = tickRegionEconomySecond(save, 1);
  const afterRollover = save.regions[save.activeRegionId];
  assert.equal(afterRollover.dayCount, initialCycle + 1);
  assert.equal(afterRollover.realTimeSeconds, SECONDS_PER_GAME_DAY);
  const deltaOnRolloverSecond = afterRollover.metrics.cash - cashBefore30;
  assert.ok(
    Math.abs(deltaOnRolloverSecond) <= Math.ceil(Math.abs(econ.netPerSec)) + 1,
    `Rollover must not inject lump-sum cash; got delta ${deltaOnRolloverSecond}`
  );
});

test("Economy: hiring municipal staff updates cash, workforce capacity, and per-second payroll", () => {
  let save = createDefaultRealmSave({ name: "StaffingMayor" });
  const beforeReg = save.regions[save.activeRegionId];
  const check = validateHireStaff(beforeReg);
  assert.equal(check.permitted, true);
  assert.ok(check.cost > 0);

  const prevWorkers = beforeReg.workforce?.totalWorkers ?? 0;
  const prevSkilled = beforeReg.workforce?.skilledWorkers ?? 0;
  const prevWages = beforeReg.economy?.staffWageUpkeepPerDay ?? 0;

  const res = attemptHireStaff(save);
  assert.equal(res.ok, true);
  save = res.save;
  const afterReg = save.regions[save.activeRegionId];

  assert.equal(afterReg.hiredStaff, 1);
  assert.equal(afterReg.metrics.cash, beforeReg.metrics.cash - check.cost);
  assert.equal(afterReg.workforce?.totalWorkers, prevWorkers + 4);
  assert.equal(afterReg.workforce?.skilledWorkers, prevSkilled + 3);
  assert.equal(afterReg.economy?.staffWageUpkeepPerDay, prevWages + 5);

  // Reject when unaffordable
  const brokeSave: typeof save = {
    ...save,
    regions: {
      ...save.regions,
      [save.activeRegionId]: {
        ...afterReg,
        metrics: { ...afterReg.metrics, cash: 5 },
      },
    },
  };
  const rejected = attemptHireStaff(brokeSave);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.save.regions[save.activeRegionId].hiredStaff, 1);
});

test("Economy: adding buses & upgrading road batches validate cost and mutate real state", () => {
  let save = createDefaultRealmSave({ name: "TransitDirector" });
  const beforeReg = save.regions[save.activeRegionId];
  const busCheck = validateBuyBus(beforeReg);
  assert.equal(busCheck.permitted, true);

  const prevCap = beforeReg.transit?.passengerCapacity ?? 0;
  const prevFleet = beforeReg.transit?.fleetVehicles ?? 0;

  const busRes = attemptBuyBus(save);
  assert.equal(busRes.ok, true);
  save = busRes.save;
  const afterBus = save.regions[save.activeRegionId];

  assert.equal(afterBus.purchasedBuses, 1);
  assert.equal(afterBus.metrics.cash, beforeReg.metrics.cash - busCheck.cost);
  assert.equal(afterBus.transit?.passengerCapacity, prevCap + 24);
  assert.equal(afterBus.transit?.fleetVehicles, prevFleet + 1);
  assert.equal(afterBus.economy?.busUpkeepPerDay, 7);

  // Road batch upgrade
  const roadRes = attemptUpgradeRoadBatch(save, undefined, 4);
  assert.equal(roadRes.ok, true);
  assert.ok((roadRes.upgradedCount ?? 0) > 0);
  const afterRoad = roadRes.save.regions[roadRes.save.activeRegionId];
  assert.ok(afterRoad.metrics.cash < afterBus.metrics.cash);
  const upgradedSegments = (afterRoad.roads ?? []).filter((r) => r.category === roadRes.toCategory);
  assert.ok(upgradedSegments.length >= (roadRes.upgradedCount ?? 0));
});

test("Economy: passive 1s fast-path preserves invariant references while handling debt & cash missions", () => {
  const save = createDefaultRealmSave({ name: "FastPathTester" });
  const beforeReg = save.regions[save.activeRegionId];

  // Passive positive-cash tick with no rollover preserves invariant sub-objects by reference
  const ticked1 = tickRegionEconomySecond(save, 1);
  const afterReg1 = ticked1.regions[ticked1.activeRegionId];
  assert.equal(afterReg1.realTimeSeconds, 1);
  assert.equal(afterReg1.grid, beforeReg.grid);
  assert.equal(afterReg1.roadNetwork, beforeReg.roadNetwork);
  assert.equal(afterReg1.services, beforeReg.services);
  assert.equal(afterReg1.population, beforeReg.population);

  // Debt path still updates economy.debtInterestPerDay accurately
  const debtSave = structuredClone(save);
  debtSave.regions[debtSave.activeRegionId].metrics.cash = -200;
  const tickedDebt = tickRegionEconomySecond(debtSave, 1);
  assert.ok((tickedDebt.regions[tickedDebt.activeRegionId].economy?.debtInterestPerDay ?? 0) > 0);
});
