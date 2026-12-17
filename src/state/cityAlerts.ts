import type { CityRegionState } from "../types/city";
import { computeServicesFromGrid } from "./cityStore";

export interface CityAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  label: string;
  detail: string;
}

/**
 * Computes up to 2 highest-priority city alerts for the minimal top HUD
 * directly from live simulation state.
 */
export function deriveCityAlerts(
  region: CityRegionState,
  maxAlerts = 2
): CityAlertItem[] {
  const alerts: CityAlertItem[] = [];
  const services =
    region.services ??
    computeServicesFromGrid(
      region.grid,
      region.population.total,
      region.upgrades.infrastructure
    );
  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;

  if (powerSurplus < 0) {
    alerts.push({
      id: "power_deficit",
      severity: "critical",
      label: "Power Shortage",
      detail: `Grid is ${Math.abs(powerSurplus)} power short, reducing city income.`,
    });
  }
  if (waterSurplus < 0) {
    alerts.push({
      id: "water_deficit",
      severity: "critical",
      label: "Water Shortage",
      detail: `Supply is ${Math.abs(waterSurplus)} water short, hurting health and growth.`,
    });
  }
  if (region.metrics.cash < 0) {
    alerts.push({
      id: "treasury_debt",
      severity: "critical",
      label: "In Debt",
      detail: `Treasury is -$${Math.abs(region.metrics.cash)} and accruing daily interest.`,
    });
  }

  const roadNet = region.roadNetwork;
  if (roadNet && roadNet.unconnectedBuiltBuildings > 0) {
    alerts.push({
      id: "unconnected_buildings",
      severity: "critical",
      label:
        roadNet.disconnectedRoadBuildings > 0
          ? `${roadNet.unconnectedBuiltBuildings} Isolated Bldg`
          : `${roadNet.unconnectedBuiltBuildings} No Road Access`,
      detail:
        roadNet.disconnectedRoadBuildings > 0
          ? `${roadNet.unconnectedBuiltBuildings} building(s) are cut off from the Town Square road network.`
          : `${roadNet.unconnectedBuiltBuildings} building(s) need an adjacent road connection.`,
    });
  } else if (roadNet && roadNet.disconnectedSegments > 0) {
    alerts.push({
      id: "disconnected_roads",
      severity: "warning",
      label: `${roadNet.disconnectedSegments} Unlinked Road${roadNet.disconnectedSegments === 1 ? "" : "s"}`,
      detail: `${roadNet.disconnectedSegments} road segment(s) are not connected to the Town Square network.`,
    });
  }

  const activeResistances = (["guild", "commons", "directorate"] as const)
    .map((id) => region.factions[id])
    .filter((f) => f.resistance !== "none");
  if (activeResistances.length > 0) {
    const first = activeResistances[0];
    alerts.push({
      id: `resistance_${first.id}`,
      severity: "warning",
      label:
        first.resistance === "construction_strike"
          ? "Builder Strike"
          : first.resistance === "plaza_protest"
            ? "Civic Protest"
            : "Upkeep Decay",
      detail: `${first.name} loyalty dropped to ${first.loyalty}%.`,
    });
  }

  if (region.workforce && region.workforce.workerEfficiency < 90) {
    alerts.push({
      id: "understaffed",
      severity: "warning",
      label: `Understaffed (${region.workforce.workerEfficiency}%)`,
      detail: `Need ${region.workforce.requiredSkilledWorkers} skilled workers (have ${region.workforce.skilledWorkers}).`,
    });
  }

  if (region.environment.pollution >= 60) {
    alerts.push({
      id: "high_smog",
      severity: "warning",
      label: `High Smog (${region.environment.pollution}%)`,
      detail: "Build parks or recycling to clear urban air.",
    });
  }

  if (region.environment.floodRisk >= 70) {
    alerts.push({
      id: "flood_risk",
      severity: "warning",
      label: `Flood Risk (${region.environment.floodRisk}%)`,
      detail: "Add water stations or parks to improve drainage.",
    });
  }

  return alerts.slice(0, maxAlerts);
}
