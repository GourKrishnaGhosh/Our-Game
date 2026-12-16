import React, { useState } from "react";
import { CheckCircle2, Compass, Layers, ShieldCheck, X } from "lucide-react";
import type { TownPresetTierId } from "../types/city";

interface JudgeMenuModalProps {
  activeTier: TownPresetTierId | null;
  onSelectPresetTier: (tier: TownPresetTierId) => void;
  onExitPresetPreview: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

const SHOWCASE_TIERS: Array<{
  tier: TownPresetTierId;
  title: string;
  subtitle: string;
  highlights: string;
}> = [
  {
    tier: 1,
    title: "Level 1 · Cozy Town",
    subtitle: "Day 1 beginnings · A peaceful green square with cottages, market & craft yard",
    highlights: "$480 Money · Open inner plots ready for growth",
  },
  {
    tier: 2,
    title: "Level 2 · Growing Town",
    subtitle: "Day 8 · 33 built blocks, active bus fleet, neighborhood clinic & school",
    highlights: "$1,350 Money · Town Utilities Level 1 · Bus Fleet Active",
  },
  {
    tier: 3,
    title: "Level 3 · Bustling City",
    subtitle: "Day 16 · Dense mid-rise avenues, trams gliding along the boulevard, solar & parks",
    highlights: "$2,400 Money · Town Utilities Level 2 · Schools Level 2",
  },
  {
    tier: 4,
    title: "Level 4 · Metropolis",
    subtitle: "Day 30 · Full 12×12 skyline with 136 built blocks, towers, transit hubs & clean power",
    highlights: "$6,400 Money · Full Utilities & Schools Level 4",
  },
];

export function JudgeMenuModal({
  activeTier,
  onSelectPresetTier,
  onExitPresetPreview,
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
        data-testid="town-guide-modal"
        className="w-[min(700px,100%)] max-h-[86vh] flex flex-col rounded-2xl bg-[#0F1E24] border border-white/15 p-5 shadow-2xl text-xs space-y-4 tabular-nums"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-display text-lg font-semibold text-[#F6F3EB]">
              Welcome to Newleaf — How to Play
            </h2>
            <p className="text-[11px] text-stone-300">
              Build a little town into a bright, welcoming place for everyone
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close Town Guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 bg-[#152830] p-1 rounded-xl border border-white/10">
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
            <span>Quick Guide</span>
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
            <span>Explore Town Levels (1–4)</span>
          </button>
        </div>

        <div className="overflow-y-auto pr-1 space-y-3">
          {tab === "guide" && (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#152830] border border-white/10 p-3.5 space-y-1.5">
                <h3 className="font-semibold text-amber-200">
                  The Newleaf Loop
                </h3>
                <div className="font-semibold text-emerald-300">
                  BUILD → ATTRACT PEOPLE → EARN MONEY → UNLOCK → EXPAND
                </div>
                <p className="text-stone-200 leading-relaxed">
                  Start around the central park square, place homes and shops on open grassy plots, keep water and power steady, and watch residents move in.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">1. Build & Preview in 3D</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Click any open plot to browse 3D building cards. Selecting a building previews it right on the plot before you spend a dollar.
                  </p>
                </div>

                <div className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">2. Answer Community Requests</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Open <span className="text-amber-200 font-semibold">Requests</span> to read what neighbors hope you build next and claim cash rewards once completed.
                  </p>
                </div>

                <div className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">3. Upgrade & Unlock Plots</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Level up buildings to Level 2 and 3, upgrade Town Utilities and Schools below, and grow your Town Level to unlock outer blocks.
                  </p>
                </div>

                <div className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-1">
                  <div className="font-semibold text-stone-100">4. Live Earnings &amp; Town Planner</div>
                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    Money grows continuously every second. Use <span className="text-emerald-300 font-semibold">Pause / 1x / 2x</span> at the top right, and open <span className="text-amber-200 font-semibold">Town Planner</span> anytime for smart AI advice.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setTab("showcase")}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-amber-200 font-semibold transition"
                >
                  Preview Town Levels 1–4
                </button>
              </div>
            </div>
          )}

          {tab === "showcase" && (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>
                    Preview any town stage safely without overwriting your saved town.
                  </span>
                </div>
                {activeTier !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      onExitPresetPreview();
                      onClose();
                    }}
                    className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-2.5 py-1 shrink-0"
                  >
                    Return to My Town
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SHOWCASE_TIERS.map((item) => {
                  const isActive = activeTier === item.tier;
                  return (
                    <button
                      key={item.tier}
                      type="button"
                      data-testid={`showcase-tier-${item.tier}`}
                      onClick={() => {
                        onSelectPresetTier(item.tier);
                        onClose();
                      }}
                      className={`rounded-xl border p-3.5 text-left space-y-1.5 transition ${
                        isActive
                          ? "bg-amber-400/20 border-amber-300 text-white"
                          : "bg-[#152830] hover:bg-[#1B333D] border-white/15 text-stone-200"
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
