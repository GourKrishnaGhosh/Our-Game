import { GoogleGenAI, Type } from "@google/genai";

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}
interface ApiResponse {
  status(code: number): ApiResponse;
  json(value: unknown): void;
}
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 20;
const requestTimes = new Map<string, number[]>();

function getClientIp(req: ApiRequest): string {
  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress ?? "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (requestTimes.get(ip) ?? []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    requestTimes.set(ip, recent);
    return true;
  }
  recent.push(now);
  requestTimes.set(ip, recent);
  return false;
}

const weatherValues = ["clear", "cloudy", "rain", "storm", "heatwave", "smog"] as const;
const clamp = (value: unknown, min: number, max: number, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    question: { type: Type.STRING },
    councilContext: { type: Type.STRING },
    chronicleEcho: { type: Type.STRING },
    options: {
      type: Type.ARRAY,
      minItems: 3,
      maxItems: 3,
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
          worldEffects: {
            type: Type.OBJECT,
            properties: {
              weather: { type: Type.STRING, enum: [...weatherValues] },
              weatherDays: { type: Type.NUMBER },
              pollution: { type: Type.NUMBER },
              waterSecurity: { type: Type.NUMBER },
              greenery: { type: Type.NUMBER },
              cleanliness: { type: Type.NUMBER },
              energySecurity: { type: Type.NUMBER },
              floodRisk: { type: Type.NUMBER },
              publicHealth: { type: Type.NUMBER },
            },
            required: ["weather", "weatherDays", "pollution", "waterSecurity", "greenery", "cleanliness", "energySecurity", "floodRisk", "publicHealth"],
          },
        },
        required: ["id", "stanceLabel", "summary", "advisorPushback", "consequenceSummary", "cashDelta", "reputationDelta", "momentumDelta", "stabilityDelta", "trustDelta", "guildLoyaltyDelta", "commonsLoyaltyDelta", "directorateLoyaltyDelta", "worldEffects"],
      },
    },
  },
  required: ["question", "councilContext", "options"],
};

