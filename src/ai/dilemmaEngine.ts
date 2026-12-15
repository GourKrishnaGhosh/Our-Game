import type {
  AppliedSimulationChange,
  CityRegionState,
  CoreFourMeters,
  CoreMetrics,
  CouncilAdvisorId,
  CouncilBudgetState,
  CouncilConversationTurn,
  CouncilDeliberationPackage,
  CouncilNarrateApiResponse,
  CouncilResolveApiResponse,
  CouncilTurnApiResponse,
  CouncilTurnRecord,
  DeliberationResolutionResult,
  EnvironmentState,
  FacilityType,
  FactionId,
  GovernorProfile,
  LivingRealmSave,
  MissionCategory,
  MissionConditionType,
  UpgradeCategory,
  WeatherType,
  WorldCommand,
} from "../types/city";
import { resolveCouncilDeliberation } from "../state/cityStore";
import {
  buildBoundedWorldSnapshot,
  CouncilBudgetStateSchema,
  CouncilDeliberationPackageSchema,
  CouncilResolutionNarrativeSchema,
  validateAndSanitizePlayerResponse,
  validateAndSanitizeQuestion,
} from "./deliberationSchema";
import {
  buildOfflineCouncilPackage,
  buildOfflineResolutionNarrative,
  generateOfflineAdvisorTurn,
} from "./offlineCouncilDeck";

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
  focusAdvisor: FactionId | "all";
}

