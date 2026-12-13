import type {
  CityRegionState,
  CoreMetrics,
  EnvironmentState,
  FacilityType,
  FactionId,
  GovernorProfile,
  MissionCategory,
  MissionConditionType,
  WeatherType,
  WorldCommand,
} from "../types/city";

export interface AdvisorPerspective {
  factionId: FactionId;
  advisorName: string;
  stance: "support" | "cautious" | "oppose";
  analysis: string;
  tradeOffWarning: string;
  recommendation: string;
}

export interface DilemmaOption {
  id: "A" | "B" | "C";
  stanceLabel: string;
  summary: string;
  advisorPushback: string;
  consequenceSummary: string;
  pillarDelta: Partial<CoreMetrics>;
  factionDelta: Partial<Record<FactionId, number>>;
  commands: WorldCommand[];
  erectsMonument?: {
    title: string;
    inscription: string;
  };
}

export interface GeneratedDilemma {
  id: string;
  mode: "mission" | "crisis" | "council" | "development";
  question: string;
  councilContext: string;
  diagnosis: string;
  chronicleEcho: string | null;
  advisors: AdvisorPerspective[];
  options: [DilemmaOption, DilemmaOption, DilemmaOption];
  source: "gemini" | "fallback";
}

function buildAdvisorPairings(region: CityRegionState, topic: string): AdvisorPerspective[] {
  const env = region.environment;
  const pop = region.population;
  const unemployed = Math.max(0, pop.total - pop.employed);

  return [
    {
      factionId: "guild",
      advisorName: `Guild Envoy (${region.factions.guild.name})`,
      stance: region.metrics.cash < 250 || unemployed > 12 ? "support" : "cautious",
      analysis: `Treasury stands at $${region.metrics.cash} with ${pop.employed}/${pop.total} citizens employed. Productive expansion sustains tax receipts.`,
      tradeOffWarning: "Over-regulating workshops or delaying permits can stall momentum and trigger a construction strike.",
      recommendation:
        unemployed > 10
          ? `Authorize commercial or workshop capacity to address ${unemployed} job seekers.`
          : `Pair any civic mandate on "${topic.slice(0, 42)}" with predictable revenue returns.`,
    },
    {
      factionId: "commons",
      advisorName: `Commons Speaker (${region.factions.commons.name})`,
      stance: env.publicHealth < 58 || env.pollution > 45 ? "oppose" : "cautious",
      analysis: `Public Health is ${env.publicHealth}% while Pollution sits at ${env.pollution}%. Households feel service gaps immediately.`,
      tradeOffWarning: "Pushing growth without clinics, parks, or housing protection risks plaza protests and falling trust.",
      recommendation:
        env.publicHealth < 60
          ? "Prioritize healthcare, clean air, and neighborhood water access first."
          : "Maintain housing headroom and transparent oversight before raising density.",
    },
    {
      factionId: "directorate",
      advisorName: `Chief Planner (${region.factions.directorate.name})`,
      stance: env.waterSecurity < 50 || env.floodRisk > 50 ? "cautious" : "support",
      analysis: `Water Security is ${env.waterSecurity}%, Energy is ${env.energySecurity}%, and Flood Risk is ${env.floodRisk}%.`,
      tradeOffWarning: "Short-term fixes without upkeep reserves risk infrastructure decay and weather disruption.",
      recommendation: "Tie spending to measurable facility targets and enforce realistic deadlines.",
    },
  ];
}