function fallback(body: any) {
  const prompt = typeof body.topicPrompt === "string" ? body.topicPrompt : "How should the town develop?";
  const region = body.region ?? {};
  const aggressive = {
    weather: "smog", weatherDays: 2, pollution: 12, waterSecurity: -5, greenery: -9,
    cleanliness: -7, energySecurity: -4, floodRisk: 7, publicHealth: -8,
  };
  const protective = {
    weather: "clear", weatherDays: 2, pollution: -6, waterSecurity: 5, greenery: 9,
    cleanliness: 7, energySecurity: 5, floodRisk: -5, publicHealth: 8,
  };
  const measured = {
    weather: "cloudy", weatherDays: 1, pollution: -2, waterSecurity: 2, greenery: 3,
    cleanliness: 2, energySecurity: 2, floodRisk: -2, publicHealth: 3,
  };
  const option = (id: "A" | "B" | "C", stanceLabel: string, worldEffects: any, deltas: any) => ({
    id, stanceLabel, summary: deltas.summary, advisorPushback: deltas.pushback,
    consequenceSummary: deltas.consequence, pillarDelta: deltas.pillars,
    factionDelta: deltas.factions, worldEffects,
  });
  return {
    id: `fallback_${Date.now()}`, question: prompt,
    councilContext: `The council is reviewing the current condition of ${region.name ?? "your town"} and the consequences of your proposal.`,
    chronicleEcho: null,
    options: [
      option("A", "Rapid expansion", aggressive, {
        summary: "Approve rapid industrial and commercial expansion.",
        pushback: "The Commons warns that pollution, water pressure and public health may deteriorate.",
        consequence: "Faster momentum and income, but worsening environmental conditions.",
        pillars: { cash: -100, reputation: 7, momentum: 12, stability: -6, trust: -8 },
        factions: { guild: 10, commons: -12, directorate: -4 },
      }),
      option("B", "Clean and resilient development", protective, {
        summary: "Prioritize parks, clean transport, water security and maintenance.",
        pushback: "The Guild warns that slower permits may delay near-term growth.",
        consequence: "Improves public health and environmental resilience, at a short-term cost.",
        pillars: { cash: -160, reputation: 10, momentum: -3, stability: 9, trust: 12 },
        factions: { guild: -5, commons: 12, directorate: 8 },
      }),
      option("C", "Measured pilot programme", measured, {
        summary: "Test a limited project, monitor outcomes and scale only if it succeeds.",
        pushback: "All factions want clear success criteria and a firm review date.",
        consequence: "Smaller immediate gains with balanced environmental improvement.",
        pillars: { cash: -65, reputation: 5, momentum: 4, stability: 5, trust: 5 },
        factions: { guild: 3, commons: 4, directorate: 5 },
      }),
    ],
    source: "fallback",
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (isRateLimited(getClientIp(req))) {
    return res.status(429).json({ error: "Too many World Director requests. Please wait before trying again." });
  }
  const body = req.body && typeof req.body === "object" ? req.body as Record<string, any> : {};
  if (typeof body.topicPrompt !== "string" || !body.topicPrompt.trim()) {
    return res.status(400).json({ error: "A town decision or question is required." });
  }
  const safeFallback = fallback(body);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(200).json(safeFallback);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = JSON.stringify({
      playerQuestion: body.topicPrompt.slice(0, 1200),
      governor: body.governor,
      currentTownState: body.region,
    });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        systemInstruction: [
          "You are the World Director for The War Room, a persistent town governance simulation.",
          "Understand the player's actual question in the context of the supplied town state and prior decisions.",
          "Return exactly three genuinely distinct, actionable policy choices: A ambitious, B public-interest/resilience, C measured compromise.",
          "Every choice must include plausible short-term and second-order consequences, numeric pillar and faction deltas, and worldEffects.",
          "worldEffects are DELTAS, not absolute values. Numeric deltas must stay between -20 and +20. They affect pollution, water security, greenery, cleanliness, energy security, flood risk and public health (0-100 metrics).",
          "Choose weather as a temporary simulated environmental consequence: clear, cloudy, rain, storm, heatwave or smog. Set weatherDays between 1 and 3. Do not claim that a policy literally controls real-world weather; it changes the game's simulated environmental conditions.",
          "Bad externalities should have visible costs. Industrial shortcuts may increase pollution and flood risk; clean transport, trees, drainage and maintenance may improve environmental metrics. Match effects to the actual decision, not a fixed template.",
          "Do not apply arbitrary effects unrelated to the player's question. Keep cash deltas within -500..500, reputation within -10..15, and all other pillar/faction deltas within -20..20.",
          "Use the current town metrics, upgrades, factions, environment and chronicle. Reference earlier decisions when relevant.",
          "Write concise, clear English. Output only the required structured JSON.",
        ].join("\n"),
        responseMimeType: "application/json",
        responseSchema,
      },
    });
    const raw = response.text?.trim();
    if (!raw) return res.status(200).json(safeFallback);
    const parsed = JSON.parse(raw) as any;
    if (!Array.isArray(parsed.options) || parsed.options.length !== 3) return res.status(200).json(safeFallback);
    const options = (["A", "B", "C"] as const).map((id, index) => {
      const source = parsed.options.find((item: any) => item.id === id) ?? parsed.options[index];
      const fallbackOption = safeFallback.options[index];
      const rawEffects = source.worldEffects ?? {};
      const weather = weatherValues.includes(rawEffects.weather) ? rawEffects.weather : fallbackOption.worldEffects.weather;
      return {
        id,
        stanceLabel: String(source.stanceLabel ?? fallbackOption.stanceLabel).slice(0, 100),
        summary: String(source.summary ?? fallbackOption.summary).slice(0, 280),
        advisorPushback: String(source.advisorPushback ?? fallbackOption.advisorPushback).slice(0, 280),
        consequenceSummary: String(source.consequenceSummary ?? fallbackOption.consequenceSummary).slice(0, 280),
        pillarDelta: {
          cash: clamp(source.cashDelta, -500, 500),
          reputation: clamp(source.reputationDelta, -10, 15),
          momentum: clamp(source.momentumDelta, -20, 20),
          stability: clamp(source.stabilityDelta, -20, 20),
          trust: clamp(source.trustDelta, -20, 20),
        },
        factionDelta: {
          guild: clamp(source.guildLoyaltyDelta, -20, 20),
          commons: clamp(source.commonsLoyaltyDelta, -20, 20),
          directorate: clamp(source.directorateLoyaltyDelta, -20, 20),
        },
        worldEffects: {
          weather,
          weatherDays: clamp(rawEffects.weatherDays, 1, 3, 2),
          pollution: clamp(rawEffects.pollution, -20, 20),
          waterSecurity: clamp(rawEffects.waterSecurity, -20, 20),
          greenery: clamp(rawEffects.greenery, -20, 20),
          cleanliness: clamp(rawEffects.cleanliness, -20, 20),
          energySecurity: clamp(rawEffects.energySecurity, -20, 20),
          floodRisk: clamp(rawEffects.floodRisk, -20, 20),
          publicHealth: clamp(rawEffects.publicHealth, -20, 20),
        },
      };
    });
    return res.status(200).json({
      id: `world_director_${Date.now()}`,
      question: String(parsed.question ?? safeFallback.question).slice(0, 1200),
      councilContext: String(parsed.councilContext ?? safeFallback.councilContext).slice(0, 1200),
      chronicleEcho: typeof parsed.chronicleEcho === "string" ? parsed.chronicleEcho.slice(0, 600) : null,
      options,
      source: "gemini",
    });
  } catch {
    return res.status(200).json(safeFallback);
  }
}