function buildAdvisorPairings(
  region: CityRegionState,
  topic: string,
  focusAdvisor: FactionId | "all"
): AdvisorPerspective[] {
  const env = region.environment;
  const pop = region.population;
  const wf = region.workforce;
  const tr = region.transit;
  const unemployed = Math.max(0, pop.total - pop.employed);
  const waterSurplus = (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0);
  const powerSurplus = (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0);

  return [
    {
      factionId: "guild",
      advisorName: `Guild Envoy (${region.factions.guild.name})`,
      stance:
        focusAdvisor === "guild" || region.metrics.cash < 250 || unemployed > 12
          ? "support"
          : "cautious",
      analysis: `Treasury stands at $${region.metrics.cash} with ${pop.employed}/${pop.total} residents employed and workforce efficiency at ${wf?.workerEfficiency ?? 100}%.`,
      tradeOffWarning:
        "Delaying commercial permits or over-taxing workshops stalls output and risks a Guild construction strike.",
      recommendation:
        unemployed > 10
          ? `Expand shops or workshops to employ ${unemployed} job seekers while monitoring power reserves (${powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus} P).`
          : `Pair "${topic.slice(0, 42)}" with Level 2 facility upgrades or reliable transit (${tr?.reliability ?? 70}%).`,
    },
    {
      factionId: "commons",
      advisorName: `Commons Speaker (${region.factions.commons.name})`,
      stance:
        env.publicHealth < 58 || env.pollution > 45 || waterSurplus < 0
          ? "oppose"
          : focusAdvisor === "commons"
            ? "support"
            : "cautious",
      analysis: `Public Health is ${env.publicHealth}%, Smog ${env.pollution}%, and Education coverage ${region.services?.educationCoverage ?? 30}%. Families feel clinic and housing gaps first.`,
      tradeOffWarning:
        "Growing industry without parks, clinics, or clean water triggers plaza protests and drains public trust.",
      recommendation:
        env.publicHealth < 60
          ? "Prioritize a Civic Clinic, park greening, and safe water security before dense construction."
          : "Add Public Schools and Housing to lift skilled staffing and household stability.",
    },
    {
      factionId: "directorate",
      advisorName: `Chief Planner (${region.factions.directorate.name})`,
      stance:
        waterSurplus < 5 || powerSurplus < 5 || env.floodRisk > 50 || region.metrics.cash < 0
          ? "cautious"
          : "support",
      analysis: `Grid balance: ${waterSurplus >= 0 ? `+${waterSurplus}` : waterSurplus} Water, ${powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus} Power, Flood Risk ${env.floodRisk}%, Infra L${region.upgrades.infrastructure}.`,
      tradeOffWarning:
        "Ignoring utility headroom or running treasury deficits triggers brownouts, falling water security, and decay penalties.",
      recommendation:
        region.upgrades.infrastructure === 0
          ? "Upgrade District Infrastructure to Level 1 to expand utility mains and unlock Level 2 buildings."
          : "Tie every new charter to measurable facility or environmental targets with clear deadlines.",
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
  upgradeKey?: UpgradeCategory;
  upgradeTarget?: number;
  metricKey?: keyof CoreMetrics;
  metricTarget?: number;
  headline: string;
  diagnosis: string;
} {
  const q = topicPrompt.toLowerCase();
  const env = region.environment;
  const unemployed = Math.max(0, region.population.total - region.population.employed);
  const waterSurplus = (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0);
  const powerSurplus = (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0);

  if (
    q.includes("infra") ||
    q.includes("upgrade") ||
    q.includes("level 2") ||
    q.includes("level 3")
  ) {
    const nextInfra = Math.min(4, region.upgrades.infrastructure + 1);
    return {
      category: "governance",
      facility: "water_plant",
      envKey: "waterSecurity",
      targetVal: Math.min(90, env.waterSecurity + 10),
      upgradeKey: "infrastructure",
      upgradeTarget: nextInfra,
      headline: `Infrastructure Level ${nextInfra} Modernization`,
      diagnosis: `District Infrastructure is Level ${region.upgrades.infrastructure} (Grid: ${waterSurplus} W, ${powerSurplus} P surplus). Raising Infrastructure to L${nextInfra} unlocks advanced building tiers and boosts utility supply.`,
    };
  }
  if (
    q.includes("pollut") ||
    q.includes("smog") ||
    q.includes("clean") ||
    q.includes("air") ||
    env.pollution >= 50
  ) {
    return {
      category: "environment",
      facility: "recycling",
      envKey: "pollution",
      targetVal: Math.max(18, env.pollution - 12),
      headline: "Urban Emissions & Waste Recovery",
      diagnosis: `Pollution is at ${env.pollution}% (Cleanliness ${env.cleanliness}%, Weather: ${env.weather}). Recycling depots and parks cut emissions before smog triggers health drops.`,
    };
  }
  if (
    q.includes("water") ||
    q.includes("flood") ||
    q.includes("drought") ||
    env.waterSecurity < 48 ||
    waterSurplus < 6
  ) {
    return {
      category: "water",
      facility: "water_plant",
      envKey: "waterSecurity",
      targetVal: Math.min(85, env.waterSecurity + 14),
      headline: "Water Security & Drainage Mandate",
      diagnosis: `Water Security sits at ${env.waterSecurity}% with ${waterSurplus} W grid surplus and ${env.floodRisk}% Flood Risk. Expanding water treatment stabilizes Public Health.`,
    };
  }
  if (
    q.includes("health") ||
    q.includes("quality of life") ||
    q.includes("hospital") ||
    q.includes("clinic") ||
    env.publicHealth < 58
  ) {
    return {
      category: "healthcare",
      facility: "clinic",
      envKey: "publicHealth",
      targetVal: Math.min(88, env.publicHealth + 12),
      headline: "Civic Healthcare & Livability Initiative",
      diagnosis: `Public Health is ${env.publicHealth}% (${region.services?.healthcareCoverage ?? 40}% clinic coverage) and Satisfaction is ${region.population.satisfaction}%. Expanding medical care directly protects residents.`,
    };
  }
  if (
    q.includes("school") ||
    q.includes("educat") ||
    q.includes("skill") ||
    q.includes("worker") ||
    q.includes("staff") ||
    (region.workforce?.workerEfficiency ?? 100) < 92 ||
    (region.services?.educationCoverage ?? 100) < 45
  ) {
    return {
      category: "education",
      facility: "school",
      envKey: "cleanliness",
      targetVal: Math.min(85, env.cleanliness + 6),
      upgradeKey: "workers",
      upgradeTarget: Math.min(4, region.upgrades.workers + 1),
      headline: "Public School & Skilled Workforce Initiative",
      diagnosis: `Education coverage is ${region.services?.educationCoverage ?? 35}% with ${region.workforce?.skilledWorkers ?? 15}/${region.workforce?.requiredSkilledWorkers ?? 12} skilled workers (${region.workforce?.workerEfficiency ?? 100}% efficiency).`,
    };
  }
  if (
    q.includes("energy") ||
    q.includes("power") ||
    q.includes("solar") ||
    q.includes("brownout") ||
    env.energySecurity < 48 ||
    powerSurplus < 6
  ) {
    return {
      category: "energy",
      facility: "solar_array",
      envKey: "energySecurity",
      targetVal: Math.min(90, env.energySecurity + 15),
      headline: "Clean Microgrid Expansion",
      diagnosis: `Energy Security is ${env.energySecurity}% with ${powerSurplus} P surplus. A Solar Microgrid adds clean capacity without workshop smog.`,
    };
  }
  if (
    q.includes("transit") ||
    q.includes("bus") ||
    q.includes("tram") ||
    q.includes("traffic")
  ) {
    const nextTransit = Math.min(4, region.upgrades.transit + 1);
    const reqInfra = nextTransit >= 4 ? 2 : nextTransit >= 2 ? 1 : 0;
    const infraNote =
      reqInfra > region.upgrades.infrastructure
        ? ` Note: Transit L${nextTransit} requires District Infrastructure L${reqInfra} first.`
        : "";
    return {
      category: "transit",
      facility: "transit_hub",
      envKey: "pollution",
      targetVal: Math.max(20, env.pollution - 8),
      upgradeKey: "transit",
      upgradeTarget: nextTransit,
      headline: "Connected Transit & Commuter Network",
      diagnosis: `Transit operates at L${region.upgrades.transit} (${region.transit?.tierLabel ?? "Local Fleet"}, ${region.transit?.reliability ?? 65}% reliability). Expanding stops and corridors lifts revenue and cuts traffic smog.${infraNote}`,
    };
  }
  if (
    q.includes("hous") ||
    q.includes("home") ||
    region.population.total >= region.population.housingCapacity - 4
  ) {
    return {
      category: "housing",
      facility: "housing",
      envKey: "greenery",
      targetVal: Math.min(80, env.greenery + 5),
      headline: "Residential Capacity & Neighborhood Charter",
      diagnosis: `Population is ${region.population.total}/${region.population.housingCapacity} capacity. Housing headroom is tightening as the city expands.`,
    };
  }
  if (
    q.includes("job") ||
    q.includes("employ") ||
    q.includes("economy") ||
    q.includes("cash") ||
    q.includes("treasury") ||
    unemployed > 8
  ) {
    return {
      category: "economy",
      facility: "market",
      envKey: "cleanliness",
      targetVal: Math.min(80, env.cleanliness + 4),
      metricKey: "reputation",
      metricTarget: region.metrics.reputation + 10,
      headline: "Employment & Trade Balance",
      diagnosis: `${region.population.employed} of ${region.population.total} residents are employed (${unemployed} seeking work), with $${region.metrics.cash} in reserves.`,
    };
  }
  return {
    category: "transit",
    facility: "transit_hub",
    envKey: "pollution",
    targetVal: Math.max(20, env.pollution - 8),
    metricKey: "trust",
    metricTarget: Math.min(90, region.metrics.trust + 6),
    headline: "Balanced Urban Corridor Plan",
    diagnosis: `${region.name} (Day ${region.dayCount}, Tier ${region.tier}) holds $${region.metrics.cash}, Trust ${region.metrics.trust}%, Stability ${region.metrics.stability}%, and Pollution ${env.pollution}%.`,
  };
}

export function buildFallbackDilemma(
  topicPrompt: string,
  governor: GovernorProfile,
  region: CityRegionState,
  options?: {
    focusAdvisor?: FactionId | "all";
    conversationHistory?: CouncilTurnRecord[];
  }
): GeneratedDilemma {
  const focusAdvisor = options?.focusAdvisor ?? "all";
  const cleanTopic =
    topicPrompt.trim() ||
    `How should ${region.name} address its most pressing urban trade-offs today?`;

  const lastEntry = region.chronicle[0];
  const lastTurn = options?.conversationHistory?.slice(-1)[0];
  const chronicleEcho = lastTurn
    ? `Following earlier counsel (Day ${lastTurn.day}): "${lastTurn.message.slice(0, 72)}"`
    : lastEntry
      ? `Chronicle recalls Day ${lastEntry.day}: "${lastEntry.chosenStance}" — ${lastEntry.consequenceSummary}`
      : null;

  const focus = detectFocusFromQuestionAndState(cleanTopic, region);
  const advisors = buildAdvisorPairings(region, cleanTopic, focusAdvisor);
  const facilityLabel = focus.facility.replace("_", " ");
  const advisorTag =
    focusAdvisor === "all"
      ? "World Director"
      : `${region.factions[focusAdvisor].name} Brief`;

  const thirdOptionMission: WorldCommand = focus.upgradeKey && focus.upgradeTarget
    ? {
        type: "START_MISSION",
        mission: {
          title: `Municipal ${focus.upgradeKey} Target`,
          category: focus.category,
          summary: `Raise District ${focus.upgradeKey} to Level ${focus.upgradeTarget} within 5 days.`,
          context: focus.diagnosis,
          sourceQuestion: cleanTopic,
          objective: {
            type: "upgrade_at_least",
            label: `Upgrade ${focus.upgradeKey} to Level ${focus.upgradeTarget}`,
            upgradeKey: focus.upgradeKey,
            targetValue: focus.upgradeTarget,
          },
          rewardMetrics: { cash: 190, reputation: 12, stability: 6 },
          rewardEnv: { publicHealth: 3 },
          rewardFactions: { directorate: 8, guild: 4 },
          penaltyMetrics: { stability: -5, trust: -5 },
          penaltyFactions: { directorate: -7 },
          durationDays: 5,
          followUpTopic: `Now that ${focus.upgradeKey} reached Level ${focus.upgradeTarget}, which quarter should we redevelop next?`,
        },
      }
    : {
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
          followUpTopic: `With ${focus.envKey} stabilized, how should we balance fiscal growth and services?`,
        },
      };

  return {
    id: `dilemma_${Date.now()}`,
    mode: "mission",
    question: cleanTopic,
    councilContext: `${governor.name} (${governor.title}) convened ${advisorTag} on Day ${region.dayCount} in ${region.name}.`,
    diagnosis: focus.diagnosis,
    chronicleEcho,
    advisors,
    focusAdvisor,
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
              followUpTopic: `Follow-up after ${focus.headline}: how should we upgrade capacity and workforce next?`,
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
        consequenceSummary: "+$180 Cash, +8 Momentum, +9 Guild loyalty; +7 Pollution, -5 Trust.",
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
        stanceLabel: focus.upgradeKey
          ? `Charter District ${focus.upgradeKey} Target`
          : "Targeted Environmental & Civic Audit",
        summary: focus.upgradeKey
          ? `Commit municipal planning to reach ${focus.upgradeKey} Level ${focus.upgradeTarget} alongside immediate cleanup.`
          : "Fund immediate cleanup, green buffers, and a public threshold target without rushing construction.",
        advisorPushback:
          "Guild notes slower short-term returns, while Directorate approves disciplined risk limits.",
        consequenceSummary: focus.upgradeKey
          ? `Starts a 5-day ${focus.upgradeKey} upgrade mission & improves air quality.`
          : "Starts a measurable environmental/civic target mission & cuts pollution by 6%.",
        pillarDelta: { cash: -80, stability: 5, trust: 5, reputation: 4 },
        factionDelta: { guild: -3, commons: 5, directorate: 7 },
        commands: [
          {
            type: "ADJUST_ENVIRONMENT",
            delta: { pollution: -6, greenery: 4, cleanliness: 5 },
          },
          thirdOptionMission,
        ],
      },
    ],
    source: "fallback",
  };
}

