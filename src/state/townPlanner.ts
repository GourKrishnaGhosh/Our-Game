import type {
  CityRegionState,
  FacilityType,
  QuarterId,
  TownProject,
  TownPulseCategory,
  TownPulseStatus,
} from "../types/city";
import { getNextTierRequirements, getRegisteredBusStopSegmentIds } from "./cityStore";

export interface PlannerActionItem {
  id: string;
  priority: "critical" | "high" | "medium" | "low";
  category: "roads" | "utilities" | "services" | "zoning" | "economy";
  title: string;
  description: string;
  suggestedFacility?: Exclude<FacilityType, "none">;
  targetParcel?: { row: number; col: number };
  targetQuarter?: QuarterId;
}

export interface QuarterDiagnostic {
  quarter: QuarterId;
  quarterName: string;
  totalParcels: number;
  unlockedParcels: number;
  builtParcels: number;
  vacantParcels: number;
  roadConnectedParcels: number;
  status: "thriving" | "stable" | "needs_attention" | "critical";
  keyIssue?: string;
}

export interface TownPlanReport {
  summary: string;
  townPulse: TownPulseCategory[];
  priorities: PlannerActionItem[];
  quarterDiagnostics: QuarterDiagnostic[];
  stats: {
    housingSatisfaction: number;
    jobBalanceRatio: number;
    utilitySecurityScore: number;
    roadConnectivityRate: number;
  };
}

const QUARTER_NAMES: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

