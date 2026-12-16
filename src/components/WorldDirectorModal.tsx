import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { computeServicesFromGrid, FACILITY_CATALOG } from "../state/cityStore";
import type {
  CityRegionState,
  CoreFourMeters,
  CouncilActiveSession,
  CouncilAdvisorId,
  CouncilDeliberationPackage,
  CouncilOption,
} from "../types/city";

const QUICK_PROMPTS = [
  "How can we improve residents' daily quality of life?",
  "How should we reduce pollution while keeping jobs growing?",
  "What should we upgrade next in water and power infrastructure?",
];

const ADVISOR_ORDER: readonly CouncilAdvisorId[] = ["guild", "commons", "directorate"];

const ADVISOR_META: Record<
  CouncilAdvisorId,
  { name: string; role: string; monogram: string; badgeClass: string; borderClass: string }
> = {
  guild: {
    name: "The Guild",
    role: "Commerce, Labor & Budget",
    monogram: "G",
    badgeClass: "bg-amber-400/20 text-amber-200 border-amber-300/40",
    borderClass: "border-amber-300/35",
  },
  commons: {
    name: "The Commons",
    role: "Neighborhoods & Public Health",
    monogram: "C",
    badgeClass: "bg-emerald-400/20 text-emerald-200 border-emerald-300/40",
    borderClass: "border-emerald-300/35",
  },
  directorate: {
    name: "The Directorate",
    role: "Infrastructure, Risk & Order",
    monogram: "D",
    badgeClass: "bg-sky-400/20 text-sky-200 border-sky-300/40",
    borderClass: "border-sky-300/35",
  },
};

function formatSigned(val: number): string {
  return val > 0 ? `+${val}` : String(val);
}

function combinePreviewDeltas(
  pkg: CouncilDeliberationPackage,
  selections: Partial<Record<CouncilAdvisorId, string>>
): { deltas: CoreFourMeters; estimatedProjectCost: number } | null {
  const chosen: CouncilOption[] = [];
  for (const adv of pkg.advisors) {
    const optId = selections[adv.id];
    const found = adv.options.find((o) => o.id === optId);
    if (!found) return null;
    chosen.push(found);
  }
  return {
    deltas: {
      environment: chosen.reduce((s, o) => s + o.meterDeltas.environment, 0),
      publicHealth: chosen.reduce((s, o) => s + o.meterDeltas.publicHealth, 0),
      prosperity: chosen.reduce((s, o) => s + o.meterDeltas.prosperity, 0),
      order: chosen.reduce((s, o) => s + o.meterDeltas.order, 0),
    },
    estimatedProjectCost: chosen.reduce(
      (s, o) => s + (o.secondaryEffects?.cashProjectCost ?? 0),
      0
    ),
  };
}

interface WorldDirectorModalProps {
  region: CityRegionState;
  session: CouncilActiveSession;
  topicInput: string;
  loadingTurn: boolean;
  loadingOptions: boolean;
  resolvingDeliberation: boolean;
  errorMessage: string | null;
  retryAfterSec: number | null;
  onChangeTopic: (value: string) => void;
  onStartDialogue: (questionOverride?: string, forceOffline?: boolean) => void;
  onReplyAndAdvance: (replyText: string, mode: "advance" | "follow_up") => void;
  onRequestFinalOptions: (forceOffline?: boolean) => void;
  onSelectActiveAdvisor: (index: number) => void;
  onSelectOption: (advisorId: CouncilAdvisorId, optionId: string) => void;
  onCommitSelections: () => void;
  onContinueOffline: () => void;
  onResetSession: () => void;
  onReopenResolution: () => void;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function WorldDirectorModal({
  region,
  session,
  topicInput,
  loadingTurn,
  loadingOptions,
  resolvingDeliberation,
  errorMessage,
  retryAfterSec,
  onChangeTopic,
  onStartDialogue,
  onReplyAndAdvance,
  onRequestFinalOptions,
  onSelectActiveAdvisor,
  onSelectOption,
  onCommitSelections,
  onContinueOffline,
  onResetSession,
  onReopenResolution,
  onClose,
  stopCanvasPropagation,
}: WorldDirectorModalProps) {
  const [replyDraft, setReplyDraft] = useState<string>("");
  const [showMeterPreviews, setShowMeterPreviews] = useState<boolean>(true);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);

