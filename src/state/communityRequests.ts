import { z } from "zod";
import type {
  BoundedTownSnapshot,
  ChronicleEntry,
  CityRegionState,
  CommunityRequest,
  CommunityRequestObjectiveType,
  CommunityRequestSource,
  CommunityRequestState,
  FacilityType,
  LivingRealmSave,
} from "../types/city.ts";

export const MAX_ACTIVE_REQUESTS = 3;
export const REQUEST_COOLDOWN_MS = 10_000;

export const ALLOWED_FACILITIES = [
  "housing",
  "market",
  "clinic",
  "school",
  "water_plant",
  "solar_array",
  "park",
  "recycling",
  "workshop",
  "transit_hub",
  "road",
] as const satisfies readonly Exclude<FacilityType, "none">[];

export const ALLOWED_OBJECTIVE_TYPES = [
  "build_facility",
  "upgrade_facility",
  "reach_residents",
  "reach_daily_income",
  "reach_homes_available",
  "upgrade_infrastructure",
  "upgrade_schools",
  "reach_greenery",
  "resolve_utility_shortage",
] as const satisfies readonly CommunityRequestObjectiveType[];

export const BoundedTownSnapshotSchema = z.object({
  regionId: z.enum(["sunlit_valley", "coastal_harbor", "alpine_hub", "arid_oasis"]),
  regionName: z.string().min(1).max(60),
  townLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  dayCount: z.number().int().min(1).max(10000),
  money: z.number().min(-2000).max(10_000_000),
  dailyIncome: z.number().min(-5000).max(500_000),
  residents: z.number().int().min(0).max(100_000),
  housingCapacity: z.number().int().min(0).max(100_000),
  homesAvailable: z.number().int().min(0).max(100_000),
  waterSurplus: z.number().int().min(-5000).max(5000),
  powerSurplus: z.number().int().min(-5000).max(5000),
  greenery: z.number().min(0).max(100),
  pollution: z.number().min(0).max(100),
  publicHealth: z.number().min(0).max(100),
  educationCoverage: z.number().min(0).max(100),
  workerEfficiency: z.number().min(0).max(100),
  infrastructureLevel: z.number().int().min(0).max(4),
  schoolsLevel: z.number().int().min(0).max(4),
  facilityCounts: z.record(z.string(), z.number().int().min(0).max(144)).default({}),
  upgradedBuildingsCount: z.number().int().min(0).max(144),
  activeRequestTitles: z.array(z.string().max(120)).max(6).default([]),
  completedRequestIds: z.array(z.string().max(120)).max(200).default([]),
});

export const GeminiRequestItemSchema = z.object({
  id: z.string().min(3).max(64),
  residentName: z.string().min(2).max(40),
  residentRole: z.string().min(2).max(48),
  title: z.string().min(4).max(72),
  story: z.string().min(10).max(200),
  reason: z.string().min(8).max(160),
  objectiveType: z.enum(ALLOWED_OBJECTIVE_TYPES),
  facility: z.enum(ALLOWED_FACILITIES).optional(),
  targetValue: z.number().int().min(1).max(2000),
  rewardCash: z.number().int().min(80).max(650),
});

export const GeminiRequestsPayloadSchema = z.object({
  requests: z.array(GeminiRequestItemSchema).min(1).max(3),
});

export function createEmptyRequestState(): CommunityRequestState {
  return {
    active: [],
    completed: [],
    completedIds: [],
    lastGeneratedAt: 0,
    lastSource: "built_in",
    aiConfigured: false,
  };
}

export function getHomesAvailable(region: CityRegionState): number {
  return Math.max(0, region.population.housingCapacity - region.population.total);
}

export function getFacilityCounts(
  region: CityRegionState
): Partial<Record<Exclude<FacilityType, "none">, number>> {
  const counts: Partial<Record<Exclude<FacilityType, "none">, number>> = {};
  for (const b of region.grid) {
    if (!b.unlocked || b.quarter === "civic_square" || b.facility === "none") continue;
    counts[b.facility] = (counts[b.facility] ?? 0) + 1;
  }
  return counts;
}

export function getUpgradedBuildingCount(region: CityRegionState): number {
  let count = 0;
  for (const b of region.grid) {
    if (b.unlocked && b.facility !== "none" && (b.facilityLevel ?? 1) >= 2) {
      count++;
    }
  }
  return count;
}

