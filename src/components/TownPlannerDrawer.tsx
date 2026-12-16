import React, { useState } from "react";
import { AlertCircle, Send, Sparkles, X } from "lucide-react";
import {
  TOWN_PLANNER_FALLBACK_BANNER,
  TOWN_PLANNER_SUGGESTED_QUESTIONS,
} from "../state/townPlanner";
import type {
  CityRegionState,
  TownPlannerRecommendation,
  TownPlannerSource,
} from "../types/city";

interface TownPlannerDrawerProps {
  region: CityRegionState;
  aiConfigured: boolean;
  loading: boolean;
  lastSource: TownPlannerSource | null;
  fallbackBanner: string | null;
  errorMessage: string | null;
  diagnosis: string | null;
  recommendations: TownPlannerRecommendation[];
  lastQuestion: string | null;
  onAskQuestion: (question: string) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function TownPlannerDrawer({
  region,
  aiConfigured,
  loading,
  lastSource,
  fallbackBanner,
  errorMessage,
  diagnosis,
  recommendations,
  lastQuestion,
  onAskQuestion,
  onClose,
  stopCanvasPropagation,
}: TownPlannerDrawerProps) {
  const [questionInput, setQuestionInput] = useState<string>("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed || loading) return;
    onAskQuestion(trimmed);
  };

  return (
    <aside
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      data-testid="town-planner-drawer"
      className="pointer-events-auto fixed sm:absolute inset-x-3 bottom-3 sm:inset-auto sm:top-20 md:top-16 sm:right-3 sm:w-[385px] max-h-[68vh] sm:max-h-[calc(100vh-148px)] z-30 overflow-y-auto rounded-2xl bg-[#0C191E] border border-white/20 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <h2 className="font-display text-base font-semibold text-[#F6F3EB]">
              Newleaf Town Planner
            </h2>
          </div>
          <p className="text-[11px] text-stone-300">
            {aiConfigured
              ? `Live AI Advisor · Analyzing ${region.name} (Level ${region.tier})`
              : "Built-in Town Advisor · Advisory only"}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          data-testid="close-planner-btn"
          className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition shrink-0"
          aria-label="Close Town Planner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Honest AI Status / Fallback Banner */}
      {(fallbackBanner || !aiConfigured) && (
        <div
          data-testid="planner-fallback-banner"
          className="rounded-xl bg-amber-950/60 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          <span>{fallbackBanner ?? TOWN_PLANNER_FALLBACK_BANNER}</span>
        </div>
      )}

      {lastSource === "gemini" && !fallbackBanner && (
        <div
          data-testid="planner-gemini-badge"
          className="rounded-xl bg-emerald-950/55 border border-emerald-400/30 px-3 py-1.5 text-[11px] text-emerald-200 flex items-center justify-between"
        >
          <span>Powered by Gemini · Live town analysis</span>
          <span className="font-mono text-[10px] text-emerald-300">Advisory only</span>
        </div>
      )}

      {/* Suggested Questions */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-stone-300">
          Ask about your town:
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TOWN_PLANNER_SUGGESTED_QUESTIONS.map((q, idx) => (
            <button
              key={q}
              type="button"
              data-testid={`planner-prompt-${idx}`}
              disabled={loading}
              onClick={() => {
                setQuestionInput(q);
                onAskQuestion(q);
              }}
              className="text-left rounded-xl bg-[#152830] hover:bg-[#1B333D] disabled:opacity-50 border border-white/10 px-2.5 py-1.5 text-[11px] text-stone-100 transition"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Custom Question Input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="town-planner-question" className="sr-only">
          Ask the Newleaf Town Planner
        </label>
        <input
          id="town-planner-question"
          type="text"
          value={questionInput}
          onChange={(e) => setQuestionInput(e.target.value)}
          placeholder="Ask about income, staffing, or upgrades..."
          maxLength={240}
          className="flex-1 rounded-xl bg-[#152830] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-stone-400 focus:outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          disabled={loading || questionInput.trim().length < 2}
          data-testid="ask-planner-submit"
          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold px-3 py-2 text-xs transition shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{loading ? "Thinking..." : "Ask"}</span>
        </button>
      </form>

      {errorMessage && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">
          {errorMessage}
        </div>
      )}

      {/* Advisory Diagnosis & 1-3 Grounded Recommendations */}
      {diagnosis && (
        <div data-testid="planner-response" className="space-y-2.5 pt-1 border-t border-white/10">
          {lastQuestion && (
            <div className="text-[11px] text-stone-400">
              Question: <span className="text-stone-200 italic">&ldquo;{lastQuestion}&rdquo;</span>
            </div>
          )}

          <div className="rounded-xl bg-[#152830] border border-white/10 p-3 text-[11px] text-stone-100 leading-relaxed">
            {diagnosis}
          </div>

          <div className="space-y-2">
            {recommendations.map((rec, idx) => (
              <div
                key={`${rec.title}_${idx}`}
                className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-amber-200">
                    {idx + 1}. {rec.title}
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300 font-semibold shrink-0">
                    {rec.costEstimate}
                  </span>
                </div>
                <p className="text-[11px] text-stone-200 leading-relaxed">{rec.action}</p>
                <div className="flex flex-col gap-0.5 text-[10px]">
                  <span className="text-emerald-300 font-medium">
                    Benefit: {rec.expectedBenefit}
                  </span>
                  <span className="text-stone-400">
                    Trade-off: {rec.tradeOff}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