function detectFocusFromQuestionAndState(
  topicPrompt: string,
  region: CityRegionState
): {
  category: MissionCategory;
  facility: Exclude<FacilityType, "none">;
  envKey: keyof Omit<EnvironmentState, "weather">;
  targetVal: number;
  headline: string;
  diagnosis: string;
} {
  const q = topicPrompt.toLowerCase();
  const env = region.environment;
  const unemployed = Math.max(0, region.population.total - region.population.employed);

  if (q.includes("pollut") || q.includes("smog") || q.includes("clean") || q.includes("air") || env.pollution >= 50) {
    return {
      category: "environment",
      facility: "recycling",
      envKey: "pollution",
      targetVal: Math.max(20, env.pollution - 12),
      headline: "Urban Emissions & Waste Recovery",
      diagnosis: `Pollution is at ${env.pollution}% (Cleanliness ${env.cleanliness}%, Weather: ${env.weather}). Workshop smoke and waste are straining Public Health (${env.publicHealth}%).`,
    };
  }
  if (q.includes("water") || q.includes("flood") || q.includes("drought") || env.waterSecurity < 48) {
    return {
      category: "water",
      facility: "water_plant",
      envKey: "waterSecurity",
      targetVal: Math.min(85, env.waterSecurity + 14),
      headline: "Water Security & Drainage Mandate",
      diagnosis: `Water Security sits at ${env.waterSecurity}% with Flood Risk at ${env.floodRisk}%. Expanding water infrastructure directly stabilizes Public Health (${env.publicHealth}%).`,
    };
  }
  if (q.includes("health") || q.includes("quality of life") || q.includes("hospital") || q.includes("clinic") || env.publicHealth < 58) {
    return {
      category: "healthcare",
      facility: "clinic",
      envKey: "publicHealth",
      targetVal: Math.min(88, env.publicHealth + 12),
      headline: "Civic Healthcare & Livability Initiative",
      diagnosis: `Public Health is ${env.publicHealth}% (${region.services?.healthcareCoverage ?? 40}% clinic coverage) and Satisfaction is ${region.population.satisfaction}%. Expanding medical capacity lifts neighborhood resilience.`,
    };
  }
  if (q.includes("school") || q.includes("educat") || q.includes("skill") || (region.services?.educationCoverage ?? 100) < 45) {
    return {
      category: "education",
      facility: "school",
      envKey: "cleanliness",
      targetVal: Math.min(85, env.cleanliness + 6),
      headline: "Public School & Workforce Initiative",
      diagnosis: `Education coverage stands at ${region.services?.educationCoverage ?? 35}% (${region.services?.educationCapacity ?? 18}/${region.services?.educationDemand ?? 58} seats). Building a Public School strengthens long-term stability and worker output.`,
    };
  }
  if (q.includes("energy") || q.includes("power") || q.includes("solar") || env.energySecurity < 48) {
    return {
      category: "energy",
      facility: "solar_array",
      envKey: "energySecurity",
      targetVal: Math.min(90, env.energySecurity + 15),
      headline: "Clean Microgrid Expansion",
      diagnosis: `Energy Security is ${env.energySecurity}%. A solar microgrid raises capacity without adding workshop emissions.`,
    };
  }
  if (q.includes("hous") || q.includes("home") || region.population.total >= region.population.housingCapacity - 4) {
    return {
      category: "housing",
      facility: "housing",
      envKey: "greenery",
      targetVal: Math.min(80, env.greenery + 5),
      headline: "Residential Capacity & Neighborhood Charter",
      diagnosis: `Population is ${region.population.total}/${region.population.housingCapacity} capacity. Housing headroom is tightening as the settlement grows.`,
    };
  }
  if (q.includes("job") || q.includes("employ") || q.includes("economy") || q.includes("cash") || unemployed > 8) {
    return {
      category: "economy",
      facility: "market",
      envKey: "cleanliness",
      targetVal: Math.min(80, env.cleanliness + 4),
      headline: "Employment & Trade Balance",
      diagnosis: `${region.population.employed} of ${region.population.total} residents are employed (${unemployed} seeking work), with $${region.metrics.cash} in reserves.`,
    };
  }
  return {
    category: "transit",
    facility: "transit_hub",
    envKey: "pollution",
    targetVal: Math.max(20, env.pollution - 8),
    headline: "Balanced Urban Corridor Plan",
    diagnosis: `${region.name} (Day ${region.dayCount}, Tier ${region.tier}) holds $${region.metrics.cash}, Trust ${region.metrics.trust}%, Stability ${region.metrics.stability}%, and Pollution ${env.pollution}%.`,
  };
}

