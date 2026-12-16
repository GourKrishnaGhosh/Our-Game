import type { CityRegionState } from "../types/city";
import { computeServicesFromGrid } from "./cityStore";

export interface CityAlertItem {
  id: string;
  severity: "critical" | "warning" | "info";
  label: string;
  detail: string;
}

/**
 * Computes up to 2 highest-priority town alerts directly from live simulation state.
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
  const damagedCount = region.grid.filter((b) => b.unlocked && b.damaged).length;

  if (damagedCount > 0) {
    alerts.push({
      id: "damaged_facilities",
      severity: "critical",
      label: `${damagedCount} Needs Repair`,
      detail: `${damagedCount} ${damagedCount === 1 ? "building is" : "buildings are"} running at half output until repaired.`,
    });
  }
  if (powerSurplus < 0) {
    alerts.push({
      id: "power_deficit",
      severity: "critical",
      label: "Power Low",
      detail: `Town is ${Math.abs(powerSurplus)} power short, reducing shop and workshop earnings.`,
    });
  }
  if (waterSurplus < 0) {
    alerts.push({
      id: "water_deficit",
      severity: "critical",
      label: "Water Low",
      detail: `Town is ${Math.abs(waterSurplus)} water short, slowing resident move-ins.`,
    });
  }
  if (region.metrics.cash < 0) {
    alerts.push({
      id: "treasury_debt",
      severity: "critical",
      label: "Low Funds",
      detail: `Town funds are -$${Math.abs(region.metrics.cash)}.`,
    });
  }

  if (region.workforce && region.workforce.workerEfficiency < 90) {
    alerts.push({
      id: "understaffed",
      severity: "warning",
      label: `Needs Staff (${region.workforce.workerEfficiency}%)`,
      detail: `Need ${region.workforce.requiredSkilledWorkers} skilled workers (have ${region.workforce.skilledWorkers}).`,
    });
  }

  if (region.environment.pollution >= 60) {
    alerts.push({
      id: "high_smog",
      severity: "warning",
      label: `Smoggy Air (${region.environment.pollution}%)`,
      detail: "Plant parks or add recycling to clear town air.",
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
