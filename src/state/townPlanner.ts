import { z } from "zod";
import {
  computeCityEconomySummary,
  computeServicesFromGrid,
  FACILITY_CATALOG,
} from "./cityStore.ts";
import type {
  CityRegionState,
  FacilityType,
  TownPlannerRecommendation,
  TownPlannerSnapshot,
} from "../types/city.ts";

export const TOWN_PLANNER_FALLBACK_BANNER =
  "AI unavailable — using built-in guidance.";

export const TOWN_PLANNER_SUGGESTED_QUESTIONS: readonly string[] = [
  "Why am I earning so little?",
  "Which business should I build next?",
  "Should I hire more workers?",
  "How can I grow to the next Town Level?",
];

const FacilityCountsSchema = z
  .object({
    housing: z.number().int().min(0).max(144).optional(),
    market: z.number().int().min(0).max(144).optional(),
    clinic: z.number().int().min(0).max(144).optional(),
    school: z.number().int().min(0).max(144).optional(),
    water_plant: z.number().int().min(0).max(144).optional(),
    solar_array: z.number().int().min(0).max(144).optional(),
    park: z.number().int().min(0).max(144).optional(),
    recycling: z.number().int().min(0).max(144).optional(),
    workshop: z.number().int().min(0).max(144).optional(),
    transit_hub: z.number().int().min(0).max(144).optional(),
  })
  .default({});

export const TownPlannerSnapshotSchema = z.object({
  regionId: z.enum(["sunlit_valley", "coastal_harbor", "alpine_hub", "arid_oasis"]),
  regionName: z.string().min(1).max(60),
  townLevel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  dayCount: z.number().int().min(1).max(10_000),
  money: z.number().min(-2_000).max(10_000_000),
  incomePerSec: z.number().min(0).max(50_000),
  expensesPerSec: z.number().min(0).max(50_000),
  wagesPerSec: z.number().min(0).max(50_000),
  netPerSec: z.number().min(-50_000).max(50_000),
  residents: z.number().int().min(0).max(50_000),
  housingCapacity: z.number().int().min(0).max(50_000),
  employed: z.number().int().min(0).max(50_000),
  jobsAvailable: z.number().int().min(0).max(50_000),
  workerEfficiency: z.number().min(0).max(100),
  hiredWorkers: z.number().int().min(0).max(5_000),
  requiredWorkers: z.number().int().min(0).max(5_000),
  requiredSkilledWorkers: z.number().int().min(0).max(5_000),
  skilledWorkers: z.number().int().min(0).max(5_000),
  waterSurplus: z.number().int().min(-2_000).max(5_000),
  powerSurplus: z.number().int().min(-2_000).max(5_000),
  greenery: z.number().min(0).max(100),
  pollution: z.number().min(0).max(100),
  publicHealth: z.number().min(0).max(100),
  educationCoverage: z.number().min(0).max(100),
  infrastructureLevel: z.number().int().min(0).max(4),
  schoolsLevel: z.number().int().min(0).max(4),
  transitLevel: z.number().int().min(0).max(4),
  workersLevel: z.number().int().min(0).max(4),
  weather: z.enum(["clear", "cloudy", "rain", "storm", "heatwave", "smog", "flooding"]),
  damagedCount: z.number().int().min(0).max(144),
  facilityCounts: FacilityCountsSchema,
});

export const TownPlannerAskBodySchema = z.object({
  question: z.string().trim().min(2).max(260),
  snapshot: TownPlannerSnapshotSchema,
});

export const GeminiPlannerPayloadSchema = z.object({
  diagnosis: z.string().trim().min(12).max(420),
  recommendations: z
    .array(
      z.object({
        title: z.string().trim().min(4).max(70),
        action: z.string().trim().min(8).max(220),
        expectedBenefit: z.string().trim().min(4).max(140),
        costEstimate: z.string().trim().min(2).max(80),
        tradeOff: z.string().trim().min(4).max(160),
      })
    )
    .min(1)
    .max(3),
});

