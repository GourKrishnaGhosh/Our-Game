import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type {
  ChronicleEntry,
  CityRegionState,
  CoreMetrics,
  FactionId,
  GovernorProfile,
} from "../types/city";

export interface DilemmaOption {
  id: "A" | "B" | "C";
  stanceLabel: string;
  summary: string;
  advisorPushback: string;
  consequenceSummary: string;
  pillarDelta: Partial<CoreMetrics>;
  factionDelta: Partial<Record<FactionId, number>>;
  erectsMonument?: {
    title: string;
    inscription: string;
  };
}

export interface GeneratedDilemma {
  id: string;
  question: string;
  councilContext: string;
  chronicleEcho: string | null;
  options: [DilemmaOption, DilemmaOption, DilemmaOption];
  source: "gemini" | "fallback";
}

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-2.5-flash",
];

const dilemmaSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    question: { type: Type.STRING },
    councilContext: { type: Type.STRING },
    chronicleEcho: { type: Type.STRING, nullable: true },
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
        ],
      },
    },
  },
  required: ["question", "councilContext", "options"],
};

// Browser bundles are public: never read a provider secret from Vite env here.
// AI generation stays on the deterministic fallback until a server-side proxy is added.
function getApiKey(): undefined {
  return undefined;
}

function buildChronicleMemorySummary(chronicle: ChronicleEntry[]): string {
  if (chronicle.length === 0) {
    return "No prior decrees recorded in this city yet.";
  }
  return chronicle
    .slice(0, 5)
    .map(
      (item, idx) =>
        `#${idx + 1} (Day ${item.day}): Question "${item.question}" -> Chose "${item.chosenStance}" (${item.consequenceSummary})`
    )
    .join(" | ");
}

export function buildFallbackDilemma(
  topicPrompt: string,
  governor: GovernorProfile,
  region: CityRegionState
): GeneratedDilemma {
  const cleanTopic =
    topicPrompt.trim() ||
    `How should ${region.name} balance expansion speed, citizen trust, and structural stability?`;

  const lastEntry = region.chronicle[0];
  const chronicleEcho = lastEntry
    ? `Living Chronicle recalls Day ${lastEntry.day}: you chose "${lastEntry.chosenStance}" on "${lastEntry.question.slice(0, 54)}".`
    : null;

  const guildStrike = region.factions.guild.resistance === "construction_strike";

  return {
    id: `dilemma_${Date.now()}`,
    question: cleanTopic,
    councilContext: guildStrike
      ? `The ${region.factions.guild.name} is pressing leverage while ${region.factions.commons.name} and ${region.factions.directorate.name} watch every trade-off.`
      : `${governor.name} (${governor.title}), your council—${region.factions.guild.name}, ${region.factions.commons.name}, and ${region.factions.directorate.name}—demands a binding ruling.`,
    chronicleEcho,
    options: [
      {
        id: "A",
        stanceLabel: "Guild-Backed Expansion",
        summary: "Accelerate visible construction and commercial permits now.",
        advisorPushback:
          "The Commons warns rising costs and crowded lanes will erode everyday trust.",
        consequenceSummary:
          "Boosts Momentum & Guild loyalty; strains Trust and short-term cash.",
        pillarDelta: {
          cash: guildStrike ? -180 : -110,
          reputation: 8,
          momentum: 12,
          stability: -5,
          trust: -7,
        },
        factionDelta: {
          guild: 12,
          commons: -8,
          directorate: -3,
        },
      },
      {
        id: "B",
        stanceLabel: "Commons & Stability Charter",
        summary: "Protect public spaces, fair transit, and maintenance reserves first.",
        advisorPushback:
          "The Guild argues slow permits stall growth and delay commercial returns.",
        consequenceSummary:
          "Strengthens Trust, Stability & Commons/Directorate backing; slows near-term growth.",
        pillarDelta: {
          cash: -90,
          reputation: 10,
          momentum: -4,
          stability: 10,
          trust: 12,
        },
        factionDelta: {
          guild: -8,
          commons: 12,
          directorate: 8,
        },
        erectsMonument: {
          title: `Charter of ${region.name}`,
          inscription: `Signed by ${governor.name}: stability and public trust before shortcuts.`,
        },
      },
      {
        id: "C",
        stanceLabel: "Measured Pilot & Audit",
        summary: "Run a staged test with clear stop-loss rules before full rollout.",
        advisorPushback:
          "Every faction pushes for fuller commitment rather than half-measures.",
        consequenceSummary:
          "Balanced incremental gains in Stability and Reputation with low shock.",
        pillarDelta: {
          cash: -50,
          reputation: 7,
          momentum: 5,
          stability: 6,
          trust: 5,
        },
        factionDelta: {
          guild: 3,
          commons: 4,
          directorate: 5,
        },
      },
    ],
    source: "fallback",
  };
}

