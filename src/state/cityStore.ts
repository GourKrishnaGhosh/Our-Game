import { createDailyContracts, getTodayDateKey, MAX_DAILY_AI_QUESTIONS, refreshDailyQuota } from "../simulation/SimulationRules";
import { createInitialEnvironment } from "../simulation/WorldEnvironment";
export {
  applyChronicleResolution,
  applyTierAndUpgradesToGrid,
  calculateDailyBudget,
  clamp,
  computeCityTier,
  createDailyContracts,
  deriveRegionProgression,
  evaluateFactionResistance,
  getTodayDateKey,
  getUpgradeCost,
  MAX_DAILY_AI_QUESTIONS,
  refreshDailyQuota,
  advanceCityDay,
  type DailyBudgetReport,
} from "../simulation/SimulationRules";

import type {
  CityBlock,
  CityRegionState,
  FactionId,
  FactionStanding,
  GovernorProfile,
  LivingRealmSave,
  QuarterId,
  RegionId,
} from "../types/city";

export const REALM_SAVE_KEY = "arioron_living_realm_save_v2";

function classifyQuarter(row: number, col: number): {
  quarter: QuarterId;
  kind: CityBlock["kind"];
  inStarterCore: boolean;
} {
  const inStarterCore = row >= 3 && row <= 8 && col >= 3 && col <= 8;

  if ((row === 5 || row === 6) && (col === 5 || col === 6)) {
    return { quarter: "civic_square", kind: "plaza", inStarterCore: true };
  }

  if (!inStarterCore) {
    return { quarter: "outskirts", kind: "outskirts", inStarterCore: false };
  }

  if (row <= 5 && col <= 5) {
    return { quarter: "commercial_nw", kind: "commercial", inStarterCore: true };
  }
  if (row <= 5 && col >= 6) {
    return { quarter: "residential_ne", kind: "residential", inStarterCore: true };
  }
  if (row >= 6 && col <= 5) {
    return { quarter: "waterfront_sw", kind: "park", inStarterCore: true };
  }
  return { quarter: "transit_se", kind: "transit", inStarterCore: true };
}

export function generate12x12Grid(): CityBlock[] {
  const blocks: CityBlock[] = [];
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const { quarter, kind, inStarterCore } = classifyQuarter(row, col);
      blocks.push({
        row,
        col,
        quarter,
        unlocked: inStarterCore,
        blockTier: 1,
        kind,
        hasSolarRoof: false,
        hasBusLane: false,
        hasTramTrack: false,
        hasProtest: false,
      });
    }
  }
  return blocks;
}

export function createInitialFactions(regionId: RegionId): Record<FactionId, FactionStanding> {
  const regionalFlavor: Record<
    RegionId,
    { guild: string; commons: string; directorate: string }
  > = {
    sunlit_valley: {
      guild: "Valley Builders Guild",
      commons: "Civic Neighborhood Commons",
      directorate: "Urban Planning Directorate",
    },
    coastal_harbor: {
      guild: "Harbor Trade Syndicate",
      commons: "Dockworkers & Fisher Commons",
      directorate: "Maritime Port Authority",
    },
    alpine_hub: {
      guild: "Alpine Grid Consortium",
      commons: "Highland Residents Union",
      directorate: "Energy & Elevation Board",
    },
    arid_oasis: {
      guild: "Solar & Logistics Guild",
      commons: "Oasis Water Stewards",
      directorate: "Resource Rationing Directorate",
    },
  };

  const names = regionalFlavor[regionId];

  return {
    guild: {
      id: "guild",
      name: names.guild,
      role: "Merchants, Contractors & Builders",
      loyalty: 54,
      resistance: "none",
      grievance: "Watching permit speed and commercial return on capital.",
    },
    commons: {
      id: "commons",
      name: names.commons,
      role: "Workers, Families & Everyday Citizens",
      loyalty: 56,
      resistance: "none",
      grievance: "Expecting fair transit, green parks, and kept promises.",
    },
    directorate: {
      id: "directorate",
      name: names.directorate,
      role: "Regulators, Engineers & Civic Planners",
      loyalty: 55,
      resistance: "none",
      grievance: "Demanding structural stability and long-term maintenance budgets.",
    },
  };
}

function createRegionState(
  id: RegionId,
  name: string,
  subtitle: string,
  unlocked: boolean
): CityRegionState {
  return {
    id,
    name,
    subtitle,
    unlocked,
    tier: 1,
    dayCount: 1,
    metrics: {
      cash: 10000,
      reputation: unlocked ? 15 : 0,
      momentum: 52,
      stability: 58,
      trust: 55,
    },
    factions: createInitialFactions(id),
    upgrades: {
      infrastructure: 0,
      transit: 0,
      workers: 0,
    },
    grid: generate12x12Grid(),
    contracts: createDailyContracts(id),
    chronicle: [],
    environment: createInitialEnvironment(id),
  };
}