  const trimmedQuestionLen = topicInput.trim().length;
  const questionValid = trimmedQuestionLen >= 10 && trimmedQuestionLen <= 280;
  const trimmedReply = replyDraft.trim();
  const replyValid = trimmedReply.length >= 4 && trimmedReply.length <= 280;

  const activeAdvisorId = ADVISOR_ORDER[session.activeAdvisorIndex] ?? "guild";
  const activeMeta = ADVISOR_META[activeAdvisorId];

  const latestAdvisorTurn = useMemo(() => {
    for (let i = session.turns.length - 1; i >= 0; i--) {
      if (session.turns[i].speaker === activeAdvisorId) {
        return session.turns[i];
      }
    }
    return null;
  }, [session.turns, activeAdvisorId]);

  const spokenAdvisors = useMemo(() => {
    const set = new Set<CouncilAdvisorId>();
    for (const t of session.turns) {
      if (t.speaker === "guild" || t.speaker === "commons" || t.speaker === "directorate") {
        set.add(t.speaker);
      }
    }
    return set;
  }, [session.turns]);

  const pkg = session.deliberationPackage;
  const activeOptionAdvisor = pkg?.advisors[session.activeAdvisorIndex] ?? pkg?.advisors[0] ?? null;
  const selectedCount = ADVISOR_ORDER.filter((id) => Boolean(session.selections[id])).length;
  const preview = pkg ? combinePreviewDeltas(pkg, session.selections) : null;
  const busy = loadingTurn || loadingOptions || resolvingDeliberation;
  const isAlreadyResolved = Boolean(session.resolutionResult?.ok && session.phase === "resolved");

  function submitFormReply(mode: "advance" | "follow_up") {
    if (busy || !replyValid) return;
    const text = trimmedReply;
    setReplyDraft("");
    onReplyAndAdvance(text, mode);
  }

  function submitSuggestedReply(suggestion: string) {
    if (busy) return;
    setReplyDraft("");
    onReplyAndAdvance(suggestion, "advance");
  }

  const services = useMemo(
    () =>
      region.services ??
      computeServicesFromGrid(
        region.grid,
        region.population.total,
        region.upgrades.infrastructure
      ),
    [region]
  );
  const waterSurplus = services.waterSupply - services.waterDemand;
  const powerSurplus = services.powerSupply - services.powerDemand;
  const damagedCount = region.grid.filter((b) => b.unlocked && b.damaged).length;

