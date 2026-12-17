import React from "react";
import { CheckCircle2, RefreshCw, Sparkles, X } from "lucide-react";
import { evaluateCommunityRequestProgress } from "../state/communityRequests";
import type {
  CityRegionState,
  CommunityRequest,
  CommunityRequestState,
  FacilityType,
} from "../types/city";

interface CommunityRequestsDrawerProps {
  region: CityRegionState;
  requestState: CommunityRequestState;
  loading: boolean;
  errorMessage: string | null;
  retryAfterSec: number | null;
  onAskResidents: () => void;
  onClaimRequest: (requestId: string) => void;
  onFocusVacantPlot: (preferredFacility?: Exclude<FacilityType, "none" | "airport">) => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function RequestCard({
  region,
  req,
  onClaim,
  onFindPlot,
}: {
  region: CityRegionState;
  req: CommunityRequest;
  onClaim: () => void;
  onFindPlot: () => void;
}) {
  const progress = evaluateCommunityRequestProgress(region, req);
  const pct = Math.round(progress.progressRatio * 100);

  return (
    <div
      data-testid={`request-card-${req.id}`}
      className="rounded-xl bg-[#152830] border border-white/10 p-3 space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-amber-200 font-medium truncate">
            {req.residentName} · {req.residentRole}
          </div>
          <h3 className="text-xs font-semibold text-white leading-snug">
            {req.title}
          </h3>
        </div>
        <span className="font-mono text-xs font-semibold text-emerald-300 shrink-0">
          +${req.rewardCash}
        </span>
      </div>

      <p className="text-[11px] text-stone-200 leading-relaxed">{req.story}</p>
      <p className="text-[11px] text-stone-300 leading-snug">{req.reason}</p>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className={progress.satisfied ? "text-emerald-300 font-semibold" : "text-stone-300"}>
            {progress.progressText}
          </span>
          <span className="font-mono text-stone-400">{pct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              progress.satisfied ? "bg-emerald-400" : "bg-amber-400"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        {req.objectiveType === "build_facility" && req.facility && !progress.satisfied ? (
          <button
            type="button"
            onClick={onFindPlot}
            className="text-[11px] font-medium text-sky-300 hover:underline"
          >
            Find Open Plot
          </button>
        ) : (
          <span className="text-[10px] text-stone-400">
            {req.source === "gemini" ? "AI resident note" : "Built-in request"}
          </span>
        )}

        <button
          type="button"
          disabled={!progress.satisfied}
          onClick={onClaim}
          data-testid={`claim-request-${req.id}`}
          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-[11px] transition"
        >
          {progress.satisfied ? `Claim +$${req.rewardCash}` : "In Progress"}
        </button>
      </div>
    </div>
  );
}

export function CommunityRequestsDrawer({
  region,
  requestState,
  loading,
  errorMessage,
  retryAfterSec,
  onAskResidents,
  onClaimRequest,
  onFocusVacantPlot,
  onClose,
  stopCanvasPropagation,
}: CommunityRequestsDrawerProps) {
  const statusLabel = requestState.aiConfigured
    ? "AI connected"
    : "Using built-in requests";

  return (
    <aside
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      data-testid="community-requests-drawer"
      className="pointer-events-auto absolute top-16 right-3 w-[360px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-120px)] overflow-y-auto rounded-2xl bg-[#0F1E24]/95 border border-white/15 p-4 shadow-2xl text-xs space-y-3 tabular-nums"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F6F3EB]">
            Community Requests
          </h2>
          <p className="text-[11px] text-stone-300" data-testid="requests-ai-status">
            {statusLabel} · {requestState.completed.length} completed
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white"
          aria-label="Close community requests"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!requestState.aiConfigured && (
        <div className="rounded-xl bg-[#152830] border border-white/10 px-3 py-2 text-[11px] text-stone-300 leading-relaxed">
          {requestState.fallbackReason ||
            "Using built-in requests tailored to your town. Live resident notes activate automatically when an AI key is configured."}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-400/35 px-3 py-2 text-[11px] text-rose-200">
          {errorMessage}
          {retryAfterSec ? ` Try again in ${retryAfterSec}s.` : ""}
        </div>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={onAskResidents}
        data-testid="ask-residents-btn"
        className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-xs transition"
      >
        {loading ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Sparkles className="w-3.5 h-3.5" />
        )}
        <span>{loading ? "Listening to Neighbors..." : "Ask Residents for Requests"}</span>
      </button>

      {requestState.active.length === 0 ? (
        <div className="rounded-xl bg-[#152830] border border-white/10 p-4 text-center text-stone-300 space-y-1">
          <p className="font-medium text-stone-100">All current requests fulfilled!</p>
          <p className="text-[11px]">
            Ask residents above to see what your town needs next.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {requestState.active.map((req) => (
            <RequestCard
              key={req.id}
              region={region}
              req={req}
              onClaim={() => onClaimRequest(req.id)}
              onFindPlot={() => onFocusVacantPlot(req.facility)}
            />
          ))}
        </div>
      )}

      {requestState.completed.length > 0 && (
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <div className="text-[11px] font-medium text-stone-400">
            Recently Fulfilled
          </div>
          {requestState.completed.slice(0, 3).map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-lg bg-[#152830]/70 px-2.5 py-1.5 text-[11px]"
            >
              <span className="inline-flex items-center gap-1.5 text-stone-200 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">{item.title}</span>
              </span>
              <span className="font-mono text-emerald-300 shrink-0">
                +${item.rewardCash}
              </span>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