export async function generateCouncilDilemma(
  topicPrompt: string,
  governor: GovernorProfile,
  region: CityRegionState,
  options?: {
    focusAdvisor?: FactionId | "all";
    conversationHistory?: CouncilTurnRecord[];
  }
): Promise<GeneratedDilemma> {
  const focusAdvisor = options?.focusAdvisor ?? "all";
  const fallback = buildFallbackDilemma(topicPrompt, governor, region, options);

  try {
    const res = await fetch("/api/dilemma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: fallback.question,
        governor,
        region,
        focusAdvisor,
        conversationHistory: options?.conversationHistory ?? region.councilHistory ?? [],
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
        missionTargetMetricKey?: keyof CoreMetrics | null;
        missionTargetUpgradeKey?: UpgradeCategory | null;
        missionTargetValue?: number | null;
        missionDurationDays?: number | null;
        missionFollowUpTopic?: string | null;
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
        const objMetricKey = src.missionTargetMetricKey ?? "trust";
        const objUpgradeKey = src.missionTargetUpgradeKey ?? "infrastructure";
        const targetValue =
          typeof src.missionTargetValue === "number" ? Math.round(src.missionTargetValue) : 1;

        const validMission =
          (src.missionObjectiveType === "build_facility" && objFacility) ||
          ((src.missionObjectiveType === "env_at_least" ||
            src.missionObjectiveType === "env_at_most") &&
            objEnvKey) ||
          src.missionObjectiveType === "metric_at_least" ||
          src.missionObjectiveType === "upgrade_at_least";

        if (validMission) {
          const objLabel =
            src.missionObjectiveType === "build_facility" && objFacility
              ? `Build ${targetValue} ${objFacility.replace("_", " ")}`
              : src.missionObjectiveType === "env_at_most" && objEnvKey
                ? `Reduce ${objEnvKey} to ${targetValue}% or lower`
                : src.missionObjectiveType === "env_at_least" && objEnvKey
                  ? `Raise ${objEnvKey} to ${targetValue}%+`
                  : src.missionObjectiveType === "upgrade_at_least"
                    ? `Upgrade ${objUpgradeKey} to Level ${targetValue}`
                    : `Raise ${objMetricKey} to ${targetValue}+`;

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
                  src.missionObjectiveType === "metric_at_least" ? objMetricKey : undefined,
                upgradeKey:
                  src.missionObjectiveType === "upgrade_at_least" ? objUpgradeKey : undefined,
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
              followUpTopic:
                src.missionFollowUpTopic ||
                `Following "${src.missionTitle}", what should our next urban priority be?`,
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
      focusAdvisor,
    };
  } catch {
    return fallback;
  }
}

export interface CouncilDeliberationResult {
  ok: boolean;
  pkg?: CouncilDeliberationPackage;
  sessionId?: string;
  budget?: CouncilBudgetState;
  error?: string;
  code?: string;
  retryAfterSec?: number;
}

export function createDefaultCouncilBudget(): CouncilBudgetState {
  return {
    targetCalls: 5,
    maxCalls: 10,
    geminiCallsUsed: 0,
    offlineFallbackCount: 0,
    budgetExhausted: false,
  };
}

function countZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const b of bytes) {
    if (b === 0) {
      bits += 8;
      continue;
    }
    for (let bit = 7; bit >= 0; bit--) {
      if ((b & (1 << bit)) === 0) bits++;
      else return bits;
    }
  }
  return bits;
}