export interface RequestProgressEvaluation {
  current: number;
  target: number;
  met: boolean;
  satisfied: boolean;
  progressRatio: number;
  progressText: string;
}

function makeProgress(
  current: number,
  target: number,
  met: boolean,
  progressText: string
): RequestProgressEvaluation {
  const safeTarget = Math.max(1, target);
  const progressRatio = met
    ? 1
    : Math.max(0, Math.min(1, current / safeTarget));
  return {
    current,
    target: safeTarget,
    met,
    satisfied: met,
    progressRatio,
    progressText,
  };
}

export function evaluateCommunityRequestProgress(
  region: CityRegionState,
  req: CommunityRequest
): RequestProgressEvaluation {
  const target = Math.max(1, Math.round(req.targetValue));
  const counts = getFacilityCounts(region);
  const waterSurplus = region.services.waterSupply - region.services.waterDemand;
  const powerSurplus = region.services.powerSupply - region.services.powerDemand;

  switch (req.objectiveType) {
    case "build_facility": {
      const fac = req.facility ?? "housing";
      const current = counts[fac] ?? 0;
      return makeProgress(
        current,
        target,
        current >= target,
        `${Math.min(current, target)} / ${target} built`
      );
    }
    case "upgrade_facility": {
      const current = getUpgradedBuildingCount(region);
      return makeProgress(
        current,
        target,
        current >= target,
        `${Math.min(current, target)} / ${target} upgraded`
      );
    }
    case "reach_residents": {
      const current = region.population.total;
      return makeProgress(
        current,
        target,
        current >= target,
        `${current} / ${target} residents`
      );
    }
    case "reach_daily_income": {
      const approxNet = computeSimpleNetIncome(region);
      return makeProgress(
        approxNet,
        target,
        approxNet >= target,
        `${approxNet >= 0 ? `+$${approxNet}` : `-$${Math.abs(approxNet)}`}/day (goal +$${target})`
      );
    }
    case "reach_homes_available": {
      const current = getHomesAvailable(region);
      return makeProgress(
        current,
        target,
        current >= target,
        `${current} / ${target} open homes`
      );
    }
    case "upgrade_infrastructure": {
      const current = region.upgrades.infrastructure;
      return makeProgress(
        current,
        target,
        current >= target,
        `Level ${current} / ${target}`
      );
    }
    case "upgrade_schools": {
      const current = region.upgrades.schools ?? 0;
      return makeProgress(
        current,
        target,
        current >= target,
        `Level ${current} / ${target}`
      );
    }
    case "reach_greenery": {
      const current = Math.round(region.environment.greenery);
      return makeProgress(
        current,
        target,
        current >= target,
        `${current}% / ${target}% greenery`
      );
    }
    case "resolve_utility_shortage": {
      const balanced = waterSurplus >= 0 && powerSurplus >= 0;
      return makeProgress(
        balanced ? 1 : 0,
        1,
        balanced,
        balanced
          ? "Water & power balanced"
          : `Short ${waterSurplus < 0 ? `${Math.abs(waterSurplus)} water` : ""}${waterSurplus < 0 && powerSurplus < 0 ? " & " : ""}${powerSurplus < 0 ? `${Math.abs(powerSurplus)} power` : ""}`
      );
    }
    default: {
      const _exhaustive: never = req.objectiveType;
      return makeProgress(0, target, false, `Progress (${String(_exhaustive)})`);
    }
  }
}

