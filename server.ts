import express from "express";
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
import { createCouncilService, type CouncilServiceConfig } from "./server/councilService.ts";
import { getSessionSecretStatus } from "./server/security.ts";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"] as const;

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
        `#${idx + 1} [Day ${item.day} · ${item.kind}]: "${item.question}" -> "${item.chosenStance}" (${item.consequenceSummary})`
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
}) {
  const router = express.Router();
  const checkRateLimit = createRateLimiter(options?.maxRequestsPerMinute ?? 18, 60_000);
  const getAiClient = options?.geminiClientFactory ?? createGeminiClient;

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
      "You are the World Director of The War Room, an AI-directed 3D city-governance simulation.",
      "CRITICAL PHILOSOPHY: Never just give a list of advice. Interpret the player's question against the ACTUAL world snapshot (water/power surplus, workforce efficiency, transit capacity, facility levels, chronicle) and create a playable situation—missions with real objectives, dilemmas with concrete trade-offs, and structured world commands.",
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

  return router;
}

export function createCouncilRouter(options?: CouncilServiceConfig) {
  const router = express.Router();
  const service = createCouncilService(options);

  router.get("/challenge", (_req, res) => {
    res.json(service.issueChallenge());
  });

  router.post("/session", (req, res) => {
    void service.initSession(req, res);
  });

  router.post("/turn", (req, res) => {
    void service.turn(req, res);
  });

  router.post("/deliberate", (req, res) => {
    void service.deliberate(req, res);
  });

  router.post("/resolve", (req, res) => {
    void service.resolve(req, res);
  });

  router.post("/narrate", (req, res) => {
    void service.narrate(req, res);
  });

  router.get("/status", (_req, res) => {
    res.json(service.getLimitsSummary());
  });

  return router;
}

export function createApp(options?: {
  maxRequestsPerMinute?: number;
  geminiClientFactory?: () => GoogleGenAI | null;
  council?: CouncilServiceConfig;
}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/council", createCouncilRouter({
    geminiClientFactory: options?.geminiClientFactory,
    ...options?.council,
  }));
  app.use("/api", createDilemmaRouter(options));
  return app;
}

async function startServer() {
  const secretStatus = getSessionSecretStatus();
  if (!secretStatus.configured) {
    if (process.env.NODE_ENV === "production") {
      console.error(`[security] WARNING: ${secretStatus.warning}`);
    } else {
      console.info(`[security] ${secretStatus.warning}`);
    }
  }

  const app = createApp();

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