async function solveChallengePow(nonce: string, difficulty: number): Promise<string> {
  const encoder = new TextEncoder();
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto unavailable for bot challenge verification");
  }
  for (let i = 0; i < 500_000; i++) {
    const candidate = String(i);
    const buf = await subtle.digest("SHA-256", encoder.encode(`${nonce}:${candidate}`));
    if (countZeroBits(new Uint8Array(buf)) >= difficulty) {
      return candidate;
    }
  }
  throw new Error("Unable to solve verification challenge");
}

async function ensureCouncilSession(baseUrl = ""): Promise<boolean> {
  try {
    const chRes = await fetch(`${baseUrl}/api/council/challenge`, {
      credentials: "include",
    });
    if (!chRes.ok) return false;
    const ch = (await chRes.json()) as {
      challengeId: string;
      nonce: string;
      difficulty: number;
      expiresAt: number;
      signature: string;
    };
    const solution = await solveChallengePow(ch.nonce, ch.difficulty);
    const sessRes = await fetch(`${baseUrl}/api/council/session`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        challengeId: ch.challengeId,
        nonce: ch.nonce,
        difficulty: ch.difficulty,
        expiresAt: ch.expiresAt,
        signature: ch.signature,
        solution,
      }),
    });
    return sessRes.ok;
  } catch {
    return false;
  }
}

