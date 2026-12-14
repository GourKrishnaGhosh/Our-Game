import type { CouncilOption, PlayerRewardBreakdown } from "../types/city.ts";

export const BASE_REWARD = 60;
export const MIN_PAYOUT = 40;
export const MAX_PAYOUT = 180;

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return unsigned === 0 ? 1 : unsigned;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deriveDeterministicSeed(
  simSeed: number,
  dayCount: number,
  deliberationId: string,
  salt: string
): number {
  return fnv1a32(`${simSeed >>> 0}:${dayCount}:${deliberationId}:${salt}`);
}

function clampBoundedInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export interface CalculatePlayerRewardInput {
  selectedOptions: readonly [CouncilOption, CouncilOption, CouncilOption];
  prosperityAfterDisasters: number;
  validatedProjectCost: number;
  synergyEligible: boolean;
  compoundCollapseTriggered: boolean;
}

export function calculatePlayerReward(
  input: CalculatePlayerRewardInput
): PlayerRewardBreakdown {
  const {
    selectedOptions,
    prosperityAfterDisasters,
    validatedProjectCost,
    synergyEligible,
    compoundCollapseTriggered,
  } = input;

  const difficulties = selectedOptions.map((opt) =>
    clampBoundedInt(opt.rewardInput?.difficulty ?? 1, 1, 3)
  );
  const avgDifficulty =
    (difficulties[0] + difficulties[1] + difficulties[2]) / 3;
  const difficultyMultiplier = 0.85 + 0.2 * (avgDifficulty - 1);

  const boundedProsperity = clampBoundedInt(prosperityAfterDisasters, 0, 100);
  const economicMultiplier = 0.8 + 0.4 * (boundedProsperity / 100);

  const boundedCost = Math.max(0, Math.min(3000, Math.round(validatedProjectCost)));
  const netUpkeepImpact = selectedOptions.reduce(
    (sum, opt) =>
      sum + clampBoundedInt(opt.rewardInput?.recurringUpkeepImpact ?? 0, -50, 100),
    0
  );
  const effortCostComponent = Math.min(
    60,
    Math.round(0.15 * boundedCost + 0.5 * Math.max(0, netUpkeepImpact))
  );

  const synergyBonus = synergyEligible ? 15 : 0;
  const collapsePenaltyMultiplier = compoundCollapseTriggered ? 0.5 : 1.0;

  const baseScaled = Math.round(
    BASE_REWARD * difficultyMultiplier * economicMultiplier
  );
  const rawPayout = Math.round(
    (baseScaled + effortCostComponent + synergyBonus) * collapsePenaltyMultiplier
  );
  const finalReward = Math.max(MIN_PAYOUT, Math.min(MAX_PAYOUT, rawPayout));

  let reasonCode: PlayerRewardBreakdown["reasonCode"] = "STANDARD_PAYOUT";
  if (compoundCollapseTriggered) {
    reasonCode = "COLLAPSE_REDUCED";
  } else if (rawPayout < MIN_PAYOUT) {
    reasonCode = "FLOOR_APPLIED";
  } else if (rawPayout > MAX_PAYOUT) {
    reasonCode = "CAP_APPLIED";
  }

  return {
    baseReward: BASE_REWARD,
    difficultyMultiplier: Number(difficultyMultiplier.toFixed(6)),
    economicMultiplier: Number(economicMultiplier.toFixed(6)),
    effortCostComponent,
    synergyBonus,
    collapsePenaltyMultiplier,
    finalReward,
    reasonCode,
  };
}
