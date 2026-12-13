import { advanceEnvironmentDay, applyWorldEffects, normalizeEnvironment } from "./WorldEnvironment";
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
  LivingRealmSave,
  RegionId,
  ResistanceKind,
  UpgradeCategory,
} from "../types/city";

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

export function refreshDailyQuota(quota: DailyQuotaState): DailyQuotaState {
  const today = getTodayDateKey();
  if (quota.dateKey === today) return quota;
  return {
    dateKey: today,
    questionsUsed: 0,
    maxQuestionsPerDay: MAX_DAILY_AI_QUESTIONS,
  };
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
  // Upgrade levels now have distinct recurring economic roles:
  // infrastructure raises assessed value but requires maintenance;
  // transit expands trade throughput; workers increase tax output efficiently.
  const environment = normalizeEnvironment(region.environment, region.id);
  const tradeDisruption =
    Math.floor(environment.floodRisk / 10) * 8 +
    Math.floor(Math.max(0, environment.pollution - 40) / 10) * 5;
  const healthDividend = Math.floor(environment.publicHealth / 20) * 8;
  const taxIncome =
    180 +
    residentialBlocks * 18 +
    region.upgrades.workers * 55 +
    region.upgrades.infrastructure * 20 +
    healthDividend;
  const tradeIncome = Math.max(
    0,
    commercialBlocks * 35 + region.upgrades.transit * 90 - tradeDisruption
  );
  const operatingCosts =
    140 +
    region.upgrades.workers * 45 +
    region.upgrades.transit * 55 +
    Math.floor(environment.pollution / 20) * 12 +
    Math.floor(environment.floodRisk / 25) * 10;
  const maintenanceCosts =
    35 + region.upgrades.infrastructure * 35 +
    Math.floor(environment.floodRisk / 15) * 12;
  return {
    taxIncome,
    tradeIncome,
    operatingCosts,
    maintenanceCosts,
    netBalance: taxIncome + tradeIncome - operatingCosts - maintenanceCosts,
  };
}

/**
 * Daily faction sentiment is deliberately gradual: healthy city conditions can
 * earn at most one loyalty point per day, while sustained strain can remove one.
 * Resistance is recalculated after these changes so existing consequences remain authoritative.
 */
export function calculateDailyFactionChanges(
  region: CityRegionState,
  report: DailyBudgetReport,
  metrics: CoreMetrics,
  environment: ReturnType<typeof normalizeEnvironment>
): Record<FactionId, number> {
  const guildChange =
    report.netBalance < -100 || report.tradeIncome < report.operatingCosts
      ? -1
      : report.netBalance > 0 && report.tradeIncome >= report.operatingCosts + 150
        ? 1
        : 0;

  const commonsUnderPressure =
    environment.publicHealth < 45 ||
    environment.waterSecurity < 25 ||
    environment.pollution >= 80 ||
    metrics.trust < 35;
  const commonsDoingWell =
    environment.publicHealth >= 75 &&
    environment.waterSecurity >= 60 &&
    environment.pollution <= 30 &&
    metrics.trust >= 65;

  const directorateUnderPressure =
    metrics.stability < 40 || report.netBalance < -100;
  const directorateDoingWell =
    metrics.stability >= 70 &&
    region.upgrades.infrastructure >= 2 &&
    report.netBalance >= 0;

  return {
    guild: guildChange,
    commons: commonsUnderPressure ? -1 : commonsDoingWell ? 1 : 0,
    directorate: directorateUnderPressure ? -1 : directorateDoingWell ? 1 : 0,
  };
}

export function advanceCityDay(save: LivingRealmSave): {
  save: LivingRealmSave;
  report: DailyBudgetReport;
} {
  const region = save.regions[save.activeRegionId];
  const report = calculateDailyBudget(region);
  const canCoverCosts = region.metrics.cash + report.netBalance >= 0;
  const environment = normalizeEnvironment(region.environment);
  const infrastructureDividend = Math.floor(region.upgrades.infrastructure / 2);
  const workforceMomentum = Math.floor(region.upgrades.workers / 2);
  const environmentalPressure =
    Math.floor(environment.pollution / 30) +
    Math.floor(environment.floodRisk / 35) +
    (environment.publicHealth < 40 ? 2 : 0) -
    Math.floor(environment.greenery / 40);
  const nextMetrics: CoreMetrics = {
    ...region.metrics,
    cash: Math.max(0, region.metrics.cash + report.netBalance),
    stability: clamp(
      region.metrics.stability + (canCoverCosts ? 1 : -2) +
      infrastructureDividend - environmentalPressure
    ),
    trust: clamp(
      region.metrics.trust + (canCoverCosts ? 1 : -2) +
      infrastructureDividend - environmentalPressure +
      (environment.publicHealth >= 70 ? 1 : 0)
    ),
    momentum: clamp(
      region.metrics.momentum + workforceMomentum -
      (environment.publicHealth < 40 ? 2 : 0) -
      (environment.waterSecurity < 30 ? 2 : 0)
    ),
    reputation: region.metrics.reputation +
      (region.upgrades.transit >= 4 ? 1 : 0) +
      (environment.greenery >= 70 && environment.pollution <= 30 ? 1 : 0),
  };
  const nextEnvironment = advanceEnvironmentDay(
    region.environment,
    region.upgrades,
    region.id
  );
  const factionChanges = calculateDailyFactionChanges(
    region,
    report,
    nextMetrics,
    nextEnvironment
  );
  const nextFactions = evaluateFactionResistance({
    guild: {
      ...region.factions.guild,
      loyalty: clamp(region.factions.guild.loyalty + factionChanges.guild),
    },
    commons: {
      ...region.factions.commons,
      loyalty: clamp(region.factions.commons.loyalty + factionChanges.commons),
    },
    directorate: {
      ...region.factions.directorate,
      loyalty: clamp(region.factions.directorate.loyalty + factionChanges.directorate),
    },
  });
  const updatedRegion: CityRegionState = {
    ...region,
    dayCount: region.dayCount + 1,
    metrics: nextMetrics,
    factions: nextFactions,
    contracts: createDailyContracts(region.id),
    environment: nextEnvironment,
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
    environment: applyWorldEffects(region.environment, entry.worldEffects, region.id),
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