export async function requestCouncilTurn(params: {
  sessionId?: string;
  question: string;
  advisorId: CouncilAdvisorId;
  turns: CouncilConversationTurn[];
  playerResponse?: string;
  region: CityRegionState;
  coreMeters?: CoreFourMeters;
  budget?: CouncilBudgetState;
  forceOffline?: boolean;
  baseUrl?: string;
}): Promise<CouncilTurnApiResponse> {
  const {
    sessionId: rawSessionId,
    question,
    advisorId,
    turns,
    playerResponse,
    region,
    coreMeters,
    budget: prevBudget,
    forceOffline = false,
    baseUrl = "",
  } = params;

  const sessionId =
    rawSessionId?.trim() || `csess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const baseBudget = prevBudget ?? createDefaultCouncilBudget();
  const worldSnapshot = buildBoundedWorldSnapshot(region, coreMeters);

  const qCheck = validateAndSanitizeQuestion(question);
  if (!qCheck.ok) {
    return {
      ok: false,
      error: qCheck.error,
      code: "INVALID_QUESTION",
      sessionId,
      advisorId,
      advisorName:
        advisorId === "guild"
          ? "The Guild"
          : advisorId === "commons"
            ? "The Commons"
            : "The Directorate",
      statement: "",
      followUpQuestion: "",
      suggestedReplies: [],
      readyForOptions: false,
      source: "offline_fallback",
      offlineMode: true,
      budget: baseBudget,
    };
  }

  let cleanPlayerReply: string | undefined;
  if (playerResponse !== undefined && playerResponse.trim().length > 0) {
    const rCheck = validateAndSanitizePlayerResponse(playerResponse);
    if (!rCheck.ok) {
      return {
        ok: false,
        error: rCheck.error,
        code: "INVALID_PLAYER_RESPONSE",
        sessionId,
        advisorId,
        advisorName:
          advisorId === "guild"
            ? "The Guild"
            : advisorId === "commons"
              ? "The Commons"
              : "The Directorate",
        statement: "",
        followUpQuestion: "",
        suggestedReplies: [],
        readyForOptions: false,
        source: "offline_fallback",
        offlineMode: true,
        budget: baseBudget,
      };
    }
    cleanPlayerReply = rCheck.response;
  }

  const localTurnFallback = (reason: string): CouncilTurnApiResponse => {
    const nextBudget: CouncilBudgetState = {
      ...baseBudget,
      offlineFallbackCount: baseBudget.offlineFallbackCount + 1,
      budgetExhausted: baseBudget.geminiCallsUsed >= baseBudget.maxCalls,
    };
    return generateOfflineAdvisorTurn({
      sessionId,
      question: qCheck.question,
      advisorId,
      turns,
      playerResponse: cleanPlayerReply,
      snapshot: worldSnapshot,
      offlineReason: reason,
      budget: nextBudget,
    });
  };

  if (forceOffline || baseBudget.geminiCallsUsed >= baseBudget.maxCalls) {
    return localTurnFallback(
      forceOffline
        ? "Offline Council Mode active — continuing conversation locally with your saved context."
        : `Session Gemini ceiling (${baseBudget.maxCalls}/${baseBudget.maxCalls}) reached — continuing in Offline Council Mode.`
    );
  }

  const postTurn = () =>
    fetch(`${baseUrl}/api/council/turn`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        sessionId,
        question: qCheck.question,
        advisorId,
        turns: turns.slice(-16),
        playerResponse: cleanPlayerReply,
        worldSnapshot,
      }),
    });

  try {
    let res = await postTurn();
    if (res.status === 401) {
      const initialized = await ensureCouncilSession(baseUrl);
      if (initialized) {
        res = await postTurn();
      }
    }

    if (res.status === 429 || res.status === 400 || res.status === 403 || res.status === 401) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        retryAfterSec?: number;
      };
      // Mid-session rate-limit or transient cooldown shouldn't trap user progress if explicitly rate-limited:
      // surface clear error for 400/403/429 so rate-limit tests & warnings work, or let user switch offline.
      return {
        ok: false,
        error: errBody.error || `Request rejected (HTTP ${res.status}).`,
        code: errBody.code,
        retryAfterSec: errBody.retryAfterSec,
        sessionId,
        advisorId,
        advisorName:
          advisorId === "guild"
            ? "The Guild"
            : advisorId === "commons"
              ? "The Commons"
              : "The Directorate",
        statement: "",
        followUpQuestion: "",
        suggestedReplies: [],
        readyForOptions: false,
        source: "offline_fallback",
        offlineMode: true,
        budget: baseBudget,
      };
    }

    if (!res.ok) {
      return localTurnFallback(
        `Council turn server returned HTTP ${res.status} — switched seamlessly to Offline Council Mode.`
      );
    }

    const rawJson = (await res.json()) as Partial<CouncilTurnApiResponse>;
    if (!rawJson?.ok || !rawJson.statement || !rawJson.followUpQuestion) {
      return localTurnFallback(
        "Council turn response was incomplete — switched seamlessly to Offline Council Mode."
      );
    }

    const parsedBudget = CouncilBudgetStateSchema.safeParse(rawJson.budget);
    return {
      ok: true,
      sessionId: rawJson.sessionId ?? sessionId,
      advisorId: rawJson.advisorId ?? advisorId,
      advisorName:
        rawJson.advisorName ??
        (advisorId === "guild"
          ? "The Guild"
          : advisorId === "commons"
            ? "The Commons"
            : "The Directorate"),
      statement: rawJson.statement,
      followUpQuestion: rawJson.followUpQuestion,
      suggestedReplies: Array.isArray(rawJson.suggestedReplies)
        ? rawJson.suggestedReplies.slice(0, 3)
        : [],
      readyForOptions: Boolean(rawJson.readyForOptions),
      source: rawJson.source ?? "gemini",
      offlineMode: Boolean(rawJson.offlineMode),
      offlineReason: rawJson.offlineReason,
      budget: parsedBudget.success ? parsedBudget.data : baseBudget,
    };
  } catch {
    return localTurnFallback(
      "Connection to Council server interrupted — continuing seamlessly in Offline Council Mode."
    );
  }
}

export async function requestCouncilDeliberation(params: {
  question: string;
  region: CityRegionState;
  coreMeters?: CoreFourMeters;
  sessionId?: string;
  turns?: CouncilConversationTurn[];
  budget?: CouncilBudgetState;
  forceOffline?: boolean;
  baseUrl?: string;
}): Promise<CouncilDeliberationResult> {
  const {
    question,
    region,
    coreMeters,
    sessionId,
    turns = [],
    budget: prevBudget,
    forceOffline = false,
    baseUrl = "",
  } = params;
  const qCheck = validateAndSanitizeQuestion(question);
  if (!qCheck.ok) {
    return {
      ok: false,
      error: qCheck.error,
      code: "INVALID_QUESTION",
    };
  }

  const worldSnapshot = buildBoundedWorldSnapshot(region, coreMeters);
  const baseBudget = prevBudget ?? createDefaultCouncilBudget();

  const makeLocalResult = (reason: string): CouncilDeliberationResult => ({
    ok: true,
    sessionId,
    budget: {
      ...baseBudget,
      offlineFallbackCount: baseBudget.offlineFallbackCount + 1,
      budgetExhausted: baseBudget.geminiCallsUsed >= baseBudget.maxCalls,
    },
    pkg: buildOfflineCouncilPackage({
      question: qCheck.question,
      snapshot: worldSnapshot,
      turns,
      deliberationId: `delib_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      offlineReason: reason,
    }),
  });

  if (forceOffline) {
    return makeLocalResult(
      "Offline Council Mode active — generated 12 context-aware options locally from your conversation."
    );
  }

  const postDeliberate = () =>
    fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        sessionId,
        question: qCheck.question,
        turns: turns.length > 0 ? turns.slice(-16) : undefined,
        worldSnapshot,
      }),
    });

  try {
    let res = await postDeliberate();

    if (res.status === 401) {
      const initialized = await ensureCouncilSession(baseUrl);
      if (initialized) {
        res = await postDeliberate();
      }
    }

    if (res.status === 429 || res.status === 400 || res.status === 403 || res.status === 401) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        retryAfterSec?: number;
      };
      return {
        ok: false,
        error: errBody.error || `Request rejected (HTTP ${res.status}).`,
        code: errBody.code,
        retryAfterSec: errBody.retryAfterSec,
      };
    }

    if (!res.ok) {
      return makeLocalResult(
        `Server returned HTTP ${res.status} — serving Offline Council Mode.`
      );
    }

    const rawJson = (await res.json()) as Record<string, unknown>;
    const parsed = CouncilDeliberationPackageSchema.safeParse(rawJson);
    if (!parsed.success) {
      return makeLocalResult(
        "Invalid server response schema — serving Offline Council Mode."
      );
    }

    const parsedBudget = CouncilBudgetStateSchema.safeParse(rawJson.budget);
    return {
      ok: true,
      pkg: parsed.data,
      sessionId: typeof rawJson.sessionId === "string" ? rawJson.sessionId : sessionId,
      budget: parsedBudget.success ? parsedBudget.data : baseBudget,
    };
  } catch {
    return makeLocalResult(
      "Council endpoint unreachable — serving Offline Council Mode."
    );
  }
}

