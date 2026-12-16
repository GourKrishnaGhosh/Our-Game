import { z } from "zod";
import type {
  BoundedWorldSnapshot,
  CityRegionState,
  CoreFourMeters,
  CouncilAdvisor,
  CouncilAdvisorId,
  CouncilDeliberationPackage,
  CouncilOption,
  FacilityType,
} from "../types/city.ts";

export const DELIBERATION_SCHEMA_VERSION = 2 as const;
export const DELIBERATION_CACHE_VERSION = "council_cache_v2" as const;
export const QUESTION_MIN_CHARS = 10;
export const QUESTION_MAX_CHARS = 280;
export const METER_DELTA_MIN = -15;
export const METER_DELTA_MAX = 15;

export const ADVISOR_IDS: readonly CouncilAdvisorId[] = [
  "guild",
  "commons",
  "directorate",
] as const;

export const FACILITY_TYPES = [
  "none",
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
] as const;

export const WEATHER_SHIFTS = [
  "unchanged",
  "clear",
  "cloudy",
  "rain",
  "storm",
  "heatwave",
  "smog",
  "flooding",
] as const;

export const DILEMMA_CATEGORIES = [
  "infrastructure",
  "healthcare",
  "environment",
  "economy",
  "governance",
  "water",
  "energy",
  "transit",
  "housing",
  "security",
] as const;

export const CoreFourMetersSchema = z.object({
  environment: z.number().int().min(0).max(100),
  publicHealth: z.number().int().min(0).max(100),
  prosperity: z.number().int().min(0).max(100),
  order: z.number().int().min(0).max(100),
});

export const BoundedMeterDeltasSchema = z.object({
  environment: z.number().int().min(METER_DELTA_MIN).max(METER_DELTA_MAX),
  publicHealth: z.number().int().min(METER_DELTA_MIN).max(METER_DELTA_MAX),
  prosperity: z.number().int().min(METER_DELTA_MIN).max(METER_DELTA_MAX),
  order: z.number().int().min(METER_DELTA_MIN).max(METER_DELTA_MAX),
});

export const RewardInputSchema = z.object({
  category: z.enum(DILEMMA_CATEGORIES),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  estimatedCost: z.number().int().min(0).max(1000),
  recurringUpkeepImpact: z.number().int().min(-50).max(100),
});

export const SecondaryEffectsSchema = z
  .object({
    constructFacility: z.enum(FACILITY_TYPES).optional(),
    weatherShift: z.enum(WEATHER_SHIFTS).optional(),
    cashProjectCost: z.number().int().min(0).max(1000).optional(),
  })
  .optional();

export const CouncilOptionSchema = z.object({
  id: z.string().trim().min(3).max(48).regex(/^[a-z0-9_-]+$/i),
  advisorId: z.enum(["guild", "commons", "directorate"]),
  label: z.string().trim().min(4).max(90),
  explanation: z.string().trim().min(12).max(320),
  chronicleSnippet: z.string().trim().min(10).max(200),
  meterDeltas: BoundedMeterDeltasSchema,
  secondaryEffects: SecondaryEffectsSchema,
  rewardInput: RewardInputSchema,
});

