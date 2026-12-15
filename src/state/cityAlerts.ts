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
  const damagedCount = region.grid.filter((b) => b.unlocked && b.damaged).length;

  if (region.recoveryTurnRequired) {
    alerts.push({
      id: "recovery_required",
      severity: "critical",
      label: "Recovery Turn",
      detail: "Multiple core meters dropped below 25. Stabilize meters via Council before Synergy returns.",
    });
  }
  if (damagedCount > 0) {
    alerts.push({
      id: "damaged_facilities",
      severity: "critical",
      label: `${damagedCount} Damaged`,
      detail: `${damagedCount} ${damagedCount === 1 ? "facility is" : "facilities are"} running at 50% output until repaired.`,
    });
  }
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
