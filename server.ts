import express from "express";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type {
  ChronicleEntry,
  CityRegionState,
  CouncilTurnRecord,
  FactionId,
  GovernorProfile,
} from "./src/types/city.ts";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"] as const;

export const DEFAULT_AI_QUOTA_CONFIG = {
  maxPerMin: 10,
  maxPerDay: 100,
  maxConcurrent: 1,
  failureCooldownMs: 15_000,
  cacheTtlMs: 180_000,
  maxOutputTokens: 420,
} as const;

export interface AiQuotaConfig {
  maxPerMin: number;
  maxPerDay: number;
  maxConcurrent: number;
  failureCooldownMs: number;
  cacheTtlMs: number;
  maxOutputTokens: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(maxRequests = 18, windowMs = 60_000) {
  const buckets = new Map<string, RateBucket>();
  return function checkRateLimit(ip: string, now = Date.now()): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const key = ip || "unknown";
    const cutoff = now - windowMs;
    const prev = buckets.get(key)?.timestamps ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, { timestamps: recent });
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, { timestamps: recent });
    // Periodic pruning for inactive IPs
    if (buckets.size > 500) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  };
}

const worldDirectorSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    mode: {
      type: Type.STRING,
      enum: ["mission", "crisis", "council", "development"],
    },
    question: { type: Type.STRING },
    councilContext: { type: Type.STRING },
    diagnosis: { type: Type.STRING },
    chronicleEcho: { type: Type.STRING, nullable: true },
    advisors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          factionId: { type: Type.STRING, enum: ["guild", "commons", "directorate"] },
          advisorName: { type: Type.STRING },
          stance: { type: Type.STRING, enum: ["support", "cautious", "oppose"] },
          analysis: { type: Type.STRING },
          tradeOffWarning: { type: Type.STRING },
          recommendation: { type: Type.STRING },
        },
        required: [
          "factionId",
          "advisorName",
          "stance",
          "analysis",
          "tradeOffWarning",
          "recommendation",
        ],
      },
    },
    options: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING, enum: ["A", "B", "C"] },
          stanceLabel: { type: Type.STRING },
          summary: { type: Type.STRING },
          advisorPushback: { type: Type.STRING },
          consequenceSummary: { type: Type.STRING },
          cashDelta: { type: Type.NUMBER },
          reputationDelta: { type: Type.NUMBER },
          momentumDelta: { type: Type.NUMBER },
          stabilityDelta: { type: Type.NUMBER },
          trustDelta: { type: Type.NUMBER },
          guildLoyaltyDelta: { type: Type.NUMBER },
          commonsLoyaltyDelta: { type: Type.NUMBER },
          directorateLoyaltyDelta: { type: Type.NUMBER },
          pollutionDelta: { type: Type.NUMBER },
          waterSecurityDelta: { type: Type.NUMBER },
          energySecurityDelta: { type: Type.NUMBER },
          greeneryDelta: { type: Type.NUMBER },
          publicHealthDelta: { type: Type.NUMBER },
          floodRiskDelta: { type: Type.NUMBER },
          constructFacility: {
            type: Type.STRING,
            enum: [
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
            ],
          },
          weatherShift: {
            type: Type.STRING,
            enum: ["unchanged", "clear", "cloudy", "rain", "storm", "heatwave", "smog", "flooding"],
          },
          missionTitle: { type: Type.STRING, nullable: true },
          missionCategory: {
            type: Type.STRING,
            enum: [
              "healthcare",
              "housing",
              "education",
              "environment",
              "water",
              "energy",
              "transit",
              "economy",
              "governance",
              "crisis",
            ],
            nullable: true,
          },
          missionSummary: { type: Type.STRING, nullable: true },
          missionObjectiveType: {
            type: Type.STRING,
            enum: [
              "build_facility",
              "env_at_least",
              "env_at_most",
              "metric_at_least",
              "upgrade_at_least",
            ],
            nullable: true,
          },
          missionTargetFacility: {
            type: Type.STRING,
            enum: [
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
            ],
            nullable: true,
          },
          missionTargetEnvKey: {
            type: Type.STRING,
            enum: [
              "pollution",
              "waterSecurity",
              "energySecurity",
              "greenery",
              "cleanliness",
              "floodRisk",
              "publicHealth",
            ],
            nullable: true,
          },
          missionTargetMetricKey: {
            type: Type.STRING,
            enum: ["cash", "reputation", "momentum", "stability", "trust"],
            nullable: true,
          },
          missionTargetUpgradeKey: {
            type: Type.STRING,
            enum: ["infrastructure", "transit", "workers"],
            nullable: true,
          },
          missionTargetValue: { type: Type.NUMBER, nullable: true },
          missionDurationDays: { type: Type.NUMBER, nullable: true },
          missionFollowUpTopic: { type: Type.STRING, nullable: true },
          monumentTitle: { type: Type.STRING, nullable: true },
          monumentInscription: { type: Type.STRING, nullable: true },
        },
        required: [
          "id",
          "stanceLabel",
          "summary",
          "advisorPushback",
          "consequenceSummary",
          "cashDelta",
          "reputationDelta",
          "momentumDelta",
          "stabilityDelta",
          "trustDelta",
          "guildLoyaltyDelta",
          "commonsLoyaltyDelta",
          "directorateLoyaltyDelta",
          "pollutionDelta",
          "waterSecurityDelta",
          "energySecurityDelta",
          "greeneryDelta",
          "publicHealthDelta",
          "floodRiskDelta",
          "constructFacility",
          "weatherShift",
        ],
      },
    },
  },
  required: ["mode", "question", "councilContext", "diagnosis", "advisors", "options"],
};

