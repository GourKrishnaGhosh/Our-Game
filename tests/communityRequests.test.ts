import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultRealmSave, attemptConstructFacility } from "../src/state/cityStore.ts";
import {
  claimCommunityReward,
  evaluateCommunityRequests,
  generateDefaultCommunityRequests,
} from "../src/state/communityRequests.ts";

test("CommunityRequests: generateDefaultCommunityRequests populates neighborhood petitions", () => {
  const save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;
  const requests = generateDefaultCommunityRequests(reg);

  assert.ok(requests.length >= 4);
  assert.ok(requests.some((r) => r.category === "health"));
  assert.ok(requests.some((r) => r.category === "parks"));
  assert.ok(requests.some((r) => r.category === "power"));
});

test("CommunityRequests: evaluateCommunityRequests detects building fulfillment and prevents duplicate claiming", () => {
  let save = createDefaultRealmSave();
  const reg = save.regions.sunlit_valley;

  // Build solar array on an open plot to fulfill clean energy request
  const openPlot = reg.grid.find(
    (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
  );
  assert.ok(openPlot);

  const buildRes = attemptConstructFacility(save, openPlot.row, openPlot.col, "solar_array");
  assert.equal(buildRes.ok, true);
  save = buildRes.save;

  const evaluated = evaluateCommunityRequests(save.regions.sunlit_valley);
  const solarReq = evaluated.find((r) => r.category === "power");
  assert.ok(solarReq, "Expected solar petition to exist");
  assert.equal(solarReq.completed, true);

  // Claim reward
  const startCash = save.regions.sunlit_valley.metrics.cash;
  const claimRes = claimCommunityReward(save, solarReq.id);
  assert.equal(claimRes.ok, true);

  const updatedReg = claimRes.save.regions.sunlit_valley;
  assert.equal(updatedReg.metrics.cash, startCash + solarReq.cashReward);

  // Duplicate claim must fail
  const dupClaim = claimCommunityReward(claimRes.save, solarReq.id);
  assert.equal(dupClaim.ok, false);
  assert.match(dupClaim.reason, /already claimed/i);
});