function computeSimpleNetIncome(region: CityRegionState): number {
  const services = region.services;
  const wf = region.workforce;
  const powerDeficit = services.powerSupply < services.powerDemand;
  const eduProductivityMult =
    services.educationCoverage >= 75 ? 1.15 : 1 + (region.upgrades.schools ?? 0) * 0.03;
  const staffRevenueMult = 0.65 + ((wf?.workerEfficiency ?? 100) / 100) * 0.35;
  const brownoutMult = powerDeficit ? 0.72 : 1.0;

  const effectiveLabor = Math.min(
    region.population.employed + Math.round((region.hiredWorkers ?? 0) * 0.65),
    region.population.jobsAvailable + Math.round((region.hiredWorkers ?? 0) * 0.35)
  );
  let grossRevenue =
    45 +
    Math.round(effectiveLabor * 1.6 * eduProductivityMult * staffRevenueMult * brownoutMult);
  const payrollUpkeep = (region.hiredWorkers ?? 0) * 2;
  let totalUpkeep =
    20 +
    region.upgrades.infrastructure * 8 +
    (region.upgrades.schools ?? 0) * 6 +
    (region.transit?.dailyTransitUpkeep ?? 0) +
    payrollUpkeep;

  const baseCosts: Record<Exclude<FacilityType, "none">, { rev: number; up: number }> = {
    housing: { rev: 28, up: 8 },
    market: { rev: 48, up: 14 },
    workshop: { rev: 68, up: 22 },
    clinic: { rev: 12, up: 22 },
    school: { rev: 10, up: 18 },
    water_plant: { rev: 8, up: 18 },
    solar_array: { rev: 10, up: 15 },
    park: { rev: 4, up: 10 },
    recycling: { rev: 14, up: 18 },
    transit_hub: { rev: 34, up: 18 },
    road: { rev: 15, up: 4 },
    airport: { rev: 95, up: 28 },
  };
  for (const b of region.grid) {
    if (!b.unlocked || !b.facility || b.facility === "none") continue;
    const lvl = b.facilityLevel ?? 1;
    const dmg = b.damaged ? 0.5 : 1.0;
    const mult = lvl === 1 ? 1 : lvl === 2 ? 1.45 : 2.0;
    const base = baseCosts[b.facility];
    grossRevenue += Math.round(base.rev * mult * staffRevenueMult * brownoutMult * dmg);
    totalUpkeep += Math.round(base.up * (lvl === 1 ? 1 : lvl === 2 ? 1.25 : 1.55));
  }
  grossRevenue += region.upgrades.workers * 18 + (region.transit?.dailyTransitRevenue ?? 0);
  if (region.metrics.cash < 0) {
    totalUpkeep += Math.max(5, Math.round(Math.abs(region.metrics.cash) * 0.05));
  }
  return grossRevenue - totalUpkeep;
}

export function buildBoundedTownSnapshot(
  region: CityRegionState,
  reqState: CommunityRequestState
): BoundedTownSnapshot {
  return {
    regionId: region.id,
    regionName: region.name,
    townLevel: region.tier,
    dayCount: region.dayCount,
    money: Math.round(region.metrics.cash),
    dailyIncome: computeSimpleNetIncome(region),
    residents: region.population.total,
    housingCapacity: region.population.housingCapacity,
    homesAvailable: getHomesAvailable(region),
    waterSurplus: region.services.waterSupply - region.services.waterDemand,
    powerSurplus: region.services.powerSupply - region.services.powerDemand,
    greenery: Math.round(region.environment.greenery),
    pollution: Math.round(region.environment.pollution),
    publicHealth: Math.round(region.environment.publicHealth),
    educationCoverage: Math.round(region.services.educationCoverage),
    workerEfficiency: Math.round(region.workforce?.workerEfficiency ?? 100),
    infrastructureLevel: region.upgrades.infrastructure,
    schoolsLevel: region.upgrades.schools ?? 0,
    facilityCounts: getFacilityCounts(region),
    upgradedBuildingsCount: getUpgradedBuildingCount(region),
    activeRequestTitles: reqState.active.map((r) => r.title),
    completedRequestIds: reqState.completedIds.slice(-40),
  };
}

interface BuiltInTemplate {
  baseId: string;
  residentName: string;
  residentRole: string;
  title: string;
  story: string;
  reason: string;
  objectiveType: CommunityRequestObjectiveType;
  facility?: Exclude<FacilityType, "none" | "airport">;
  computeTarget: (snap: BoundedTownSnapshot) => number;
  rewardCash: number;
  isRelevant: (snap: BoundedTownSnapshot) => boolean;
}

