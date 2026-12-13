import type { CityBlock, CityEnvironment, CityRegionState, CityTier, RegionId } from "../types/city";\nimport { normalizeEnvironment } from "../simulation/WorldEnvironment";

/**
 * Presentation-only projection of authoritative simulation state.
 * The renderer consumes this view model instead of making gameplay decisions.
 */
export interface WorldProjection {
  regionId: RegionId;
  tier: CityTier;
  infrastructureLevel: number;
  transitLevel: number;
  workersLevel: number;\n  environment: CityEnvironment;
  blocks: Array<Pick<CityBlock, "row" | "col" | "unlocked" | "quarter" | "hasSolarRoof" | "hasBusLane" | "hasTramTrack" | "hasProtest" | "monumentId">>;
}

function clampUpgradeLevel(value: number): number {
  return Math.max(0, Math.min(4, Number.isFinite(value) ? Math.floor(value) : 0));
}

export function projectRegionToWorld(region: CityRegionState): WorldProjection {
  return {
    regionId: region.id,
    tier: region.tier,
    infrastructureLevel: clampUpgradeLevel(region.upgrades.infrastructure),
    transitLevel: clampUpgradeLevel(region.upgrades.transit),
    workersLevel: clampUpgradeLevel(region.upgrades.workers),\n    environment: normalizeEnvironment(region.environment),
    blocks: region.grid.map((block) => ({
      row: block.row,
      col: block.col,
      unlocked: block.unlocked,
      quarter: block.quarter,
      hasSolarRoof: block.hasSolarRoof,
      hasBusLane: block.hasBusLane,
      hasTramTrack: block.hasTramTrack,
      hasProtest: block.hasProtest,
      monumentId: block.monumentId,
    })),
  };
}
