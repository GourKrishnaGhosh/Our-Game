import React, { useState } from "react";
import { CheckCircle2, ChevronRight, Gift, HeartHandshake, MapPin, X } from "lucide-react";
import type { CityRegionState, CommunityRequest, QuarterId } from "../types/city";
import { soundEngine } from "../world/soundEngine";

interface CommunityRequestsModalProps {
  region: CityRegionState;
  requests: CommunityRequest[];
  onClaimReward: (requestId: string) => void;
  onFocusParcel?: (row: number, col: number) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

const QUARTER_NAMES: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

export function CommunityRequestsModal({
  region,
  requests,
  onClaimReward,
  onFocusParcel,
  onClose,
  stopCanvasPropagation,
}: CommunityRequestsModalProps) {
  const [filterQuarter, setFilterQuarter] = useState<"all" | QuarterId>("all");

  const filteredRequests = requests.filter(
    (req) => filterQuarter === "all" || req.quarter === filterQuarter
  );

  const pendingClaims = requests.filter((r) => r.completed && !r.claimed).length;

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 text-xs"
    >
      <div className="relative w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 shadow-2xl text-stone-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 bg-slate-900/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-300">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Community Requests</h2>
              <p className="text-[11px] text-stone-400">
                Civic petitions & neighborhood requests from {region.name} residents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pendingClaims > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-semibold animate-pulse">
                {pendingClaims} Ready to Claim
              </span>
            )}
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
        </div>

        {/* Filter Bar */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/10 bg-slate-950/80 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setFilterQuarter("all");
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
              filterQuarter === "all"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "text-stone-300 hover:text-white hover:bg-white/10"
            }`}
          >
            All Quarters ({requests.length})
          </button>
          {(
            [
              "residential_ne",
              "commercial_nw",
              "waterfront_sw",
              "transit_se",
            ] as QuarterId[]
          ).map((qid) => {
            const count = requests.filter((r) => r.quarter === qid).length;
            if (count === 0) return null;
            return (
              <button
                key={qid}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setFilterQuarter(qid);
                }}
                className={`px-3 py-1 rounded-lg text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                  filterQuarter === qid
                    ? "bg-amber-400 text-slate-950 font-semibold"
                    : "text-stone-300 hover:text-white hover:bg-white/10"
                }`}
              >
                {QUARTER_NAMES[qid]} ({count})
              </button>
            );
          })}
        </div>

        {/* Request Cards List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filteredRequests.length === 0 ? (
            <div className="py-12 text-center text-stone-400 space-y-1">
              <p className="font-medium text-stone-300">No active petitions in this quarter.</p>
              <p className="text-[11px]">Residents are currently satisfied with municipal services.</p>
            </div>
          ) : (
            filteredRequests.map((req) => (
              <div
                key={req.id}
                  className={`rounded-xl border p-4 space-y-2.5 transition ${
                    req.claimed
                      ? "bg-slate-900/30 border-white/5 opacity-70"
                      : req.completed
                        ? "bg-emerald-950/20 border-emerald-500/40 shadow-sm"
                        : "bg-slate-900/60 border-white/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-stone-100 text-xs sm:text-sm">
                          {req.title}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-stone-300">
                          {QUARTER_NAMES[req.quarter]}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-300 font-medium">
                        Petitioner: {req.requesterGroup}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {req.claimed ? (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Claimed
                        </span>
                      ) : req.completed ? (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playCelebration();
                            onClaimReward(req.id);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs shadow-md transition"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          <span>Claim Reward</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-stone-400 px-2 py-1 rounded bg-white/5">
                          In Progress
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-stone-300 leading-relaxed">
                    &ldquo;{req.description}&rdquo;
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-[11px]">
                    <div className="flex items-center gap-1.5 text-stone-400">
                      <ChevronRight className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="text-sky-200">{req.targetDescription}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 font-semibold">
                        <span className="text-emerald-300">+${req.cashReward}</span>
                        <span className="text-amber-300">+{req.reputationReward} Rep</span>
                        <span className="text-sky-300">+{req.satisfactionBonus}% Sat</span>
                      </div>

                      {req.targetParcel && onFocusParcel && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onFocusParcel(req.targetParcel!.row, req.targetParcel!.col);
                            onClose();
                          }}
                          className="flex items-center gap-1 text-sky-400 hover:text-sky-300 underline font-medium"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>View Plot</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            )
          )}
        </div>
      </div>
    </div>
  );
}
