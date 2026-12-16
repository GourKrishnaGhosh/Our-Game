import React from "react";
import { Building2, Bus, GraduationCap, Users } from "lucide-react";
import {
  getAddVehiclesValidation,
  getDistrictUpgradeValidation,
  getHireWorkersValidation,
} from "../state/cityStore";
import type { CityRegionState } from "../types/city";

interface DevelopmentPanelProps {
  region: CityRegionState;
  onHireWorkers: () => void;
  onAddVehicles: () => void;
  onUpgradeInfrastructure: () => void;
  onUpgradeSchools: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function DevelopmentPanel({
  region,
  onHireWorkers,
  onAddVehicles,
  onUpgradeInfrastructure,
  onUpgradeSchools,
  stopCanvasPropagation,
}: DevelopmentPanelProps) {
  const hire = getHireWorkersValidation(region);
  const vehicles = getAddVehiclesValidation(region);
  const infra = getDistrictUpgradeValidation(region, "infrastructure");
  const schools = getDistrictUpgradeValidation(region, "schools");
  const wf = region.workforce;
  const tr = region.transit;

  const cards = [
    {
      id: "hire_workers",
      label: "Hire Staff",
      icon: Users,
      costText: `$${hire.cost}`,
      impactText: `+${hire.batchSize} staff · ${wf?.workerEfficiency ?? 100}% active`,
      permitted: hire.permitted,
      reason: hire.reason,
      accent: "text-emerald-300",
      onClick: onHireWorkers,
    },
    {
      id: "add_vehicles",
      label: "Add Buses",
      icon: Bus,
      costText: `$${vehicles.cost}`,
      impactText: `+${vehicles.batchSize} buses · ${tr?.fleetVehicles ?? 4} running`,
      permitted: vehicles.permitted,
      reason: vehicles.reason,
      accent: "text-sky-300",
      onClick: onAddVehicles,
    },
    {
      id: "upgrade_infra",
      label: "Town Utilities",
      icon: Building2,
      costText: infra.level >= 4 ? "MAX" : `$${infra.cost}`,
      impactText: `Level ${infra.level}/4 · Unlocks L2–3`,
      permitted: infra.permitted,
      reason: infra.reason,
      accent: "text-amber-300",
      onClick: onUpgradeInfrastructure,
    },
    {
      id: "upgrade_schools",
      label: "School Budget",
      icon: GraduationCap,
      costText: schools.level >= 4 ? "MAX" : `$${schools.cost}`,
      impactText: `Level ${schools.level}/4 · ${region.services?.educationCapacity ?? 0} seats`,
      permitted: schools.permitted,
      reason: schools.reason,
      accent: "text-emerald-200",
      onClick: onUpgradeSchools,
    },
  ];

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed bottom-14 inset-x-3 lg:inset-x-auto lg:bottom-3 lg:left-1/2 lg:-translate-x-1/2 grid grid-cols-2 sm:grid-cols-4 lg:flex items-stretch gap-1.5 rounded-2xl bg-[#0F1E24]/95 border border-white/15 p-1.5 shadow-2xl tabular-nums lg:max-w-[calc(100vw-190px)]"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <button
            key={card.id}
            type="button"
            disabled={!card.permitted}
            onClick={card.onClick}
            title={card.reason ?? `${card.label}: ${card.impactText} (${card.costText})`}
            className="flex flex-col justify-between gap-0.5 rounded-xl border border-white/10 bg-[#152830] hover:bg-[#1B333D] disabled:opacity-55 disabled:hover:bg-[#152830] px-2.5 py-1.5 text-left transition min-w-0 lg:min-w-[144px]"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white whitespace-nowrap min-w-0 truncate">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${card.accent}`} />
                <span className="truncate">{card.label}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold text-amber-200 shrink-0">
                {card.costText}
              </span>
            </div>
            <span className="text-[10px] text-stone-300 truncate">
              {card.reason ? card.reason : card.impactText}
            </span>
          </button>
        );
      })}
    </div>
  );
}