export function buildTownPlannerSnapshot(region: CityRegionState): TownPlannerSnapshot {
  const economy = computeCityEconomySummary(region);
  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const wf = region.workforce;

  const facilityCounts: Partial<Record<Exclude<FacilityType, "none">, number>> = {};
  let damagedCount = 0;

  for (const b of region.grid) {
    if (!b.unlocked) continue;
    if (b.damaged) damagedCount += 1;
    if (b.facility !== "none") {
      facilityCounts[b.facility] = (facilityCounts[b.facility] ?? 0) + 1;
    }
  }

  return {
    regionId: region.id,
    regionName: region.name,
    townLevel: region.tier,
    dayCount: region.dayCount,
    money: region.metrics.cash,
    incomePerSec: economy.incomePerSec,
    expensesPerSec: economy.expensesPerSec,
    wagesPerSec: economy.wagesPerSec,
    netPerSec: economy.netPerSec,
    residents: region.population.total,
    housingCapacity: region.population.housingCapacity,
    employed: region.population.employed,
    jobsAvailable: region.population.jobsAvailable,
    workerEfficiency: wf?.workerEfficiency ?? 100,
    hiredWorkers: region.hiredWorkers ?? 0,
    requiredWorkers: wf?.requiredWorkers ?? 0,
    requiredSkilledWorkers: wf?.requiredSkilledWorkers ?? 0,
    skilledWorkers: wf?.skilledWorkers ?? 0,
    waterSurplus: services.waterSupply - services.waterDemand,
    powerSurplus: services.powerSupply - services.powerDemand,
    greenery: region.environment.greenery,
    pollution: region.environment.pollution,
    publicHealth: region.environment.publicHealth,
    educationCoverage: services.educationCoverage,
    infrastructureLevel: region.upgrades.infrastructure,
    schoolsLevel: region.upgrades.schools ?? 0,
    transitLevel: region.upgrades.transit,
    workersLevel: region.upgrades.workers,
    weather: region.environment.weather,
    damagedCount,
    facilityCounts,
  };
}