export const CouncilAdvisorSchema = z
  .object({
    id: z.enum(["guild", "commons", "directorate"]),
    name: z.string().trim().min(3).max(60),
    perspective: z.string().trim().min(10).max(260),
    socraticQuestions: z.array(z.string().trim().min(8).max(200)).min(1).max(3),
    options: z
      .array(CouncilOptionSchema)
      .length(4)
      .transform(
        (arr) => arr as [CouncilOption, CouncilOption, CouncilOption, CouncilOption]
      ),
  })
  .superRefine((adv, ctx) => {
    for (let i = 0; i < adv.options.length; i++) {
      if (adv.options[i].advisorId !== adv.id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Option ${adv.options[i].id} advisorId must match ${adv.id}`,
          path: ["options", i, "advisorId"],
        });
      }
    }
  });

export const CouncilProviderPayloadSchema = z
  .object({
    councilContext: z.string().trim().min(10).max(260),
    situationSummary: z.string().trim().min(12).max(360),
    chronicleEcho: z.string().trim().max(240).nullable(),
    advisors: z
      .array(CouncilAdvisorSchema)
      .length(3)
      .transform((arr) => arr as [CouncilAdvisor, CouncilAdvisor, CouncilAdvisor]),
  })
  .superRefine((pkg, ctx) => {
    const seenAdvisors = new Set<string>();
    const seenOptionIds = new Set<string>();
    for (let i = 0; i < pkg.advisors.length; i++) {
      const adv = pkg.advisors[i];
      if (seenAdvisors.has(adv.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate advisor id: ${adv.id}`,
          path: ["advisors", i, "id"],
        });
      }
      seenAdvisors.add(adv.id);

      for (let j = 0; j < adv.options.length; j++) {
        const opt = adv.options[j];
        if (seenOptionIds.has(opt.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate option id across package: ${opt.id}`,
            path: ["advisors", i, "options", j, "id"],
          });
        }
        seenOptionIds.add(opt.id);
      }
    }

    for (const requiredId of ADVISOR_IDS) {
      if (!seenAdvisors.has(requiredId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Missing required advisor: ${requiredId}`,
          path: ["advisors"],
        });
      }
    }
  });

export const CouncilDeliberationPackageSchema = z
  .object({
    deliberationId: z.string().trim().min(6).max(80),
    schemaVersion: z.literal(DELIBERATION_SCHEMA_VERSION),
    question: z.string().trim().min(QUESTION_MIN_CHARS).max(QUESTION_MAX_CHARS),
    normalizedQuestion: z.string().trim().min(4).max(QUESTION_MAX_CHARS),
    contextKey: z.string().trim().min(4).max(160),
    councilContext: z.string().trim().min(10).max(260),
    situationSummary: z.string().trim().min(12).max(360),
    chronicleEcho: z.string().trim().max(240).nullable(),
    source: z.enum(["gemini", "cache", "offline_fallback"]),
    offlineMode: z.boolean(),
    offlineReason: z.string().trim().max(200).optional(),
    createdAt: z.number().int().positive(),
    advisors: z
      .array(CouncilAdvisorSchema)
      .length(3)
      .transform((arr) => arr as [CouncilAdvisor, CouncilAdvisor, CouncilAdvisor]),
  })
  .superRefine((pkg, ctx) => {
    const check = CouncilProviderPayloadSchema.safeParse({
      councilContext: pkg.councilContext,
      situationSummary: pkg.situationSummary,
      chronicleEcho: pkg.chronicleEcho,
      advisors: pkg.advisors,
    });
    if (!check.success) {
      for (const issue of check.error.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: issue.message,
          path: issue.path,
        });
      }
    }
  });

export const BoundedWorldSnapshotSchema = z.object({
  regionId: z.enum(["sunlit_valley", "coastal_harbor", "alpine_hub", "arid_oasis"]),
  regionName: z.string().trim().min(2).max(80),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  dayCount: z.number().int().min(1).max(100_000),
  coreMeters: CoreFourMetersSchema,
  treasuryCash: z.number().int().min(-2000).max(1_000_000),
  populationTotal: z.number().int().min(0).max(100_000),
  employedTotal: z.number().int().min(0).max(100_000),
  waterSurplus: z.number().int().min(-5000).max(5000),
  powerSurplus: z.number().int().min(-5000).max(5000),
  pollution: z.number().int().min(0).max(100),
  publicHealthEnv: z.number().int().min(0).max(100),
  floodRisk: z.number().int().min(0).max(100),
  weather: z.enum(["clear", "cloudy", "rain", "storm", "heatwave", "smog", "flooding"]),
  upgrades: z.object({
    infrastructure: z.number().int().min(0).max(4),
    transit: z.number().int().min(0).max(4),
    workers: z.number().int().min(0).max(4),
    schools: z.number().int().min(0).max(4).default(0),
  }),
  facilityCounts: z.record(z.string(), z.number().int().min(0).max(144)).default({}),
  recentChronicle: z
    .array(
      z.object({
        day: z.number().int().min(1).max(100_000),
        kind: z.enum([
          "decree",
          "mission_completed",
          "mission_failed",
          "construction",
          "environment",
          "day_summary",
        ]),
        chosenStance: z.string().trim().min(1).max(120),
        consequenceSummary: z.string().trim().min(1).max(240),
      })
    )
    .max(5),
});

function stripControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code < 32 || code === 127 ? " " : input[i];
  }
  return out;
}

export function validateAndSanitizeQuestion(raw: unknown): {
  ok: boolean;
  question: string;
  normalizedQuestion: string;
  error?: string;
} {
  if (typeof raw !== "string") {
    return {
      ok: false,
      question: "",
      normalizedQuestion: "",
      error: "Question must be a text string.",
    };
  }
  const collapsed = stripControlChars(raw).replace(/\s+/g, " ").trim();
  if (collapsed.length < QUESTION_MIN_CHARS) {
    return {
      ok: false,
      question: collapsed,
      normalizedQuestion: "",
      error: `Please enter at least ${QUESTION_MIN_CHARS} characters describing your city dilemma.`,
    };
  }
  if (collapsed.length > QUESTION_MAX_CHARS) {
    return {
      ok: false,
      question: collapsed,
      normalizedQuestion: "",
      error: `Question cannot exceed ${QUESTION_MAX_CHARS} characters.`,
    };
  }
  // Reject obvious spam/garbage such as a single repeated character across the prompt
  const uniqueChars = new Set(collapsed.toLowerCase().replace(/\s+/g, ""));
  if (uniqueChars.size < 4) {
    return {
      ok: false,
      question: collapsed,
      normalizedQuestion: "",
      error: "Please submit a meaningful strategic question for the council.",
    };
  }
  return {
    ok: true,
    question: collapsed,
    normalizedQuestion: normalizeQuestion(collapsed),
  };
}