function buildChronicleMemorySummary(chronicle: ChronicleEntry[]): string {
  if (!Array.isArray(chronicle) || chronicle.length === 0) {
    return "No prior decrees or mission outcomes recorded in this city yet.";
  }
  return chronicle
    .slice(0, 8)
    .map(
      (item, idx) =>
        `#${idx + 1} [Day ${item.day} Â· ${item.kind}]: "${item.question}" -> "${item.chosenStance}" (${item.consequenceSummary})`
    )
    .join(" | ");
}

function summarizeWorldSnapshot(region: CityRegionState) {
  const facilityCounts: Record<string, number> = {};
  const upgradedCounts: Record<string, number> = {};
  let unlockedPlots = 0;
  let emptyUnlockedPlots = 0;

  for (const b of region.grid ?? []) {
    if (!b.unlocked) continue;
    unlockedPlots++;
    if (!b.facility || b.facility === "none") {
      if (b.quarter !== "civic_square") emptyUnlockedPlots++;
    } else {
      facilityCounts[b.facility] = (facilityCounts[b.facility] ?? 0) + 1;
      if ((b.facilityLevel ?? 1) > 1) {
        upgradedCounts[b.facility] = (upgradedCounts[b.facility] ?? 0) + 1;
      }
    }
  }

  const waterSurplus = (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0);
  const powerSurplus = (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0);

  return {
    id: region.id,
    name: region.name,
    tier: region.tier,
    day: region.dayCount,
    metrics: region.metrics,
    environment: region.environment,
    population: region.population,
    services: region.services,
    workforce: region.workforce,
    transit: region.transit,
    utilityBalance: {
      waterSurplus,
      powerSurplus,
    },
    upgrades: region.upgrades,
    factions: {
      guild: {
        name: region.factions.guild.name,
        loyalty: region.factions.guild.loyalty,
        resistance: region.factions.guild.resistance,
      },
      commons: {
        name: region.factions.commons.name,
        loyalty: region.factions.commons.loyalty,
        resistance: region.factions.commons.resistance,
      },
      directorate: {
        name: region.factions.directorate.name,
        loyalty: region.factions.directorate.loyalty,
        resistance: region.factions.directorate.resistance,
      },
    },
    spatialSummary: {
      unlockedPlots,
      emptyUnlockedPlots,
      facilityCounts,
      upgradedCounts,
    },
    activeMissions: (region.missions ?? [])
      .filter((m) => m.status === "active")
      .map((m) => ({
        title: m.title,
        objective: m.objective.label,
        deadlineDay: m.deadlineDay,
      })),
    openContracts: (region.contracts ?? [])
      .filter((c) => !c.completed)
      .map((c) => c.title),
    completedMissionCount: (region.missions ?? []).filter((m) => m.status === "completed").length,
    failedMissionCount: (region.missions ?? []).filter((m) => m.status === "failed").length,
  };
}

