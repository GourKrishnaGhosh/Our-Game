import React, { useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { DilemmaOption, GeneratedDilemma } from "../ai/dilemmaEngine";
import type { CityRegionState, FactionId } from "../types/city";

const QUICK_PROMPTS = [
  "How can we improve residents' daily quality of life?",
  "How should we reduce pollution while keeping jobs growing?",
  "What should we upgrade next in infrastructure and transit?",
];

interface WorldDirectorModalProps {
  region: CityRegionState;
  dilemma: GeneratedDilemma;
  topicInput: string;
  focusAdvisor: FactionId | "all";
  loadingDilemma: boolean;
  canAskToday: boolean;
  hasPendingDilemma: boolean;
  onChangeTopic: (value: string) => void;
  onChangeFocusAdvisor: (advisor: FactionId | "all") => void;
  onSubmitQuery: (e: React.FormEvent) => void;
  onRunQuickPrompt: (prompt: string) => void;
  onResolveOption: (option: DilemmaOption) => void;
  onIndependentDismiss: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function WorldDirectorModal({
  region,
  dilemma,
  topicInput,
  focusAdvisor,
  loadingDilemma,
  canAskToday,
  hasPendingDilemma,
  onChangeTopic,
  onChangeFocusAdvisor,
  onSubmitQuery,
  onRunQuickPrompt,
  onResolveOption,
  onIndependentDismiss,
  onClose,
  stopCanvasPropagation,
}: WorldDirectorModalProps) {
  const [showHistory, setShowHistory] = useState(false);

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(760px,100%)] max-h-[88vh] overflow-y-auto rounded-2xl bg-slate-950 border border-white/15 p-5 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-amber-200">
              World Director · {region.name}
            </h2>
            <p className="text-[11px] text-stone-400">
              Day {region.dayCount} ·{" "}
              {dilemma.source === "gemini"
                ? "Live AI World Director"
                : "Offline Simulation Director"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close World Director"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Ask a Question or Pick Focus Advisor */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-stone-400 mr-1">Ask:</span>
            {(
              [
                { id: "all", label: "Full Council" },
                { id: "guild", label: region.factions.guild.name },
                { id: "commons", label: region.factions.commons.name },
                { id: "directorate", label: region.factions.directorate.name },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeFocusAdvisor(item.id)}
                className={`px-2.5 py-1 rounded-lg border transition whitespace-nowrap ${
                  focusAdvisor === item.id
                    ? "bg-amber-400 text-slate-950 border-amber-300 font-semibold"
                    : "bg-white/5 hover:bg-white/10 border-white/10 text-stone-300"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmitQuery} className="flex gap-2">
            <input
              type="text"
              value={topicInput}
              onChange={(e) => onChangeTopic(e.target.value)}
              placeholder="Ask about your city, propose a goal, or address an advisor..."
              className="flex-1 rounded-xl bg-slate-900 border border-white/15 px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-300"
            />
            <button
              type="submit"
              disabled={loadingDilemma || !canAskToday}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {loadingDilemma ? "Thinking..." : "Ask"}
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loadingDilemma || !canAskToday}
                onClick={() => onRunQuickPrompt(qp)}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-stone-300 disabled:opacity-40"
              >
                {qp}
              </button>
            ))}
          </div>
        </div>

        {/* Situation Diagnosis */}
        <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-1">
          <div className="text-[11px] font-semibold text-amber-300 capitalize">
            Current Situation · {dilemma.mode}
          </div>
          <p className="text-stone-100 leading-relaxed">{dilemma.diagnosis}</p>
          {dilemma.chronicleEcho && (
            <p className="text-[11px] text-sky-300 pt-1">{dilemma.chronicleEcho}</p>
          )}
        </div>

        {/* Three Advisor Views */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {dilemma.advisors.map((adv) => (
            <div
              key={adv.factionId}
              className={`rounded-xl border p-3 space-y-1.5 ${
                focusAdvisor === adv.factionId
                  ? "bg-amber-400/10 border-amber-300/40"
                  : "bg-white/5 border-white/10"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-amber-100 truncate">
                  {adv.advisorName}
                </span>
                <span
                  className={`text-[10px] font-semibold capitalize shrink-0 ${
                    adv.stance === "support"
                      ? "text-emerald-300"
                      : adv.stance === "oppose"
                        ? "text-rose-300"
                        : "text-amber-200"
                  }`}
                >
                  {adv.stance}
                </span>
              </div>
              <p className="text-[11px] text-stone-300 leading-relaxed">{adv.analysis}</p>
              <p className="text-[11px] text-sky-200 leading-relaxed">
                Suggests: {adv.recommendation}
              </p>
            </div>
          ))}
        </div>

        {/* Progressive Disclosure for Recent Council Exchange */}
        {(region.councilHistory?.length ?? 0) > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="flex items-center gap-1 text-[11px] text-stone-400 hover:text-stone-200"
            >
              <span>Recent council notes ({region.councilHistory!.length})</span>
              {showHistory ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            {showHistory && (
              <div className="mt-2 rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-1 text-[11px] text-stone-400">
                {region.councilHistory!.slice(-4).map((turn, idx) => (
                  <div key={`${turn.day}_${idx}`} className="truncate">
                    <span className="text-amber-300 font-medium">
                      Day {turn.day} ({turn.role === "governor" ? "You" : "Director"}):
                    </span>{" "}
                    {turn.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Actionable Decisions */}
        <div className="space-y-2">
          {dilemma.options.map((opt) => {
            const missionCmd = opt.commands.find((c) => c.type === "START_MISSION");
            const buildCmd = opt.commands.find((c) => c.type === "CONSTRUCT_FACILITY");
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!canAskToday && !hasPendingDilemma}
                onClick={() => onResolveOption(opt)}
                className="w-full text-left p-3 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 disabled:opacity-40 space-y-1 transition"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-200">
                    {opt.id}. {opt.stanceLabel}
                  </span>
                  <span className="text-[11px] text-stone-400">
                    {[
                      missionCmd ? "Starts Mission" : null,
                      buildCmd ? "Builds Facility" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className="text-stone-100">{opt.summary}</div>
                <div className="text-[11px] text-stone-400">{opt.consequenceSummary}</div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onIndependentDismiss}
            className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-stone-300 font-medium text-[11px]"
          >
            Decide Independently (Skip Advisor Proposals)
          </button>
        </div>
      </div>
    </div>
  );
}
