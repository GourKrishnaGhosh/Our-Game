import type {
  CityRegionState,
  FacilityType,
  QuarterId,
} from "../types/city";

export type CityGrade = "A+" | "A" | "B" | "C" | "D" | "F";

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
  cityGrade: CityGrade;
  score: number; // 0..100
  summary: string;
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

/**
 * Analyzes the region's urban layout, utilities, roads, and services to generate
 * an actionable diagnostic report.
 */
export function generateTownPlanReport(region: CityRegionState): TownPlanReport {
  const priorities: PlannerActionItem[] = [];

  // 1. Water & Power headroom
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

  // 2. Road Connectivity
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

  // 3. Healthcare & Education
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

  // 4. Housing vs Jobs Balance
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

  // 5. Aviation & Long-range Economy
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

  // Compute Diagnostics per Quarter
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

  // Calculate overall score (0..100)
  let score = 75;
  if (waterHeadroom < 0) score -= 25;
  if (powerHeadroom < 0) score -= 25;
  if (disconnectedBuilt > 0) score -= Math.min(15, disconnectedBuilt * 5);
  if (region.services.healthcareCoverage < 60) score -= 10;
  if (region.services.educationCoverage < 60) score -= 10;
  if (region.environment.pollution > 45) score -= 10;
  if (region.metrics.cash < 0) score -= 15;
  if (region.population.satisfaction >= 80) score += 10;
  if (region.roadNetwork && region.roadNetwork.connectedSegments >= 16) score += 10;
  score = Math.max(10, Math.min(100, score));

  let cityGrade: CityGrade = "B";
  if (score >= 93) cityGrade = "A+";
  else if (score >= 85) cityGrade = "A";
  else if (score >= 70) cityGrade = "B";
  else if (score >= 55) cityGrade = "C";
  else if (score >= 40) cityGrade = "D";
  else cityGrade = "F";

  let summary = "The city is progressing steadily with balanced development.";
  if (score >= 90) {
    summary = "Outstanding municipal management! Infrastructure, roads, and civic utilities are running at peak performance.";
  } else if (priorities.length > 0 && priorities[0].priority === "critical") {
    summary = `Urgent intervention needed: ${priorities[0].title}. Address immediate shortages to prevent civil unrest and service breakdown.`;
  } else if (priorities.length > 0) {
    summary = `Key opportunity: ${priorities[0].title}. Improving this area will boost citizen satisfaction and city growth.`;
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
    cityGrade,
    score,
    summary,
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