const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [
  {
    baseId: "req_clinic_care",
    residentName: "Dr. Elena Brooks",
    residentRole: "Neighborhood Nurse",
    title: "Open a Town Clinic",
    story: "Families on Maple Street currently have to walk across the valley for basic checkups.",
    reason: "Helps keep residents healthy as the town grows.",
    objectiveType: "build_facility",
    facility: "clinic",
    computeTarget: (s) => (s.facilityCounts.clinic ?? 0) + 1,
    rewardCash: 220,
    isRelevant: (s) => (s.facilityCounts.clinic ?? 0) === 0 || s.publicHealth < 72,
  },
  {
    baseId: "req_new_cottages",
    residentName: "Maya Alvarez",
    residentRole: "Bakery Owner",
    title: "Build Cozy Cottages",
    story: "Young families want to move to Newleaf, and a new block of homes will bring steady shoppers.",
    reason: "Creates homes so new residents can move in.",
    objectiveType: "build_facility",
    facility: "housing",
    computeTarget: (s) => (s.facilityCounts.housing ?? 0) + 1,
    rewardCash: 190,
    isRelevant: (s) => s.homesAvailable <= 18 || (s.facilityCounts.housing ?? 0) < 3,
  },
  {
    baseId: "req_corner_shop",
    residentName: "Samir Patel",
    residentRole: "Local Grocer",
    title: "Open a Corner Market",
    story: "Neighbors would love a lively market plaza for fresh produce and weekend jobs.",
    reason: "Boosts daily town earnings and adds local jobs.",
    objectiveType: "build_facility",
    facility: "market",
    computeTarget: (s) => (s.facilityCounts.market ?? 0) + 1,
    rewardCash: 200,
    isRelevant: () => true,
  },
  {
    baseId: "req_pocket_park",
    residentName: "Clara Finch",
    residentRole: "Garden Club Lead",
    title: "Plant a Town Park",
    story: "Shade trees, flowers, and benches will give kids a sunny place to play after school.",
    reason: "Cleans town air and keeps neighborhoods cheerful.",
    objectiveType: "build_facility",
    facility: "park",
    computeTarget: (s) => (s.facilityCounts.park ?? 0) + 1,
    rewardCash: 175,
    isRelevant: (s) => s.greenery < 75 || s.pollution > 25,
  },
  {
    baseId: "req_balance_utilities",
    residentName: "Owen Carter",
    residentRole: "Water & Power Tech",
    title: "Fix Water & Power Supply",
    story: "A few blocks flickered during supper last night — expanding utilities will keep every home steady.",
    reason: "Prevents power slowdowns and keeps residents comfortable.",
    objectiveType: "resolve_utility_shortage",
    computeTarget: () => 1,
    rewardCash: 260,
    isRelevant: (s) => s.waterSurplus < 0 || s.powerSurplus < 0,
  },
  {
    baseId: "req_solar_clean",
    residentName: "Nadia Chen",
    residentRole: "Solar Electrician",
    title: "Add Clean Solar Power",
    story: "Sunny rooftops can power new shops and workshops without adding smoke to the sky.",
    reason: "Adds clean electricity for growing neighborhoods.",
    objectiveType: "build_facility",
    facility: "solar_array",
    computeTarget: (s) => (s.facilityCounts.solar_array ?? 0) + 1,
    rewardCash: 210,
    isRelevant: (s) => s.powerSurplus < 15,
  },
  {
    baseId: "req_water_tower",
    residentName: "Hector Morales",
    residentRole: "Pump Operator",
    title: "Expand Clean Water",
    story: "With more gardens and cottages going up, another water station keeps taps running strong.",
    reason: "Supports clean drinking water and town growth.",
    objectiveType: "build_facility",
    facility: "water_plant",
    computeTarget: (s) => (s.facilityCounts.water_plant ?? 0) + 1,
    rewardCash: 210,
    isRelevant: (s) => s.waterSurplus < 15,
  },
  {
    baseId: "req_town_school",
    residentName: "Ms. Tessa Park",
    residentRole: "Elementary Teacher",
    title: "Build a Neighborhood School",
    story: "Parents keep asking for bright classrooms right here in town.",
    reason: "Trains skilled workers needed for building upgrades.",
    objectiveType: "build_facility",
    facility: "school",
    computeTarget: (s) => (s.facilityCounts.school ?? 0) + 1,
    rewardCash: 240,
    isRelevant: (s) => (s.facilityCounts.school ?? 0) === 0 || s.educationCoverage < 75,
  },
  {
    baseId: "req_upgrade_building",
    residentName: "Leo Bennett",
    residentRole: "Master Carpenter",
    title: "Upgrade an Existing Building",
    story: "Raising a building to Level 2 shows everyone that Newleaf is ready for bigger things.",
    reason: "Unlocks higher daily earnings and more homes or services.",
    objectiveType: "upgrade_facility",
    computeTarget: (s) => s.upgradedBuildingsCount + 1,
    rewardCash: 250,
    isRelevant: (s) => s.infrastructureLevel >= 1 || s.money >= 250,
  },
  {
    baseId: "req_grow_residents",
    residentName: "Grace Kim",
    residentRole: "Welcome Wagon Host",
    title: "Welcome More Residents",
    story: "New families are checking out our town square — let's grow our community!",
    reason: "More residents bring lively streets and higher tax income.",
    objectiveType: "reach_residents",
    computeTarget: (s) => s.residents + 8,
    rewardCash: 230,
    isRelevant: () => true,
  },
  {
    baseId: "req_steady_income",
    residentName: "Arthur Pendelton",
    residentRole: "Town Treasurer",
    title: "Grow Daily Town Income",
    story: "Let's build up our shops and workshops so Newleaf brings in a healthy daily surplus.",
    reason: "Steady daily earnings fund bigger town projects.",
    objectiveType: "reach_daily_income",
    computeTarget: (s) => Math.max(60, s.dailyIncome + 30),
    rewardCash: 240,
    isRelevant: () => true,
  },
  {
    baseId: "req_infra_upgrade",
    residentName: "Priya Nair",
    residentRole: "Town Engineer",
    title: "Upgrade Town Pipes & Power",
    story: "Stronger main pipes and wiring let our builders construct Level 2 and Level 3 buildings.",
    reason: "Unlocks building upgrades across town.",
    objectiveType: "upgrade_infrastructure",
    computeTarget: (s) => Math.min(4, s.infrastructureLevel + 1),
    rewardCash: 280,
    isRelevant: (s) => s.infrastructureLevel < 4,
  },
];

