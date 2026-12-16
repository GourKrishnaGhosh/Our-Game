import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, Gift, RefreshCw, Sparkles, X } from "lucide-react";
import { FACILITY_CATALOG } from "../state/cityStore";
import type { CityRegionState, FacilityType } from "../types/city";

type BuildableFacility = Exclude<FacilityType, "none">;
type RequestSource = "gemini" | "fallback";

interface CommunityRequest {
  id: string;
  title: string;
  description: string;
  reason: string;
  facility: BuildableFacility;
  baselineCount: number;
  targetCount: number;
  reward: number;
  claimed: boolean;
}

interface StoredRequests {
  source: RequestSource;
  requests: CommunityRequest[];
}

interface CommunityRequestsPanelProps {
  region: CityRegionState;
  onReward: (requestId: string, facility: BuildableFacility, baselineCount: number, targetCount: number) => boolean;
  onClose: () => void;
  stopCanvasPropagation: (event: React.SyntheticEvent) => void;
}

const STORAGE_PREFIX = "newleaf_community_requests_v1";

function getFacilityCounts(region: CityRegionState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const block of region.grid) {
    if (block.facility !== "none") {
      counts[block.facility] = (counts[block.facility] ?? 0) + 1;
    }
  }
  return counts;
}

function createFallbackRequests(
  facilityCounts: Record<string, number>,
  availableFacilities: BuildableFacility[]
): CommunityRequest[] {
  const preferred: Array<{ facility: BuildableFacility; title: string; description: string; reason: string }> = [
    { facility: "housing", title: "Room for New Neighbours", description: "Build a home so more families can settle in town.", reason: "A growing town needs places for people to live." },
    { facility: "park", title: "A Little More Green", description: "Build a park where neighbours can relax.", reason: "Green spaces make neighbourhoods more welcoming." },
    { facility: "market", title: "Shops Around the Corner", description: "Build a local market for jobs and everyday shopping.", reason: "Local shops give residents useful places to visit and work." },
    { facility: "school", title: "A Place to Learn", description: "Build a school for the next generation.", reason: "Education helps a growing community thrive." },
    { facility: "clinic", title: "Care Close to Home", description: "Build a clinic to support local families.", reason: "Nearby care helps keep a neighbourhood healthy." },
    { facility: "solar_array", title: "Cleaner Power", description: "Build a solar array to support the town's energy needs.", reason: "Reliable clean energy helps the town grow." },
    { facility: "water_plant", title: "Fresh Water for Everyone", description: "Build a water station to support future growth.", reason: "A growing community needs reliable water." },
    { facility: "recycling", title: "A Cleaner Neighbourhood", description: "Build a recycling centre to help keep the town clean.", reason: "Good waste services help protect the town environment." },
    { facility: "workshop", title: "Local Makers", description: "Build a workshop to create more local jobs.", reason: "Local production can create work for residents." },
    { facility: "transit_hub", title: "Better Connections", description: "Build a transit hub to help people get around.", reason: "Useful transport connects neighbourhoods." },
  ];
  const candidates = preferred.filter((item) => availableFacilities.includes(item.facility));
  return candidates.slice(0, 3).map((item, index) => {
    const baselineCount = facilityCounts[item.facility] ?? 0;
    const spec = FACILITY_CATALOG[item.facility];
    return {
      id: `fallback-${Date.now()}-${index}`,
      ...item,
      baselineCount,
      targetCount: baselineCount + 1,
      reward: Math.max(25, Math.min(180, Math.round(spec.cost * 0.18))),
      claimed: false,
    };
  });
}

