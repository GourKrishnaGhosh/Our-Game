import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultRealmSave } from "../src/state/cityStore.ts";
import {
  generateTownPlanReport,
  generateTownProjectTemplates,
} from "../src/state/townPlanner.ts";

test("TownPlanner: report generates grounded Town Pulse categories, priorities, and quarter diagnostics without arbitrary grades", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;
  const report = generateTownPlanReport(reg);

  assert.equal("cityGrade" in report, false);
  assert.equal("score" in report, false);
  assert.ok(Array.isArray(report.townPulse));
  assert.ok(report.townPulse.length >= 6);
  for (const cat of report.townPulse) {
    assert.ok(["healthy", "watch", "critical"].includes(cat.status));
    assert.ok(cat.metricLabel.length > 0);
    assert.ok(cat.detail.length > 0);
  }
  assert.ok(report.summary.length > 0);
  assert.equal(report.quarterDiagnostics.length, 6);
  assert.ok(report.stats.housingSatisfaction >= 0);

  const templates = generateTownProjectTemplates(reg);
  assert.ok(templates.length >= 2);
  assert.ok(templates[0].steps.length >= 2);
});

test("TownPlanner: critical water/power shortages escalate to high-priority items with suggestions", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;

  reg.services.waterDemand = reg.services.waterSupply + 50;
  reg.services.powerDemand = reg.services.powerSupply + 50;

  const report = generateTownPlanReport(reg);
  assert.ok(report.priorities.some((p) => p.category === "utilities" && p.priority === "critical"));
  const waterPriority = report.priorities.find((p) => p.id === "util_water_critical");
  assert.ok(waterPriority);
  assert.equal(waterPriority.suggestedFacility, "water_plant");
  const utilPulse = report.townPulse.find((c) => c.id === "utilities");
  assert.equal(utilPulse?.status, "critical");
});