export function sanitizeAndValidateRequest(
  raw: z.infer<typeof GeminiRequestItemSchema>,
  snapshot: BoundedTownSnapshot,
  source: CommunityRequestSource,
  existingIds: Set<string>,
  existingTitles: Set<string>
): CommunityRequest | null {
  const safeId = raw.id
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .slice(0, 60);
  if (!safeId || existingIds.has(safeId)) return null;
  const normTitle = raw.title.trim().toLowerCase();
  if (!normTitle || existingTitles.has(normTitle)) return null;

  // Enforce bounded realistic target and reward scaling by town level
  let targetValue = Math.max(1, Math.round(raw.targetValue));
  const maxReward = 180 + snapshot.townLevel * 110;
  const rewardCash = Math.max(90, Math.min(maxReward, Math.round(raw.rewardCash)));

  if (raw.objectiveType === "build_facility") {
    const fac = raw.facility ?? "housing";
    const cur = snapshot.facilityCounts[fac] ?? 0;
    targetValue = Math.max(cur + 1, Math.min(cur + 2, targetValue));
  } else if (raw.objectiveType === "upgrade_facility") {
    targetValue = Math.max(
      snapshot.upgradedBuildingsCount + 1,
      Math.min(snapshot.upgradedBuildingsCount + 2, targetValue)
    );
  } else if (raw.objectiveType === "reach_residents") {
    targetValue = Math.max(snapshot.residents + 5, Math.min(snapshot.residents + 24, targetValue));
  } else if (raw.objectiveType === "reach_daily_income") {
    targetValue = Math.max(
      snapshot.dailyIncome + 20,
      Math.min(Math.max(80, snapshot.dailyIncome + 120), targetValue)
    );
  } else if (raw.objectiveType === "reach_homes_available") {
    targetValue = Math.max(snapshot.homesAvailable + 6, Math.min(snapshot.homesAvailable + 24, targetValue));
  } else if (raw.objectiveType === "upgrade_infrastructure") {
    if (snapshot.infrastructureLevel >= 4) return null;
    targetValue = Math.min(4, snapshot.infrastructureLevel + 1);
  } else if (raw.objectiveType === "upgrade_schools") {
    if (snapshot.schoolsLevel >= 4) return null;
    targetValue = Math.min(4, snapshot.schoolsLevel + 1);
  } else if (raw.objectiveType === "reach_greenery") {
    targetValue = Math.max(Math.min(95, snapshot.greenery + 4), Math.min(95, targetValue));
  } else if (raw.objectiveType === "resolve_utility_shortage") {
    if (snapshot.waterSurplus >= 0 && snapshot.powerSurplus >= 0) return null;
    targetValue = 1;
  }

  return {
    id: safeId,
    residentName: raw.residentName.trim(),
    residentRole: raw.residentRole.trim(),
    title: raw.title.trim(),
    story: raw.story.trim(),
    reason: raw.reason.trim(),
    objectiveType: raw.objectiveType,
    facility: raw.objectiveType === "build_facility" ? (raw.facility ?? "housing") : undefined,
    targetValue,
    rewardCash,
    source,
    createdDay: snapshot.dayCount,
    status: "active",
  };
}