  const activeBottlenecks = useMemo(() => {
    const list: Array<{ title: string; detail: string; recommendedTopic: string }> = [];
    if (powerSurplus < 0) {
      list.push({
        title: `Power Grid Deficit (${Math.abs(powerSurplus)} P)`,
        detail: "Commercial workshops are running at 72% output due to insufficient grid electricity.",
        recommendedTopic: "How should we resolve our urgent electric power deficit and restore full factory output?",
      });
    }
    if (waterSurplus < 0) {
      list.push({
        title: `Water Supply Deficit (${Math.abs(waterSurplus)} W)`,
        detail: "Public health and residential expansion are stalled without clean water.",
        recommendedTopic: "What immediate infrastructure projects will resolve the town's water shortage?",
      });
    }
    if (damagedCount > 0) {
      list.push({
        title: `${damagedCount} Damaged ${damagedCount === 1 ? "Building" : "Buildings"}`,
        detail: "Facilities running at 50% capacity due to physical damage.",
        recommendedTopic: "How should we fund emergency repairs and prevent structural deterioration?",
      });
    }
    return list;
  }, [powerSurplus, waterSurplus, damagedCount]);

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-none fixed inset-0 z-30 flex items-end justify-center p-3 sm:p-5 pb-4"
    >
      <div className="pointer-events-auto w-[min(860px,100%)] max-h-[82vh] overflow-y-auto rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-white/20 p-4 sm:p-5 shadow-2xl space-y-3.5 text-xs tabular-nums">
        {/* Compact Glass Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-amber-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Municipal War Room · {region.name}</span>
              </h2>
              {session.offlineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                  <WifiOff className="w-3 h-3" />
                  <span>Offline War Room (Local)</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-300">
              Day {region.dayCount}
              <span aria-hidden="true" className="mx-1.5 text-stone-600">·</span>
              Requests {session.budget.geminiCallsUsed}/{session.budget.maxCalls} (Target{" "}
              {session.budget.targetCalls})
              {session.offlineReason && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-stone-600">·</span>
                  <span className="text-amber-200/90">{session.offlineReason}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {session.phase !== "question" && (
              <button
                type="button"
                disabled={busy}
                onClick={onResetSession}
                className="inline-flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 px-2.5 py-1.5 text-[11px] text-stone-200 disabled:opacity-40"
                title="Start a fresh war room question"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden sm:inline">New Topic</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
              aria-label="Minimize War Room"
              title="Close panel (progress is saved)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Municipal Bottlenecks Card */}
        {activeBottlenecks.length > 0 && session.phase === "question" && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-rose-200 text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                <span>Active Municipal Bottlenecks Requiring Triage</span>
              </div>
              <span className="text-[10px] uppercase font-bold text-rose-300 tracking-wider">
                Priority Action
              </span>
            </div>
            <div className="space-y-1.5">
              {activeBottlenecks.map((b, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-black/40 border border-white/10 p-2 text-[11px]"
                >
                  <div className="text-stone-200">
                    <strong className="text-white">{b.title}:</strong> {b.detail}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onChangeTopic(b.recommendedTopic);
                      onStartDialogue(b.recommendedTopic);
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] transition"
                  >
                    Triage with Advisors →
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Error & Recovery Bar */}
        {errorMessage && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-950/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-100">
            <span>
              {errorMessage}
              {retryAfterSec ? ` (Retry in ${retryAfterSec}s)` : ""}
            </span>
            {!session.offlineMode && session.phase !== "resolved" && (
              <button
                type="button"
                onClick={onContinueOffline}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 px-2.5 py-1 font-semibold text-amber-200"
              >
                <WifiOff className="w-3 h-3" />
                <span>Continue Offline Without Losing Progress</span>
              </button>
            )}
          </div>
        )}

        {/* Phase 1: Question Prompt */}
        {session.phase === "question" && (
          <div className="space-y-3">
            <p className="text-stone-200 leading-relaxed">
              Pose a strategic city dilemma. The Guild, The Commons, and The Directorate will hear
              your perspective sequentially, adapt their follow-up questions to your replies, and
              draft 12 final options (4 per advisor).
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (questionValid && !busy) onStartDialogue();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={topicInput}
                maxLength={280}
                onChange={(e) => onChangeTopic(e.target.value)}
                placeholder="Ask the Council a strategic city question (10–280 characters)..."
                className="flex-1 rounded-xl bg-slate-900/80 border border-white/15 px-3 py-2.5 text-xs text-stone-100 focus:outline-none focus:border-amber-300"
              />
              <button
                type="submit"
                disabled={busy || !questionValid}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {loadingTurn ? "Convening..." : "Convene Council"}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-300">
              <span>{trimmedQuestionLen}/280 characters (min 10)</span>
              <button
                type="button"
                disabled={busy || !questionValid}
                onClick={() => onStartDialogue(undefined, true)}
                className="text-amber-300/90 hover:text-amber-200 underline disabled:opacity-40"
              >
                Run in Offline Council Mode
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onChangeTopic(qp);
                    onStartDialogue(qp);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] text-stone-200 text-left disabled:opacity-40"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Phase 2: Sequential NPC Dialogue */}
        {session.phase === "dialogue" && (
          <div className="space-y-3">
            {/* Original Question Anchor */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2">
              <div className="min-w-0">
                <span className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
                  Council Question
                </span>
                <div className="text-stone-100 font-medium truncate">{session.question}</div>
              </div>
              {session.turns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTranscript((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200 shrink-0"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>
                    {showTranscript
                      ? "Hide Transcript"
                      : `Transcript (${session.turns.length})`}
                  </span>
                </button>
              )}
            </div>

            {/* Collapsible Conversation History */}
            {showTranscript && session.turns.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-xl bg-slate-900/70 border border-white/10 p-3 space-y-2">
                {session.turns.map((turn) => (
                  <div key={turn.id} className="text-[11px] space-y-0.5 border-b border-white/5 pb-1.5 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-stone-300">
                      <span className="font-semibold text-stone-200">{turn.speakerName}</span>
                      <span>{turn.source === "offline_fallback" ? "Offline" : "Live"}</span>
                    </div>
                    <p className="text-stone-300 leading-snug">{turn.message}</p>
                    {turn.followUpQuestion && (
                      <p className="text-amber-200/90 italic leading-snug">
                        “{turn.followUpQuestion}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Sequential Turn Stepper */}
            <div className="grid grid-cols-3 gap-2">
              {ADVISOR_ORDER.map((advId, idx) => {
                const meta = ADVISOR_META[advId];
                const isActive = idx === session.activeAdvisorIndex;
                const done = spokenAdvisors.has(advId);
                return (
                  <button
                    key={advId}
                    type="button"
                    disabled={busy}
                    onClick={() => onSelectActiveAdvisor(idx)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                      isActive
                        ? `bg-white/15 ${meta.borderClass} text-white`
                        : done
                          ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-100"
                          : "bg-white/5 border-white/10 text-stone-300 hover:bg-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center font-semibold text-[11px] shrink-0 ${meta.badgeClass}`}
                      >
                        {meta.monogram}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10px] text-stone-300">Turn {idx + 1} of 3</div>
                        <div className="font-semibold truncate">{meta.name}</div>
                      </div>
                    </div>
                    {done && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Active NPC Dialogue Box */}
            <div className={`rounded-2xl border ${activeMeta.borderClass} bg-slate-900/90 p-4 space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center font-bold text-sm ${activeMeta.badgeClass}`}
                  >
                    {activeMeta.monogram}
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-stone-100">{activeMeta.name}</div>
                    <div className="text-[11px] text-stone-300">{activeMeta.role}</div>
                  </div>
                </div>
                {latestAdvisorTurn && (
                  <span className="text-[11px] text-stone-300">
                    {latestAdvisorTurn.source === "offline_fallback"
                      ? "Offline Counsel"
                      : "Gemini Counsel"}
                  </span>
                )}
              </div>

              {loadingTurn || loadingOptions ? (
                <div className="py-4 text-stone-300">
                  {loadingOptions
                    ? "Synthesizing all 12 policy options from your council dialogue..."
                    : `${activeMeta.name} is reviewing city metrics and your reply...`}
                </div>
              ) : latestAdvisorTurn ? (
                <div className="space-y-3">
                  <p className="text-stone-100 leading-relaxed text-[13px]">
                    {latestAdvisorTurn.message}
                  </p>

                  {latestAdvisorTurn.followUpQuestion && (
                    <div className="rounded-xl bg-slate-950/65 border border-white/10 p-3 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Question For You
                      </div>
                      <p className="text-amber-100 leading-relaxed font-medium">
                        {latestAdvisorTurn.followUpQuestion}
                      </p>
                    </div>
                  )}

                  {/* Quick Selectable Replies */}
                  {latestAdvisorTurn.suggestedReplies &&
                    latestAdvisorTurn.suggestedReplies.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-stone-300">
                          Choose a response or write your own below
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {latestAdvisorTurn.suggestedReplies.map((reply) => (
                            <button
                              key={reply}
                              type="button"
                              disabled={busy}
                              onClick={() => submitSuggestedReply(reply)}
                              className="flex items-center justify-between gap-2 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/15 hover:border-amber-300/45 px-3 py-2 text-left text-stone-100 transition disabled:opacity-40"
                            >
                              <span>{reply}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* Custom Player Response Form */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitFormReply("advance");
                    }}
                    className="space-y-2 pt-1 border-t border-white/10"
                  >
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={replyDraft}
                        maxLength={280}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder={`Reply to ${activeMeta.name} in your own words (4–280 chars)...`}
                        className="flex-1 rounded-xl bg-slate-950/80 border border-white/15 px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-300"
                      />
                      <button
                        type="submit"
                        disabled={busy || !replyValid}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold disabled:opacity-40 whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {session.activeAdvisorIndex < 2
                            ? "Send & Next Advisor"
                            : "Send & Draft 12 Options"}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-300">
                      <div className="flex items-center gap-3">
                        {replyValid &&
                          session.budget.geminiCallsUsed + 2 <= session.budget.maxCalls && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => submitFormReply("follow_up")}
                              className="text-sky-300 hover:text-sky-200 underline"
                            >
                              Ask {activeMeta.name} a follow-up instead
                            </button>
                          )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRequestFinalOptions()}
                        className="text-emerald-300 hover:text-emerald-200 font-medium inline-flex items-center gap-1"
                      >
                        <span>
                          {spokenAdvisors.size >= 3
                            ? "Proceed to 12 Final Options"
                            : "Skip Remaining & Draft 12 Options"}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 py-2">
                  <span className="text-stone-300">
                    {activeMeta.name} has not spoken yet in this session.
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onReplyAndAdvance("", "advance")}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold"
                  >
                    Hear {activeMeta.name}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Phase 3 & 4: 12 Final Options (4 per Advisor, Persistent Selections) */}
        {(session.phase === "options" || session.phase === "resolved") && pkg && activeOptionAdvisor && (
          <div className="space-y-3">
            {/* Situation Summary */}
            <div className="rounded-xl bg-slate-900/75 border border-white/10 p-3 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-amber-300">
                  Dilemma: {pkg.question}
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  {!isAlreadyResolved && (
                    <button
                      type="button"
                      onClick={() => onSelectActiveAdvisor(session.activeAdvisorIndex)}
                      className="hidden"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMeterPreviews((v) => !v)}
                    className="text-stone-300 hover:text-stone-200"
                  >
                    {showMeterPreviews ? "Compact cards" : "Show meter impacts"}
                  </button>
                </div>
              </div>
              <p className="text-stone-200 leading-relaxed">{pkg.situationSummary}</p>
              {pkg.chronicleEcho && (
                <p className="text-[11px] text-sky-300">{pkg.chronicleEcho}</p>
              )}
            </div>

            {/* Sequential Advisor Stepper: Guild -> Commons -> Directorate */}
            <div className="grid grid-cols-3 gap-2">
              {pkg.advisors.map((adv, idx) => {
                const isActive = idx === session.activeAdvisorIndex;
                const chosenId = session.selections[adv.id];
                const meta = ADVISOR_META[adv.id];
                return (
                  <button
                    key={adv.id}
                    type="button"
                    onClick={() => onSelectActiveAdvisor(idx)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                      isActive
                        ? `bg-amber-400/15 ${meta.borderClass} text-amber-100`
                        : chosenId
                          ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-100"
                          : "bg-white/5 border-white/10 text-stone-300 hover:bg-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center font-semibold text-[10px] shrink-0 ${meta.badgeClass}`}
                      >
                        {meta.monogram}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10px] text-stone-300">
                          Advisor {idx + 1} of 3
                        </div>
                        <div className="font-semibold truncate">{adv.name}</div>
                      </div>
                    </div>
                    {chosenId && <Check className="w-4 h-4 text-emerald-300 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Active Advisor 4 Options */}
            <div className="rounded-xl border border-white/15 bg-slate-900/90 p-3.5 space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-amber-200">{activeOptionAdvisor.name}</h3>
                <p className="text-stone-300 leading-relaxed">{activeOptionAdvisor.perspective}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeOptionAdvisor.options.map((opt) => {
                  const isSelected = session.selections[activeOptionAdvisor.id] === opt.id;
                  const projectCost = opt.secondaryEffects?.cashProjectCost ?? 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isAlreadyResolved || resolvingDeliberation}
                      onClick={() => onSelectOption(activeOptionAdvisor.id, opt.id)}
                      className={`text-left rounded-xl border p-3 space-y-1.5 transition ${
                        isSelected
                          ? "bg-amber-400/20 border-amber-300 text-stone-100 shadow-md"
                          : "bg-white/5 hover:bg-white/10 border-white/10 text-stone-200 disabled:opacity-60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-amber-100">{opt.label}</span>
                        {isSelected && <Check className="w-4 h-4 text-amber-300 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-stone-300 leading-relaxed">
                        {opt.explanation}
                      </p>
                      {showMeterPreviews && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-medium">
                          <span className="text-emerald-300">
                            Env {formatSigned(opt.meterDeltas.environment)}
                          </span>
                          <span className="text-sky-300">
                            Health {formatSigned(opt.meterDeltas.publicHealth)}
                          </span>
                          <span className="text-amber-300">
                            Pros {formatSigned(opt.meterDeltas.prosperity)}
                          </span>
                          <span className="text-purple-300">
                            Order {formatSigned(opt.meterDeltas.order)}
                          </span>
                          {projectCost > 0 && (
                            <span className="text-amber-300 font-semibold">· -${projectCost} Outlay</span>
                          )}
                          {opt.secondaryEffects?.constructFacility && opt.secondaryEffects.constructFacility !== "none" && (
                            <span className="text-emerald-300 font-bold bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-400/30">
                              🏗️ Builds {FACILITY_CATALOG[opt.secondaryEffects.constructFacility]?.label ?? opt.secondaryEffects.constructFacility}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-stone-300">
                  Selected: {selectedCount}/3 (Guild, Commons, Directorate)
                </span>
                <div className="flex items-center gap-2">
                  {session.activeAdvisorIndex > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectActiveAdvisor(Math.max(0, session.activeAdvisorIndex - 1))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-[11px] text-stone-200"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                  )}
                  {session.activeAdvisorIndex < 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectActiveAdvisor(Math.min(2, session.activeAdvisorIndex + 1))
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-semibold text-stone-100"
                    >
                      <span>Next Advisor</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Commit Bar */}
            {preview && !isAlreadyResolved && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-amber-200">
                    All 3 Commitments Selected · Est. Treasury Outlay $
                    {preview.estimatedProjectCost.toLocaleString()}
                  </div>
                  <div className="flex flex-wrap gap-2.5 text-[11px] font-semibold">
                    <span className="text-emerald-300">
                      Env {formatSigned(preview.deltas.environment)}
                    </span>
                    <span className="text-sky-300">
                      Health {formatSigned(preview.deltas.publicHealth)}
                    </span>
                    <span className="text-amber-300">
                      Pros {formatSigned(preview.deltas.prosperity)}
                    </span>
                    <span className="text-purple-300">
                      Order {formatSigned(preview.deltas.order)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={resolvingDeliberation}
                  onClick={onCommitSelections}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {resolvingDeliberation ? "Enacting Council..." : "Commit 3 Council Decisions"}
                  </span>
                </button>
              </div>
            )}

            {isAlreadyResolved && (
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/40 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-emerald-200 font-medium">
                  This council session has been resolved and committed to the Chronicle.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onReopenResolution}
                    className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold px-3 py-1.5"
                  >
                    View Resolution Window
                  </button>
                  <button
                    type="button"
                    onClick={onResetSession}
                    className="rounded-lg bg-white/10 hover:bg-white/15 text-stone-100 px-3 py-1.5"
                  >
                    New Session
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