function computeTownPulse(region: CityRegionState): TownPulseCategory[] {
  const econ = region.economy;
  const netPerSec = econ?.netPerSec ?? 0;
  const cash = region.metrics.cash;
  const waterSurplus = (region.services?.waterSupply ?? 0) - (region.services?.waterDemand ?? 0);
  const powerSurplus = (region.services?.powerSupply ?? 0) - (region.services?.powerDemand ?? 0);
  const totalSegs = region.roadNetwork?.totalSegments ?? 0;
  const connSegs = region.roadNetwork?.connectedSegments ?? 0;
  const disconnectedBuilt = region.roadNetwork?.disconnectedRoadBuildings ?? 0;
  const busCount = region.purchasedBuses ?? region.transit?.purchasedBuses ?? 0;
  const stopCount = getRegisteredBusStopSegmentIds(region).length;
  const pop = region.population.total;
  const cap = region.population.housingCapacity;
  const jobs = region.population.jobsAvailable;
  const employed = region.population.employed;
  const eff = region.workforce?.workerEfficiency ?? 100;
  const healthCov = Math.round(region.services?.healthcareCoverage ?? 0);
  const eduCov = Math.round(region.services?.educationCoverage ?? 0);
  const tierInfo = getNextTierRequirements(region);

  const economyStatus: TownPulseStatus =
    cash < 0 || netPerSec < -0.5
      ? "critical"
      : netPerSec < 0.25
        ? "watch"
        : "healthy";

  const utilStatus: TownPulseStatus =
    waterSurplus < 0 || powerSurplus < 0
      ? "critical"
      : waterSurplus < 6 || powerSurplus < 6
        ? "watch"
        : "healthy";

  const roadStatus: TownPulseStatus =
    disconnectedBuilt > 0
      ? "critical"
      : connSegs < totalSegs || (busCount > 0 && stopCount === 0)
        ? "watch"
        : "healthy";

  const housingHeadroom = cap - pop;
  const housingStatus: TownPulseStatus =
    cap > 0 && housingHeadroom <= 2
      ? "critical"
      : housingHeadroom <= 10 || jobs < Math.round(pop * 0.65)
        ? "watch"
        : "healthy";

  const workforceStatus: TownPulseStatus =
    eff < 80 ? "critical" : eff < 95 ? "watch" : "healthy";

  const servicesStatus: TownPulseStatus =
    healthCov < 50 || eduCov < 50
      ? "critical"
      : healthCov < 75 || eduCov < 75
        ? "watch"
        : "healthy";

  const tierStatus: TownPulseStatus =
    tierInfo.nextTier === null
      ? "healthy"
      : tierInfo.requirements.every((r) => r.met)
        ? "healthy"
        : "watch";

  return [
    {
      id: "economy",
      label: "Economy & Treasury",
      status: economyStatus,
      metricLabel: `${netPerSec >= 0 ? "+" : "-"}$${Math.abs(netPerSec).toFixed(2)}/s net ($${cash.toLocaleString()} cash)`,
      detail: econ
        ? `Gross +$${econ.grossPerDay}/cycle vs -$${econ.upkeepPerDay} upkeep.`
        : "Continuous second-by-second treasury tracking.",
    },
    {
      id: "utilities",
      label: "Water & Power Grid",
      status: utilStatus,
      metricLabel: `Water ${waterSurplus >= 0 ? `+${waterSurplus}` : waterSurplus} · Power ${powerSurplus >= 0 ? `+${powerSurplus}` : powerSurplus}`,
      detail: `Supply ${region.services.waterSupply}W / ${region.services.powerSupply}P vs Demand ${region.services.waterDemand}W / ${region.services.powerDemand}P.`,
    },
    {
      id: "roads_transit",
      label: "Roads & Bus Transit",
      status: roadStatus,
      metricLabel: `${connSegs}/${totalSegs} roads linked · ${busCount} buses · ${stopCount} stops`,
      detail:
        disconnectedBuilt > 0
          ? `${disconnectedBuilt} built parcel(s) are disconnected from Town Square.`
          : busCount > 0 && stopCount === 0
            ? "Buses active, place Bus Stops along Collector+ corridors."
            : `${region.transit?.passengerCapacity ?? 0} rider capacity (${region.transit?.reliability ?? 0}% reliability).`,
    },
    {
      id: "housing_jobs",
      label: "Housing & Jobs",
      status: housingStatus,
      metricLabel: `${pop}/${cap} housed · ${employed}/${jobs} jobs filled`,
      detail:
        housingHeadroom <= 6
          ? `Only ${Math.max(0, housingHeadroom)} spare home slots left.`
          : `${housingHeadroom} open home slots; ${Math.max(0, jobs - employed)} open jobs.`,
    },
    {
      id: "workforce",
      label: "Staffing & Workforce",
      status: workforceStatus,
      metricLabel: `${eff}% efficiency · ${region.hiredStaff ?? 0} municipal staff`,
      detail: `Skilled: ${region.workforce?.skilledWorkers ?? 0}/${region.workforce?.requiredSkilledWorkers ?? 0} · Total: ${region.workforce?.totalWorkers ?? 0}/${region.workforce?.requiredWorkers ?? 0}.`,
    },
    {
      id: "services",
      label: "Public Services",
      status: servicesStatus,
      metricLabel: `Health ${healthCov}% · Education ${eduCov}%`,
      detail: `Public health ${region.environment.publicHealth}% · Pollution ${region.environment.pollution}%.`,
    },
    {
      id: "expansion",
      label: "Territory Expansion",
      status: tierStatus,
      metricLabel: `Tier ${region.tier} · ${tierInfo.unlockedParcels}/140 parcels unlocked`,
      detail: tierInfo.summary,
    },
  ];
}

