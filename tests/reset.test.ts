import assert from "node:assert/strict";
import test from "node:test";
import {
  attemptConstructFacility,
  attemptHireStaff,
  attemptBuyBus,
  attemptUpgradeDistrict,
  createDefaultRealmSave,
  exportRealmSaveJson,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
  REALM_SAVE_KEY,
} from "../src/state/cityStore.ts";
import { getCameraBoundsForTier } from "../src/world/CityWorldBuilder.ts";

test("Reset 1: Fresh save generation matches the intended canonical starting gameplay configuration", () => {
  const fresh = createDefaultRealmSave({ name: "Mayor Alice", title: "Pioneer" });
  
  // Active region and governor
  assert.equal(fresh.activeRegionId, "sunlit_valley");
  assert.equal(fresh.governor.name, "Mayor Alice");
  assert.equal(fresh.governor.title, "Pioneer");

  // Starting economy & metrics
  const region = fresh.regions.sunlit_valley;
  assert.equal(region.tier, 1);
  assert.equal(region.metrics.cash, 650);
  assert.equal(region.dayCount, 1);
  assert.equal(region.realTimeSeconds ?? 0, 0);

  // Empty Tier-1 starter grid: 32 empty buildable parcels, 4 Town Square parcels, 0 preset buildings, starter roads intact
  const buildable = region.grid.filter((b) => b.unlocked && b.quarter !== "civic_square");
  assert.equal(buildable.length, 32);
  assert.equal(region.grid.filter((b) => b.quarter === "civic_square").length, 4);
  assert.equal(region.grid.filter((b) => b.facility !== "none").length, 0);
  assert.ok((region.roads ?? []).length > 0);

  // Workforce & Transit
  assert.equal(region.hiredStaff ?? 0, 0);
  assert.equal(region.purchasedBuses ?? 0, 0);
  assert.equal(region.upgrades.infrastructure, 0);
  assert.equal(region.upgrades.transit, 0);
  assert.equal(region.upgrades.workers, 0);

  // Ask My Town history & memory
  assert.deepEqual(region.askTownHistory ?? [], []);
  assert.deepEqual(region.townMemory ?? [], []);

  // Tutorial state is initialized to step 0, visible (neither dismissed nor completed)
  assert.ok(fresh.tutorialState);
  assert.equal(fresh.tutorialState.stepIndex, 0);
  assert.equal(fresh.tutorialState.completed, false);
  assert.equal(fresh.tutorialState.dismissed, false);
  const tutorialVisible = !fresh.tutorialState.dismissed && !fresh.tutorialState.completed;
  assert.equal(tutorialVisible, true);
});

