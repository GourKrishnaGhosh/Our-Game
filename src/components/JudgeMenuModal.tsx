import React, { useState } from "react";
import { Award, CheckCircle2, Compass, Layers, ShieldCheck, X, Zap } from "lucide-react";
import type { JudgeShowcaseTierId } from "../types/city";

interface JudgeMenuModalProps {
  activeJudgeTier: JudgeShowcaseTierId | null;
  onSelectJudgeTier: (tier: JudgeShowcaseTierId) => void;
  onSelectCrisisDemo?: () => void;
  onExitJudgePreview: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

const SHOWCASE_TIERS: Array<{
  tier: JudgeShowcaseTierId;
  title: string;
  subtitle: string;
  highlights: string;
}> = [
  {
    tier: 1,
    title: "Tier 1 · Early Struggling Town",
    subtitle: "Day 1 starter settlement · Tight budget, basic utilities & unmet needs",
    highlights: "46% Trust · $480 Treasury · Starter Workshop, Housing & Market",
  },
  {
    tier: 2,
    title: "Tier 2 · Developing Town",
    subtitle: "Day 6 growth phase · Buses active, Clinic & School established",
    highlights: "67% Trust · $1,250 Treasury · Infrastructure L1 · Fleet Expanded",
  },
  {
    tier: 3,
    title: "Tier 3 · Advanced Town",
    subtitle: "Day 14 metropolitan hub · Trams rolling, Solar & Recycling online",
    highlights: "67% Trust · $2,000 Treasury · Infrastructure L2 · Schools L2",
  },
  {
    tier: 4,
    title: "Tier 4 · Max Progression Metropolis",
    subtitle: "Day 24 flagship city · Full grid, maximum Infrastructure & Schools",
    highlights: "81% Trust · $4,350 Treasury · Infrastructure L4 · Schools L4",
  },
];

export function JudgeMenuModal({
  activeJudgeTier,
  onSelectJudgeTier,
  onSelectCrisisDemo,
  onExitJudgePreview,
  onClose,
  stopCanvasPropagation,
}: JudgeMenuModalProps) {
  const [tab, setTab] = useState<"guide" | "showcase">("guide");

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(720px,100%)] max-h-[86vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 p-5 shadow-2xl text-xs space-y-4 tabular-nums"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <Award className="w-3.5 h-3.5" />
              <span>The War Room · City Tycoon Guide & Judge Showcase</span>
            </div>
            <h2 className="text-base font-semibold text-stone-100">
              1-Minute Quickstart & Non-Destructive Town Presets
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close guide and showcase menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => setTab("guide")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg font-medium transition ${
              tab === "guide"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>1-Minute Onboarding Guide</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("showcase")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg font-medium transition ${
              tab === "showcase"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>4 Showcase Towns (Tiers 1–4)</span>
          </button>
        </div>

        <div className="overflow-y-auto pr-1 space-y-3">
          {tab === "guide" && (
            <div className="space-y-3">
              {/* 1-Click Instant Demo Card for Hackathon Judges */}
              {onSelectCrisisDemo && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-rose-200 text-xs">
                      <Zap className="w-4 h-4 text-rose-300 shrink-0" />
                      <span>Instant Hackathon Test: Power Brownout Triage</span>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 bg-rose-500/20 px-1.5 py-0.5 rounded border border-rose-400/30">
                      Judge Demo
                    </span>
                  </div>
                  <p className="text-stone-300 text-[11px] leading-relaxed">
                    Loads a live municipal grid crisis: Workshop expansion exceeds power capacity, triggering an active brownout (-6 P), visible brass outage markers in 3D, and 72% output throttling. Triage with advisors to deploy a Solar Microgrid and resolve the crisis.
                  </p>
                  <button
                    type="button"
                    onClick={onSelectCrisisDemo}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-lg transition"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Launch Power Brownout Crisis Demo (30s Walkthrough)</span>
                  </button>
                </div>
              )}

              <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-1.5">
                <h3 className="font-semibold text-amber-200">
                  Your Goal: Grow a Struggling Town into a Self-Sustaining Metropolis
                </h3>
                <p className="text-stone-300 leading-relaxed">
                  You start on Day 1 with limited funds, aging infrastructure, and unmet citizen
                  needs. Follow the core tycoon loop:
                </p>
                <div className="font-semibold text-emerald-300 pt-0.5">
                  EARN DAILY SURPLUS → INVEST IN STAFF & VEHICLES → EXPAND PARCELS → IMPROVE
                  UTILITIES & SCHOOLS → EARN MORE
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">1. Primary HUD Metrics</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    <span className="text-sky-300 font-semibold">Trust</span> measures civic
                    confidence. <span className="text-amber-300 font-semibold">Prosperity</span>{" "}
                    tracks living standards.{" "}
                    <span className="text-emerald-300 font-semibold">Economy</span> shows net
                    daily Treasury cashflow (revenue minus upkeep), and{" "}
                    <span className="text-stone-200 font-semibold">Weather</span> impacts traffic
                    speed and utility load.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">2. Bottom Development Bar</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Use <span className="text-emerald-300">Hire Workers</span> to keep facilities
                    fully staffed, <span className="text-sky-300">Add Vehicles</span> to spawn
                    more transit units and earn fares,{" "}
                    <span className="text-amber-300">Infrastructure</span> to unlock Level 2–3
                    buildings, and <span className="text-purple-300">Schools</span> to train skilled
                    specialists.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">3. Click Any 3D Parcel</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Click any unlocked plot to construct Housing, Markets, Workshops, Clinics,
                    Schools, Water, Solar, Parks, or Transit Stops—or upgrade and repair damaged
                    buildings. Drag to pan and scroll to zoom.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">4. AI Council & Chronicle</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Open <span className="text-amber-300 font-semibold">Council</span> to discuss
                    dilemmas sequentially with The Guild, The Commons, and The Directorate (works
                    both with Gemini or locally offline), select 3 policies, and review results in{" "}
                    <span className="text-stone-100 font-semibold">Chronicle</span>.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setTab("showcase")}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-amber-200 font-semibold transition"
                >
                  Inspect Showcase Cities (Tiers 1–4) →
                </button>
              </div>
            </div>
          )}

          {tab === "showcase" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>
                    Non-destructive preview: loading a showcase tier runs in memory without
                    overwriting your saved town.
                  </span>
                </div>
                {activeJudgeTier !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      onExitJudgePreview();
                      onClose();
                    }}
                    className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-2.5 py-1 shrink-0"
                  >
                    Exit Showcase Preview
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SHOWCASE_TIERS.map((item) => {
                  const isActive = activeJudgeTier === item.tier;
                  return (
                    <button
                      key={item.tier}
                      type="button"
                      onClick={() => {
                        onSelectJudgeTier(item.tier);
                        onClose();
                      }}
                      className={`rounded-xl border p-3.5 text-left space-y-1.5 transition ${
                        isActive
                          ? "bg-amber-400/20 border-amber-300 text-white"
                          : "bg-slate-900/90 hover:bg-slate-900 border-white/15 text-stone-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-amber-200">{item.title}</span>
                        {isActive && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-stone-300">{item.subtitle}</p>
                      <p className="text-[11px] font-medium text-emerald-300">{item.highlights}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
