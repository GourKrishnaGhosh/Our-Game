import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAskTownContext,
  buildDeterministicTownResponse,
  clearAskTownCache,
  computeAskTownCacheKey,
  queryAskMyTown,
  sanitizeAndGroundTownResponse,
} from "../src/ai/askMyTown.ts";
import { attemptConstructFacility, createDefaultRealmSave, FACILITY_CATALOG } from "../src/state/cityStore.ts";

test("AskMyTown: context grounds real buildings, plots, population, roads, and utilities", () => {
  const save = createDefaultRealmSave({ name: "Planner" });
  const emptyCtx = buildAskTownContext(save.regions[save.activeRegionId]);
  assert.equal(emptyCtx.buildings.length, 0);
  assert.equal(emptyCtx.vacantConnectedPlots.length, 32);

  const openPlot = save.regions[save.activeRegionId].grid.find(
    (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
  )!;
  const builtSave = attemptConstructFacility(save, openPlot.row, openPlot.col, "housing").save;
  const region = builtSave.regions[builtSave.activeRegionId];
  const ctx = buildAskTownContext(region);

  assert.equal(ctx.regionName, region.name);
  assert.equal(ctx.population.total, region.population.total);
  assert.equal(ctx.buildings.length, 1);
  assert.equal(ctx.vacantConnectedPlots.length, 31);
  for (const b of ctx.buildings) {
    assert.equal(b.label, FACILITY_CATALOG[b.facility].label);
  }
});

test("AskMyTown: sanitizer rejects hallucinated plots/facilities and never mutates state", () => {
  const save = createDefaultRealmSave({ name: "Grounding" });
  const region = save.regions[save.activeRegionId];
  const cashBefore = region.metrics.cash;
  const gridBefore = JSON.stringify(region.grid);

  const sanitized = sanitizeAndGroundTownResponse(
    {
      answer: "Build a Moon Base at row 99 col 99 immediately.",
      problems: [
        {
          title: "Bogus Plot",
          detail: "Should strip invalid plot 99,99",
          row: 99,
          col: 99,
          suggestedFacility: "spaceship_port",
        },
      ],
      opportunities: [],
      recommendations: [
        {
          title: "Preview invalid facility",
          rationale: "Check sanitization",
          priority: "high",
          actionKind: "preview_build",
          row: 99,
          col: 99,
          suggestedFacility: "spaceship_port",
        },
      ],
    },
    "Where should we build?",
    region,
    "gemini"
  );

  assert.equal("cityGrade" in sanitized.townFactsSnapshot, false);
  assert.equal(sanitized.problems[0].targetPlot, undefined);
  assert.equal(sanitized.problems[0].suggestedFacility, undefined);
  assert.equal(sanitized.recommendations[0].suggestedFacility, undefined);
  if (sanitized.recommendations[0].targetPlot) {
    const blk = region.grid.find(
      (b) =>
        b.row === sanitized.recommendations[0].targetPlot!.row &&
        b.col === sanitized.recommendations[0].targetPlot!.col
    );
    assert.ok(blk && blk.unlocked);
  }

  assert.equal(region.metrics.cash, cashBefore);
  assert.equal(JSON.stringify(region.grid), gridBefore);
});

test("AskMyTown: default local mode makes 0 network calls; explicit allowAi uses cache & handles errors", async () => {
  clearAskTownCache();
  const save = createDefaultRealmSave({ name: "CacheTester" });
  const region = save.regions[save.activeRegionId];

  let fetchCalls = 0;
  const spyFetch = (async () => {
    fetchCalls++;
    throw new Error("Simulated offline server");
  }) as unknown as typeof fetch;

  // Default query (modal open / local mode): ZERO network or Gemini calls
  const localOnly = await queryAskMyTown("What is our biggest bottleneck?", region, {
    fetchFn: spyFetch,
  });
  assert.equal(localOnly.source, "deterministic");
  assert.equal(fetchCalls, 0);

  // Explicit opt-in AI call when server fails -> transparent fallback with errorNote
  const firstAi = await queryAskMyTown("How is my cashflow?", region, {
    allowAi: true,
    fetchFn: spyFetch,
  });
  assert.equal(firstAi.source, "deterministic");
  assert.equal(firstAi.cached, false);
  assert.ok(firstAi.errorNote);
  assert.equal(fetchCalls, 1);

  // Successful AI response is cached across minor treasury ticks ($5 within $25 band)
  let okCalls = 0;
  const okFetch = (async () => {
    okCalls++;
    return new Response(
      JSON.stringify({
        answer: "Expand market revenue carefully.",
        problems: [],
        opportunities: [],
        recommendations: [],
        cached: false,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as unknown as typeof fetch;

  const aiOk = await queryAskMyTown("Increase income", region, {
    allowAi: true,
    fetchFn: okFetch,
  });
  assert.equal(aiOk.source, "gemini");
  assert.equal(okCalls, 1);

  const minorTickRegion = {
    ...region,
    metrics: { ...region.metrics, cash: region.metrics.cash + 5 },
  };
  assert.equal(
    computeAskTownCacheKey("Increase income", region),
    computeAskTownCacheKey("Increase income", minorTickRegion)
  );

  const secondAi = await queryAskMyTown("Increase income", minorTickRegion, {
    allowAi: true,
    fetchFn: okFetch,
  });
  assert.equal(secondAi.cached, true);
  assert.equal(secondAi.source, "gemini");
  assert.equal(okCalls, 1);

  // Deterministic response directly detects power deficit
  const lowPowerRegion = {
    ...region,
    services: { ...region.services!, powerSupply: 2, powerDemand: 20 },
  };
  const diag = buildDeterministicTownResponse("Check power grid", lowPowerRegion);
  assert.ok(diag.problems.some((p) => p.title.toLowerCase().includes("brownout")));
});
