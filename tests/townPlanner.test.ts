import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultRealmSave } from "../src/state/cityStore.ts";
import { generateTownPlanReport } from "../src/state/townPlanner.ts";

test("TownPlanner: report generates overall grade, score, priorities, and quarter diagnostics", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;
  const report = generateTownPlanReport(reg);

  assert.ok(["A+", "A", "B", "C", "D", "F"].includes(report.cityGrade));
  assert.ok(report.score >= 0 && report.score <= 100);
  assert.ok(report.summary.length > 0);
  assert.equal(report.quarterDiagnostics.length, 6);
  assert.ok(report.stats.housingSatisfaction >= 0);
});

test("TownPlanner: critical water/power shortages escalate to high-priority items with suggestions", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;

  // Induce severe water and power deficit
  reg.services.waterDemand = reg.services.waterSupply + 50;
  reg.services.powerDemand = reg.services.powerSupply + 50;

  const report = generateTownPlanReport(reg);
  assert.ok(report.priorities.some((p) => p.category === "utilities" && p.priority === "critical"));
  const waterPriority = report.priorities.find((p) => p.id === "util_water_critical");
  assert.ok(waterPriority);
  assert.equal(waterPriority.suggestedFacility, "water_plant");
});