function isValidRegionPayload(region: unknown): region is CityRegionState {
  if (!region || typeof region !== "object") return false;
  const r = region as Partial<CityRegionState>;
  return (
    typeof r.id === "string" &&
    typeof r.name === "string" &&
    typeof r.metrics === "object" &&
    r.metrics !== null &&
    typeof r.environment === "object" &&
    r.environment !== null &&
    typeof r.factions === "object" &&
    r.factions !== null &&
    Array.isArray(r.grid)
  );
}

export function createDilemmaRouter(options?: {
  maxRequestsPerMinute?: number;
  geminiClientFactory?: () => GoogleGenAI | null;
  aiQuotaConfig?: Partial<AiQuotaConfig>;
  nowFn?: () => number;
}) {
  const router = express.Router();
  const checkRateLimit = createRateLimiter(options?.maxRequestsPerMinute ?? 18, 60_000);
  const getAiClient = options?.geminiClientFactory ?? createGeminiClient;
  const nowFn = options?.nowFn ?? (() => Date.now());
  const aiConfig: AiQuotaConfig = {
    ...DEFAULT_AI_QUOTA_CONFIG,
    ...(options?.aiQuotaConfig ?? {}),
  };

  // Signed HttpOnly session cookie + IP quota ledger so page reloads cannot bypass Ask AI limits
  const sessionSecret = process.env.AI_SESSION_SECRET?.trim() || crypto.randomBytes(24).toString("hex");
  const signSid = (sid: string) =>
    crypto.createHmac("sha256", sessionSecret).update(sid).digest("hex").slice(0, 16);

  const resolveQuotaActorKey = (req: express.Request, res?: express.Response): string => {
    const rawCookie = req.headers.cookie ?? "";
    const match = rawCookie.match(/(?:^|;\s*)nl_sid=([a-zA-Z0-9_-]+)\.([a-f0-9]{16})/);
    let sid: string | null = null;
    if (match && signSid(match[1]) === match[2]) {
      sid = match[1];
    }
    if (!sid && res) {
      sid = crypto.randomBytes(12).toString("base64url");
      const sig = signSid(sid);
      res.setHeader(
        "Set-Cookie",
        `nl_sid=${sid}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`
      );
    }
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    return sid ? `${sid}|${ip}` : `ip:${ip}`;
  };

  interface ActorQuotaState {
    minuteTimestamps: number[];
    dayKey: string;
    dayCount: number;
    inFlight: number;
    cooldownUntil: number;
  }

  const actorQuotaMap = new Map<string, ActorQuotaState>();
  const getDayKey = (ts: number) => new Date(ts).toISOString().slice(0, 10);

  const getOrInitActorState = (key: string, now: number): ActorQuotaState => {
    const dayKey = getDayKey(now);
    let st = actorQuotaMap.get(key);
    if (!st) {
      st = { minuteTimestamps: [], dayKey, dayCount: 0, inFlight: 0, cooldownUntil: 0 };
      actorQuotaMap.set(key, st);
    }
    if (st.dayKey !== dayKey) {
      st.dayKey = dayKey;
      st.dayCount = 0;
    }
    st.minuteTimestamps = st.minuteTimestamps.filter((t) => t > now - 60_000);
    return st;
  };

  const buildQuotaSnapshot = (st: ActorQuotaState, now: number) => ({
    minuteUsed: st.minuteTimestamps.length,
    minuteLimit: aiConfig.maxPerMin,
    dayUsed: st.dayCount,
    dayLimit: aiConfig.maxPerDay,
    cooldownRemainingSec: st.cooldownUntil > now ? Math.ceil((st.cooldownUntil - now) / 1000) : 0,
    concurrentActive: st.inFlight > 0,
  });

  // Normalized server-side response cache (cache hits do NOT count against quota)
  const askCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();

  const buildAskCacheKey = (question: string, ctx: Record<string, unknown>): string => {
    const normQ = question.trim().toLowerCase().replace(/\s+/g, " ");
    const treasuryBand = typeof ctx.treasury === "number" ? Math.floor(ctx.treasury / 25) : 0;
    const normCtx = {
      regionId: ctx.regionId,
      tier: ctx.tier,
      cycle: ctx.cycle,
      treasuryBand,
      population: ctx.population,
      workforce: ctx.workforce,
      services: ctx.services,
      transit: ctx.transit,
      roads: ctx.roads,
      upgrades: ctx.upgrades,
      buildings: Array.isArray(ctx.buildings) ? ctx.buildings.length : 0,
      vacant: Array.isArray(ctx.vacantConnectedPlots) ? ctx.vacantConnectedPlots.length : 0,
    };
    return `${normQ}::${JSON.stringify(normCtx)}`;
  };

  router.get("/health", (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  router.get("/ask-town/quota", (req, res) => {
    const now = nowFn();
    const actorKey = resolveQuotaActorKey(req, res);
    const st = getOrInitActorState(actorKey, now);
    res.json(buildQuotaSnapshot(st, now));
  });

  router.post("/dilemma", async (req, res) => {
    const rate = checkRateLimit(req.ip || req.socket.remoteAddress || "unknown");
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSec));
      res.status(429).json({
        error: `Too many World Director requests. Please retry in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    const body = (req.body ?? {}) as {
      topicPrompt?: unknown;
      governor?: unknown;
      region?: unknown;
      focusAdvisor?: unknown;
      conversationHistory?: unknown;
    };

    if (!isValidRegionPayload(body.region)) {
      res.status(400).json({ error: "Invalid or missing region payload." });
      return;
    }
    if (
      !body.governor ||
      typeof body.governor !== "object" ||
      typeof (body.governor as Partial<GovernorProfile>).name !== "string"
    ) {
      res.status(400).json({ error: "Invalid or missing governor payload." });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const governor = body.governor as GovernorProfile;
    const region = body.region;
    const rawTopic = typeof body.topicPrompt === "string" ? body.topicPrompt.trim() : "";
    const cleanTopic =
      rawTopic.slice(0, 600) ||
      `What is the most urgent challenge facing ${region.name} today?`;

    const focusAdvisor: FactionId | "all" =
      body.focusAdvisor === "guild" ||
      body.focusAdvisor === "commons" ||
      body.focusAdvisor === "directorate"
        ? body.focusAdvisor
        : "all";

    const historySlice: CouncilTurnRecord[] = Array.isArray(body.conversationHistory)
      ? (body.conversationHistory as CouncilTurnRecord[])
          .filter(
            (h) =>
              h &&
              (h.role === "governor" || h.role === "director") &&
              typeof h.message === "string"
          )
          .slice(-8)
          .map((h) => ({
            role: h.role,
            focusAdvisor: h.focusAdvisor,
            message: h.message.slice(0, 300),
            day: Number(h.day) || region.dayCount,
          }))
      : [];

    const memorySummary = buildChronicleMemorySummary(region.chronicle ?? []);
    const worldSnapshot = summarizeWorldSnapshot(region);

    const systemInstruction = [
      "You are the World Director of Newleaf, an AI-directed 3D city-governance simulation.",
      "CRITICAL PHILOSOPHY: Never just give a list of advice. Interpret the player's question against the ACTUAL world snapshot (water/power surplus, workforce efficiency, transit capacity, facility levels, chronicle) and create a playable situationâ€”missions with real objectives, dilemmas with concrete trade-offs, and structured world commands.",
      "NEUTRALITY & FAIRNESS RULE:",
      "- Present all 3 advisors (guild, commons, directorate) fairly from their distinct institutional lenses without preaching or treating one ideology as universally right.",
      "- Each advisor must provide a concrete `recommendation` as well as `analysis` and `tradeOffWarning`.",
      "- If focusAdvisor is a specific faction (not 'all'), engage deeply with that advisor's question/lens while still keeping all 3 advisors distinct.",
      "- Reference the Living Chronicle and conversationHistory when prior decisions, completed missions, or failures exist.",
      "STRUCTURED COMMANDS RULE:",
      "- Keep `constructFacility` within the town's actual cash and water/power surplus (use 'none' if budget or utilities cannot afford immediate construction, and issue a mission instead).",
      "- Support `missionObjectiveType`: build_facility, env_at_least, env_at_most, metric_at_least (with missionTargetMetricKey), or upgrade_at_least (with missionTargetUpgradeKey).",
      "- Provide `missionFollowUpTopic` on missions so completed missions naturally chain into the next civic question.",
      "- Return strictly 3 advisors (guild, commons, directorate) and 3 distinct options (A, B, C).",
    ].join("\n");

    const prompt = JSON.stringify({
      governor: {
        name: governor.name.slice(0, 80),
        title: (governor.title || "Governor").slice(0, 80),
        principle: governor.principle,
      },
      focusAdvisor,
      conversationHistory: historySlice,
      worldSnapshot,
      chronicleMemory: memorySummary,
      playerInput: cleanTopic,
    });

    for (const model of GEMINI_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: worldDirectorSchema,
          },
        });

        const raw = response.text?.trim();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (
          !Array.isArray(parsed.options) ||
          parsed.options.length < 3 ||
          !Array.isArray(parsed.advisors) ||
          parsed.advisors.length < 3
        ) {
          continue;
        }

        res.json(parsed);
        return;
      } catch (err) {
        console.warn(
          `[api/dilemma] Model ${model} failed:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    res.status(502).json({
      error: "All Gemini models failed to generate a World Director response.",
    });
  });

  const askTownSchema = {
    type: "object",
    properties: {
      answer: { type: "string" },
      problems: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            detail: { type: "string" },
            row: { type: "integer" },
            col: { type: "integer" },
            suggestedFacility: { type: "string" },
          },
          required: ["title", "detail"],
        },
      },
      opportunities: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            detail: { type: "string" },
            row: { type: "integer" },
            col: { type: "integer" },
            suggestedFacility: { type: "string" },
          },
          required: ["title", "detail"],
        },
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            rationale: { type: "string" },
            priority: {
              type: "string",
              enum: ["critical", "high", "medium", "low"],
            },
            actionKind: {
              type: "string",
              enum: [
                "focus_parcel",
                "preview_build",
                "hire_staff",
                "buy_bus",
                "upgrade_roads",
                "upgrade_district",
                "upgrade_facility",
              ],
            },
            row: { type: "integer" },
            col: { type: "integer" },
            suggestedFacility: { type: "string" },
            upgradeCategory: {
              type: "string",
              enum: ["infrastructure", "transit", "workers"],
            },
          },
          required: ["title", "rationale", "priority", "actionKind"],
        },
      },
    },
    required: ["answer", "problems", "opportunities", "recommendations"],
  };

  router.post("/ask-town", async (req, res) => {
    const now = nowFn();
    const actorKey = resolveQuotaActorKey(req, res);
    const st = getOrInitActorState(actorKey, now);

    const body = (req.body ?? {}) as {
      question?: unknown;
      context?: unknown;
    };

    const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
    if (!question) {
      res.status(400).json({ error: "Missing or invalid question.", quota: buildQuotaSnapshot(st, now) });
      return;
    }
    if (
      !body.context ||
      typeof body.context !== "object" ||
      typeof (body.context as { regionName?: unknown }).regionName !== "string"
    ) {
      res.status(400).json({
        error: "Invalid or missing grounded town context.",
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    const ctxObj = body.context as Record<string, unknown>;
    const cacheKey = buildAskCacheKey(question, ctxObj);
    const cachedHit = askCache.get(cacheKey);
    if (cachedHit && cachedHit.expiresAt > now) {
      res.json({
        ...cachedHit.payload,
        cached: true,
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    if (st.inFlight >= aiConfig.maxConcurrent) {
      res.status(429).json({
        error: "An Ask My Town AI query is already in progress. Please wait.",
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    if (st.cooldownUntil > now) {
      const waitSec = Math.ceil((st.cooldownUntil - now) / 1000);
      res.setHeader("Retry-After", String(waitSec));
      res.status(429).json({
        error: `AI advisor is cooling down after a service error. Retry in ${waitSec}s (deterministic analysis stays available).`,
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    if (st.minuteTimestamps.length >= aiConfig.maxPerMin) {
      const oldest = st.minuteTimestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `AI limit reached (${aiConfig.maxPerMin}/min). Retry in ${retryAfterSec}s or use instant Town Pulse & Local Analysis.`,
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    if (st.dayCount >= aiConfig.maxPerDay) {
      res.status(429).json({
        error: `Daily AI advisor cap reached (${aiConfig.maxPerDay}/day). Instant Town Pulse, What-if & Local Q&A stay unlimited.`,
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured on the server.",
        quota: buildQuotaSnapshot(st, now),
      });
      return;
    }

    const systemInstruction = [
      "You are Ask My Town, the grounded municipal advisor for the Newleaf city simulation.",
      "STRICT GROUNDING RULES:",
      "- Use ONLY buildings, facilities, population, roads, treasury, and vacantConnectedPlots explicitly listed in the provided town JSON.",
      "- NEVER invent buildings, statistics, resources, or parcel coordinates.",
      "- Reference row and col as 0-indexed integers in JSON fields when recommending a real plot from vacantConnectedPlots or buildings.",
      "- Never claim to mutate money, population, or grid state directly; propose validated actionKinds instead.",
      "- Keep answer concise (2-4 sentences), factual, and actionable.",
    ].join("\n");

    const promptPayload = JSON.stringify({
      question,
      townState: body.context,
    });

    st.inFlight++;
    try {
      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        system_instruction: systemInstruction,
        input: promptPayload,
        store: false,
        generation_config: {
          max_output_tokens: aiConfig.maxOutputTokens,
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: askTownSchema,
        },
      });

      const rawText = interaction.output_text?.trim() || "";
      if (!rawText) {
        st.cooldownUntil = nowFn() + aiConfig.failureCooldownMs;
        res.status(502).json({
          error: "Empty response from Gemini Interactions API.",
          quota: buildQuotaSnapshot(st, nowFn()),
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (typeof parsed.answer !== "string") {
        st.cooldownUntil = nowFn() + aiConfig.failureCooldownMs;
        res.status(502).json({
          error: "Malformed Ask My Town response.",
          quota: buildQuotaSnapshot(st, nowFn()),
        });
        return;
      }

      const doneNow = nowFn();
      st.minuteTimestamps.push(doneNow);
      st.dayCount++;

      if (askCache.size >= 80) {
        const firstKey = askCache.keys().next().value;
        if (firstKey) askCache.delete(firstKey);
      }
      askCache.set(cacheKey, {
        expiresAt: doneNow + aiConfig.cacheTtlMs,
        payload: parsed,
      });

      res.json({
        ...parsed,
        cached: false,
        quota: buildQuotaSnapshot(st, doneNow),
      });
    } catch {
      const failNow = nowFn();
      st.cooldownUntil = failNow + aiConfig.failureCooldownMs;
      res.status(502).json({
        error: "Ask My Town AI temporarily unavailable. Using deterministic local analysis.",
        quota: buildQuotaSnapshot(st, failNow),
      });
    } finally {
      st.inFlight = Math.max(0, st.inFlight - 1);
    }
  });

  return router;
}

export function createApp(options?: {
  maxRequestsPerMinute?: number;
  geminiClientFactory?: () => GoogleGenAI | null;
  aiQuotaConfig?: Partial<AiQuotaConfig>;
  nowFn?: () => number;
}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", createDilemmaRouter(options));
  return app;
}

const app = createApp();
export default app;

if (process.env.VERCEL) {
  const distDir = path.join(__dirname, "dist");
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) {
      next();
      return;
    }

    const relativePath = req.path === "/" ? "index.html" : req.path.slice(1);
    res.sendFile(relativePath, { root: distDir }, (error) => {
      if (!error) return;
      if (path.extname(relativePath)) {
        next(error);
        return;
      }
      res.sendFile("index.html", { root: distDir }, next);
    });
  });
}

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        res.sendFile(path.join(distDir, "index.html"));
        return;
      }
      next();
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

