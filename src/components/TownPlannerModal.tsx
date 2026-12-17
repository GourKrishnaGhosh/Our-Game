import React from "react";
import {
  Compass,
  MapPin,
  TrendingUp,
  X,
} from "lucide-react";
import type { CityRegionState, FacilityType } from "../types/city";
import { generateTownPlanReport, type PlannerActionItem } from "../state/townPlanner";
import { soundEngine } from "../world/soundEngine";

interface TownPlannerModalProps {
  region: CityRegionState;
  onFocusParcel?: (row: number, col: number) => void;
  onSelectBlueprint?: (facility: Exclude<FacilityType, "none">) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function getGradeBadgeColor(grade: string): string {
  switch (grade) {
    case "A+":
    case "A":
      return "bg-emerald-500/20 border-emerald-400 text-emerald-300";
    case "B":
      return "bg-sky-500/20 border-sky-400 text-sky-300";
    case "C":
      return "bg-amber-500/20 border-amber-400 text-amber-300";
    default:
      return "bg-rose-500/20 border-rose-400 text-rose-300";
  }
}

function getPriorityBadge(priority: PlannerActionItem["priority"]): {
  bg: string;
  label: string;
} {
  switch (priority) {
    case "critical":
      return { bg: "bg-rose-500/20 text-rose-300 border-rose-500/30", label: "Critical" };
    case "high":
      return { bg: "bg-amber-500/20 text-amber-300 border-amber-500/30", label: "High" };
    case "medium":
      return { bg: "bg-sky-500/20 text-sky-300 border-sky-500/30", label: "Medium" };
    case "low":
    default:
      return { bg: "bg-white/10 text-stone-300 border-white/15", label: "Advisory" };
  }
}

export function TownPlannerModal({
  region,
  onFocusParcel,
  onSelectBlueprint,
  onClose,
  stopCanvasPropagation,
}: TownPlannerModalProps) {
  const report = generateTownPlanReport(region);

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 text-xs"
    >
      <div className="relative w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 shadow-2xl text-stone-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-sky-500/20 text-sky-300">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Town Planner & Urban Advisor</h2>
              <p className="text-[11px] text-stone-400">
                Municipal zoning health, infrastructure diagnostics & growth recommendations
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition"
            title="Close modal"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Grade & Vitals Bar */}
        <div className="p-5 border-b border-white/10 bg-slate-900/40 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          {/* Grade Card */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-950/80 border border-white/10">
            <div
              className={`w-12 h-12 rounded-xl border flex items-center justify-center text-xl font-bold ${getGradeBadgeColor(
                report.cityGrade
              )}`}
            >
              {report.cityGrade}
            </div>
            <div>
              <div className="text-[11px] text-stone-400">City Rating</div>
              <div className="text-sm font-semibold text-white">{report.score}/100 Pts</div>
            </div>
          </div>

          {/* Vitals */}
          <div className="md:col-span-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-0.5">
              <div className="text-stone-400">Satisfaction</div>
              <div className="text-xs font-semibold text-emerald-300">
                {report.stats.housingSatisfaction}%
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-0.5">
              <div className="text-stone-400">Job Balance</div>
              <div className="text-xs font-semibold text-sky-300">
                {report.stats.jobBalanceRatio}x
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-0.5">
              <div className="text-stone-400">Utilities Security</div>
              <div className="text-xs font-semibold text-amber-300">
                {report.stats.utilitySecurityScore}%
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-0.5">
              <div className="text-stone-400">Road Connected</div>
              <div className="text-xs font-semibold text-stone-200">
                {report.stats.roadConnectivityRate}%
              </div>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Advisor Assessment Summary */}
          <div className="p-3.5 rounded-xl bg-sky-950/30 border border-sky-400/20 text-stone-200 text-xs flex items-start gap-2.5 leading-relaxed">
            <TrendingUp className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-sky-300">Planner Assessment: </span>
              {report.summary}
            </div>
          </div>

          {/* Action Priorities */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Immediate Priority Actions ({report.priorities.length})
            </h3>

            {report.priorities.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-900/40 border border-white/5 text-center text-stone-400">
                No pressing shortages. All services, utilities, and roads meet current municipal standards.
              </div>
            ) : (
              <div className="space-y-2">
                {report.priorities.map((item) => {
                  const badge = getPriorityBadge(item.priority);
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.bg}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-semibold text-stone-100">{item.title}</span>
                        </div>
                        <p className="text-[11px] text-stone-300 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {item.suggestedFacility && onSelectBlueprint && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onSelectBlueprint(item.suggestedFacility!);
                              if (item.targetParcel && onFocusParcel) {
                                onFocusParcel(item.targetParcel.row, item.targetParcel.col);
                              }
                              onClose();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition"
                          >
                            Select Blueprint
                          </button>
                        )}

                        {item.targetParcel && onFocusParcel && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onFocusParcel(item.targetParcel!.row, item.targetParcel!.col);
                              onClose();
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-stone-200 text-xs transition"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Jump to Plot</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* District & Quarter Diagnostics */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              District Breakdown
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {report.quarterDiagnostics.map((qd) => (
                <div
                  key={qd.quarter}
                  className="rounded-xl border border-white/10 bg-slate-900/50 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-200">{qd.quarterName}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        qd.status === "thriving"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : qd.status === "stable"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {qd.status === "thriving"
                        ? "Thriving"
                        : qd.status === "stable"
                          ? "Stable"
                          : "Needs Action"}
                    </span>
                  </div>

                  <div className="text-[11px] text-stone-400 flex items-center justify-between">
                    <span>
                      {qd.builtParcels} Built / {qd.unlockedParcels} Open
                    </span>
                    <span>{qd.roadConnectedParcels} Roads</span>
                  </div>

                  {qd.keyIssue && (
                    <p className="text-[10px] text-stone-300 pt-1 border-t border-white/5 truncate">
                      {qd.keyIssue}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
