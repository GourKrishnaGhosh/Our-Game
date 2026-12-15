import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Coins,
  Landmark,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import type {
  AppliedSimulationChange,
  CouncilAdvisorId,
  CouncilBudgetState,
  CouncilResolutionNarrative,
  DeliberationResolutionResult,
} from "../types/city";

interface ResolutionGlassWindowProps {
  question: string;
  regionName: string;
  dayCount: number;
  selectedOptions: Record<CouncilAdvisorId, string>;
  resolution: DeliberationResolutionResult;
  narrative: CouncilResolutionNarrative | null;
  loadingNarrative: boolean;
  budget?: CouncilBudgetState;
  onFocusParcel: (row: number, col: number) => void;
  onStartNewSession: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function toneClass(tone: AppliedSimulationChange["tone"]): string {
  switch (tone) {
    case "positive":
      return "border-emerald-400/25 bg-emerald-950/35 text-emerald-100";
    case "negative":
      return "border-rose-400/30 bg-rose-950/40 text-rose-100";
    case "warning":
      return "border-amber-400/30 bg-amber-950/35 text-amber-100";
    default:
      return "border-white/12 bg-white/5 text-stone-200";
  }
}

function deltaBadgeClass(tone: AppliedSimulationChange["tone"]): string {
  switch (tone) {
    case "positive":
      return "text-emerald-300";
    case "negative":
      return "text-rose-300";
    case "warning":
      return "text-amber-300";
    default:
      return "text-sky-200";
  }
}

export function ResolutionGlassWindow({
  question,
  regionName,
  dayCount,
  selectedOptions,
  resolution,
  narrative,
  loadingNarrative,
  budget,
  onFocusParcel,
  onStartNewSession,
  onClose,
  stopCanvasPropagation,
}: ResolutionGlassWindowProps) {
  const [showDetailedReport, setShowDetailedReport] = useState<boolean>(false);

  const appliedChanges = resolution.appliedChanges ?? [];
  const damagedParcels = resolution.disasters?.damagedParcels ?? [];
  const reward = resolution.reward;
  const chronicleRecord = resolution.chronicleRecord;
  const treasuryDelta = chronicleRecord?.treasuryCashDelta ?? 0;
  const treasuryText =
    treasuryDelta === 0
      ? "$0"
      : treasuryDelta > 0
        ? `+$${treasuryDelta.toLocaleString()}`
        : `-$${Math.abs(treasuryDelta).toLocaleString()}`;

  const isLocalNarrative = !narrative || narrative.source === "local_fallback";

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-none fixed inset-0 z-30 flex items-end md:items-center justify-center p-3 sm:p-5"
    >
      <div className="pointer-events-auto w-[min(780px,100%)] max-h-[86vh] overflow-y-auto rounded-2xl bg-slate-950/80 backdrop-blur-xl border border-white/15 p-5 shadow-2xl space-y-4 text-xs tabular-nums">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-300">
              <span className="font-semibold text-emerald-300 uppercase tracking-wider">
                Council Resolution Enacted
              </span>
              <span aria-hidden="true" className="text-stone-600">·</span>
              <span>{regionName}</span>
              <span aria-hidden="true" className="text-stone-600">·</span>
              <span>Day {dayCount}</span>
              {budget && (
                <>
                  <span aria-hidden="true" className="text-stone-600">·</span>
                  <span>
                    Session Requests {budget.geminiCallsUsed}/{budget.maxCalls}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-base font-semibold text-amber-100 leading-snug">
              {question}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white shrink-0"
            aria-label="Close Resolution Window"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Question-Specific Recommendation & Source Disclosure */}
        <div className="rounded-xl border border-amber-300/25 bg-slate-900/65 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-amber-200">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Council Assessment</span>
            </div>
            <span className="text-[11px] text-stone-400">
              {loadingNarrative
                ? "Drafting tailored assessment..."
                : isLocalNarrative
                  ? "Offline Local Summary (Not Gemini)"
                  : "Gemini Council Summary"}
            </span>
          </div>

          {loadingNarrative ? (
            <p className="text-stone-300 leading-relaxed">
              Synthesizing your dialogue choices and committed city changes...
            </p>
          ) : narrative ? (
            <>
              <p className="text-stone-100 leading-relaxed font-medium">
                {narrative.recommendation}
              </p>
              <p className="text-[11px] text-stone-300 leading-relaxed">
                {narrative.summary}
              </p>
              {narrative.offlineDisclosure && (
                <p className="text-[11px] text-amber-200/90 border-t border-white/10 pt-2">
                  {narrative.offlineDisclosure}
                </p>
              )}
            </>
          ) : null}
        </div>

        {/* 2. Decisions Enacted + Economic Split (Treasury vs Governor Stipend) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {(
            [
              { id: "guild", title: "The Guild", accent: "text-amber-300" },
              { id: "commons", title: "The Commons", accent: "text-emerald-300" },
              { id: "directorate", title: "The Directorate", accent: "text-sky-300" },
            ] as const
          ).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/12 bg-white/5 px-3 py-2.5 space-y-1"
            >
              <div className={`text-[10px] font-semibold uppercase tracking-wider ${item.accent}`}>
                {item.title}
              </div>
              <div className="font-medium text-stone-100 leading-snug">
                {selectedOptions[item.id] || "Committed"}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/12 bg-slate-900/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-stone-300">
              <Landmark className="w-4 h-4 text-sky-300 shrink-0" />
              <span>Municipal Treasury Impact</span>
            </div>
            <span
              className={`font-semibold ${
                treasuryDelta < 0
                  ? "text-rose-300"
                  : treasuryDelta > 0
                    ? "text-emerald-300"
                    : "text-stone-200"
              }`}
            >
              {treasuryText}
            </span>
          </div>

          <div className="rounded-xl border border-white/12 bg-slate-900/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-stone-300">
              <Coins className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Personal Governor Stipend</span>
            </div>
            <span className="font-semibold text-amber-200">
              +${reward?.finalReward ?? 0}
            </span>
          </div>
        </div>

        {/* 3. Actual City Changes (Derived strictly from committed state differences) */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            Actual City Changes Applied
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {appliedChanges.map((change, idx) => (
              <div
                key={`${change.kind}_${change.label}_${idx}`}
                className={`rounded-xl border px-3 py-2 space-y-0.5 ${toneClass(change.tone)}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{change.label}</span>
                  {change.deltaText && (
                    <span className={`font-semibold shrink-0 ${deltaBadgeClass(change.tone)}`}>
                      {change.deltaText}
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-90 leading-snug">{change.detail}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Damaged Facility Quick Focus if Compound Collapse Occurred */}
        {damagedParcels.length > 0 && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-950/45 p-3 space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                Damaged Facilities (50% Output Until Repaired) · Recovery Turn Active
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {damagedParcels.map((p) => (
                <button
                  key={`${p.row}_${p.col}`}
                  type="button"
                  onClick={() => {
                    onFocusParcel(p.row, p.col);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-300/30 px-2.5 py-1 text-[11px] text-rose-100 font-medium"
                >
                  <Wrench className="w-3 h-3" />
                  <span>
                    Inspect {p.facility.replace("_", " ")} ({p.row + 1},{p.col + 1})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. One Useful Next Step */}
        {narrative?.nextStep && (
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/30 px-3.5 py-2.5 flex items-start gap-2.5">
            <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Suggested Next Action
              </div>
              <p className="text-stone-100 leading-relaxed">{narrative.nextStep}</p>
            </div>
          </div>
        )}

        {/* 5. Optional Collapsible Detailed Simulation Breakdown */}
        <div className="border-t border-white/10 pt-2">
          <button
            type="button"
            onClick={() => setShowDetailedReport((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] text-stone-400 hover:text-stone-200 py-1"
          >
            <span>
              {showDetailedReport
                ? "Hide detailed simulation report"
                : "Detailed simulation report (optional)"}
            </span>
            {showDetailedReport ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showDetailedReport && (
            <div className="mt-2 rounded-xl bg-slate-900/75 border border-white/10 p-3 space-y-2 text-[11px] text-stone-300">
              {reward && (
                <div>
                  Stipend Math: Base ${reward.baseReward} · Diff ×{reward.difficultyMultiplier} · Econ ×
                  {reward.economicMultiplier} · Effort +${reward.effortCostComponent} · Synergy +$
                  {reward.synergyBonus} · Collapse ×{reward.collapsePenaltyMultiplier} →{" "}
                  <span className="text-amber-200 font-semibold">
                    ${reward.finalReward} ({reward.reasonCode})
                  </span>
                </div>
              )}
              {resolution.synergy && (
                <div>
                  Synergy Check: {resolution.synergy.reason} (Net Δ{" "}
                  {resolution.synergy.netDeltaTotal >= 0
                    ? `+${resolution.synergy.netDeltaTotal}`
                    : resolution.synergy.netDeltaTotal}
                  , Spread {resolution.synergy.deltaSpread})
                </div>
              )}
              {resolution.disasters && (
                <div className="space-y-0.5">
                  <div>
                    Risk Seed {resolution.disasters.seedUsed} · Collapse Severity{" "}
                    {resolution.disasters.severity} · Recovery Required:{" "}
                    {resolution.disasters.recoveryTurnRequired ? "Yes" : "No"}
                  </div>
                  <div className="flex flex-wrap gap-3 text-stone-400">
                    {resolution.disasters.riskRolls.map((r) => (
                      <span key={r.meter} className="inline-flex items-center gap-1">
                        {r.triggered && <AlertTriangle className="w-3 h-3 text-amber-300" />}
                        {r.meter} ({r.meterValue}): p={(r.probability * 100).toFixed(0)}%, roll=
                        {r.roll.toFixed(2)} {r.triggered ? "TRIGGERED" : "clear"}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onStartNewSession}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3.5 py-2 font-medium text-stone-100 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Council Question</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 font-semibold text-slate-950 transition"
          >
            Return to City
          </button>
        </div>
      </div>
    </div>
  );
}
