import type {
  ChronicleEntry,
  CityBlock,
  CityRegionState,
  CityTier,
  CivicContract,
  CoreMetrics,
  DailyQuotaState,
  FactionId,
  FactionStanding,
  GovernorProfile,
  LivingRealmSave,
  QuarterId,
  RegionId,
  ResistanceKind,
  UpgradeCategory,
} from "../types/city";

export const REALM_SAVE_KEY = "arioron_living_realm_save_v2";
export const MAX_DAILY_AI_QUESTIONS = 3;

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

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

export function createDailyContracts(regionId: RegionId): CivicContract[] {
  return [
    {
      id: `${regionId}_c1`,
      title: "Inspect Central Fountain & Stone Benches",
      quarter: "civic_square",
      description: "Verify masonry and water pressure in the central park square.",
      cashReward: 120,
      reputationReward: 6,
      row: 5,
      col: 5,
      completed: false,
    },
    {
      id: `${regionId}_c2`,
      title: "Audit North-West Shopfront Awnings",
      quarter: "commercial_nw",
      description: "Resolve street-vendor encroachment along the brick market lane.",
      cashReward: 150,
      reputationReward: 8,
      row: 4,
      col: 4,
      completed: false,
    },
    {
      id: `${regionId}_c3`,
      title: "Service South-East Pickup & Bus Depot",
      quarter: "transit_se",
      description: "Clear delivery congestion at the neighborhood workshop corner.",
      cashReward: 140,
      reputationReward: 7,
      row: 7,
      col: 7,
      completed: false,
    },
  ];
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

export function refreshDailyQuota(quota: DailyQuotaState): DailyQuotaState {
  const today = getTodayDateKey();
  if (quota.dateKey === today) return quota;
  return {
    dateKey: today,
    questionsUsed: 0,
    maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS,
  };
}

export function canAskDilemmaToday(save: LivingRealmSave): boolean {
  if (save.judgeDemoMode) return true;
  const fresh = refreshDailyQuota(save.quota);
  return fresh.questionsUsed < fresh.maxQuestionsPerDay;
}

export function evaluateFactionResistance(
  factions: Record<FactionId, FactionStanding>
): Record<FactionId, FactionStanding> {
  const mapResistance = (id: FactionId, loyalty: number): ResistanceKind => {
    if (loyalty >= 30) return "none";
    if (id === "guild") return "construction_strike";
    if (id === "commons") return "plaza_protest";
    return "maintenance_decay";
  };

  return {
    guild: {
      ...factions.guild,
      resistance: mapResistance("guild", factions.guild.loyalty),
    },
    commons: {
      ...factions.commons,
      resistance: mapResistance("commons", factions.commons.loyalty),
    },
    directorate: {
      ...factions.directorate,
      resistance: mapResistance("directorate", factions.directorate.loyalty),
    },
  };
}

export function getUpgradeCost(
  region: CityRegionState,
  category: UpgradeCategory
): number {
  const currentLevel = region.upgrades[category];
  const baseCost = 320 + currentLevel * 280;
  const strikeMultiplier =
    region.factions.guild.resistance === "construction_strike" ? 1.4 : 1.0;
  return Math.round(baseCost * strikeMultiplier);
}

export function computeCityTier(region: CityRegionState): CityTier {
  const totalUpgrades =
    region.upgrades.infrastructure +
    region.upgrades.transit +
    region.upgrades.workers;
  const avgPillar =
    (region.metrics.momentum +
      region.metrics.stability +
      region.metrics.trust) /
    3;

  if (totalUpgrades >= 9 && avgPillar >= 68 && region.metrics.reputation >= 120) {
    return 4;
  }
  if (totalUpgrades >= 6 && avgPillar >= 58 && region.metrics.reputation >= 75) {
    return 3;
  }
  if (totalUpgrades >= 3 && region.metrics.reputation >= 35) {
    return 2;
  }
  return 1;
}

export function applyTierAndUpgradesToGrid(
  region: CityRegionState
): CityBlock[] {
  const tier = computeCityTier(region);
  const hasProtests =
    region.factions.commons.resistance === "plaza_protest";

  return region.grid.map((block) => {
    const ringDist = Math.max(
      Math.abs(block.row - 5.5),
      Math.abs(block.col - 5.5)
    );
    const unlocked =
      tier === 1
        ? ringDist <= 2.5
        : tier === 2
          ? ringDist <= 3.5
          : tier === 3
            ? ringDist <= 4.5
            : true;

    const quarter =
      block.quarter === "outskirts" && unlocked
        ? block.row <= 5 && block.col <= 5
          ? "commercial_nw"
          : block.row <= 5 && block.col >= 6
            ? "residential_ne"
            : block.row >= 6 && block.col <= 5
              ? "waterfront_sw"
              : "transit_se"
        : block.quarter;

    const kind: CityBlock["kind"] =
      quarter === "civic_square"
        ? "plaza"
        : quarter === "commercial_nw"
          ? "commercial"
          : quarter === "residential_ne"
            ? "residential"
            : quarter === "waterfront_sw"
              ? "park"
              : quarter === "transit_se"
                ? "transit"
                : "outskirts";

    return {
      ...block,
      unlocked,
      quarter,
      kind,
      blockTier: unlocked ? tier : 1,
      hasSolarRoof:
        unlocked &&
        region.upgrades.infrastructure >= 2 &&
        (kind === "residential" || kind === "commercial"),
      hasBusLane:
        unlocked &&
        region.upgrades.transit >= 1 &&
        (block.row === 5 || block.col === 6),
      hasTramTrack:
        unlocked &&
        region.upgrades.transit >= 3 &&
        (block.row === 4 || block.row === 7),
      hasProtest:
        hasProtests && quarter === "civic_square" && block.row === 5 && block.col === 6,
    };
  });
}

/** Single derivation point for tier and all grid features driven by progression/upgrades. */
export function deriveRegionProgression(region: CityRegionState): CityRegionState {
  const tier = computeCityTier(region);
  const withTier = { ...region, tier };
  return {
    ...withTier,
    grid: applyTierAndUpgradesToGrid(withTier),
  };
}

export interface DailyBudgetReport {
  taxIncome: number;
  tradeIncome: number;
  operatingCosts: number;
  maintenanceCosts: number;
  netBalance: number;
}

export function calculateDailyBudget(region: CityRegionState): DailyBudgetReport {
  const commercialBlocks = region.grid.filter(
    (block) => block.unlocked && block.quarter === "commercial_nw"
  ).length;
  const residentialBlocks = region.grid.filter(
    (block) => block.unlocked && block.quarter === "residential_ne"
  ).length;
  const taxIncome = 180 + residentialBlocks * 18 + region.upgrades.workers * 40;
  const tradeIncome = commercialBlocks * 35 + region.upgrades.transit * 65;
  const operatingCosts = 140 + region.upgrades.workers * 55 + region.upgrades.transit * 35;
  const maintenanceCosts = 35 + region.upgrades.infrastructure * 45;
  return {
    taxIncome,
    tradeIncome,
    operatingCosts,
    maintenanceCosts,
    netBalance: taxIncome + tradeIncome - operatingCosts - maintenanceCosts,
  };
}

export function advanceCityDay(save: LivingRealmSave): {
  save: LivingRealmSave;
  report: DailyBudgetReport;
} {
  const region = save.regions[save.activeRegionId];
  const report = calculateDailyBudget(region);
  const canCoverCosts = region.metrics.cash + report.netBalance >= 0;
  const nextMetrics: CoreMetrics = {
    ...region.metrics,
    cash: Math.max(0, region.metrics.cash + report.netBalance),
    stability: clamp(region.metrics.stability + (canCoverCosts ? 1 : -2)),
    trust: clamp(region.metrics.trust + (canCoverCosts ? 1 : -2)),
  };
  const updatedRegion: CityRegionState = {
    ...region,
    dayCount: region.dayCount + 1,
    metrics: nextMetrics,
    contracts: createDailyContracts(region.id),
  };
  // Daily economic effects can move the region across a tier threshold.
  const progressedRegion = deriveRegionProgression(updatedRegion);
  return {
    report,
    save: {
      ...save,
      regions: { ...save.regions, [region.id]: progressedRegion },
      lastSavedAt: Date.now(),
    },
  };
}

export function applyChronicleResolution(
  save: LivingRealmSave,
  entry: Omit<ChronicleEntry, "id" | "day" | "timestamp" | "regionId">,
  countTowardDailyQuota = true
): LivingRealmSave {
  const quota = refreshDailyQuota(save.quota);
  const region = save.regions[save.activeRegionId];

  const nextMetrics: CoreMetrics = {
    cash: Math.max(0, region.metrics.cash + (entry.pillarDelta.cash ?? 0)),
    reputation: Math.max(
      0,
      region.metrics.reputation + (entry.pillarDelta.reputation ?? 0)
    ),
    momentum: clamp(region.metrics.momentum + (entry.pillarDelta.momentum ?? 0)),
    stability: clamp(
      region.metrics.stability + (entry.pillarDelta.stability ?? 0)
    ),
    trust: clamp(region.metrics.trust + (entry.pillarDelta.trust ?? 0)),
  };

  // Upgrades provide persistent benefits whenever a council decision is resolved:
  // transit improves commerce, while a trained workforce increases productivity.
  nextMetrics.cash += region.upgrades.transit * 10;
  nextMetrics.momentum = clamp(
    nextMetrics.momentum + region.upgrades.workers
  );

  // Infrastructure investment reduces the cost of maintenance resistance.
  if (region.factions.directorate.resistance === "maintenance_decay") {
    const maintenancePenalty = Math.max(
      0,
      60 - region.upgrades.infrastructure * 10
    );
    nextMetrics.cash = Math.max(0, nextMetrics.cash - maintenancePenalty);
  }

  const rawFactions: Record<FactionId, FactionStanding> = {
    guild: {
      ...region.factions.guild,
      loyalty: clamp(
        region.factions.guild.loyalty + (entry.factionDelta.guild ?? 0)
      ),
    },
    commons: {
      ...region.factions.commons,
      loyalty: clamp(
        region.factions.commons.loyalty + (entry.factionDelta.commons ?? 0)
      ),
    },
    directorate: {
      ...region.factions.directorate,
      loyalty: clamp(
        region.factions.directorate.loyalty + (entry.factionDelta.directorate ?? 0)
      ),
    },
  };

  const evaluatedFactions = evaluateFactionResistance(rawFactions);

  const fullEntry: ChronicleEntry = {
    ...entry,
    id: `chr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
  };

  const updatedRegionDraft: CityRegionState = {
    ...region,
    metrics: nextMetrics,
    factions: evaluatedFactions,
    chronicle: [fullEntry, ...region.chronicle],
  };

  const progressedRegion = deriveRegionProgression(updatedRegionDraft);
  const nextTier = progressedRegion.tier;
  const nextGrid = [...progressedRegion.grid];

  if (fullEntry.erectedMonument) {
    const m = fullEntry.erectedMonument;
    const idx = nextGrid.findIndex((b) => b.row === m.row && b.col === m.col);
    if (idx !== -1) {
      nextGrid[idx] = { ...nextGrid[idx], monumentId: m.id };
    }
  }

  const finalizedRegion: CityRegionState = {
    ...updatedRegionDraft,
    tier: nextTier,
    grid: nextGrid,
  };

  const nextRegions = { ...save.regions, [region.id]: finalizedRegion };
  if (nextTier === 4) {
    const order: RegionId[] = [
      "sunlit_valley",
      "coastal_harbor",
      "alpine_hub",
      "arid_oasis",
    ];
    const currentIdx = order.indexOf(region.id);
    const nextRegionId = order[currentIdx + 1];
    if (nextRegionId && !nextRegions[nextRegionId].unlocked) {
      nextRegions[nextRegionId] = {
        ...nextRegions[nextRegionId],
        unlocked: true,
      };
    }
  }

  return {
    ...save,
    quota: countTowardDailyQuota
      ? { ...quota, questionsUsed: quota.questionsUsed + 1 }
      : quota,
    regions: nextRegions,
    lastSavedAt: Date.now(),
  };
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
    return {
      ...parsed,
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
    const hydrated: LivingRealmSave = {
      ...parsed,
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