export async function generateCouncilDilemma(
  topicPrompt: string,
  governor: GovernorProfile,
  region: CityRegionState
): Promise<GeneratedDilemma> {
  const fallback = buildFallbackDilemma(topicPrompt, governor, region);
  const apiKey = getApiKey();
  if (!apiKey) {
    return fallback;
  }

  const ai = new GoogleGenAI({ apiKey });
  const memorySummary = buildChronicleMemorySummary(region.chronicle);

  const systemInstruction = [
    "You are the Adversarial Council of The Living Realm, a high-stakes city-tycoon and decision-stress-testing simulation.",
    "Never flatter the player. Reference the Living Chronicle when prior decisions exist, highlight contradictions or past promises, and create meaningful tension across three factions:",
    `1. Guild (${region.factions.guild.name}) — loyalty ${region.factions.guild.loyalty}/100, resistance: ${region.factions.guild.resistance}`,
    `2. Commons (${region.factions.commons.name}) — loyalty ${region.factions.commons.loyalty}/100, resistance: ${region.factions.commons.resistance}`,
    `3. Directorate (${region.factions.directorate.name}) — loyalty ${region.factions.directorate.loyalty}/100, resistance: ${region.factions.directorate.resistance}`,
    "Return strictly 3 distinct options (A, B, C) with realistic trade-offs.",
  ].join("\n");

  const prompt = JSON.stringify({
    governor,
    region: {
      id: region.id,
      name: region.name,
      tier: region.tier,
      day: region.dayCount,
      metrics: region.metrics,
    },
    chronicleMemory: memorySummary,
    requestedTopic: fallback.question,
  });

  for (const model of GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: dilemmaSchema,
        },
      });

      const raw = response.text?.trim();
      if (!raw) continue;

      const parsed = JSON.parse(raw) as {
        question?: string;
        councilContext?: string;
        chronicleEcho?: string | null;
        options?: Array<{
          id: "A" | "B" | "C";
          stanceLabel: string;
          summary: string;
          advisorPushback: string;
          consequenceSummary: string;
          cashDelta?: number;
          reputationDelta?: number;
          momentumDelta?: number;
          stabilityDelta?: number;
          trustDelta?: number;
          guildLoyaltyDelta?: number;
          commonsLoyaltyDelta?: number;
          directorateLoyaltyDelta?: number;
          monumentTitle?: string | null;
          monumentInscription?: string | null;
        }>;
      };

      if (!parsed.options || parsed.options.length < 3) continue;

      const mappedOptions = (["A", "B", "C"] as const).map((optId, idx) => {
        const src = parsed.options?.find((o) => o.id === optId) ?? parsed.options?.[idx];
        const baseOpt = fallback.options[idx];
        if (!src) return baseOpt;

        const option: DilemmaOption = {
          id: optId,
          stanceLabel: src.stanceLabel || baseOpt.stanceLabel,
          summary: src.summary || baseOpt.summary,
          advisorPushback: src.advisorPushback || baseOpt.advisorPushback,
          consequenceSummary: src.consequenceSummary || baseOpt.consequenceSummary,
          pillarDelta: {
            cash: typeof src.cashDelta === "number" ? Math.round(src.cashDelta) : baseOpt.pillarDelta.cash,
            reputation:
              typeof src.reputationDelta === "number"
                ? Math.round(src.reputationDelta)
                : baseOpt.pillarDelta.reputation,
            momentum:
              typeof src.momentumDelta === "number"
                ? Math.round(src.momentumDelta)
                : baseOpt.pillarDelta.momentum,
            stability:
              typeof src.stabilityDelta === "number"
                ? Math.round(src.stabilityDelta)
                : baseOpt.pillarDelta.stability,
            trust:
              typeof src.trustDelta === "number" ? Math.round(src.trustDelta) : baseOpt.pillarDelta.trust,
          },
          factionDelta: {
            guild:
              typeof src.guildLoyaltyDelta === "number"
                ? Math.round(src.guildLoyaltyDelta)
                : baseOpt.factionDelta.guild,
            commons:
              typeof src.commonsLoyaltyDelta === "number"
                ? Math.round(src.commonsLoyaltyDelta)
                : baseOpt.factionDelta.commons,
            directorate:
              typeof src.directorateLoyaltyDelta === "number"
                ? Math.round(src.directorateLoyaltyDelta)
                : baseOpt.factionDelta.directorate,
          },
        };

        if (src.monumentTitle && src.monumentInscription) {
          option.erectsMonument = {
            title: src.monumentTitle,
            inscription: src.monumentInscription,
          };
        }

        return option;
      }) as [DilemmaOption, DilemmaOption, DilemmaOption];

      return {
        id: `dilemma_${Date.now()}`,
        question: parsed.question || fallback.question,
        councilContext: parsed.councilContext || fallback.councilContext,
        chronicleEcho:
          typeof parsed.chronicleEcho === "string"
            ? parsed.chronicleEcho
            : fallback.chronicleEcho,
        options: mappedOptions,
        source: "gemini",
      };
    } catch {
      // Try next model in waterfall
    }
  }

  return fallback;
}
