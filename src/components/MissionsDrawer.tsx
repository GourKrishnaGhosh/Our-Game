import React from "react";
import { CheckCircle2, Compass, X } from "lucide-react";
import { getMissionProgress } from "../state/cityStore";
import type { CityRegionState, CivicContract, FacilityType } from "../types/city";

interface MissionsDrawerProps {
  region: CityRegionState;
  openContracts: CivicContract[];
  canAskToday: boolean;
  loadingDilemma: boolean;
  onFocusVacantPlot: (preferredFacility?: Exclude<FacilityType, "none">) => void;
  onFocusParcel: (row: number, col: number) => void;
  onCompleteContract: (contractId: string) => void;
  onOpenDirector: (followUpTopic?: string) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function MissionsDrawer({
  region,
  openContracts,
  canAskToday,
  loadingDilemma,
  onFocusVacantPlot,
  onFocusParcel,
  onCompleteContract,
  onOpenDirector,
  onClose,
  stopCanvasPropagation,
}: MissionsDrawerProps) {
  const activeMissions = region.missions.filter((m) => m.status === "active");
  const completedMissions = region.missions.filter((m) => m.status === "completed");
  const failedCount = region.missions.filter((m) => m.status === "failed").length;

  return (
    <aside
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto absolute top-16 right-3 w-[320px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-110px)] overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-md border border-white/15 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-stone-100">
          <Compass className="w-4 h-4 text-amber-300" />
          <span>Missions & Tasks</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-stone-400">
          <span>
            {completedMissions.length} done · {failedCount} missed
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 text-stone-400 hover:text-white"
            aria-label="Close missions drawer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {activeMissions.length === 0 ? (
        <button
          type="button"
          onClick={() => onOpenDirector()}
          className="w-full p-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/30 text-left text-xs text-amber-100"
        >
          No active missions right now. Ask the World Director for your next city objective.
        </button>
      ) : (
        <div className="space-y-2">
          {activeMissions.map((m) => {
            const prog = getMissionProgress(region, m);
            return (
              <div
                key={m.id}
                className="p-3 rounded-xl bg-slate-900/90 border border-white/10 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-amber-200 leading-snug">
                    {m.title}
                  </span>
                  <span className="text-[11px] text-stone-400 shrink-0">
                    Due Day {m.deadlineDay}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 leading-relaxed">
                  {m.objective.label}
                </p>
                <div className="flex items-center justify-between text-[11px] pt-0.5">
                  <span className="text-emerald-300 font-medium">
                    {prog.progressText}
                  </span>
                  {m.objective.type === "build_facility" && (
                    <button
                      type="button"
                      onClick={() =>
                        onFocusVacantPlot(
                          m.objective.facility && m.objective.facility !== "none"
                            ? m.objective.facility
                            : undefined
                        )
                      }
                      className="text-sky-300 hover:underline font-medium"
                    >
                      Find Plot
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {completedMissions[0]?.followUpTopic && (
        <button
          type="button"
          disabled={loadingDilemma || !canAskToday}
          onClick={() => onOpenDirector(completedMissions[0].followUpTopic)}
          className="w-full flex items-center gap-2 p-2.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-400/30 text-left text-[11px] text-emerald-200 disabled:opacity-40"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
          <span className="line-clamp-2">
            Next Stage: {completedMissions[0].followUpTopic}
          </span>
        </button>
      )}

      {openContracts.length > 0 && (
        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="text-[11px] font-medium text-stone-400">
            Civic Inspections ({openContracts.length})
          </div>
          {openContracts.slice(0, 3).map((c) => (
            <div
              key={c.id}
              className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10 space-y-1.5 text-[11px]"
            >
              <div className="flex justify-between gap-2 font-medium text-stone-100">
                <span className="truncate">{c.title}</span>
                <span className="text-emerald-300 shrink-0">+${c.cashReward}</span>
              </div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onFocusParcel(c.row, c.col)}
                  className="text-sky-300 hover:underline"
                >
                  Show Parcel ({c.row + 1},{c.col + 1})
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteContract(c.id)}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold"
                >
                  Complete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
