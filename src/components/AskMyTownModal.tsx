import React, { useEffect, useState } from "react";
import {
  Activity,
  BookmarkPlus,
  Compass,
  FolderKanban,
  History,
  Loader2,
  MapPin,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  TrendingUp,
  Wrench,
  X,
} from "lucide-react";
import {
  fetchAskTownQuotaStatus,
  queryAskMyTown,
  type AskTownQuotaStatus,
  type AskTownRecommendation,
  type AskTownResponse,
} from "../ai/askMyTown";
import {
  FACILITY_CATALOG,
  getRegionRoadAnalysis,
  simulateWhatIfAction,
} from "../state/cityStore";
import {
  generateTownPlanReport,
  generateTownProjectTemplates,
  type PlannerActionItem,
} from "../state/townPlanner";
import type {
  AskTownConversationItem,
  CityRegionState,
  FacilityType,
  TownMemoryEntry,
  TownProject,
  TownPulseStatus,
  UpgradeCategory,
  WhatIfAction,
} from "../types/city";
import { soundEngine } from "../world/soundEngine";

interface AskMyTownModalProps {
  region: CityRegionState;
  initialPrompt?: string;
  demoMode?: boolean;
  onFocusParcel: (row: number, col: number) => void;
  onPreviewPlacement: (row: number, col: number, facility?: Exclude<FacilityType, "none">) => void;
  onHireStaff: () => void;
  onBuyBus: () => void;
  onUpgradeRoads: () => void;
  onPurchaseUpgrade: (category: UpgradeCategory) => void;
  onUpgradeFacilityAt: (row: number, col: number) => void;
  onAdoptProject?: (project: TownProject) => void;
  onAbandonProject?: (projectId: string) => void;
  onRecordTownMemory?: (entry: Omit<TownMemoryEntry, "id" | "timestamp">) => void;
  onRecordAskHistory?: (item: AskTownConversationItem) => void;
  onClearAskHistory?: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

const QUICK_QUESTIONS = [
  "What is our biggest bottleneck right now?",
  "Where should I build next?",
  "How can we increase per-second income?",
  "How are our roads, buses, and staffing doing?",
];

type AdvisorTab = "ask" | "pulse" | "projects" | "whatif" | "memory" | "history";

function getPulseStyle(status: TownPulseStatus): string {
  switch (status) {
    case "healthy":
      return "bg-emerald-500/20 text-emerald-300 border-emerald-500/35";
    case "watch":
      return "bg-amber-500/20 text-amber-300 border-amber-500/35";
    case "critical":
    default:
      return "bg-rose-500/20 text-rose-300 border-rose-500/35";
  }
}

function getPriorityStyle(priority: PlannerActionItem["priority"]): string {
  switch (priority) {
    case "critical":
      return "bg-rose-500/20 text-rose-300 border-rose-500/30";
    case "high":
      return "bg-amber-500/20 text-amber-300 border-amber-500/30";
    case "medium":
      return "bg-sky-500/20 text-sky-300 border-sky-500/30";
    default:
      return "bg-white/10 text-stone-300 border-white/15";
  }
}

export function AskMyTownModal({
  region,
  initialPrompt,
  demoMode = false,
  onFocusParcel,
  onPreviewPlacement,
  onHireStaff,
  onBuyBus,
  onUpgradeRoads,
  onPurchaseUpgrade,
  onUpgradeFacilityAt,
  onAdoptProject,
  onAbandonProject,
  onRecordTownMemory,
  onRecordAskHistory,
  onClearAskHistory,
  onClose,
  stopCanvasPropagation,
}: AskMyTownModalProps) {
  const [tab, setTab] = useState<AdvisorTab>("ask");
  const [questionInput, setQuestionInput] = useState<string>(
    initialPrompt || QUICK_QUESTIONS[0]
  );
  const [loadingAi, setLoadingAi] = useState<boolean>(false);
  const [response, setResponse] = useState<AskTownResponse | null>(null);
  const [quotaStatus, setQuotaStatus] = useState<AskTownQuotaStatus | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState<boolean>(false);

  // What-If Simulator selection state
  const openPlots = region.grid.filter(
    (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
  );
  const roadAnalysis = getRegionRoadAnalysis(region);
  const connectedOpenPlots = openPlots.filter(
    (b) => roadAnalysis.parcelAccess.get(`${b.row},${b.col}`)?.isConnectedToNetwork
  );
  const defaultPlot = connectedOpenPlots[0] ?? openPlots[0] ?? { row: 3, col: 3 };
  const [whatIfKind, setWhatIfKind] = useState<
    "hire_staff" | "buy_bus" | "upgrade_road_batch" | "upgrade_district" | "build_facility"
  >("hire_staff");
  const [whatIfFacility, setWhatIfFacility] =
    useState<Exclude<FacilityType, "none">>("market");
  const [whatIfPlotKey, setWhatIfPlotKey] = useState<string>(
    `${defaultPlot.row},${defaultPlot.col}`
  );
  const [whatIfDistrictCat, setWhatIfDistrictCat] =
    useState<UpgradeCategory>("infrastructure");

  const report = generateTownPlanReport(region);
  const projectTemplates = generateTownProjectTemplates(region);
  const activeProjects = (region.townProjects ?? []).filter((p) => p.status !== "abandoned");
  const townMemory = region.townMemory ?? [];
  const askHistory = region.askTownHistory ?? [];

  // IMPORTANT: On modal open, compute local deterministic briefing ONLY ($0 Gemini tokens!)
  // and optionally read non-billable quota counter cleanly.
  useEffect(() => {
    let active = true;
    const trimmed = (initialPrompt || QUICK_QUESTIONS[0]).trim();
    void queryAskMyTown(trimmed, region, { allowAi: false }).then((next) => {
      if (!active) return;
      setResponse(next);
    });
    void fetchAskTownQuotaStatus().then((q) => {
      if (!active || !q) return;
      setQuotaStatus(q);
    });
    return () => {
      active = false;
    };
    // Run local briefing + quota peek once on mount without polling
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runLocalQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setQuestionInput(trimmed);
    const next = await queryAskMyTown(trimmed, region, { allowAi: false });
    setResponse(next);
    onRecordAskHistory?.({
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      question: trimmed,
      response: next,
      source: "deterministic",
    });
  };

  const runAiQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loadingAi) return;
    setQuestionInput(trimmed);
    setLoadingAi(true);
    try {
      const next = await queryAskMyTown(trimmed, region, { allowAi: true });
      setResponse(next);
      if (next.quota) setQuotaStatus(next.quota);
      onRecordAskHistory?.({
        id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        question: trimmed,
        response: next,
        source: "gemini",
        errorNote: next.errorNote,
      });
    } catch (err) {
      const errNote = err instanceof Error ? err.message : "AI request failed";
      onRecordAskHistory?.({
        id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        question: trimmed,
        response: null,
        source: "gemini",
        errorNote: errNote,
      });
    } finally {
      setLoadingAi(false);
    }
  };

  const executeRecommendation = (rec: AskTownRecommendation) => {
    soundEngine.playClick();
    onRecordTownMemory?.({
      day: region.dayCount,
      kind: "advice",
      summary: `Applied recommendation: ${rec.title}`,
      detail: rec.rationale,
      targetPlot: rec.targetPlot,
    });
    switch (rec.actionKind) {
      case "hire_staff":
        onHireStaff();
        break;
      case "buy_bus":
        onBuyBus();
        break;
      case "upgrade_roads":
        onUpgradeRoads();
        break;
      case "upgrade_district":
        onPurchaseUpgrade(rec.upgradeCategory ?? "infrastructure");
        break;
      case "upgrade_facility":
        if (rec.targetPlot) {
          onUpgradeFacilityAt(rec.targetPlot.row, rec.targetPlot.col);
        }
        break;
      case "preview_build":
        if (rec.targetPlot) {
          onPreviewPlacement(rec.targetPlot.row, rec.targetPlot.col, rec.suggestedFacility);
          onClose();
        }
        break;
      case "focus_parcel":
      default:
        if (rec.targetPlot) {
          onFocusParcel(rec.targetPlot.row, rec.targetPlot.col);
          onClose();
        }
        break;
    }
  };

  const buildWhatIfAction = (): WhatIfAction => {
    if (whatIfKind === "build_facility") {
      const [rStr, cStr] = whatIfPlotKey.split(",");
      return {
        kind: "build_facility",
        facility: whatIfFacility,
        row: Number(rStr) || defaultPlot.row,
        col: Number(cStr) || defaultPlot.col,
      };
    }
    if (whatIfKind === "upgrade_district") {
      return { kind: "upgrade_district", category: whatIfDistrictCat };
    }
    return { kind: whatIfKind };
  };

  const whatIfPreview = simulateWhatIfAction(region, buildWhatIfAction(), demoMode);

  const commitWhatIfAction = () => {
    soundEngine.playClick();
    const act = buildWhatIfAction();
    if (act.kind === "hire_staff") onHireStaff();
    else if (act.kind === "buy_bus") onBuyBus();
    else if (act.kind === "upgrade_road_batch") onUpgradeRoads();
    else if (act.kind === "upgrade_district") onPurchaseUpgrade(act.category);
    else if (act.kind === "build_facility") {
      onPreviewPlacement(act.row, act.col, act.facility);
      onClose();
    }
  };

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 text-xs"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(820px,100%)] max-h-[88vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 shadow-2xl text-stone-100 overflow-hidden tabular-nums"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-400/20 text-amber-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Ask My Town · {region.name}
              </h2>
              <p className="text-[11px] text-stone-400">
                Local-first civic intelligence grounded in real buildings, roads, parcels & live budget
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {quotaStatus && (
              <span
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/10 text-[10px] text-stone-300"
                title="AI Gemini Quota (local queries use 0 quota)"
              >
                AI {quotaStatus.minuteUsed}/{quotaStatus.minuteLimit} min · {quotaStatus.dayUsed}/
                {quotaStatus.dayLimit} day
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition"
              aria-label="Close Ask My Town"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 6-Tab Navigation */}
        <div className="px-5 pt-3 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: "ask", label: "Ask Town", icon: Search },
              { id: "pulse", label: "Town Pulse", icon: Activity },
              { id: "projects", label: `Projects (${activeProjects.length})`, icon: FolderKanban },
              { id: "whatif", label: "What-if", icon: Sliders },
              { id: "memory", label: `Memory (${townMemory.length})`, icon: BookmarkPlus },
              { id: "history", label: `History (${askHistory.length})`, icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                data-testid={`asktown-tab-${item.id}`}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition ${
                  tab === item.id
                    ? "bg-amber-400 text-slate-950 font-semibold"
                    : "bg-white/5 text-stone-300 hover:bg-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {tab === "ask" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Live Town Snapshot Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="text-stone-400">Treasury Rate</div>
                <div className="font-semibold text-emerald-300">
                  ${region.metrics.cash.toLocaleString()} (
                  {(region.economy?.netPerSec ?? 0) >= 0 ? "+" : "-"}$
                  {Math.abs(region.economy?.netPerSec ?? 0).toFixed(2)}/s)
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="text-stone-400">Population</div>
                <div className="font-semibold text-stone-100">
                  {region.population.total}/{region.population.housingCapacity} homes
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="text-stone-400">Staff Eff.</div>
                <div className="font-semibold text-sky-200">
                  {region.workforce?.workerEfficiency ?? 100}% ({region.hiredStaff ?? 0} hired)
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="text-stone-400">Transit Fleet</div>
                <div className="font-semibold text-stone-100">
                  {region.transit?.fleetVehicles ?? 0} ({region.purchasedBuses ?? 0} buses)
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/90 border border-white/10">
                <div className="text-stone-400">Roads</div>
                <div className="font-semibold text-stone-100">
                  {region.roadNetwork?.connectedSegments ?? 0}/
                  {region.roadNetwork?.totalSegments ?? 0} linked
                </div>
              </div>
            </div>

            {/* Question Form (Local-first + Explicit Gemini opt-in) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runLocalQuery(questionInput);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                  placeholder="Ask about roads, utilities, income, staff, or where to build next..."
                  className="w-full rounded-xl bg-slate-900 border border-white/15 pl-9 pr-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <button
                type="submit"
                disabled={!questionInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-semibold whitespace-nowrap shrink-0 transition"
              >
                Ask Local (Instant)
              </button>
              <button
                type="button"
                disabled={
                  loadingAi ||
                  !questionInput.trim() ||
                  (quotaStatus?.cooldownRemainingSec ?? 0) > 0
                }
                onClick={() => void runAiQuery(questionInput)}
                data-testid="ask-gemini-btn"
                title="Uses 1 Gemini advisor call (cached when state is unchanged)"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold whitespace-nowrap shrink-0 transition"
              >
                {loadingAi ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Asking AI</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI (Gemini)</span>
                  </>
                )}
              </button>
            </form>

            {/* Quick Question Chips */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void runLocalQuery(q)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-stone-300 transition"
                >
                  {q}
                </button>
              ))}
            </div>

            {response && (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-900/90 border border-amber-400/25 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      Town Assessment
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-stone-400">
                        {response.source === "gemini" ? "AI Grounded" : "Deterministic Local"}
                        {response.cached ? " · Cached" : ""}
                      </span>
                      {onRecordTownMemory && (
                        <button
                          type="button"
                          onClick={() => {
                            onRecordTownMemory({
                              day: region.dayCount,
                              kind: "advice",
                              summary: `Saved briefing: ${response.question.slice(0, 48)}`,
                              detail: response.answer,
                            });
                            soundEngine.playClick();
                          }}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-stone-200 text-[10px]"
                        >
                          <BookmarkPlus className="w-3 h-3" />
                          <span>Save Note</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-stone-100 leading-relaxed">{response.answer}</p>
                  {response.errorNote && (
                    <p className="text-[11px] text-amber-300">{response.errorNote}</p>
                  )}
                </div>

                {/* Problems & Opportunities */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <section className="rounded-xl bg-slate-900/75 border border-white/10 p-3 space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                      Active Problems ({response.problems.length})
                    </h3>
                    {response.problems.length === 0 ? (
                      <p className="text-[11px] text-stone-400">
                        No acute deficits detected in current town metrics.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {response.problems.map((p, idx) => (
                          <div
                            key={`${p.title}_${idx}`}
                            className="p-2 rounded-lg bg-slate-950/70 border border-white/5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-rose-200">{p.title}</span>
                              {p.targetPlot && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onFocusParcel(p.targetPlot!.row, p.targetPlot!.col);
                                    onClose();
                                  }}
                                  className="text-[10px] text-sky-300 hover:underline flex items-center gap-0.5 shrink-0"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>
                                    ({p.targetPlot.row + 1},{p.targetPlot.col + 1})
                                  </span>
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-300 leading-snug">{p.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-xl bg-slate-900/75 border border-white/10 p-3 space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      Real Opportunities ({response.opportunities.length})
                    </h3>
                    {response.opportunities.length === 0 ? (
                      <p className="text-[11px] text-stone-400">
                        Expand district tiers or upgrade built facilities to unlock further growth.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {response.opportunities.map((op, idx) => (
                          <div
                            key={`${op.title}_${idx}`}
                            className="p-2 rounded-lg bg-slate-950/70 border border-white/5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-emerald-200">{op.title}</span>
                              {op.targetPlot && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPreviewPlacement(
                                      op.targetPlot!.row,
                                      op.targetPlot!.col,
                                      op.suggestedFacility
                                    );
                                    onClose();
                                  }}
                                  className="text-[10px] text-sky-300 hover:underline flex items-center gap-0.5 shrink-0"
                                >
                                  <MapPin className="w-3 h-3" />
                                  <span>
                                    Preview ({op.targetPlot.row + 1},{op.targetPlot.col + 1})
                                  </span>
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-300 leading-snug">{op.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                {/* Actionable Validated Recommendations */}
                <section className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Actionable Recommendations ({response.recommendations.length})
                  </h3>
                  <div className="space-y-2">
                    {response.recommendations.map((rec) => {
                      const canExecute =
                        demoMode ||
                        rec.permitted ||
                        rec.actionKind === "preview_build" ||
                        rec.actionKind === "focus_parcel";
                      const buttonText =
                        rec.actionKind === "preview_build"
                          ? "Preview on Map"
                          : rec.actionKind === "focus_parcel"
                            ? "Focus Plot"
                            : rec.actionKind === "hire_staff"
                              ? "Hire Staff"
                              : rec.actionKind === "buy_bus"
                                ? "Add Bus"
                                : rec.actionKind === "upgrade_roads"
                                  ? "Upgrade Roads"
                                  : rec.actionKind === "upgrade_facility"
                                    ? "Upgrade Building"
                                    : "Upgrade System";
                      return (
                        <div
                          key={rec.id}
                          className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="space-y-0.5 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold uppercase ${getPriorityStyle(
                                  rec.priority
                                )}`}
                              >
                                {rec.priority}
                              </span>
                              <span className="font-semibold text-stone-100">{rec.title}</span>
                            </div>
                            <p className="text-[11px] text-stone-300">{rec.rationale}</p>
                            {rec.validationNote && (
                              <p
                                className={`text-[10px] ${
                                  rec.permitted || demoMode ? "text-emerald-300" : "text-amber-300"
                                }`}
                              >
                                {demoMode && !rec.permitted
                                  ? "Demo Mode: cost waived"
                                  : rec.validationNote}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={!canExecute}
                            onClick={() => executeRecommendation(rec)}
                            className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 transition"
                          >
                            {buttonText}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {tab === "pulse" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="p-3.5 rounded-xl bg-sky-950/30 border border-sky-400/20 text-stone-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <Compass className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-sky-300">Town Pulse: </span>
                {report.summary}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {report.townPulse.map((pulse) => (
                <div
                  key={pulse.id}
                  className="rounded-xl bg-slate-900/90 border border-white/10 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-100">{pulse.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${getPulseStyle(
                        pulse.status
                      )}`}
                    >
                      {pulse.status}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-sky-200">{pulse.metricLabel}</div>
                  <p className="text-[11px] text-stone-300 leading-snug">{pulse.detail}</p>
                  {pulse.focusPlot && (
                    <button
                      type="button"
                      onClick={() => {
                        onFocusParcel(pulse.focusPlot!.row, pulse.focusPlot!.col);
                        onClose();
                      }}
                      className="text-[10px] text-sky-300 hover:underline flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>
                        Inspect ({pulse.focusPlot.row + 1},{pulse.focusPlot.col + 1})
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Planner Priorities ({report.priorities.length})
              </h3>
              {report.priorities.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/10 bg-slate-900/70 p-3 flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-semibold uppercase ${getPriorityStyle(
                          item.priority
                        )}`}
                      >
                        {item.priority}
                      </span>
                      <span className="font-semibold text-stone-100">{item.title}</span>
                    </div>
                    <p className="text-[11px] text-stone-300">{item.description}</p>
                  </div>
                  {item.targetParcel && (
                    <button
                      type="button"
                      onClick={() => {
                        onPreviewPlacement(
                          item.targetParcel!.row,
                          item.targetParcel!.col,
                          item.suggestedFacility
                        );
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 flex items-center gap-1"
                    >
                      <Wrench className="w-3 h-3" />
                      <span>
                        {item.suggestedFacility ? "Preview" : "Focus"} ({item.targetParcel.row + 1},
                        {item.targetParcel.col + 1})
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {report.quarterDiagnostics.map((qd) => (
                <div
                  key={qd.quarter}
                  className="rounded-xl border border-white/10 bg-slate-900/60 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-200">{qd.quarterName}</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-lg font-semibold ${
                        qd.status === "thriving"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : qd.status === "stable"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {qd.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400 flex justify-between">
                    <span>
                      {qd.builtParcels}/{qd.unlockedParcels} Built
                    </span>
                    <span>{qd.roadConnectedParcels} Roaded</span>
                  </div>
                  {qd.keyIssue && (
                    <p className="text-[10px] text-stone-300 truncate">{qd.keyIssue}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "projects" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Active Town Projects ({activeProjects.length})
              </h3>
              {activeProjects.length === 0 ? (
                <p className="text-[11px] text-stone-400">
                  No active multi-step projects yet. Adopt a suggested plan below to track goals step by step.
                </p>
              ) : (
                activeProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="rounded-xl bg-slate-900/90 border border-white/15 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-stone-100">{proj.title}</div>
                        <p className="text-[11px] text-stone-400">{proj.summary}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            proj.status === "completed"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-sky-500/20 text-sky-300"
                          }`}
                        >
                          {proj.status}
                        </span>
                        {onAbandonProject && proj.status === "active" && (
                          <button
                            type="button"
                            onClick={() => onAbandonProject(proj.id)}
                            className="p-1 rounded text-stone-400 hover:text-rose-300 hover:bg-white/10"
                            title="Abandon project"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {proj.steps.map((step) => (
                        <div
                          key={step.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 border border-white/5 px-2.5 py-1.5 text-[11px]"
                        >
                          <div>
                            <span
                              className={
                                step.status === "completed"
                                  ? "line-through text-emerald-300 font-medium"
                                  : step.status === "invalidated"
                                    ? "text-amber-300 font-medium"
                                    : "text-stone-100 font-medium"
                              }
                            >
                              {step.title}
                            </span>
                            <div className="text-[10px] text-stone-400">
                              {step.invalidationReason ?? step.detail}
                            </div>
                          </div>
                          {step.status === "pending" && step.targetPlot && (
                            <button
                              type="button"
                              onClick={() => {
                                onPreviewPlacement(
                                  step.targetPlot!.row,
                                  step.targetPlot!.col,
                                  step.facility
                                );
                                onClose();
                              }}
                              className="px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10px] shrink-0"
                            >
                              Focus Plot
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </section>

            <section className="space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Suggested Town Plans ({projectTemplates.length})
              </h3>
              {projectTemplates.map((tpl) => {
                const alreadyAdopted = activeProjects.some((p) => p.title === tpl.title);
                return (
                  <div
                    key={tpl.id}
                    className="rounded-xl bg-slate-900/75 border border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-stone-100">{tpl.title}</div>
                        <p className="text-[11px] text-stone-400">{tpl.summary}</p>
                      </div>
                      {onAdoptProject && (
                        <button
                          type="button"
                          disabled={alreadyAdopted}
                          onClick={() => {
                            soundEngine.playClick();
                            onAdoptProject(tpl);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-[11px] shrink-0"
                        >
                          {alreadyAdopted ? "Active" : "Adopt Plan"}
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1 text-[11px] text-stone-300">
                      {tpl.steps.map((s) => (
                        <li key={s.id}>• {s.title}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </section>
          </div>
        )}

        {tab === "whatif" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-xl bg-slate-900/90 border border-white/15 p-3.5 space-y-3">
              <div className="font-semibold text-stone-100">
                What-if Economic & Grid Simulator (Zero Mutation Preview)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={whatIfKind}
                  onChange={(e) => setWhatIfKind(e.target.value as typeof whatIfKind)}
                  className="rounded-lg bg-slate-950 border border-white/15 px-2.5 py-2 text-xs text-stone-100"
                >
                  <option value="hire_staff">Hire Municipal Staff Unit</option>
                  <option value="buy_bus">Add Municipal Bus</option>
                  <option value="upgrade_road_batch">Upgrade Connected Roads (6)</option>
                  <option value="upgrade_district">Upgrade District System</option>
                  <option value="build_facility">Build Facility on Open Plot</option>
                </select>

                {whatIfKind === "build_facility" && (
                  <>
                    <select
                      value={whatIfFacility}
                      onChange={(e) =>
                        setWhatIfFacility(e.target.value as Exclude<FacilityType, "none">)
                      }
                      className="rounded-lg bg-slate-950 border border-white/15 px-2.5 py-2 text-xs text-stone-100"
                    >
                      {(
                        [
                          "housing",
                          "market",
                          "workshop",
                          "clinic",
                          "school",
                          "water_plant",
                          "solar_array",
                          "park",
                          "recycling",
                          "transit_hub",
                        ] as const
                      ).map((fac) => (
                        <option key={fac} value={fac}>
                          {FACILITY_CATALOG[fac].label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={whatIfPlotKey}
                      onChange={(e) => setWhatIfPlotKey(e.target.value)}
                      className="rounded-lg bg-slate-950 border border-white/15 px-2.5 py-2 text-xs text-stone-100"
                    >
                      {openPlots.slice(0, 12).map((p) => (
                        <option key={`${p.row},${p.col}`} value={`${p.row},${p.col}`}>
                          Plot ({p.row + 1},{p.col + 1})
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {whatIfKind === "upgrade_district" && (
                  <select
                    value={whatIfDistrictCat}
                    onChange={(e) => setWhatIfDistrictCat(e.target.value as UpgradeCategory)}
                    className="rounded-lg bg-slate-950 border border-white/15 px-2.5 py-2 text-xs text-stone-100"
                  >
                    <option value="infrastructure">Infrastructure</option>
                    <option value="transit">Transit System</option>
                    <option value="workers">Workforce Training</option>
                  </select>
                )}
              </div>

              <div className="rounded-xl bg-slate-950/80 border border-white/10 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-200">{whatIfPreview.actionLabel}</span>
                  <span
                    className={`text-[11px] font-semibold ${
                      whatIfPreview.permitted ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {whatIfPreview.permitted
                      ? `Cost: ${demoMode ? "Free (Demo)" : `$${whatIfPreview.cost}`}`
                      : whatIfPreview.reason}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {whatIfPreview.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="flex items-center justify-between rounded-lg bg-slate-900/90 border border-white/5 px-2.5 py-1.5 text-[11px]"
                    >
                      <div>
                        <div className="text-stone-400">{m.label}</div>
                        <div className="text-stone-200">
                          {m.before} → {m.after}
                        </div>
                      </div>
                      <span
                        className={`font-semibold ${
                          m.positive === true
                            ? "text-emerald-300"
                            : m.positive === false
                              ? "text-rose-300"
                              : "text-stone-400"
                        }`}
                      >
                        {m.delta}
                      </span>
                    </div>
                  ))}
                </div>

                {whatIfPreview.nearbyContext.length > 0 && (
                  <p className="text-[11px] text-sky-200">
                    {whatIfPreview.nearbyContext.join(" · ")}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-stone-300">{whatIfPreview.summary}</span>
                  <button
                    type="button"
                    disabled={!whatIfPreview.permitted && whatIfKind !== "build_facility"}
                    onClick={commitWhatIfAction}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-stone-500 text-slate-950 font-semibold text-xs whitespace-nowrap"
                  >
                    {whatIfKind === "build_facility" ? "Preview on Map" : "Execute Action"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "memory" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Town Decision & Planning Memory ({townMemory.length})
            </h3>
            {townMemory.length === 0 ? (
              <p className="text-[11px] text-stone-400">
                Decisions, facility relocations, bus stop edits, projects, and saved advice notes appear here automatically.
              </p>
            ) : (
              townMemory.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl bg-slate-900/85 border border-white/10 p-3 flex items-start justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] uppercase text-amber-300 font-semibold">
                        Cycle {entry.day} · {entry.kind}
                      </span>
                      <span className="font-semibold text-stone-100">{entry.summary}</span>
                    </div>
                    <p className="text-[11px] text-stone-300">{entry.detail}</p>
                  </div>
                  {entry.targetPlot && (
                    <button
                      type="button"
                      onClick={() => {
                        onFocusParcel(entry.targetPlot!.row, entry.targetPlot!.col);
                        onClose();
                      }}
                      className="text-[10px] text-sky-300 hover:underline flex items-center gap-0.5 shrink-0"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>
                        ({entry.targetPlot.row + 1},{entry.targetPlot.col + 1})
                      </span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Persistent Conversation History ({askHistory.length})
              </h3>
              {askHistory.length > 0 && onClearAskHistory && (
                <div>
                  {confirmClearHistory ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-rose-300">Clear history?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearAskHistory();
                          setConfirmClearHistory(false);
                          soundEngine.playClick();
                        }}
                        className="px-2.5 py-1 rounded bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-[10px]"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(false)}
                        className="px-2.5 py-1 rounded bg-white/10 text-stone-300 text-[10px]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(true)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-rose-500/20 text-rose-300 text-[11px]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear History</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {askHistory.length === 0 ? (
              <p className="text-[11px] text-stone-400">
                No past questions or advisor interactions recorded yet. Questions asked here persist across sessions and reloads.
              </p>
            ) : (
              askHistory.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-slate-900/85 border border-white/10 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-400/25 text-amber-300 text-[10px] font-semibold uppercase">
                        {item.source === "gemini" ? "AI Gemini" : "Deterministic"}
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {new Date(item.timestamp).toLocaleDateString()}
                      </span>
                    </div>
                    {item.response && (
                      <button
                        type="button"
                        onClick={() => {
                          setResponse(item.response as AskTownResponse);
                          setQuestionInput(item.question);
                          setTab("ask");
                          soundEngine.playClick();
                        }}
                        className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10px]"
                      >
                        Revisit
                      </button>
                    )}
                  </div>

                  <div className="font-semibold text-stone-100 text-xs">
                    Q: &ldquo;{item.question}&rdquo;
                  </div>

                  {item.response ? (
                    <p className="text-[11px] text-stone-300 line-clamp-2 leading-snug">
                      {item.response?.answer}
                    </p>
                  ) : (
                    <p className="text-[11px] text-rose-300">
                      {item.errorNote || "Request failed or incomplete."}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