export async function requestCouncilResolution(params: {
  save: LivingRealmSave;
  pkg: CouncilDeliberationPackage;
  selections: Record<CouncilAdvisorId, string>;
  sessionId?: string;
  baseUrl?: string;
}): Promise<CouncilResolveApiResponse> {
  const { save, pkg, selections, sessionId, baseUrl = "" } = params;

  if (pkg.deliberationId.startsWith("delib_local_")) {
    const localResolution = resolveCouncilDeliberation(save, pkg, {
      deliberationId: pkg.deliberationId,
      selections,
    });
    return {
      ok: localResolution.ok,
      error: localResolution.error,
      code: localResolution.reward?.reasonCode,
      deliberationId: pkg.deliberationId,
      validatedSelections: selections,
      resolution: localResolution,
    };
  }

  try {
    const res = await fetch(`${baseUrl}/api/council/resolve`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        deliberationId: pkg.deliberationId,
        sessionId,
        selections,
        save,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as Partial<CouncilResolveApiResponse>;

    if (!res.ok) {
      return {
        ok: false,
        deliberationId: pkg.deliberationId,
        error: json.error || `Council resolution rejected (HTTP ${res.status}).`,
        code: json.code || `HTTP_${res.status}`,
      };
    }

    if (!json.ok || !json.resolution) {
      return {
        ok: false,
        deliberationId: pkg.deliberationId,
        error: json.error || "Invalid council resolution response from server.",
        code: json.code || "INVALID_RESPONSE",
      };
    }

    return {
      ok: true,
      deliberationId: pkg.deliberationId,
      validatedSelections: json.validatedSelections ?? selections,
      resolution: json.resolution,
    };
  } catch {
    if (pkg.offlineMode) {
      const fallbackRes = resolveCouncilDeliberation(save, pkg, {
        deliberationId: pkg.deliberationId,
        selections,
      });
      return {
        ok: fallbackRes.ok,
        error: fallbackRes.error,
        code: fallbackRes.reward?.reasonCode,
        deliberationId: pkg.deliberationId,
        validatedSelections: selections,
        resolution: fallbackRes,
      };
    }
    return {
      ok: false,
      deliberationId: pkg.deliberationId,
      error: "Unable to reach council resolution server.",
      code: "NETWORK_UNREACHABLE",
    };
  }
}

export async function requestCouncilNarrative(params: {
  deliberationId: string;
  sessionId?: string;
  question: string;
  turns: CouncilConversationTurn[];
  selectedOptions: Record<CouncilAdvisorId, string>;
  appliedChanges: AppliedSimulationChange[];
  resolution: DeliberationResolutionResult;
  regionName: string;
  budget?: CouncilBudgetState;
  forceOffline?: boolean;
  baseUrl?: string;
}): Promise<CouncilNarrateApiResponse> {
  const {
    deliberationId,
    sessionId,
    question,
    turns,
    selectedOptions,
    appliedChanges,
    resolution,
    regionName,
    budget: prevBudget,
    forceOffline = false,
    baseUrl = "",
  } = params;

  const baseBudget = prevBudget ?? createDefaultCouncilBudget();

  const buildLocalNarrate = (reason: string): CouncilNarrateApiResponse => {
    const nextBudget: CouncilBudgetState = {
      ...baseBudget,
      offlineFallbackCount: baseBudget.offlineFallbackCount + 1,
      budgetExhausted: baseBudget.geminiCallsUsed >= baseBudget.maxCalls,
    };
    const narrative = buildOfflineResolutionNarrative({
      question,
      turns,
      selectedOptions,
      appliedChanges,
      resolution,
      regionName,
      offlineReason: reason,
    });
    return {
      ok: true,
      deliberationId,
      narrative,
      budget: nextBudget,
    };
  };

  // Local-only deliberations don't exist on the server; explain locally without re-running simulation.
  if (
    forceOffline ||
    deliberationId.startsWith("delib_local_") ||
    baseBudget.geminiCallsUsed >= baseBudget.maxCalls
  ) {
    return buildLocalNarrate(
      deliberationId.startsWith("delib_local_")
        ? "Offline Council Mode active — resolution summary generated locally from committed results (not Gemini)."
        : forceOffline
          ? "Offline Council Mode active — summary generated locally from committed results."
          : `Session Gemini ceiling (${baseBudget.maxCalls}/${baseBudget.maxCalls}) reached — summary generated locally from committed results.`
    );
  }

  try {
    const res = await fetch(`${baseUrl}/api/council/narrate`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        deliberationId,
        sessionId,
        turns: turns.slice(-16),
      }),
    });

    if (!res.ok) {
      return buildLocalNarrate(
        `Narrative endpoint returned HTTP ${res.status} — generated factual summary locally from committed results.`
      );
    }

    const json = (await res.json()) as Partial<CouncilNarrateApiResponse>;
    const parsedNarrative = CouncilResolutionNarrativeSchema.safeParse(json.narrative);
    if (!json.ok || !parsedNarrative.success) {
      return buildLocalNarrate(
        "Narrative response failed schema check — generated factual summary locally."
      );
    }

    const parsedBudget = CouncilBudgetStateSchema.safeParse(json.budget);
    return {
      ok: true,
      deliberationId,
      narrative: parsedNarrative.data,
      budget: parsedBudget.success ? parsedBudget.data : baseBudget,
    };
  } catch {
    return buildLocalNarrate(
      "Unable to reach narrative server — generated factual summary locally from committed results."
    );
  }
}