export function generateBuiltInPlannerAdvice(
  snapshot: TownPlannerSnapshot,
  question: string
): {
  diagnosis: string;
  recommendations: TownPlannerRecommendation[];
} {
  const q = question.toLowerCase();
  const recommendations: TownPlannerRecommendation[] = [];

  const marketCount = snapshot.facilityCounts.market ?? 0;
  const housingCount = snapshot.facilityCounts.housing ?? 0;
  const workshopCount = snapshot.facilityCounts.workshop ?? 0;
  const openHomes = Math.max(0, snapshot.housingCapacity - snapshot.residents);
  const workerShortage =
    snapshot.workerEfficiency < 92 ||
    snapshot.skilledWorkers < snapshot.requiredSkilledWorkers;

  if (snapshot.waterSurplus < 0 || snapshot.powerSurplus < 0) {
    if (snapshot.powerSurplus < 0) {
      recommendations.push({
        title: "Build a Solar Microgrid",
        action: `Your power balance is ${snapshot.powerSurplus}, cutting business income to 72%. Place a Solar Microgrid on an open plot.`,
        expectedBenefit: "+55 Power supply · Removes brownout penalty",
        costEstimate: `$${FACILITY_CATALOG.solar_array.cost}`,
        tradeOff: "Uses 1 open plot and $0.5/sec upkeep.",
      });
    }
    if (snapshot.waterSurplus < 0) {
      recommendations.push({
        title: "Add a Water Station",
        action: `Your water balance is ${snapshot.waterSurplus}, stalling resident growth. Build a Water Station right away.`,
        expectedBenefit: "+55 Water supply · Unlocks population move-ins",
        costEstimate: `$${FACILITY_CATALOG.water_plant.cost}`,
        tradeOff: "Requires 6 Power and $0.9/sec upkeep.",
      });
    }
  }

  if (
    q.includes("worker") ||
    q.includes("hire") ||
    q.includes("staff") ||
    workerShortage
  ) {
    if (workerShortage) {
      recommendations.push({
        title: "Boost Staffing & Job Training",
        action: `Staffing is at ${snapshot.workerEfficiency}% (${snapshot.skilledWorkers}/${snapshot.requiredSkilledWorkers} skilled), reducing business revenue. Hire +6 staff or upgrade Public Schools / Job Training.`,
        expectedBenefit: "Lifts business & service output toward 100%",
        costEstimate: "$140 hire · $260–$320 upgrade",
        tradeOff: "Hired workers add +$0.9/sec ongoing wages per 6 staff.",
      });
    } else {
      recommendations.push({
        title: "Hold Off on Extra Hiring",
        action: `Your town is already well staffed at ${snapshot.workerEfficiency}% (${snapshot.skilledWorkers}/${snapshot.requiredSkilledWorkers} skilled). Hiring extra idle workers only adds $${(0.9).toFixed(1)}/sec in wages.`,
        expectedBenefit: "Avoids unnecessary payroll costs",
        costEstimate: "$0 saved",
        tradeOff: "Build another business or Housing Block before hiring more staff.",
      });
    }
  }

  if (
    q.includes("earn") ||
    q.includes("income") ||
    q.includes("money") ||
    q.includes("business") ||
    q.includes("build next") ||
    recommendations.length < 2
  ) {
    if (snapshot.damagedCount > 0) {
      recommendations.push({
        title: "Repair Damaged Buildings",
        action: `${snapshot.damagedCount} building(s) are running at 50% speed due to damage. Click the flagged plots to repair them.`,
        expectedBenefit: "Restores full per-second income immediately",
        costEstimate: "$50–$90 per plot",
        tradeOff: "Small upfront repair cost pays back quickly.",
      });
    }

    if (marketCount * 42 > snapshot.residents + 18 || openHomes < 10) {
      recommendations.push({
        title: "Expand Homes for More Customers",
        action: `You have ${snapshot.residents} residents across ${housingCount} housing blocks (${openHomes} open beds). Adding a Housing Block brings new families who lift shop customer demand.`,
        expectedBenefit: "+26 homes · Steady tax & higher market demand",
        costEstimate: `$${FACILITY_CATALOG.housing.cost}`,
        tradeOff: "Uses 4 Water, 5 Power, and 2 staff.",
      });
    } else if (snapshot.pollution < 55 && workshopCount < 3) {
      recommendations.push({
        title: "Open a Craft Workshop or Local Market",
        action: `A Local Market (+$${round1Str(FACILITY_CATALOG.market.dailyRevenue / 20)}/s gross) or Craft Workshop (+$${round1Str(FACILITY_CATALOG.workshop.dailyRevenue / 20)}/s gross) directly raises town earnings per second.`,
        expectedBenefit: "+$1.7/s to +$2.3/s net cash flow",
        costEstimate: `$${FACILITY_CATALOG.market.cost}–$${FACILITY_CATALOG.workshop.cost}`,
        tradeOff: "Workshops add pollution and need 14 workers; Markets rely on customer population.",
      });
    }
  }

  if (
    (q.includes("level") || q.includes("expand") || q.includes("unlock")) &&
    recommendations.length < 3
  ) {
    recommendations.push({
      title: "Upgrade Town Utilities for Level 2–3 Buildings",
      action:
        snapshot.infrastructureLevel < 2
          ? `Upgrade Town Utilities (currently L${snapshot.infrastructureLevel}/4) to unlock Level 2 and Level 3 commercial & residential expansions.`
          : `Build more parks, clinics, or upgraded shops so Reputation and stability climb toward the next Town Level.`,
      expectedBenefit: "Unlocks higher-earning Level 2–3 buildings & outer plots",
      costEstimate: `$${320 + snapshot.infrastructureLevel * 280}`,
      tradeOff: "Adds modest utility upkeep while unlocking high-yield upgrades.",
    });
  }

  if (snapshot.pollution >= 48 && recommendations.length < 3) {
    recommendations.push({
      title: "Add a Green Park or Waste & Recycling",
      action: `Pollution is at ${snapshot.pollution}%. Adding a Green Park or Recycling yard protects Public Health (${snapshot.publicHealth}%) and keeps residents moving in.`,
      expectedBenefit: "-5% to -9% pollution · Higher health & trust",
      costEstimate: `$${FACILITY_CATALOG.park.cost}–$${FACILITY_CATALOG.recycling.cost}`,
      tradeOff: "Parks cost upkeep instead of direct cash revenue.",
    });
  }

  const trimmed = recommendations.slice(0, 3);
  if (trimmed.length === 0) {
    trimmed.push({
      title: "Build a Local Market",
      action:
        "Add a Local Market near Maple Homes to turn resident foot traffic into steady per-second revenue.",
      expectedBenefit: "+$1.7/sec net income · +14 jobs",
      costEstimate: `$${FACILITY_CATALOG.market.cost}`,
      tradeOff: "Needs 8 workers, 3 Water, and 5 Power.",
    });
  }

  const netLabel =
    snapshot.netPerSec >= 0
      ? `+$${snapshot.netPerSec.toFixed(1)}/sec`
      : `-$${Math.abs(snapshot.netPerSec).toFixed(1)}/sec`;

  const diagnosisParts: string[] = [
    `${snapshot.regionName} (Level ${snapshot.townLevel}) is earning $${snapshot.incomePerSec.toFixed(1)}/sec against $${snapshot.expensesPerSec.toFixed(1)}/sec in upkeep & wages (net ${netLabel}).`,
  ];
  if (snapshot.waterSurplus < 0 || snapshot.powerSurplus < 0) {
    diagnosisParts.push(
      `Utility shortfall (Water ${snapshot.waterSurplus}, Power ${snapshot.powerSurplus}) is actively throttling town growth and earnings.`
    );
  } else if (workerShortage) {
    diagnosisParts.push(
      `Business staffing is ${snapshot.workerEfficiency}% (${snapshot.skilledWorkers}/${snapshot.requiredSkilledWorkers} skilled), holding back shop output.`
    );
  } else {
    diagnosisParts.push(
      `${snapshot.residents}/${snapshot.housingCapacity} homes are occupied with ${snapshot.workerEfficiency}% staffing efficiency.`
    );
  }

  return {
    diagnosis: diagnosisParts.join(" "),
    recommendations: trimmed,
  };
}

function round1Str(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}
