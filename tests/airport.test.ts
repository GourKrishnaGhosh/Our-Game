import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptConstructAirport,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptRemoveRoadPath,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  createDefaultRealmSave,
  FACILITY_CATALOG,
  getAirportDirectCost,
  getFacilityLevelStats,
  validateMultiParcelAirportPlacement,
  validateRoadPathConstruction,
} from "../src/state/cityStore.ts";
import { getAirportFootprintParcels } from "../src/state/roadNetwork.ts";
import { stepRotorSpin } from "../src/world/AirportSystem.ts";

function makeWealthyTier1WithClear2x2() {
  let save = createDefaultRealmSave({ name: "AviationTester" });
  save = {
    ...save,
    regions: {
      ...save.regions,
      sunlit_valley: {
        ...save.regions.sunlit_valley,
        metrics: {
          ...save.regions.sunlit_valley.metrics,
          cash: 4000,
        },
        services: {
          ...save.regions.sunlit_valley.services!,
          waterSupply: 300,
          powerSupply: 300,
        },
      },
    },
  };

  // Clear interior roads inside 2x2 open block rows 5..6, cols 7..8 -> interior edges H:6:7, H:6:8, V:8:5, V:8:6
  const r1 = attemptRemoveRoadPath(save, { rLine: 6, cLine: 7 }, { rLine: 6, cLine: 9 });
  assert.equal(r1.ok, true);
  save = r1.save;

  const r2 = attemptRemoveRoadPath(save, { rLine: 5, cLine: 8 }, { rLine: 7, cLine: 8 });
  assert.equal(r2.ok, true);
  save = r2.save;

  return save;
}

function makeWealthyTier2ClearStrip() {
  let save = createDefaultRealmSave({ name: "AviationIntlTester" });
  const reg = save.regions.sunlit_valley;
  const unlockedGrid = reg.grid.map((b) => ({
    ...b,
    unlocked: b.row >= 2 && b.row <= 9 && b.col >= 2 && b.col <= 9,
  }));
  // Keep perimeter road H:8:3..5 and V:3:8, remove interior H:9:3..5 and V:4:8, V:5:8 inside rows 8..9 cols 3..5
  const interiorToStrip = new Set(["H:9:3", "H:9:4", "H:9:5", "V:4:8", "V:5:8"]);
  const filteredRoads = (reg.roads ?? []).filter((s) => !interiorToStrip.has(s.id));
  save = {
    ...save,
    regions: {
      ...save.regions,
      sunlit_valley: {
        ...reg,
        tier: 2,
        grid: unlockedGrid,
        roads: filteredRoads,
        metrics: { ...reg.metrics, cash: 6000, reputation: 35 },
        upgrades: { infrastructure: 1, transit: 1, workers: 1 },
      },
    },
  };
  return save;
}

test("Multi-parcel airport validation rejects locked plots, Town Square, existing buildings, interior roads, and boundary overflow", () => {
  const save = createDefaultRealmSave({ name: "Tester" });
  const reg = save.regions.sunlit_valley;

  // Out of bounds
  const oob = validateMultiParcelAirportPlacement(reg, 11, 11, 1, 0);
  assert.equal(oob.permitted, false);
  assert.match(oob.reason ?? "", /boundaries/i);

  // Locked outskirts
  const locked = validateMultiParcelAirportPlacement(reg, 0, 0, 1, 0);
  assert.equal(locked.permitted, false);
  assert.match(locked.reason ?? "", /locked/i);

  // Overlaps Town Square (row 5..6, col 5..6)
  const plaza = validateMultiParcelAirportPlacement(reg, 5, 5, 1, 0);
  assert.equal(plaza.permitted, false);
  assert.match(plaza.reason ?? "", /Town Square|interior road|Overlaps/i);

  // Overlaps existing Housing at (4,7)
  const builtHousing = attemptConstructFacility(save, 4, 7, "housing");
  assert.equal(builtHousing.ok, true);
  const existing = validateMultiParcelAirportPlacement(builtHousing.save.regions.sunlit_valley, 4, 7, 1, 0);
  assert.equal(existing.permitted, false);
  assert.match(existing.reason ?? "", /Overlaps/i);

  // Open 2x2 parcels (rows 5..6, cols 7..8) with interior starter roads still present
  const blockedRoads = validateMultiParcelAirportPlacement(reg, 5, 7, 1, 0);
  assert.equal(blockedRoads.permitted, false);
  assert.ok(blockedRoads.blockingEdgeIds.length > 0);
  assert.match(blockedRoads.reason ?? "", /interior road/i);
});