export function CommunityRequestsPanel({
  region,
  onReward,
  onClose,
  stopCanvasPropagation,
}: CommunityRequestsPanelProps) {
  const storageKey = `${STORAGE_PREFIX}_${region.id}`;
  const [stored, setStored] = useState<StoredRequests | null>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as StoredRequests) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const facilityCounts = useMemo(() => getFacilityCounts(region), [region]);
  const vacantPlots = useMemo(
    () => region.grid.filter((block) => block.unlocked && block.facility === "none").length,
    [region.grid]
  );
  const availableFacilities = useMemo(
    () =>
      (Object.keys(FACILITY_CATALOG) as BuildableFacility[]).filter(
        (id) => FACILITY_CATALOG[id].minTier <= region.tier && region.metrics.cash >= FACILITY_CATALOG[id].cost
      ),
    [region.tier, region.metrics.cash]
  );

  useEffect(() => {
    if (!stored) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(stored));
    } catch {
      // Keep the current session usable if browser storage is unavailable.
    }
  }, [stored, storageKey]);

  async function generateRequests() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const snapshot = {
      regionName: region.name,
      dayCount: region.dayCount,
      tier: region.tier,
      money: region.metrics.cash,
      residents: region.population.total,
      housingCapacity: region.population.housingCapacity,
      vacantPlots,
      facilityCounts,
      availableFacilities,
    };

    try {
      const statusResponse = await fetch("/api/community-requests/status");
      const status = statusResponse.ok ? (await statusResponse.json()) as { configured?: boolean } : { configured: false };
      if (status.configured) {
        const response = await fetch("/api/community-requests/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(snapshot),
        });
        const payload = await response.json() as { ok?: boolean; requests?: CommunityRequest[]; error?: string };
        if (!response.ok || !payload.ok || !Array.isArray(payload.requests)) {
          throw new Error(payload.error || "Gemini could not create requests.");
        }
        setStored({ source: "gemini", requests: payload.requests.map((request) => ({ ...request, claimed: false })) });
      } else {
        setStored({
          source: "fallback",
          requests: createFallbackRequests(facilityCounts, availableFacilities),
        });
        setError("Gemini API key is not configured. Showing built-in requests instead.");
      }
    } catch (err) {
      setStored({
        source: "fallback",
        requests: createFallbackRequests(facilityCounts, availableFacilities),
      });
      setError(err instanceof Error ? `${err.message} Built-in requests are available instead.` : "Gemini is unavailable. Showing built-in requests.");
    } finally {
      setLoading(false);
    }
  }

  function claimRequest(request: CommunityRequest) {
    const currentCount = facilityCounts[request.facility] ?? 0;
    if (request.claimed || currentCount < request.targetCount) return;
    const rewarded = onReward(request.id, request.facility, request.baselineCount, request.targetCount);
    if (!rewarded) return;
    setStored((previous) =>
      previous
        ? {
            ...previous,
            requests: previous.requests.map((item) =>
              item.id === request.id ? { ...item, claimed: true } : item
            ),
          }
        : previous
    );
  }

  const sourceLabel = stored?.source === "gemini" ? "Gemini generated" : "Built-in requests";

  return (
    <section
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto absolute right-4 top-20 z-40 flex max-h-[min(76vh,720px)] w-[min(420px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-emerald-200/20 bg-slate-950/95 text-stone-100 shadow-2xl backdrop-blur-xl"
      aria-label="Community Requests"
    >
      <header className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-emerald-950/80 to-slate-900 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-400/15 p-2 text-emerald-300"><Sparkles className="h-5 w-5" /></div>
          <div>
            <h2 className="text-sm font-bold">Community Requests</h2>
            <p className="text-[11px] text-stone-400">Small goals to help your town grow</p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close requests" className="rounded-lg p-2 text-stone-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
      </header>

      <div className="flex items-center justify-between gap-2 px-4 py-3 text-[11px]">
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-stone-300">{stored ? sourceLabel : "Not generated yet"}</span>
        <button type="button" onClick={() => void generateRequests()} disabled={loading || availableFacilities.length === 0 || vacantPlots === 0} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Thinking..." : stored ? "New requests" : "Ask the community"}
        </button>
      </div>

      {error && <p role="status" className="mx-4 mb-2 rounded-lg border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-100">{error}</p>}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        {!stored && (
          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-4 py-8 text-center">
            <Sparkles className="mx-auto mb-3 h-7 w-7 text-emerald-300" />
            <p className="text-sm font-semibold">Your residents have ideas.</p>
            <p className="mt-1 text-xs leading-5 text-stone-400">Generate a few simple building goals based on your town's current needs.</p>
          </div>
        )}
        {stored?.requests.map((request) => {
          const currentCount = facilityCounts[request.facility] ?? 0;
          const progress = Math.min(1, Math.max(0, (currentCount - request.baselineCount) / Math.max(1, request.targetCount - request.baselineCount)));
          const complete = currentCount >= request.targetCount;
          return (
            <article key={request.id} className="rounded-xl border border-white/10 bg-white/[0.045] p-3.5">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 rounded-lg bg-emerald-400/10 p-2 text-emerald-300"><Circle className="h-4 w-4" /></div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-white">{request.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-stone-300">{request.description}</p>
                  <p className="mt-2 text-[11px] text-stone-500">{request.reason}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-stone-400">
                <span>{FACILITY_CATALOG[request.facility].label}: {Math.max(0, currentCount - request.baselineCount)}/{request.targetCount - request.baselineCount}</span>
                <span className="inline-flex items-center gap-1 text-amber-200"><Gift className="h-3.5 w-3.5" /> ${request.reward}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${progress * 100}%` }} /></div>
              <button type="button" onClick={() => claimRequest(request)} disabled={!complete || request.claimed} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-300/20 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-50">
                {request.claimed ? <><CheckCircle2 className="h-4 w-4" /> Reward collected</> : complete ? <><Gift className="h-4 w-4" /> Collect ${request.reward}</> : "Keep building"}
              </button>
            </article>
          );
        })}
        {stored?.requests.length === 0 && <p className="rounded-lg bg-white/5 p-3 text-xs text-stone-400">No building requests are available right now. Unlock more buildings or open a plot and try again.</p>}
      </div>
      <footer className="border-t border-white/10 px-4 py-2 text-[10px] text-stone-500">The game checks building progress and awards rewards. AI cannot change your town or money.</footer>
    </section>
  );
}