export function generateTownProjectTemplates(region: CityRegionState): TownProject[] {
  const templates: TownProject[] = [];
  const waterSurplus = region.services.waterSupply - region.services.waterDemand;
  const powerSurplus = region.services.powerSupply - region.services.powerDemand;
  const vacant = region.grid.find(
    (b) => b.unlocked && b.facility === "none" && b.quarter !== "civic_square"
  );

  // 1. Utility Resilience Plan
  if (waterSurplus < 6 || powerSurplus < 6) {
    templates.push({
      id: "tpl_utilities_resilience",
      title: "Grid & Water Resilience Plan",
      summary: "Eliminate utility deficits and build a clean reserve before expanding neighborhoods.",
      category: "utilities",
      status: "active",
      createdAt: Date.now(),
      steps: [
        ...(waterSurplus < 6
          ? [
              {
                id: "step_water",
                title: "Construct a Water Station",
                detail: "Place on a road-connected open parcel to restore water surplus.",
                status: "pending" as const,
                kind: "build_facility" as const,
                facility: "water_plant" as const,
                targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
              },
            ]
          : []),
        ...(powerSurplus < 6
          ? [
              {
                id: "step_solar",
                title: "Construct a Solar Microgrid",
                detail: "Expand clean electric generation to eliminate brownout penalties.",
                status: "pending" as const,
                kind: "build_facility" as const,
                facility: "solar_array" as const,
                targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
              },
            ]
          : []),
        {
          id: "step_infra",
          title: `Upgrade District Infrastructure to Tier ${Math.min(4, region.upgrades.infrastructure + 1)}`,
          detail: "Boost grid capacity and unlock L2-L3 building upgrades.",
          status: "pending",
          kind: "upgrade_district",
          upgradeCategory: "infrastructure",
          targetValue: Math.min(4, region.upgrades.infrastructure + 1),
        },
      ],
    });
  }

  // 2. Transit & Bus Service Plan
  const stopCount = getRegisteredBusStopSegmentIds(region).length;
  templates.push({
    id: "tpl_bus_corridor",
    title: "Connected Bus Corridor Rollout",
    summary: "Expand municipal buses, upgrade street corridors, and place dedicated bus stops.",
    category: "transit",
    status: "active",
    createdAt: Date.now(),
    steps: [
      {
        id: "step_buy_bus",
        title: `Commission ${Math.max(2, (region.purchasedBuses ?? 0) + 1)} municipal buses`,
        detail: "Raises passenger capacity and real-time fare income.",
        status: "pending",
        kind: "buy_bus",
        targetValue: Math.max(2, (region.purchasedBuses ?? 0) + 1),
      },
      {
        id: "step_bus_stop",
        title: `Register ${Math.max(2, stopCount + 1)} road-connected bus stops`,
        detail: "Use the Bus Stop tool on Collector, Boulevard, or Transit roads.",
        status: "pending",
        kind: "place_bus_stop",
        targetValue: Math.max(2, stopCount + 1),
      },
      {
        id: "step_transit_upg",
        title: `Advance Transit System to Tier ${Math.min(4, region.upgrades.transit + 1)}`,
        detail: "Improves transit reliability and lowers vehicle emissions.",
        status: "pending",
        kind: "upgrade_district",
        upgradeCategory: "transit",
        targetValue: Math.min(4, region.upgrades.transit + 1),
      },
    ],
  });

  // 3. Growth & Workforce Balance Plan
  const targetSchoolOrHousing: Exclude<FacilityType, "none"> =
    region.services.educationCoverage < 75 ? "school" : "housing";
  templates.push({
    id: "tpl_growth_workforce",
    title: "Housing, Commerce & Workforce Plan",
    summary: "Balance residential capacity, skilled staffing, and commercial income.",
    category: "workforce",
    status: "active",
    createdAt: Date.now(),
    steps: [
      {
        id: "step_staff",
        title: `Reach ${Math.max(2, (region.hiredStaff ?? 0) + 1)} hired municipal staff`,
        detail: "Recruit staff in the Manage dock to lift building efficiency.",
        status: "pending",
        kind: "hire_staff",
        targetValue: Math.max(2, (region.hiredStaff ?? 0) + 1),
      },
      {
        id: "step_school_or_housing",
        title:
          targetSchoolOrHousing === "school"
            ? "Build a Public School for skilled labor"
            : "Build Residential Housing",
        detail: "Place on a connected plot to grow population and skilled capacity.",
        status: "pending",
        kind: "build_facility",
        facility: targetSchoolOrHousing,
        targetPlot: vacant ? { row: vacant.row, col: vacant.col } : undefined,
      },
      {
        id: "step_workers_upg",
        title: `Upgrade Workforce Training to Tier ${Math.min(4, region.upgrades.workers + 1)}`,
        detail: "Adds skilled workers and boosts municipal productivity.",
        status: "pending",
        kind: "upgrade_district",
        upgradeCategory: "workers",
        targetValue: Math.min(4, region.upgrades.workers + 1),
      },
    ],
  });

  return templates;
}