test("Regional Airport reserves 2x2 parcels, counts stats ONCE, updates aviation state, and blocks interior road paving", () => {
  const save = makeWealthyTier1WithClear2x2();
  const beforeReg = save.regions.sunlit_valley;
  const startCash = beforeReg.metrics.cash;
  const startJobs = beforeReg.population.jobsAvailable;
  const startPowerDemand = beforeReg.services!.powerDemand;
  const expectedCost = getAirportDirectCost(beforeReg, 1);

  const res = attemptConstructAirport(save, 5, 7, 1, 0);
  assert.equal(res.ok, true, res.reason);
  assert.equal(res.cost, expectedCost);

  const afterReg = res.save.regions.sunlit_valley;
  assert.equal(afterReg.metrics.cash, startCash - expectedCost);

  const l1Stats = getFacilityLevelStats("airport", 1);
  assert.equal(afterReg.population.jobsAvailable - startJobs, l1Stats.jobsBonus);
  assert.equal(afterReg.services!.powerDemand - startPowerDemand, l1Stats.powerDemand);

  const footprintCells = getAirportFootprintParcels({
    anchorRow: 5,
    anchorCol: 7,
    spanRows: 2,
    spanCols: 2,
  });
  for (const c of footprintCells) {
    const blk = afterReg.grid.find((b) => b.row === c.row && b.col === c.col);
    assert.equal(blk?.facility, "airport");
    assert.equal(blk?.facilityLevel, 1);
    assert.equal(blk?.airportFootprint?.anchorRow, 5);
    assert.equal(blk?.airportFootprint?.anchorCol, 7);
  }

  assert.ok(afterReg.aviation);
  assert.equal(afterReg.aviation!.regionalCount, 1);
  assert.equal(afterReg.aviation!.activeAircraft, 2);
  assert.equal(afterReg.aviation!.activeHelicopters, 1);

  // Attempting to pave a road across the interior of the airport must fail
  const badRoad = validateRoadPathConstruction(
    afterReg,
    { rLine: 6, cLine: 7 },
    { rLine: 6, cLine: 9 },
    "local"
  );
  assert.equal(badRoad.permitted, false);
  assert.match(badRoad.reason ?? "", /airport/i);
});

test("Regional Airport upgrades in place to International (3x2) and slave-parcel demolition clears entire footprint", () => {
  const tier2Save = makeWealthyTier2ClearStrip();
  // Rows 8..9, cols 3..4 (open, borders starter road H:8:3..4 and V:3:8)
  const built = attemptConstructAirport(tier2Save, 8, 3, 1, 0);
  assert.equal(built.ok, true, built.reason);

  // Upgrade via a SLAVE parcel (row 9, col 4) to International (expands to cols 3..5)
  const upgraded = attemptUpgradeFacility(built.save, 9, 4);
  assert.equal(upgraded.ok, true, upgraded.reason);

  const regUp = upgraded.save.regions.sunlit_valley;
  const intlCells = getAirportFootprintParcels({
    anchorRow: 8,
    anchorCol: 3,
    spanRows: 2,
    spanCols: 3,
  });
  assert.equal(intlCells.length, 6);
  for (const c of intlCells) {
    const blk = regUp.grid.find((b) => b.row === c.row && b.col === c.col);
    assert.equal(blk?.facility, "airport");
    assert.equal(blk?.facilityLevel, 2);
  }
  assert.equal(regUp.aviation?.internationalCount, 1);
  assert.equal(regUp.aviation?.activeAircraft, 3);
  assert.equal(regUp.aviation?.activeHelicopters, 3);

  // Demolish from a slave parcel (row 9, col 5) and verify ALL 6 parcels reset cleanly
  const demolished = attemptDemolishFacility(upgraded.save, 9, 5);
  assert.equal(demolished.ok, true, demolished.reason);

  const regDemo = demolished.save.regions.sunlit_valley;
  for (const c of intlCells) {
    const blk = regDemo.grid.find((b) => b.row === c.row && b.col === c.col);
    assert.equal(blk?.facility, "none");
    assert.equal(blk?.airportFootprint, undefined);
  }
  assert.equal(regDemo.aviation?.airportCount, 0);
  assert.equal(regDemo.aviation?.activeAircraft, 0);
  assert.equal(regDemo.aviation?.activeHelicopters, 0);

  // Also verify infrastructure upgrade works normally
  const infraCheck = attemptUpgradeDistrict(tier2Save, "infrastructure");
  assert.equal(infraCheck.ok, true);
});

test("stepRotorSpin scales linearly with delta time and rpm01 without spinning at zero RPM", () => {
  const zero = stepRotorSpin(1.25, 0, 24, 0.016);
  assert.equal(zero, 1.25);

  const oneStep = stepRotorSpin(0, 1.0, 20, 0.05);
  const halfSteps = stepRotorSpin(stepRotorSpin(0, 1.0, 20, 0.025), 1.0, 20, 0.025);
  assert.ok(Math.abs(oneStep - halfSteps) < 1e-9);
  assert.ok(Math.abs(oneStep - 1.0) < 1e-9);
  assert.equal(FACILITY_CATALOG.airport.cost, 420);
});
