import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type {
  ChronicleEntry,
  CityRegionState,
  GovernorProfile,
} from "./src/types/city.ts";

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
            enum: ["build_facility", "env_at_least", "env_at_most", "metric_at_least"],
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
          missionTargetValue: { type: Type.NUMBER, nullable: true },
          missionDurationDays: { type: Type.NUMBER, nullable: true },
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
  let unlockedPlots = 0;
  let emptyUnlockedPlots = 0;

  for (const b of region.grid ?? []) {
    if (!b.unlocked) continue;
    unlockedPlots++;
    if (!b.facility || b.facility === "none") {
      if (b.quarter !== "civic_square") emptyUnlockedPlots++;
    } else {
      facilityCounts[b.facility] = (facilityCounts[b.facility] ?? 0) + 1;
    }
  }

  return {
    id: region.id,
    name: region.name,
    tier: region.tier,
    day: region.dayCount,
    metrics: region.metrics,
    environment: region.environment,
    population: region.population,
    services: region.services,
    upgrades: region.upgrades,
    factions: {
      guild: { name: region.factions.guild.name, loyalty: region.factions.guild.loyalty, resistance: region.factions.guild.resistance },
      commons: { name: region.factions.commons.name, loyalty: region.factions.commons.loyalty, resistance: region.factions.commons.resistance },
      directorate: { name: region.factions.directorate.name, loyalty: region.factions.directorate.loyalty, resistance: region.factions.directorate.resistance },
    },
    spatialSummary: {
      unlockedPlots,
      emptyUnlockedPlots,
      facilityCounts,
    },
    activeMissions: (region.missions ?? [])
      .filter((m) => m.status === "active")
      .map((m) => ({ title: m.title, objective: m.objective.label, deadlineDay: m.deadlineDay })),
    completedMissionCount: (region.missions ?? []).filter((m) => m.status === "completed").length,
    failedMissionCount: (region.missions ?? []).filter((m) => m.status === "failed").length,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/dilemma", async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const body = (req.body ?? {}) as {
      topicPrompt?: string;
      governor?: GovernorProfile;
      region?: CityRegionState;
    };

    if (!body.region || !body.governor) {
      res.status(400).json({ error: "Missing governor or region payload." });
      return;
    }

    const { governor, region } = body;
    const cleanTopic =
      (body.topicPrompt ?? "").trim() ||
      `What is the most urgent challenge facing ${region.name} today?`;

    const memorySummary = buildChronicleMemorySummary(region.chronicle ?? []);
    const worldSnapshot = summarizeWorldSnapshot(region);

    const systemInstruction = [
      "You are the World Director of The War Room, an AI-directed 3D city-governance simulation.",
      "CRITICAL PHILOSOPHY: Never just give a list of advice. Interpret the player's question against the ACTUAL world snapshot and create a playable situation—missions with real facility/environmental objectives, dilemmas with real trade-offs, and structured world commands.",
      "NEUTRALITY & FAIRNESS RULE:",
      "- Present all 3 advisors (guild, commons, directorate) fairly from their distinct institutional lenses without preaching or treating one ideology as universally right.",
      "- Show concrete benefits, costs, and second-order risks for every option.",
      "- Reference the Living Chronicle when prior decisions, completed missions, or failures exist.",
      "STRUCTURED COMMANDS RULE:",
      "- When the player asks about improving quality of life, health, pollution, water, housing, jobs, energy, or transit, at least 1-2 options should launch a real playable mission (`missionTitle`, `missionCategory`, `missionSummary`, `missionObjectiveType`, `missionTargetFacility` or `missionTargetEnvKey`, `missionTargetValue`, `missionDurationDays`) OR construct a concrete facility (`constructFacility`) within the town's actual budget.",
      "- Return strictly 3 advisors (guild, commons, directorate) and 3 distinct options (A, B, C).",
    ].join("\n");

    const prompt = JSON.stringify({
      governor,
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
        if (!Array.isArray(parsed.options) || parsed.options.length < 3) continue;

        res.json(parsed);
        return;
      } catch (err) {
        console.warn(`[api/dilemma] Model ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    res.status(502).json({ error: "All Gemini models failed to generate a World Director response." });
  });

  app.post("/api/scenario", async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
      return;
    }

    const body = (req.body ?? {}) as { dilemma?: string };
    const normalized = (body.dilemma ?? "").trim();
    if (!normalized) {
      res.status(400).json({ error: "Missing dilemma text." });
      return;
    }

    const prompt = `You are designing a 3-district Kurzgesagt-style 3D dilemma tycoon scenario in English for: "${normalized}".
Return ONLY valid JSON matching this exact shape (no markdown):
{
  "palette": {
    "baseGround": "#hex",
    "shadowTone": "#hex",
    "balancedAccent": "#hex",
    "tensionAccent": "#hex",
    "hazardColor": "#hex",
    "skylineGlow": "#hex",
    "fogColor": "#hex"
  },
  "d1Question": "sharp opening question",
  "d1A": "grounded choice A label",
  "d1B": "risky/fast choice B label",
  "d2Question": "midtown trade-off question",
  "d2A": "grounded choice A label",
  "d2B": "risky/fast choice B label",
  "d3Question": "final skyline commitment question",
  "d3A": "grounded choice A label",
  "d3B": "risky/fast choice B label",
  "holdingConclusion": "concise verdict on what holds up",
  "hiddenTradeOff": "key trade-off to watch",
  "nextStep": "concrete immediate next step"
}`;

    for (const model of GEMINI_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: "application/json" },
        });

        const raw = response.text?.trim();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        res.json(parsed);
        return;
      } catch (err) {
        console.warn(`[api/scenario] Model ${model} failed:`, err instanceof Error ? err.message : err);
      }
    }

    res.status(502).json({ error: "All Gemini models failed to generate a scenario." });
  });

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

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