export function normalizeQuestion(question: string): string {
  return stripControlChars(question)
    .toLowerCase()
    .replace(/[?!.,;:'"()[\]{}]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const CouncilConversationTurnSchema = z.object({
  id: z.string().trim().min(2).max(80),
  turnIndex: z.number().int().min(0).max(50),
  speaker: z.enum(["player", "guild", "commons", "directorate"]),
  speakerName: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(700),
  followUpQuestion: z.string().trim().max(320).optional(),
  suggestedReplies: z.array(z.string().trim().min(2).max(160)).max(4).optional(),
  selectedReplyLabel: z.string().trim().max(160).optional(),
  source: z.enum(["gemini", "cache", "offline_fallback"]),
  createdAt: z.number().int().nonnegative(),
});

export const CouncilBudgetStateSchema = z.object({
  targetCalls: z.number().int().min(1).max(10),
  maxCalls: z.number().int().min(1).max(10),
  geminiCallsUsed: z.number().int().min(0).max(10),
  offlineFallbackCount: z.number().int().min(0).max(100),
  budgetExhausted: z.boolean(),
});

export const AppliedSimulationChangeSchema = z.object({
  kind: z.enum([
    "meter",
    "treasury",
    "wallet",
    "facility_built",
    "facility_damaged",
    "weather",
    "synergy",
    "crisis",
    "collapse",
    "recovery",
    "legacy_metric",
    "deferred",
  ]),
  label: z.string().trim().min(1).max(120),
  detail: z.string().trim().min(1).max(320),
  deltaText: z.string().trim().max(60).optional(),
  tone: z.enum(["positive", "negative", "neutral", "warning"]),
});

export const CouncilResolutionNarrativeSchema = z.object({
  source: z.enum(["gemini", "local_fallback"]),
  recommendation: z.string().trim().min(10).max(520),
  summary: z.string().trim().min(10).max(650),
  nextStep: z.string().trim().min(8).max(320),
  offlineDisclosure: z.string().trim().max(260).optional(),
  generatedAt: z.number().int().positive(),
});

export const CouncilNarrativeProviderPayloadSchema = z.object({
  recommendation: z.string().trim().min(10).max(500),
  summary: z.string().trim().min(10).max(620),
  nextStep: z.string().trim().min(8).max(300),
});

export const CouncilTurnProviderPayloadSchema = z.object({
  statement: z.string().trim().min(12).max(500),
  followUpQuestion: z.string().trim().min(8).max(260),
  suggestedReplies: z.array(z.string().trim().min(4).max(140)).min(2).max(3),
});

export const PLAYER_REPLY_MIN_CHARS = 4;
export const PLAYER_REPLY_MAX_CHARS = 280;

export function validateAndSanitizePlayerResponse(raw: unknown): {
  ok: boolean;
  response: string;
  error?: string;
} {
  if (typeof raw !== "string") {
    return { ok: false, response: "", error: "Response must be a text string." };
  }
  const collapsed = stripControlChars(raw).replace(/\s+/g, " ").trim();
  if (collapsed.length < PLAYER_REPLY_MIN_CHARS) {
    return {
      ok: false,
      response: collapsed,
      error: `Please enter at least ${PLAYER_REPLY_MIN_CHARS} characters for your reply.`,
    };
  }
  if (collapsed.length > PLAYER_REPLY_MAX_CHARS) {
    return {
      ok: false,
      response: collapsed,
      error: `Reply cannot exceed ${PLAYER_REPLY_MAX_CHARS} characters.`,
    };
  }
  const uniqueChars = new Set(collapsed.toLowerCase().replace(/\s+/g, ""));
  if (uniqueChars.size < 3) {
    return {
      ok: false,
      response: collapsed,
      error: "Please enter a clear strategic reply for the council.",
    };
  }
  return { ok: true, response: collapsed };
}

export const CouncilTurnRequestSchema = z.object({
  sessionId: z.string().trim().min(6).max(80).optional(),
  question: z.string().min(1).max(400),
  advisorId: z.enum(["guild", "commons", "directorate"]),
  turns: z.array(CouncilConversationTurnSchema).max(24).default([]),
  playerResponse: z.string().max(400).optional(),
  worldSnapshot: BoundedWorldSnapshotSchema,
});

export const CouncilNarrateRequestSchema = z.object({
  deliberationId: z.string().trim().min(6).max(80),
  sessionId: z.string().trim().min(6).max(80).optional(),
  question: z.string().trim().min(QUESTION_MIN_CHARS).max(QUESTION_MAX_CHARS).optional(),
  turns: z.array(CouncilConversationTurnSchema).max(24).default([]),
  selectedOptions: z
    .object({
      guild: z.string().trim().min(2).max(200),
      commons: z.string().trim().min(2).max(200),
      directorate: z.string().trim().min(2).max(200),
    })
    .strict()
    .optional(),
  appliedChanges: z.array(AppliedSimulationChangeSchema).max(32).default([]),
  worldSnapshot: BoundedWorldSnapshotSchema.optional(),
});

export const DeliberateRequestSchema = z.object({
  sessionId: z.string().trim().min(6).max(80).optional(),
  question: z.string().min(1).max(400),
  turns: z.array(CouncilConversationTurnSchema).max(24).optional(),
  worldSnapshot: BoundedWorldSnapshotSchema,
});

export const ResolveDeliberationRequestSchema = z.object({
  deliberationId: z.string().trim().min(6).max(80),
  sessionId: z.string().trim().min(6).max(80).optional(),
  selections: z
    .object({
      guild: z.string().trim().min(3).max(48),
      commons: z.string().trim().min(3).max(48),
      directorate: z.string().trim().min(3).max(48),
    })
    .strict(),
  save: z.unknown().optional(),
  worldSnapshot: BoundedWorldSnapshotSchema.optional(),
});

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function quantizeWorldContext(snapshot: BoundedWorldSnapshot): string {
  const treasuryBucket =
    snapshot.treasuryCash < 0
      ? "debt"
      : snapshot.treasuryCash < 220
        ? "tight"
        : snapshot.treasuryCash < 650
          ? "steady"
          : "surplus";
  const waterBucket =
    snapshot.waterSurplus < 0 ? "deficit" : snapshot.waterSurplus < 10 ? "tight" : "healthy";
  const powerBucket =
    snapshot.powerSurplus < 0 ? "deficit" : snapshot.powerSurplus < 10 ? "tight" : "healthy";
  const envBucket =
    snapshot.coreMeters.environment < 30
      ? "crisis"
      : snapshot.coreMeters.environment < 55
        ? "strained"
        : "healthy";
  const healthBucket =
    snapshot.coreMeters.publicHealth < 30
      ? "crisis"
      : snapshot.coreMeters.publicHealth < 55
        ? "strained"
        : "healthy";
  const prosperityBucket = `b${Math.floor(snapshot.coreMeters.prosperity / 15)}`;
  const orderBucket =
    snapshot.coreMeters.order < 30
      ? "crisis"
      : snapshot.coreMeters.order < 55
        ? "strained"
        : "healthy";
  const facilitySignature = Object.entries(snapshot.facilityCounts ?? {})
    .filter(([, count]) => typeof count === "number" && count > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([facility, count]) => `${facility}:${count}`)
    .join(",");
  const facilityHash = facilitySignature ? fnv1aHex(facilitySignature) : "empty";
  const upgradesSig = `${snapshot.upgrades.infrastructure}${snapshot.upgrades.transit}${snapshot.upgrades.workers}${snapshot.upgrades.schools ?? 0}`;

  return [
    DELIBERATION_CACHE_VERSION,
    snapshot.regionId,
    `t${snapshot.tier}`,
    `cash_${treasuryBucket}`,
    `w_${waterBucket}`,
    `p_${powerBucket}`,
    `e_${envBucket}`,
    `h_${healthBucket}`,
    `pr_${prosperityBucket}`,
    `o_${orderBucket}`,
    `u_${upgradesSig}`,
    `f_${facilityHash}`,
  ].join(":");
}

export function isCachedPackageCompatible(
  pkg: CouncilDeliberationPackage,
  snapshot: BoundedWorldSnapshot
): boolean {
  const currentContextKey = quantizeWorldContext(snapshot);
  if (pkg.contextKey !== currentContextKey) return false;
  for (const advisor of pkg.advisors) {
    for (const option of advisor.options) {
      const cashCost = option.secondaryEffects?.cashProjectCost ?? 0;
      if (cashCost > 0 && snapshot.treasuryCash < cashCost) {
        return false;
      }
    }
  }
  return true;
}

export function buildBoundedWorldSnapshot(
  region: CityRegionState,
  coreMeters?: CoreFourMeters
): BoundedWorldSnapshot {
  const facilityCounts: Partial<Record<Exclude<FacilityType, "none">, number>> = {};
  for (const b of region.grid) {
    if (b.unlocked && b.facility && b.facility !== "none") {
      facilityCounts[b.facility] = (facilityCounts[b.facility] ?? 0) + 1;
    }
  }

  const waterSurplus = Math.round(
    (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0)
  );
  const powerSurplus = Math.round(
    (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0)
  );

  const derivedMeters: CoreFourMeters =
    coreMeters ??
    region.coreMeters ?? {
      environment: Math.max(
        0,
        Math.min(100, Math.round((region.environment.greenery + (100 - region.environment.pollution)) / 2))
      ),
      publicHealth: Math.max(0, Math.min(100, Math.round(region.environment.publicHealth))),
      prosperity: Math.max(0, Math.min(100, Math.round(region.metrics.momentum))),
      order: Math.max(
        0,
        Math.min(100, Math.round((region.metrics.stability + region.metrics.trust) / 2))
      ),
    };

  return {
    regionId: region.id,
    regionName: region.name,
    tier: region.tier,
    dayCount: region.dayCount,
    coreMeters: derivedMeters,
    treasuryCash: Math.round(region.metrics.cash),
    populationTotal: Math.round(region.population.total),
    employedTotal: Math.round(region.population.employed),
    waterSurplus,
    powerSurplus,
    pollution: Math.round(region.environment.pollution),
    publicHealthEnv: Math.round(region.environment.publicHealth),
    floodRisk: Math.round(region.environment.floodRisk),
    weather: region.environment.weather,
    upgrades: {
      infrastructure: region.upgrades.infrastructure,
      transit: region.upgrades.transit,
      workers: region.upgrades.workers,
      schools: region.upgrades.schools ?? 0,
    },
    facilityCounts,
    recentChronicle: (region.chronicle ?? []).slice(0, 5).map((entry) => ({
      day: entry.day,
      kind: entry.kind,
      chosenStance: entry.chosenStance.slice(0, 120),
      consequenceSummary: entry.consequenceSummary.slice(0, 240),
    })),
  };
}