export function createDefaultRealmSave(
  governor?: Partial<GovernorProfile>
): LivingRealmSave {
  return {
    version: 2,
    activeRegionId: "sunlit_valley",
    governor: {
      name: governor?.name?.trim() || "Governor",
      title: governor?.title?.trim() || "Steward of the Realm",
      principle: governor?.principle ?? "pragmatic_strategist",
      createdAt: Date.now(),
    },
    quota: {
      dateKey: getTodayDateKey(),
      questionsUsed: 0,
      maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS,
    },
    judgeDemoMode: false,
    regions: {
      sunlit_valley: createRegionState(
        "sunlit_valley",
        "Sunlit Valley",
        "Heartland Starter Town -> Balanced Metropolis",
        true
      ),
      coastal_harbor: createRegionState(
        "coastal_harbor",
        "Coastal Harbor Port",
        "Maritime Trade & Storm-Resilient Docks",
        false
      ),
      alpine_hub: createRegionState(
        "alpine_hub",
        "Highland Alpine Tech Hub",
        "Terraced Innovation & Clean Hydro Grid",
        false
      ),
      arid_oasis: createRegionState(
        "arid_oasis",
        "Arid Oasis Outpost",
        "Solar Engineering & Water Logistics",
        false
      ),
    },
    lastSavedAt: Date.now(),
    testStartingCashApplied: true,
  };
}

export function canAskDilemmaToday(save: LivingRealmSave): boolean {
  if (save.judgeDemoMode) return true;
  const fresh = refreshDailyQuota(save.quota);
  return fresh.questionsUsed < fresh.maxQuestionsPerDay;
}

export function loadRealmSave(): LivingRealmSave {
  try {
    const raw = localStorage.getItem(REALM_SAVE_KEY);
    if (!raw) return createDefaultRealmSave();
    const parsed = JSON.parse(raw) as LivingRealmSave;
    if (parsed?.version !== 2 || !parsed.regions?.sunlit_valley) {
      return createDefaultRealmSave();
    }
    if (!parsed.testStartingCashApplied) {
      const activeRegion = parsed.regions[parsed.activeRegionId];
      const testSave: LivingRealmSave = {
        ...parsed,
        regions: {
          ...parsed.regions,
          sunlit_valley: { ...parsed.regions.sunlit_valley, environment: parsed.regions.sunlit_valley.environment ?? createInitialEnvironment("sunlit_valley") },
          coastal_harbor: { ...parsed.regions.coastal_harbor, environment: parsed.regions.coastal_harbor.environment ?? createInitialEnvironment("coastal_harbor") },
          alpine_hub: { ...parsed.regions.alpine_hub, environment: parsed.regions.alpine_hub.environment ?? createInitialEnvironment("alpine_hub") },
          arid_oasis: { ...parsed.regions.arid_oasis, environment: parsed.regions.arid_oasis.environment ?? createInitialEnvironment("arid_oasis") },
          [parsed.activeRegionId]: {
            ...activeRegion,
            metrics: { ...activeRegion.metrics, cash: 10000 },
          },
        },
        testStartingCashApplied: true,
        quota: refreshDailyQuota(parsed.quota),
        lastSavedAt: Date.now(),
      };
      persistRealmSave(testSave);
      return testSave;
    }
    const regions: Record<RegionId, CityRegionState> = {
      ...parsed.regions,
      sunlit_valley: { ...parsed.regions.sunlit_valley, environment: parsed.regions.sunlit_valley.environment ?? createInitialEnvironment("sunlit_valley") },
      coastal_harbor: { ...parsed.regions.coastal_harbor, environment: parsed.regions.coastal_harbor.environment ?? createInitialEnvironment("coastal_harbor") },
      alpine_hub: { ...parsed.regions.alpine_hub, environment: parsed.regions.alpine_hub.environment ?? createInitialEnvironment("alpine_hub") },
      arid_oasis: { ...parsed.regions.arid_oasis, environment: parsed.regions.arid_oasis.environment ?? createInitialEnvironment("arid_oasis") },
    };
    return {
      ...parsed,
      regions,
      quota: refreshDailyQuota(parsed.quota),
    };
  } catch {
    return createDefaultRealmSave();
  }
}

export function persistRealmSave(save: LivingRealmSave): void {
  try {
    localStorage.setItem(
      REALM_SAVE_KEY,
      JSON.stringify({ ...save, lastSavedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function exportRealmSaveJson(save: LivingRealmSave): string {
  return JSON.stringify(save, null, 2);
}

export function importRealmSaveJson(rawJson: string): LivingRealmSave | null {
  try {
    const parsed = JSON.parse(rawJson) as LivingRealmSave;
    if (parsed?.version !== 2 || !parsed.regions?.sunlit_valley) {
      return null;
    }
    const hydratedRegions: Record<RegionId, CityRegionState> = {
      ...parsed.regions,
      sunlit_valley: { ...parsed.regions.sunlit_valley, environment: parsed.regions.sunlit_valley.environment ?? createInitialEnvironment("sunlit_valley") },
      coastal_harbor: { ...parsed.regions.coastal_harbor, environment: parsed.regions.coastal_harbor.environment ?? createInitialEnvironment("coastal_harbor") },
      alpine_hub: { ...parsed.regions.alpine_hub, environment: parsed.regions.alpine_hub.environment ?? createInitialEnvironment("alpine_hub") },
      arid_oasis: { ...parsed.regions.arid_oasis, environment: parsed.regions.arid_oasis.environment ?? createInitialEnvironment("arid_oasis") },
    };
    const hydrated: LivingRealmSave = {
      ...parsed,
      regions: hydratedRegions,
      quota: refreshDailyQuota(parsed.quota),
      lastSavedAt: Date.now(),
      testStartingCashApplied: true,
    };
    persistRealmSave(hydrated);
    return hydrated;
  } catch {
    return null;
  }
}