/**
 * Analyzes the region's urban layout, utilities, roads, and services to generate
 * a transparent category-by-category Town Pulse and actionable priorities.
 */
export function generateTownPlanReport(region: CityRegionState): TownPlanReport {
  const priorities: PlannerActionItem[] = [];

  const waterHeadroom = region.services.waterSupply - region.services.waterDemand;
  const powerHeadroom = region.services.powerSupply - region.services.powerDemand;

  if (waterHeadroom < 0) {
    const vacantPlot = region.grid.find(
      (b) => b.unlocked && b.facility === "none" && b.quarter !== "civic_square"
    );
    priorities.push({
      id: "util_water_critical",
      priority: "critical",
      category: "utilities",
      title: "Municipal Water Deficit",
      description: `Water demand (${region.services.waterDemand}) exceeds pumping capacity (${region.services.waterSupply}). Construct a Water Plant to prevent contamination and illness.`,
      suggestedFacility: "water_plant",
      targetParcel: vacantPlot ? { row: vacantPlot.row, col: vacantPlot.col } : undefined,
    });
  }

  if (powerHeadroom < 0) {
    const vacantPlot = region.grid.find(
      (b) => b.unlocked && b.facility === "none" && b.quarter !== "civic_square"
    );
    priorities.push({
      id: "util_power_critical",
      priority: "critical",
      category: "utilities",
      title: "Electrical Grid Brownout",
      description: `Power demand (${region.services.powerDemand}) exceeds generation (${region.services.powerSupply}). Build a Solar Array to energize idle buildings.`,
      suggestedFacility: "solar_array",
      targetParcel: vacantPlot ? { row: vacantPlot.row, col: vacantPlot.col } : undefined,
    });
  }

  const disconnectedBuilt = region.roadNetwork?.disconnectedRoadBuildings ?? 0;
  if (disconnectedBuilt > 0) {
    const unservedBlock = region.grid.find(
      (b) => b.unlocked && b.facility !== "none" && b.facility !== "park"
    );
    priorities.push({
      id: "road_disconnected_buildings",
      priority: "high",
      category: "roads",
      title: "Parcels Lacking Street Connections",
      description: `${disconnectedBuilt} built facility parcels cannot access the road network, preventing service vehicle and worker transit.`,
      targetParcel: unservedBlock ? { row: unservedBlock.row, col: unservedBlock.col } : undefined,
    });
  }

  if (region.services.healthcareCoverage < 70) {
    const nePlot = region.grid.find(
      (b) => b.quarter === "residential_ne" && b.facility === "none" && b.unlocked
    );
    priorities.push({
      id: "service_healthcare_low",
      priority: "high",
      category: "services",
      title: "Healthcare Shortage",
      description: `Healthcare coverage is at ${Math.round(region.services.healthcareCoverage)}%. Residents require an accessible Clinic to reduce sickness and raise life expectancy.`,
      suggestedFacility: "clinic",
      targetParcel: nePlot ? { row: nePlot.row, col: nePlot.col } : undefined,
      targetQuarter: "residential_ne",
    });
  }

  if (region.services.educationCoverage < 70) {
    const plot = region.grid.find(
      (b) => b.unlocked && b.facility === "none" && b.quarter !== "civic_square"
    );
    priorities.push({
      id: "service_education_low",
      priority: "medium",
      category: "services",
      title: "Education & Skilled Workforce Gap",
      description: `Education coverage is at ${Math.round(region.services.educationCoverage)}%. Build a School campus to train citizens for advanced commercial and transit positions.`,
      suggestedFacility: "school",
      targetParcel: plot ? { row: plot.row, col: plot.col } : undefined,
    });
  }

  const pop = region.population.total;
  const capacity = region.population.housingCapacity;
  if (pop >= capacity * 0.95 && capacity > 0) {
    const resPlot = region.grid.find(
      (b) => b.unlocked && b.facility === "none" && b.quarter !== "civic_square"
    );
    priorities.push({
      id: "zoning_housing_shortage",
      priority: "high",
      category: "zoning",
      title: "Severe Housing Shortage",
      description: `Residential occupancy is at ${Math.round((pop / capacity) * 100)}%. Build residential neighborhoods to accommodate newcomers and grow your tax base.`,
      suggestedFacility: "housing",
      targetParcel: resPlot ? { row: resPlot.row, col: resPlot.col } : undefined,
      targetQuarter: "residential_ne",
    });
  }

  const hasAirport = region.grid.some((b) => b.facility === "airport");
  if (!hasAirport && region.tier >= 2 && region.metrics.cash >= 1500) {
    priorities.push({
      id: "infra_airport_opportunity",
      priority: "low",
      category: "economy",
      title: "Aviation Infrastructure Opportunity",
      description: "Establishing a Regional Airport will initiate passenger air traffic, expand tourism revenue, and create high-wage aviation careers.",
    });
  }

  const quarters: QuarterId[] = [
    "civic_square",
    "residential_ne",
    "commercial_nw",
    "waterfront_sw",
    "transit_se",
    "outskirts",
  ];

  const quarterDiagnostics: QuarterDiagnostic[] = quarters.map((qid) => {
    const blocks = region.grid.filter((b) => b.quarter === qid);
    const unlocked = blocks.filter((b) => b.unlocked);
    const built = unlocked.filter((b) => b.facility !== "none");
    const vacant = unlocked.filter((b) => b.facility === "none");

    let status: QuarterDiagnostic["status"] = "stable";
    let keyIssue: string | undefined;

    if (unlocked.length === 0) {
      status = "stable";
      keyIssue = "Locked territory awaiting city tier expansion.";
    } else if (built.length === 0 && qid !== "civic_square") {
      status = "needs_attention";
      keyIssue = "Vacant plots ready for zoning and construction.";
    } else if (powerHeadroom < 0 || waterHeadroom < 0) {
      status = "needs_attention";
      keyIssue = "Strained municipal utility delivery.";
    } else {
      status = "thriving";
      keyIssue = "Infrastructure and zoning operating smoothly.";
    }

    return {
      quarter: qid,
      quarterName: QUARTER_NAMES[qid],
      totalParcels: blocks.length,
      unlockedParcels: unlocked.length,
      builtParcels: built.length,
      vacantParcels: vacant.length,
      roadConnectedParcels: built.length,
      status,
      keyIssue,
    };
  });

  const townPulse = computeTownPulse(region);
  const criticalCount = townPulse.filter((c) => c.status === "critical").length;
  const watchCount = townPulse.filter((c) => c.status === "watch").length;

  let summary = `${region.name} has ${criticalCount} critical systems and ${watchCount} watch areas across 7 civic categories.`;
  if (criticalCount === 0 && watchCount === 0) {
    summary = "All seven town systems (economy, utilities, roads, transit, housing, staffing, services) are currently healthy.";
  } else if (priorities.length > 0 && priorities[0].priority === "critical") {
    summary = `Immediate bottleneck: ${priorities[0].title}. Check Town Pulse details below to restore stability.`;
  } else if (priorities.length > 0) {
    summary = `Primary opportunity: ${priorities[0].title}. Addressing this expands capacity and cashflow.`;
  }

  const jobsBalance =
    region.population.jobsAvailable > 0
      ? Number((region.population.employed / region.population.jobsAvailable).toFixed(2))
      : 1.0;

  const roadConnRate =
    region.roadNetwork && region.roadNetwork.totalSegments > 0
      ? Math.round(
          (region.roadNetwork.connectedSegments / region.roadNetwork.totalSegments) * 100
        )
      : 100;

  return {
    summary,
    townPulse,
    priorities,
    quarterDiagnostics,
    stats: {
      housingSatisfaction: Math.round(region.population.satisfaction),
      jobBalanceRatio: jobsBalance,
      utilitySecurityScore: Math.round(
        (region.environment.waterSecurity + region.environment.energySecurity) / 2
      ),
      roadConnectivityRate: roadConnRate,
    },
  };
}