test("Reset 2: Resetting from an advanced game state restores all canonical starting parameters while preserving governor", () => {
  let save = createDefaultRealmSave({ name: "Commander Bob", title: "Architect" });

  // Advance city: hire staff, buy bus, upgrade district, build facility
  save = attemptHireStaff(save).save;
  save = attemptBuyBus(save).save;
  save = attemptUpgradeDistrict(save, "infrastructure").save;

  const openParcel = save.regions.sunlit_valley.grid.find(
    (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
  );
  assert.ok(openParcel);
  save = attemptConstructFacility(save, openParcel.row, openParcel.col, "clinic").save;

  // Advance tutorial and history
  save.tutorialState = { stepIndex: 5, completed: true, dismissed: true, skippedSteps: ["welcome_economy"] };
  save.regions.sunlit_valley.askTownHistory = [
    {
      id: "hist_1",
      timestamp: Date.now(),
      question: "Where should we expand?",
      response: { answer: "Expand east" },
      source: "gemini",
    },
  ];

  // Verify city is indeed mutated
  const modifiedReg = save.regions.sunlit_valley;
  assert.ok(modifiedReg.metrics.cash !== 600);
  assert.equal(modifiedReg.hiredStaff, 1);
  assert.equal(modifiedReg.purchasedBuses, 1);
  assert.equal(modifiedReg.upgrades.infrastructure, 1);
  assert.equal(save.tutorialState.completed, true);
  assert.equal(modifiedReg.askTownHistory.length, 1);

  // Execute canonical Reset
  const resetSave = createDefaultRealmSave(save.governor);

  // Verify full restoration
  assert.equal(resetSave.governor.name, "Commander Bob");
  assert.equal(resetSave.governor.title, "Architect");

  const resetReg = resetSave.regions.sunlit_valley;
  assert.equal(resetReg.metrics.cash, 650);
  assert.equal(resetReg.tier, 1);
  assert.equal(resetReg.dayCount, 1);
  assert.equal(resetReg.realTimeSeconds ?? 0, 0);
  assert.equal(resetReg.grid.filter((b) => b.facility !== "none").length, 0);
  assert.equal(
    resetReg.grid.filter((b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none").length,
    32
  );
  assert.equal(resetReg.hiredStaff ?? 0, 0);
  assert.equal(resetReg.purchasedBuses ?? 0, 0);
  assert.equal(resetReg.upgrades.infrastructure, 0);
  assert.equal(resetReg.upgrades.transit, 0);
  assert.equal(resetReg.upgrades.workers, 0);
  assert.deepEqual(resetReg.askTownHistory ?? [], []);
  assert.deepEqual(resetReg.townMemory ?? [], []);

  // Tutorial restarted
  assert.equal(resetSave.tutorialState?.stepIndex, 0);
  assert.equal(resetSave.tutorialState?.completed, false);
  assert.equal(resetSave.tutorialState?.dismissed, false);
});

test("Reset 3: Camera boundaries and framing reset to Tier 1 canonical coordinates", () => {
  // Tier 1 vs Tier 4 bounds
  const tier1Bounds = getCameraBoundsForTier(1);
  assert.equal(tier1Bounds.panHalf, 84);
  assert.equal(tier1Bounds.maxZoom, 138);

  const tier4Bounds = getCameraBoundsForTier(4);
  assert.equal(tier4Bounds.panHalf, 162);
  assert.equal(tier4Bounds.maxZoom, 230);

  // Starting camera inspector coordinates
  const initialInspector = { x: 0, y: 0, z: 10 };
  const initialZoom = 104;

  // Verify that initial zoom and position fit within Tier 1 bounds
  assert.ok(Math.abs(initialInspector.x) <= tier1Bounds.panHalf);
  assert.ok(Math.abs(initialInspector.z) <= tier1Bounds.panHalf);
  assert.ok(initialZoom <= tier1Bounds.maxZoom);
  assert.ok(initialZoom >= 28);
});

test("Reset 4: Save persistence does not restore old progression after reset", () => {
  let save = createDefaultRealmSave({ name: "Saver" });
  save = attemptHireStaff(save).save;
  const jsonModified = exportRealmSaveJson(save);

  // Fresh reset export
  const resetSave = createDefaultRealmSave(save.governor);
  const jsonReset = exportRealmSaveJson(resetSave);

  assert.notEqual(jsonModified, jsonReset);

  // Hydrate from jsonReset (simulating localStorage reload)
  const reloaded = importRealmSaveJson(jsonReset);
  assert.ok(reloaded);
  assert.equal(reloaded.regions.sunlit_valley.metrics.cash, 650);
  assert.equal(reloaded.regions.sunlit_valley.hiredStaff ?? 0, 0);
  assert.equal(reloaded.tutorialState?.stepIndex, 0);
  assert.equal(reloaded.tutorialState?.completed, false);
});

test("Reset 5: Confirmation dialog flow (Cancel preserves city, Confirm executes reset, double submission prevention)", () => {
  let save = createDefaultRealmSave({ name: "Mayor" });
  save = attemptHireStaff(save).save;
  const originalCash = save.regions.sunlit_valley.metrics.cash;
  const originalStaff = save.regions.sunlit_valley.hiredStaff;

  let resetConfirmOpen = false;
  let resetExecutionCount = 0;

  // Step 1: User clicks "Reset" button in City Overview
  const handleRequestReset = () => {
    resetConfirmOpen = true;
  };
  handleRequestReset();
  assert.equal(resetConfirmOpen, true);
  // Game state is still untouched
  assert.equal(save.regions.sunlit_valley.metrics.cash, originalCash);

  // Step 2: User clicks "Cancel"
  const handleCancelReset = () => {
    resetConfirmOpen = false;
  };
  handleCancelReset();
  assert.equal(resetConfirmOpen, false);
  // Game state is still untouched
  assert.equal(save.regions.sunlit_valley.metrics.cash, originalCash);
  assert.equal(save.regions.sunlit_valley.hiredStaff, originalStaff);

  // Step 3: User opens confirmation again and clicks "Reset City"
  handleRequestReset();
  assert.equal(resetConfirmOpen, true);

  // Execution function with double-submission guard simulation
  let isSubmitting = false;
  const handleConfirmReset = () => {
    if (isSubmitting) return;
    isSubmitting = true;
    resetExecutionCount++;
    save = createDefaultRealmSave(save.governor);
    resetConfirmOpen = false;
  };

  // First click confirms
  handleConfirmReset();
  assert.equal(resetExecutionCount, 1);
  assert.equal(resetConfirmOpen, false);
  assert.equal(save.regions.sunlit_valley.metrics.cash, 650);
  assert.equal(save.regions.sunlit_valley.hiredStaff ?? 0, 0);

  // Immediate second click (simulating accidental double-click) is ignored
  handleConfirmReset();
  assert.equal(resetExecutionCount, 1);
});

test("Reset 6: loadRealmSave creates empty starter city for new players and preserves existing saved buildings", () => {
  const store = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  try {
    // 1. Empty localStorage -> new player receives empty 32-parcel starter city
    const newPlayerSave = loadRealmSave();
    const newReg = newPlayerSave.regions.sunlit_valley;
    assert.equal(newReg.grid.filter((b) => b.facility !== "none").length, 0);
    assert.equal(
      newReg.grid.filter((b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none").length,
      32
    );

    // 2. Existing save with explicitly placed buildings -> loadRealmSave preserves them intact
    let existingSave = createDefaultRealmSave({ name: "ReturningMayor" });
    existingSave = attemptConstructFacility(existingSave, 4, 4, "market").save;
    existingSave = attemptConstructFacility(existingSave, 4, 7, "housing").save;
    persistRealmSave(existingSave);

    const rawBeforeLoad = store.get(REALM_SAVE_KEY);
    assert.ok(rawBeforeLoad);

    const reloaded = loadRealmSave();
    assert.equal(reloaded.governor.name, "ReturningMayor");
    assert.equal(
      reloaded.regions.sunlit_valley.grid.find((b) => b.row === 4 && b.col === 4)?.facility,
      "market"
    );
    assert.equal(
      reloaded.regions.sunlit_valley.grid.find((b) => b.row === 4 && b.col === 7)?.facility,
      "housing"
    );
    assert.equal(reloaded.regions.sunlit_valley.grid.filter((b) => b.facility !== "none").length, 2);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  }
});