export function generateBuiltInRequests(
  snapshot: BoundedTownSnapshot,
  count = MAX_ACTIVE_REQUESTS
): CommunityRequest[] {
  const existingIds = new Set(snapshot.completedRequestIds);
  const existingTitles = new Set(snapshot.activeRequestTitles.map((t) => t.toLowerCase()));
  const selected: CommunityRequest[] = [];

  // Prioritize relevant templates first, then fallback to any non-completed template
  const ordered = [
    ...BUILT_IN_TEMPLATES.filter((t) => t.isRelevant(snapshot)),
    ...BUILT_IN_TEMPLATES.filter((t) => !t.isRelevant(snapshot)),
  ];

  const seenTemplate = new Set<string>();
  for (const tpl of ordered) {
    if (selected.length >= count) break;
    if (seenTemplate.has(tpl.baseId)) continue;
    seenTemplate.add(tpl.baseId);

    const candidateId = `${tpl.baseId}_d${snapshot.dayCount}`;
    const built = sanitizeAndValidateRequest(
      {
        id: candidateId,
        residentName: tpl.residentName,
        residentRole: tpl.residentRole,
        title: tpl.title,
        story: tpl.story,
        reason: tpl.reason,
        objectiveType: tpl.objectiveType,
        facility: tpl.facility,
        targetValue: tpl.computeTarget(snapshot),
        rewardCash: tpl.rewardCash + (snapshot.townLevel - 1) * 40,
      },
      snapshot,
      "built_in",
      existingIds,
      existingTitles
    );
    if (built && !existingIds.has(tpl.baseId)) {
      // Ensure we don't repeat the same template right after completion
      const recentlyCompletedSame = snapshot.completedRequestIds.some((id) =>
        id.startsWith(tpl.baseId)
      );
      if (recentlyCompletedSame && snapshot.completedRequestIds.length < BUILT_IN_TEMPLATES.length) {
        continue;
      }
      existingIds.add(built.id);
      existingTitles.add(built.title.toLowerCase());
      selected.push(built);
    }
  }

  // If player has cycled through all templates, allow fresh cycle with day-stamped IDs
  if (selected.length === 0) {
    const cycleTpl = BUILT_IN_TEMPLATES[snapshot.dayCount % BUILT_IN_TEMPLATES.length];
    const target = cycleTpl.computeTarget(snapshot);
    const id = `${cycleTpl.baseId}_cycle_d${snapshot.dayCount}`;
    if (!existingIds.has(id)) {
      selected.push({
        id,
        residentName: cycleTpl.residentName,
        residentRole: cycleTpl.residentRole,
        title: cycleTpl.title,
        story: cycleTpl.story,
        reason: cycleTpl.reason,
        objectiveType: cycleTpl.objectiveType,
        facility: cycleTpl.facility,
        targetValue: target,
        rewardCash: cycleTpl.rewardCash + (snapshot.townLevel - 1) * 40,
        source: "built_in",
        createdDay: snapshot.dayCount,
        status: "active",
      });
    }
  }

  return selected.slice(0, count);
}

export function createStarterRequestsForRegion(
  region: CityRegionState,
  aiConfigured = false
): CommunityRequestState {
  const empty = createEmptyRequestState();
  const snap = buildBoundedTownSnapshot(region, empty);
  const initial = generateBuiltInRequests(snap, 2);
  return {
    ...empty,
    active: initial,
    lastGeneratedAt: 0,
    lastSource: "built_in",
    aiConfigured,
  };
}

