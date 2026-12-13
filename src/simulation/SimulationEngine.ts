import type { ChronicleEntry, CityRegionState, LivingRealmSave, RegionId, UpgradeCategory } from "../types/city";
import {
  advanceCityDay,
  applyChronicleResolution,
  applyTierAndUpgradesToGrid,
  calculateDailyBudget,
  computeCityTier,
  getUpgradeCost,
  refreshDailyQuota,
} from "../state/cityStore";
import type { DailyBudgetReport } from "../state/cityStore";

export type SimulationResult =
  | { ok: true; save: LivingRealmSave; message: string; report?: DailyBudgetReport }
  | { ok: false; save: LivingRealmSave; message: string };

function replaceActiveRegion(save: LivingRealmSave, region: CityRegionState): LivingRealmSave {
  return {
    ...save,
    regions: { ...save.regions, [region.id]: region },
    lastSavedAt: Date.now(),
  };
}

/** The domain command for purchasing an upgrade. UI components must not mutate economy state directly. */
export function purchaseUpgrade(save: LivingRealmSave, category: UpgradeCategory): SimulationResult {
  const region = save.regions[save.activeRegionId];
  const level = region.upgrades[category];
  if (level >= 4) return { ok: false, save, message: "This upgrade is already at maximum level." };
  const cost = getUpgradeCost(region, category);
  if (region.metrics.cash < cost) return { ok: false, save, message: "Not enough cash for this upgrade." };

  const upgrades = { ...region.upgrades, [category]: level + 1 };
  const metrics = {
    ...region.metrics,
    cash: region.metrics.cash - cost,
    momentum: Math.min(100, region.metrics.momentum + (category === "workers" ? 6 : 2)),
    stability: Math.min(100, region.metrics.stability + (category === "infrastructure" ? 6 : 2)),
    trust: Math.min(100, region.metrics.trust + (category === "transit" ? 6 : 2)),
    reputation: region.metrics.reputation + (category === "workers" ? 2 : category === "transit" ? 1 : 0),
  };
  const draft = { ...region, upgrades, metrics };
  const tier = computeCityTier(draft);
  const nextRegion = { ...draft, tier, grid: applyTierAndUpgradesToGrid({ ...draft, tier }) };
  return { ok: true, save: replaceActiveRegion(save, nextRegion), message: `${category} upgraded to level ${level + 1}.` };
}

/** A contract is claimable only after the player selects its actual target block. */
export function claimContract(
  save: LivingRealmSave,
  contractId: string,
  selected: { row: number; col: number } | null
): SimulationResult {
  const region = save.regions[save.activeRegionId];
  const contract = region.contracts.find((item) => item.id === contractId);
  if (!contract || contract.completed) return { ok: false, save, message: "Contract is unavailable or already completed." };
  if (!selected || contract.row !== selected.row || contract.col !== selected.col) {
    return { ok: false, save, message: `Inspect the contract site at block ${contract.row + 1}, ${contract.col + 1} before claiming this contract.` };
  }
  const block = region.grid.find((item) => item.row === contract.row && item.col === contract.col);
  if (!block?.unlocked) return { ok: false, save, message: "The contract site is not unlocked yet." };

  const updatedRegion: CityRegionState = {
    ...region,
    contracts: region.contracts.map((item) => item.id === contractId ? { ...item, completed: true } : item),
    metrics: {
      ...region.metrics,
      cash: region.metrics.cash + contract.cashReward,
      reputation: region.metrics.reputation + contract.reputationReward,
      trust: Math.min(100, region.metrics.trust + 3),
    },
  };
  // Contract rewards can unlock a new tier; keep the tier and grid projection atomic.
  const nextTier = computeCityTier(updatedRegion);
  const nextRegion: CityRegionState = {
    ...updatedRegion,
    tier: nextTier,
    grid: applyTierAndUpgradesToGrid({ ...updatedRegion, tier: nextTier }),
  };
  return { ok: true, save: replaceActiveRegion(save, nextRegion), message: `Contract completed: +${contract.cashReward} and +${contract.reputationReward} reputation.` };
}

/** Council options are proposals; only this command applies their deltas to authoritative state. */
export function resolveCouncilDecision(
  save: LivingRealmSave,
  entry: Omit<ChronicleEntry, "id" | "day" | "timestamp" | "regionId">
): LivingRealmSave {
  return applyChronicleResolution(save, entry, false);
}

/** Resolve the daily economy exactly once and return the report from the same state transition. */
export function advanceSimulationDay(save: LivingRealmSave): { save: LivingRealmSave; report: DailyBudgetReport } {
  return advanceCityDay(save);
}

export function previewDailyBudget(save: LivingRealmSave): DailyBudgetReport {
  return calculateDailyBudget(save.regions[save.activeRegionId]);
}

/** Record a generated Council prompt once, at generation time, not when resolved. */
export function recordCouncilQuestion(save: LivingRealmSave): LivingRealmSave {
  if (save.judgeDemoMode) return save;
  const quota = refreshDailyQuota(save.quota);
  if (quota.questionsUsed >= quota.maxQuestionsPerDay) return { ...save, quota };
  return {
    ...save,
    quota: { ...quota, questionsUsed: quota.questionsUsed + 1 },
    lastSavedAt: Date.now(),
  };
}

/** Switches the active region only when it is unlocked or demo access is enabled. */
export function switchActiveRegion(save: LivingRealmSave, regionId: RegionId): SimulationResult {
  const target = save.regions[regionId];
  if (!target || (!target.unlocked && !save.judgeDemoMode)) {
    return { ok: false, save, message: "That region is still locked." };
  }
  return {
    ok: true,
    save: { ...save, activeRegionId: regionId, lastSavedAt: Date.now() },
    message: `Now governing ${target.name}.`,
  };
}

/** Demo access is an explicit save-state transition, never a UI-only bypass. */
export function setDemoMode(save: LivingRealmSave, enabled: boolean): LivingRealmSave {
  const activeRegion = save.regions[save.activeRegionId];
  const activeRegionId = !enabled && !activeRegion.unlocked
    ? "sunlit_valley"
    : save.activeRegionId;
  return {
    ...save,
    activeRegionId,
    judgeDemoMode: enabled,
    lastSavedAt: Date.now(),
  };
}