export function buildFallbackDilemma(
  topicPrompt: string,
  governor: GovernorProfile,
  region: CityRegionState
): GeneratedDilemma {
  const cleanTopic =
    topicPrompt.trim() ||
    `How should ${region.name} address its most pressing urban trade-offs today?`;

  const lastEntry = region.chronicle[0];
  const chronicleEcho = lastEntry
    ? `Chronicle recalls Day ${lastEntry.day}: "${lastEntry.chosenStance}" — ${lastEntry.consequenceSummary}`
    : null;

  const focus = detectFocusFromQuestionAndState(cleanTopic, region);
  const advisors = buildAdvisorPairings(region, cleanTopic);
  const facilityLabel = focus.facility.replace("_", " ");

  return {
    id: `dilemma_${Date.now()}`,
    mode: "mission",
    question: cleanTopic,
    councilContext: `${governor.name} (${governor.title}) convened the World Director on Day ${region.dayCount} in ${region.name}.`,
    diagnosis: focus.diagnosis,
    chronicleEcho,
    advisors,
    options: [
      {
        id: "A",
        stanceLabel: `Launch ${focus.headline} Mission`,
        summary: `Commit to constructing a ${facilityLabel} within 4 days to resolve this gap on the ground.`,
        advisorPushback:
          "Guild warns upfront capital outlay tightens reserves; Commons & Directorate back measurable delivery.",
        consequenceSummary: `Starts an active 4-day mission to build a ${facilityLabel} (+Trust, +Stability on completion).`,
        pillarDelta: { reputation: 3, trust: 2 },
        factionDelta: { commons: 4, directorate: 4, guild: -2 },
        commands: [
          {
            type: "START_MISSION",
            mission: {
              title: focus.headline,
              category: focus.category,
              summary: `Construct a ${facilityLabel} on an unlocked plot to answer: "${cleanTopic.slice(0, 60)}"`,
              context: focus.diagnosis,
              sourceQuestion: cleanTopic,
              objective: {
                type: "build_facility",
                label: `Build 1 ${facilityLabel} on any unlocked plot`,
                facility: focus.facility,
                targetValue: 1,
              },
              rewardMetrics: { cash: 220, reputation: 12, trust: 6, stability: 4 },
              rewardEnv:
                focus.envKey === "pollution"
                  ? { pollution: -6, publicHealth: 5 }
                  : { [focus.envKey]: 6 },
              rewardFactions: { commons: 7, directorate: 6, guild: 3 },
              penaltyMetrics: { reputation: -5, trust: -7 },
              penaltyFactions: { commons: -7, directorate: -5 },
              durationDays: 4,
              followUpTopic: `Follow-up after ${focus.headline}: how should we scale regional capacity next?`,
            },
          },
        ],
      },
      {
        id: "B",
        stanceLabel: "Immediate Commercial & Output Push",
        summary: "Grant fast-track trade & workshop permits to raise cash and jobs quickly.",
        advisorPushback:
          "Commons warns extra industrial output raises pollution and strains public confidence.",
        consequenceSummary: "+$180 Cash, +8 Momentum, +6 Guild loyalty; +7 Pollution, -5 Trust.",
        pillarDelta: { cash: 180, momentum: 8, stability: -3, trust: -5, reputation: 2 },
        factionDelta: { guild: 9, commons: -7, directorate: -3 },
        commands: [
          {
            type: "ADJUST_ENVIRONMENT",
            delta: { pollution: 7, cleanliness: -4, publicHealth: -3 },
          },
        ],
      },
      {
        id: "C",
        stanceLabel: "Targeted Environmental & Civic Audit",
        summary: "Fund immediate cleanup, green buffers, and a public threshold target without rushing construction.",
        advisorPushback:
          "Guild notes slower short-term returns, while Directorate approves disciplined risk limits.",
        consequenceSummary: "Starts a measurable environmental/civic target mission & cuts pollution by 6%.",
        pillarDelta: { cash: -80, stability: 5, trust: 5, reputation: 4 },
        factionDelta: { guild: -3, commons: 5, directorate: 7 },
        commands: [
          {
            type: "ADJUST_ENVIRONMENT",
            delta: { pollution: -6, greenery: 4, cleanliness: 5 },
          },
          {
            type: "START_MISSION",
            mission: {
              title: "Civic Benchmark Charter",
              category: focus.category,
              summary: `Bring ${focus.envKey} to target threshold within 5 days.`,
              context: focus.diagnosis,
              sourceQuestion: cleanTopic,
              objective: {
                type: focus.envKey === "pollution" ? "env_at_most" : "env_at_least",
                label:
                  focus.envKey === "pollution"
                    ? `Keep Pollution at or below ${focus.targetVal}%`
                    : `Raise ${focus.envKey} to ${focus.targetVal}%+`,
                envKey: focus.envKey,
                targetValue: focus.targetVal,
              },
              rewardMetrics: { cash: 170, reputation: 11, trust: 6 },
              rewardEnv: { publicHealth: 4 },
              rewardFactions: { commons: 6, directorate: 8 },
              penaltyMetrics: { trust: -6, stability: -4 },
              penaltyFactions: { directorate: -7 },
              durationDays: 5,
            },
          },
        ],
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
    const res = await fetch("/api/dilemma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: fallback.question,
        governor,
        region,
      }),
    });

    if (!res.ok) {
      return fallback;
    }

    const parsed = (await res.json()) as {
      mode?: "mission" | "crisis" | "council" | "development";
      question?: string;
      councilContext?: string;
      diagnosis?: string;
      chronicleEcho?: string | null;
      advisors?: AdvisorPerspective[];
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
        pollutionDelta?: number;
        waterSecurityDelta?: number;
        energySecurityDelta?: number;
        greeneryDelta?: number;
        publicHealthDelta?: number;
        floodRiskDelta?: number;
        constructFacility?: FacilityType;
        weatherShift?: WeatherType | "unchanged";
        missionTitle?: string | null;
        missionCategory?: MissionCategory | null;
        missionSummary?: string | null;
        missionObjectiveType?: MissionConditionType | null;
        missionTargetFacility?: FacilityType | null;
        missionTargetEnvKey?: keyof Omit<EnvironmentState, "weather"> | null;
        missionTargetValue?: number | null;
        missionDurationDays?: number | null;
        monumentTitle?: string | null;
        monumentInscription?: string | null;
      }>;
    };

    if (!parsed.options || parsed.options.length < 3) {
      return fallback;
    }

    const advisors: AdvisorPerspective[] =
      Array.isArray(parsed.advisors) && parsed.advisors.length >= 3
        ? parsed.advisors.slice(0, 3)
        : fallback.advisors;

    const mappedOptions = (["A", "B", "C"] as const).map((optId, idx) => {
      const src = parsed.options?.find((o) => o.id === optId) ?? parsed.options?.[idx];
      const baseOpt = fallback.options[idx];
      if (!src) return baseOpt;

      const commands: WorldCommand[] = [];

      const envDelta: Partial<Omit<EnvironmentState, "weather">> = {};
      if (typeof src.pollutionDelta === "number" && src.pollutionDelta !== 0)
        envDelta.pollution = Math.round(src.pollutionDelta);
      if (typeof src.waterSecurityDelta === "number" && src.waterSecurityDelta !== 0)
        envDelta.waterSecurity = Math.round(src.waterSecurityDelta);
      if (typeof src.energySecurityDelta === "number" && src.energySecurityDelta !== 0)
        envDelta.energySecurity = Math.round(src.energySecurityDelta);
      if (typeof src.greeneryDelta === "number" && src.greeneryDelta !== 0)
        envDelta.greenery = Math.round(src.greeneryDelta);
      if (typeof src.publicHealthDelta === "number" && src.publicHealthDelta !== 0)
        envDelta.publicHealth = Math.round(src.publicHealthDelta);
      if (typeof src.floodRiskDelta === "number" && src.floodRiskDelta !== 0)
        envDelta.floodRisk = Math.round(src.floodRiskDelta);

      if (Object.keys(envDelta).length > 0) {
        commands.push({ type: "ADJUST_ENVIRONMENT", delta: envDelta });
      }

      if (src.constructFacility && src.constructFacility !== "none") {
        commands.push({ type: "CONSTRUCT_FACILITY", facility: src.constructFacility });
      }

      if (src.weatherShift && src.weatherShift !== "unchanged") {
        commands.push({ type: "SET_WEATHER", weather: src.weatherShift });
      }

      if (src.missionTitle && src.missionObjectiveType) {
        const objFacility =
          src.missionTargetFacility && src.missionTargetFacility !== "none"
            ? src.missionTargetFacility
            : undefined;
        const objEnvKey = src.missionTargetEnvKey ?? undefined;
        const targetValue =
          typeof src.missionTargetValue === "number" ? Math.round(src.missionTargetValue) : 1;

        const validMission =
          (src.missionObjectiveType === "build_facility" && objFacility) ||
          ((src.missionObjectiveType === "env_at_least" ||
            src.missionObjectiveType === "env_at_most") &&
            objEnvKey) ||
          src.missionObjectiveType === "metric_at_least";

        if (validMission) {
          const objLabel =
            src.missionObjectiveType === "build_facility" && objFacility
              ? `Build ${targetValue} ${objFacility.replace("_", " ")}`
              : src.missionObjectiveType === "env_at_most" && objEnvKey
                ? `Reduce ${objEnvKey} to ${targetValue}% or lower`
                : src.missionObjectiveType === "env_at_least" && objEnvKey
                  ? `Raise ${objEnvKey} to ${targetValue}%+`
                  : `Reach target benchmark (${targetValue})`;

          commands.push({
            type: "START_MISSION",
            mission: {
              title: src.missionTitle,
              category: src.missionCategory ?? "governance",
              summary: src.missionSummary || src.summary,
              context: parsed.diagnosis || fallback.diagnosis,
              sourceQuestion: parsed.question || fallback.question,
              objective: {
                type: src.missionObjectiveType,
                label: objLabel,
                facility: objFacility,
                envKey: objEnvKey,
                metricKey:
                  src.missionObjectiveType === "metric_at_least" ? "trust" : undefined,
                targetValue,
              },
              rewardMetrics: { cash: 200, reputation: 12, trust: 5 },
              rewardEnv: { publicHealth: 4 },
              rewardFactions: { commons: 5, directorate: 5, guild: 3 },
              penaltyMetrics: { reputation: -5, trust: -6 },
              penaltyFactions: { commons: -6, directorate: -5 },
              durationDays:
                typeof src.missionDurationDays === "number"
                  ? Math.max(2, Math.min(8, Math.round(src.missionDurationDays)))
                  : 4,
            },
          });
        }
      }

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
        commands,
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
      mode: parsed.mode ?? "council",
      question: parsed.question || fallback.question,
      councilContext: parsed.councilContext || fallback.councilContext,
      diagnosis: parsed.diagnosis || fallback.diagnosis,
      chronicleEcho:
        typeof parsed.chronicleEcho === "string"
          ? parsed.chronicleEcho
          : fallback.chronicleEcho,
      advisors,
      options: mappedOptions,
      source: "gemini",
    };
  } catch {
    return fallback;
  }
}
