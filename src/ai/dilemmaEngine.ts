import type {
  CityRegionState,
  CoreMetrics,
  FactionId,
  GovernorProfile,
  WorldEffectDelta,
} from "../types/city";

export interface DilemmaOption {
  id: "A" | "B" | "C";
  stanceLabel: string;
  summary: string;
  advisorPushback: string;
  consequenceSummary: string;
  pillarDelta: Partial<CoreMetrics>;
  factionDelta: Partial<Record<FactionId, number>>;
  worldEffects?: WorldEffectDelta;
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
        worldEffects: { weather: "smog", weatherDays: 2, pollution: 10, waterSecurity: -4, greenery: -8, cleanliness: -6, energySecurity: -3, floodRisk: 5, publicHealth: -6 },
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
        worldEffects: { weather: "clear", weatherDays: 2, pollution: -5, waterSecurity: 4, greenery: 8, cleanliness: 7, energySecurity: 4, floodRisk: -4, publicHealth: 7 },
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
        worldEffects: { weather: "cloudy", weatherDays: 1, pollution: -2, waterSecurity: 2, greenery: 3, cleanliness: 2, energySecurity: 2, floodRisk: -2, publicHealth: 3 },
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
  try {
    const response = await fetch("/api/world-director", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: fallback.question,
        governor,
        region: {
          id: region.id,
          name: region.name,
          tier: region.tier,
          dayCount: region.dayCount,
          metrics: region.metrics,
          upgrades: region.upgrades,
          factions: region.factions,
          environment: region.environment,
          chronicle: region.chronicle.slice(0, 5),
        },
      }),
    });
    if (!response.ok) return fallback;
    const payload = await response.json() as Partial<GeneratedDilemma>;
    if (
      typeof payload.question !== "string" ||
      !Array.isArray(payload.options) ||
      payload.options.length !== 3
    ) return fallback;

    const options = (["A", "B", "C"] as const).map((id, index) => {
      const candidate = payload.options?.find((item) => item.id === id) ?? payload.options?.[index];
      const base = fallback.options[index];
      if (!candidate || typeof candidate.stanceLabel !== "string") return base;
      const worldEffects = candidate.worldEffects && typeof candidate.worldEffects === "object"
        ? candidate.worldEffects
        : base.worldEffects;
      return {
        ...base,
        ...candidate,
        id,
        worldEffects,
        pillarDelta: candidate.pillarDelta ?? base.pillarDelta,
        factionDelta: candidate.factionDelta ?? base.factionDelta,
      };
    }) as [DilemmaOption, DilemmaOption, DilemmaOption];

    return {
      id: typeof payload.id === "string" ? payload.id : `dilemma_${Date.now()}`,
      question: payload.question,
      councilContext: typeof payload.councilContext === "string" ? payload.councilContext : fallback.councilContext,
      chronicleEcho: typeof payload.chronicleEcho === "string" ? payload.chronicleEcho : fallback.chronicleEcho,
      options,
      source: payload.source === "fallback" ? "fallback" : "gemini",
    };
  } catch {
    return fallback;
  }
}