export function mergeIncomingRequests(
  currentState: CommunityRequestState,
  incoming: CommunityRequest[],
  sourceOrMeta:
    | CommunityRequestSource
    | {
        source: CommunityRequestSource;
        aiConfigured: boolean;
        fallbackReason?: string;
        now?: number;
      },
  aiConfiguredArg?: boolean,
  fallbackReasonArg?: string,
  nowArg?: number
): CommunityRequestState {
  const meta =
    typeof sourceOrMeta === "string"
      ? {
          source: sourceOrMeta,
          aiConfigured: Boolean(aiConfiguredArg),
          fallbackReason: fallbackReasonArg,
          now: nowArg,
        }
      : sourceOrMeta;

  const now = meta.now ?? Date.now();
  const completedSet = new Set(currentState.completedIds);
  const activeIds = new Set(currentState.active.map((r) => r.id));
  const activeTitles = new Set(currentState.active.map((r) => r.title.toLowerCase()));

  const additions: CommunityRequest[] = [];
  for (const req of incoming) {
    if (currentState.active.length + additions.length >= MAX_ACTIVE_REQUESTS) break;
    if (completedSet.has(req.id) || activeIds.has(req.id)) continue;
    if (activeTitles.has(req.title.toLowerCase())) continue;
    activeIds.add(req.id);
    activeTitles.add(req.title.toLowerCase());
    additions.push({ ...req, status: "active" });
  }

  return {
    ...currentState,
    active: [...currentState.active, ...additions].slice(0, MAX_ACTIVE_REQUESTS),
    lastGeneratedAt: now,
    lastSource: meta.source,
    aiConfigured: meta.aiConfigured,
    fallbackReason: meta.fallbackReason,
  };
}

export interface ClaimRequestResult {
  ok: boolean;
  reason: string;
  rewardCash: number;
  save: LivingRealmSave;
}

/**
 * Deterministic validator and reward granter for Community Requests.
 * Prevents duplicate claims via completedIds and verifies live goal completion.
 */
export function attemptClaimCommunityRequest(
  save: LivingRealmSave,
  requestId: string
): ClaimRequestResult {
  const region = save.regions[save.activeRegionId];
  const reqState = save.requests ?? createEmptyRequestState();

  if (reqState.completedIds.includes(requestId)) {
    return {
      ok: false,
      reason: "This community request has already been claimed.",
      rewardCash: 0,
      save,
    };
  }

  const req = reqState.active.find((item) => item.id === requestId);
  if (!req) {
    return {
      ok: false,
      reason: "Request is no longer active.",
      rewardCash: 0,
      save,
    };
  }

  const progress = evaluateCommunityRequestProgress(region, req);
  if (!progress.met) {
    return {
      ok: false,
      reason: `Not finished yet (${progress.progressText}).`,
      rewardCash: 0,
      save,
    };
  }

  const rewardCash = Math.max(50, Math.min(800, Math.round(req.rewardCash)));
  const nextMetrics = {
    ...region.metrics,
    cash: region.metrics.cash + rewardCash,
    reputation: region.metrics.reputation + 4,
    trust: Math.min(100, region.metrics.trust + 2),
  };

  const journalEntry: ChronicleEntry = {
    id: `chr_req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    day: region.dayCount,
    timestamp: Date.now(),
    regionId: region.id,
    kind: "request_completed",
    title: `Helped ${req.residentName}: ${req.title}`,
    summary: `Earned +$${rewardCash} reward for fulfilling a resident request.`,
    detail: req.story,
    cashDelta: rewardCash,
  };

  const completedReq: CommunityRequest = {
    ...req,
    status: "completed",
    completedDay: region.dayCount,
  };

  const nextRegion: CityRegionState = {
    ...region,
    metrics: nextMetrics,
    chronicle: [journalEntry, ...region.chronicle],
  };

  const nextReqState: CommunityRequestState = {
    ...reqState,
    active: reqState.active.filter((item) => item.id !== requestId),
    completed: [completedReq, ...reqState.completed].slice(0, 20),
    completedIds: [...reqState.completedIds, requestId],
  };

  return {
    ok: true,
    reason: `Earned +$${rewardCash} from ${req.residentName}!`,
    rewardCash,
    save: {
      ...save,
      regions: {
        ...save.regions,
        [nextRegion.id]: nextRegion,
      },
      requests: nextReqState,
      lastSavedAt: Date.now(),
    },
  };
}
