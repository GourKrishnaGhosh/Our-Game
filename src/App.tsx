import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  createDefaultCouncilBudget,
  requestCouncilDeliberation,
  requestCouncilNarrative,
  requestCouncilResolution,
  requestCouncilTurn,
} from "./ai/dilemmaEngine";
import { ChronicleModal } from "./components/ChronicleModal";
import { CityOverviewModal } from "./components/CityOverviewModal";
import {
  HudNotifications,
  type HudNotificationItem,
} from "./components/HudNotifications";
import { MissionsDrawer } from "./components/MissionsDrawer";
import { ParcelDrawer } from "./components/ParcelDrawer";
import { ResolutionGlassWindow } from "./components/ResolutionGlassWindow";
import { TopHudBar } from "./components/TopHudBar";
import { WorldDirectorModal } from "./components/WorldDirectorModal";
import { deriveCityAlerts } from "./state/cityAlerts";
import {
  advanceDay,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptRepairFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  canAskDilemmaToday,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
  refreshDailyQuota,
} from "./state/cityStore";
import type {
  CouncilActiveSession,
  CouncilAdvisorId,
  CouncilConversationTurn,
  FacilityType,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";
import type { PreviewTierOption } from "./world/PrototypePreviewControl";

const COUNCIL_SESSION_STORAGE_KEY = "the_war_room_council_session_v1";
const DEFAULT_COUNCIL_QUESTION = "How can we improve residents' daily quality of life?";
const ADVISOR_ORDER: readonly CouncilAdvisorId[] = ["guild", "commons", "directorate"];

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

const PREVIEW_TIER_OPTIONS: Array<{ label: string; value: PreviewTierOption }> = [
  { label: "Region", value: "region" },
  { label: "T1", value: 1 },
  { label: "T2", value: 2 },
  { label: "T3", value: 3 },
  { label: "T4", value: 4 },
];

function stopCanvasPropagation(e: React.SyntheticEvent) {
  e.stopPropagation();
}

function createFreshCouncilSession(
  regionId: RegionId,
  question = DEFAULT_COUNCIL_QUESTION
): CouncilActiveSession {
  return {
    sessionId: `csess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    regionId,
    phase: "question",
    question,
    activeAdvisorIndex: 0,
    turns: [],
    budget: createDefaultCouncilBudget(),
    offlineMode: false,
    deliberationPackage: null,
    selections: {},
    resolutionResult: null,
    narrative: null,
    updatedAt: Date.now(),
  };
}

function loadStoredCouncilSession(regionId: RegionId): CouncilActiveSession {
  if (typeof window === "undefined") {
    return createFreshCouncilSession(regionId);
  }
  try {
    const raw = window.localStorage.getItem(COUNCIL_SESSION_STORAGE_KEY);
    if (!raw) return createFreshCouncilSession(regionId);
    const parsed = JSON.parse(raw) as Partial<CouncilActiveSession>;
    if (
      !parsed ||
      typeof parsed.sessionId !== "string" ||
      parsed.regionId !== regionId ||
      !Array.isArray(parsed.turns) ||
      !parsed.budget
    ) {
      return createFreshCouncilSession(regionId);
    }
    return {
      sessionId: parsed.sessionId,
      regionId: parsed.regionId,
      phase:
        parsed.phase === "dialogue" ||
        parsed.phase === "options" ||
        parsed.phase === "resolved"
          ? parsed.phase
          : "question",
      question: typeof parsed.question === "string" ? parsed.question : DEFAULT_COUNCIL_QUESTION,
      activeAdvisorIndex:
        typeof parsed.activeAdvisorIndex === "number"
          ? Math.max(0, Math.min(2, parsed.activeAdvisorIndex))
          : 0,
      turns: parsed.turns,
      budget: {
        targetCalls: parsed.budget.targetCalls ?? 5,
        maxCalls: parsed.budget.maxCalls ?? 10,
        geminiCallsUsed: parsed.budget.geminiCallsUsed ?? 0,
        offlineFallbackCount: parsed.budget.offlineFallbackCount ?? 0,
        budgetExhausted: Boolean(parsed.budget.budgetExhausted),
      },
      offlineMode: Boolean(parsed.offlineMode),
      offlineReason: parsed.offlineReason,
      deliberationPackage: parsed.deliberationPackage ?? null,
      selections: parsed.selections ?? {},
      resolutionResult: parsed.resolutionResult ?? null,
      narrative: parsed.narrative ?? null,
      updatedAt: parsed.updatedAt ?? Date.now(),
    };
  } catch {
    return createFreshCouncilSession(regionId);
  }
}

function persistCouncilSession(session: CouncilActiveSession): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COUNCIL_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore quota errors in private browsing
  }
}

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());
  const [councilSession, setCouncilSession] = useState<CouncilActiveSession>(() =>
    loadStoredCouncilSession(loadRealmSave().activeRegionId)
  );
  const [topicInput, setTopicInput] = useState<string>(() =>
    loadStoredCouncilSession(loadRealmSave().activeRegionId).question || DEFAULT_COUNCIL_QUESTION
  );

  const [loadingTurn, setLoadingTurn] = useState<boolean>(false);
  const [loadingOptions, setLoadingOptions] = useState<boolean>(false);
  const [resolvingDeliberation, setResolvingDeliberation] = useState<boolean>(false);
  const [loadingNarrative, setLoadingNarrative] = useState<boolean>(false);
  const [councilError, setCouncilError] = useState<string | null>(null);
  const [councilRetryAfterSec, setCouncilRetryAfterSec] = useState<number | null>(null);

  // Contextual panels: closed by default so the 3D city is the primary focus.
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number } | null>(null);
  const [missionsOpen, setMissionsOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
  const [resolutionWindowOpen, setResolutionWindowOpen] = useState<boolean>(false);
  const [chronicleOpen, setChronicleOpen] = useState<boolean>(false);

  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none">>("clinic");
  const [previewTier, setPreviewTier] = useState<PreviewTierOption>("region");
  const [notifications, setNotifications] = useState<HudNotificationItem[]>([]);

  const activeRegion = save.regions[save.activeRegionId];
  const activeRegionRef = useRef(activeRegion);
  const previewTierRef = useRef<PreviewTierOption>(previewTier);
  const zoningOverlayRef = useRef<boolean>(zoningOverlay);
  const selectedBlockRef = useRef(selectedBlock);
  const txLockRef = useRef<boolean>(false);

  const pushNotification = useCallback(
    (
      title: string,
      options?: {
        detail?: string;
        deltaText?: string;
        tone?: HudNotificationItem["tone"];
      }
    ) => {
      const item: HudNotificationItem = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        detail: options?.detail,
        deltaText: options?.deltaText,
        tone: options?.tone ?? "neutral",
        createdAt: Date.now(),
      };
      setNotifications((prev) => [...prev.slice(-4), item]);
    },
    []
  );

  useEffect(() => {
    if (notifications.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 5500;
      setNotifications((prev) => prev.filter((item) => item.createdAt > cutoff));
    }, 800);
    return () => window.clearInterval(timer);
  }, [notifications.length]);

  useEffect(() => {
    activeRegionRef.current = activeRegion;
  }, [activeRegion]);

  useEffect(() => {
    previewTierRef.current = previewTier;
  }, [previewTier]);

  useEffect(() => {
    zoningOverlayRef.current = zoningOverlay;
  }, [zoningOverlay]);

  useEffect(() => {
    selectedBlockRef.current = selectedBlock;
  }, [selectedBlock]);

  useEffect(() => {
    persistRealmSave(save);
  }, [save]);

  useEffect(() => {
    persistCouncilSession(councilSession);
  }, [councilSession]);

  const quota = useMemo(() => refreshDailyQuota(save.quota), [save.quota]);
  const canAskToday = canAskDilemmaToday(save);
  const quotaLabel = save.judgeDemoMode
    ? "∞"
    : `${quota.questionsUsed}/${quota.maxQuestionsPerDay}`;

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const ctrl = createCityWorld(host, activeRegionRef.current, {
      onSelectBlock: (row, col) => {
        setSelectedBlock({ row, col });
        const currentReg = activeRegionRef.current;
        const blk =
          currentReg.grid[row * 12 + col] ??
          currentReg.grid.find((b) => b.row === row && b.col === col);
        if (blk) {
          const facLabel =
            blk.facility && blk.facility !== "none"
              ? `${FACILITY_CATALOG[blk.facility].label} L${blk.facilityLevel ?? 1}`
              : blk.unlocked
                ? "Open Parcel"
                : "Locked Outskirts";
          pushNotification(`${QUARTER_LABELS[blk.quarter]} (${row + 1},${col + 1})`, {
            detail: facLabel,
            tone: blk.damaged ? "warning" : "neutral",
          });
        }
      },
    });
    if (selectedBlockRef.current) {
      ctrl.setSelectedBlock(selectedBlockRef.current.row, selectedBlockRef.current.col);
    }
    ctrl.setPreviewTier?.(previewTierRef.current);
    ctrl.setZoningOverlay(zoningOverlayRef.current);
    worldCtrlRef.current = ctrl;

    return () => {
      ctrl.setPreviewTier?.("region");
      ctrl.dispose();
      worldCtrlRef.current = null;
    };
  }, [save.activeRegionId, pushNotification]);

  useEffect(() => {
    worldCtrlRef.current?.updateRegion(activeRegion);
    worldCtrlRef.current?.setPreviewTier?.(previewTier);
  }, [activeRegion, previewTier]);

  useEffect(() => {
    if (selectedBlock) {
      worldCtrlRef.current?.setSelectedBlock(selectedBlock.row, selectedBlock.col);
    }
  }, [selectedBlock]);

  useEffect(() => {
    worldCtrlRef.current?.setZoningOverlay(zoningOverlay);
  }, [zoningOverlay]);

  const inspectedBlock = useMemo(() => {
    if (!selectedBlock) return null;
    return (
      activeRegion.grid.find(
        (b) => b.row === selectedBlock.row && b.col === selectedBlock.col
      ) ?? null
    );
  }, [activeRegion.grid, selectedBlock]);

  const cityAlerts = useMemo(() => deriveCityAlerts(activeRegion, 2), [activeRegion]);

  const activeMissions = useMemo(
    () => activeRegion.missions.filter((m) => m.status === "active"),
    [activeRegion.missions]
  );

  const openContracts = useMemo(
    () => (activeRegion.contracts ?? []).filter((c) => !c.completed),
    [activeRegion.contracts]
  );

  const councilResumeLabel = useMemo(() => {
    if (councilSession.phase === "dialogue") {
      return `Turn ${councilSession.activeAdvisorIndex + 1}/3`;
    }
    if (councilSession.phase === "options") {
      const picked = ADVISOR_ORDER.filter((id) => Boolean(councilSession.selections[id])).length;
      return `Options ${picked}/3`;
    }
    return undefined;
  }, [councilSession.phase, councilSession.activeAdvisorIndex, councilSession.selections]);

  function openOnlyCouncil() {
    setMissionsOpen(false);
    setOverviewOpen(false);
    setChronicleOpen(false);
    setResolutionWindowOpen(false);
    setCouncilOpen(true);
  }

  function handleResetCouncilSession(questionOverride?: string) {
    const nextQ = questionOverride?.trim() || DEFAULT_COUNCIL_QUESTION;
    setTopicInput(nextQ);
    setCouncilError(null);
    setCouncilRetryAfterSec(null);
    setResolutionWindowOpen(false);
    setCouncilSession(createFreshCouncilSession(save.activeRegionId, nextQ));
  }

  async function handleStartDialogue(questionOverride?: string, forceOffline = false) {
    const query = (questionOverride ?? topicInput).trim();
    if (!query || loadingTurn || loadingOptions) return;

    if (questionOverride) setTopicInput(questionOverride);
    setLoadingTurn(true);
    setCouncilError(null);
    setCouncilRetryAfterSec(null);

    const freshSessionId = `csess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const playerQuestionTurn: CouncilConversationTurn = {
      id: `turn_q_${Date.now()}`,
      turnIndex: 0,
      speaker: "player",
      speakerName: save.governor.name || "Governor",
      message: query,
      source: forceOffline ? "offline_fallback" : "gemini",
      createdAt: Date.now(),
    };

    const initialBudget = createDefaultCouncilBudget();
    setCouncilSession({
      sessionId: freshSessionId,
      regionId: save.activeRegionId,
      phase: "dialogue",
      question: query,
      activeAdvisorIndex: 0,
      turns: [playerQuestionTurn],
      budget: initialBudget,
      offlineMode: forceOffline,
      offlineReason: forceOffline
        ? "Offline Council Mode selected — using adaptive local advisor engine."
        : undefined,
      deliberationPackage: null,
      selections: {},
      resolutionResult: null,
      narrative: null,
      updatedAt: Date.now(),
    });
    openOnlyCouncil();

    try {
      const turnRes = await requestCouncilTurn({
        sessionId: freshSessionId,
        question: query,
        advisorId: "guild",
        turns: [playerQuestionTurn],
        region: activeRegion,
        coreMeters: activeRegion.coreMeters,
        budget: initialBudget,
        forceOffline,
      });

      if (!turnRes.ok) {
        setCouncilError(turnRes.error ?? "Unable to reach council session.");
        setCouncilRetryAfterSec(turnRes.retryAfterSec ?? null);
        return;
      }

      const advisorTurn: CouncilConversationTurn = {
        id: `turn_guild_${Date.now()}`,
        turnIndex: 1,
        speaker: "guild",
        speakerName: turnRes.advisorName,
        message: turnRes.statement,
        followUpQuestion: turnRes.followUpQuestion,
        suggestedReplies: turnRes.suggestedReplies,
        source: turnRes.source,
        createdAt: Date.now(),
      };

      setCouncilSession((prev) => ({
        ...prev,
        sessionId: turnRes.sessionId,
        turns: [playerQuestionTurn, advisorTurn],
        budget: turnRes.budget,
        offlineMode: prev.offlineMode || turnRes.offlineMode,
        offlineReason: turnRes.offlineReason ?? prev.offlineReason,
        updatedAt: Date.now(),
      }));

      if (turnRes.offlineMode) {
        pushNotification("Offline Council Mode active", {
          detail: "Using adaptive local dialogue with full progress preservation.",
          tone: "warning",
        });
      }
    } finally {
      setLoadingTurn(false);
    }
  }

  async function handleRequestFinalOptions(
    forceOfflineOverride?: boolean,
    turnsOverride?: CouncilConversationTurn[]
  ) {
    if (loadingOptions || loadingTurn) return;
    setLoadingOptions(true);
    setCouncilError(null);
    setCouncilRetryAfterSec(null);

    const activeTurns = turnsOverride ?? councilSession.turns;
    const useOffline = Boolean(forceOfflineOverride ?? councilSession.offlineMode);

    try {
      const result = await requestCouncilDeliberation({
        question: councilSession.question,
        region: activeRegion,
        coreMeters: activeRegion.coreMeters,
        sessionId: councilSession.sessionId,
        turns: activeTurns,
        budget: councilSession.budget,
        forceOffline: useOffline,
      });

      if (!result.ok || !result.pkg) {
        setCouncilError(result.error ?? "Unable to draft final council options.");
        setCouncilRetryAfterSec(result.retryAfterSec ?? null);
        return;
      }

      const pkg = result.pkg;
      setCouncilSession((prev) => ({
        ...prev,
        sessionId: result.sessionId ?? prev.sessionId,
        phase: "options",
        activeAdvisorIndex: 0,
        deliberationPackage: pkg,
        budget: result.budget ?? prev.budget,
        offlineMode: prev.offlineMode || pkg.offlineMode,
        offlineReason: pkg.offlineReason ?? prev.offlineReason,
        updatedAt: Date.now(),
      }));

      pushNotification("12 Council options drafted", {
        detail: "Select 1 policy from each advisor (Guild, Commons, Directorate).",
        tone: pkg.offlineMode ? "warning" : "neutral",
      });
    } finally {
      setLoadingOptions(false);
    }
  }

  async function handleReplyAndAdvance(
    replyText: string,
    mode: "advance" | "follow_up",
    forceOfflineOverride?: boolean
  ) {
    if (loadingTurn || loadingOptions) return;

    const cleanReply = replyText.trim();
    const updatedTurns = [...councilSession.turns];
    if (cleanReply.length > 0) {
      updatedTurns.push({
        id: `turn_p_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        turnIndex: updatedTurns.length,
        speaker: "player",
        speakerName: save.governor.name || "Governor",
        message: cleanReply,
        selectedReplyLabel: cleanReply,
        source: councilSession.offlineMode ? "offline_fallback" : "gemini",
        createdAt: Date.now(),
      });
      setCouncilSession((prev) => ({
        ...prev,
        turns: updatedTurns,
        updatedAt: Date.now(),
      }));
    }

    const useOffline = Boolean(forceOfflineOverride ?? councilSession.offlineMode);

    // If Directorate just received the player's reply in "advance" mode, synthesize the 12 options next.
    if (mode === "advance" && councilSession.activeAdvisorIndex >= 2) {
      const directorateAlreadySpoke = updatedTurns.some((t) => t.speaker === "directorate");
      if (directorateAlreadySpoke) {
        await handleRequestFinalOptions(useOffline, updatedTurns);
        return;
      }
    }

    const currentAdvisorAlreadySpoke = updatedTurns.some(
      (t) => t.speaker === ADVISOR_ORDER[councilSession.activeAdvisorIndex]
    );
    const nextAdvisorIdx =
      mode === "follow_up" || !currentAdvisorAlreadySpoke
        ? councilSession.activeAdvisorIndex
        : Math.min(2, councilSession.activeAdvisorIndex + 1);
    const targetAdvisorId = ADVISOR_ORDER[nextAdvisorIdx] ?? "guild";

    setLoadingTurn(true);
    setCouncilError(null);
    setCouncilRetryAfterSec(null);

    try {
      const turnRes = await requestCouncilTurn({
        sessionId: councilSession.sessionId,
        question: councilSession.question,
        advisorId: targetAdvisorId,
        turns: updatedTurns,
        playerResponse: cleanReply || undefined,
        region: activeRegion,
        coreMeters: activeRegion.coreMeters,
        budget: councilSession.budget,
        forceOffline: useOffline,
      });

      if (!turnRes.ok) {
        setCouncilError(turnRes.error ?? "Council turn paused.");
        setCouncilRetryAfterSec(turnRes.retryAfterSec ?? null);
        return;
      }

      const advisorTurn: CouncilConversationTurn = {
        id: `turn_${targetAdvisorId}_${Date.now()}`,
        turnIndex: updatedTurns.length,
        speaker: targetAdvisorId,
        speakerName: turnRes.advisorName,
        message: turnRes.statement,
        followUpQuestion: turnRes.followUpQuestion,
        suggestedReplies: turnRes.suggestedReplies,
        source: turnRes.source,
        createdAt: Date.now(),
      };

      setCouncilSession((prev) => ({
        ...prev,
        sessionId: turnRes.sessionId,
        activeAdvisorIndex: nextAdvisorIdx,
        turns: [...updatedTurns, advisorTurn],
        budget: turnRes.budget,
        offlineMode: prev.offlineMode || turnRes.offlineMode,
        offlineReason: turnRes.offlineReason ?? prev.offlineReason,
        updatedAt: Date.now(),
      }));
    } finally {
      setLoadingTurn(false);
    }
  }

  async function handleContinueOffline() {
    setCouncilError(null);
    setCouncilRetryAfterSec(null);
    setCouncilSession((prev) => ({
      ...prev,
      offlineMode: true,
      offlineReason:
        prev.offlineReason ??
        "Switched to Offline Council Mode mid-session — all prior turns preserved.",
      updatedAt: Date.now(),
    }));

    if (councilSession.phase === "dialogue") {
      const activeId = ADVISOR_ORDER[councilSession.activeAdvisorIndex] ?? "guild";
      const hasSpoken = councilSession.turns.some((t) => t.speaker === activeId);
      if (!hasSpoken) {
        await handleReplyAndAdvance("", "advance", true);
      } else if (councilSession.activeAdvisorIndex >= 2) {
        await handleRequestFinalOptions(true);
      }
    } else if (councilSession.phase === "question") {
      await handleStartDialogue(undefined, true);
    }
  }

  function handleSelectOption(advisorId: CouncilAdvisorId, optionId: string) {
    if (councilSession.phase === "resolved" || resolvingDeliberation) return;
    setCouncilSession((prev) => ({
      ...prev,
      selections: {
        ...prev.selections,
        [advisorId]: optionId,
      },
      updatedAt: Date.now(),
    }));
  }

  async function handleCommitSelections() {
    const pkg = councilSession.deliberationPackage;
    if (!pkg || resolvingDeliberation || councilSession.phase === "resolved") return;

    const guild = councilSession.selections.guild;
    const commons = councilSession.selections.commons;
    const directorate = councilSession.selections.directorate;
    if (!guild || !commons || !directorate) return;

    const selections: Record<CouncilAdvisorId, string> = { guild, commons, directorate };

    setResolvingDeliberation(true);
    setCouncilError(null);
    try {
      // 1. Authoritative deterministic commit (0 LLM calls)
      const apiRes = await requestCouncilResolution({
        save,
        pkg,
        selections,
        sessionId: councilSession.sessionId,
      });
      if (!apiRes.ok || !apiRes.resolution?.ok) {
        setCouncilError(
          apiRes.error ?? apiRes.resolution?.error ?? "Unable to resolve council selections."
        );
        return;
      }

      const committedResolution = apiRes.resolution;
      setSave(committedResolution.save);

      setCouncilSession((prev) => ({
        ...prev,
        phase: "resolved",
        resolutionResult: committedResolution,
        updatedAt: Date.now(),
      }));
      setCouncilOpen(false);
      setResolutionWindowOpen(true);

      // Push tycoon notifications strictly from actual committed changes
      const earned = committedResolution.reward?.finalReward ?? 0;
      const collapsed = committedResolution.disasters?.compoundCollapseTriggered;
      const synergy = committedResolution.synergy?.eligible;
      pushNotification(
        collapsed ? "Compound Collapse!" : synergy ? "Thriving Synergy!" : "Council Enacted",
        {
          detail: collapsed
            ? "Repair damaged parcels and lift Core Meters above 25."
            : "Committed to Chronicle.",
          deltaText: `+$${earned} Stipend`,
          tone: collapsed ? "negative" : "positive",
        }
      );

      for (const chg of committedResolution.appliedChanges ?? []) {
        if (chg.kind === "facility_built" || chg.kind === "deferred") {
          pushNotification(chg.label, {
            detail: chg.detail,
            deltaText: chg.deltaText,
            tone: chg.tone,
          });
        }
      }

      // 2. Post-commit explanation/narrative ONLY (never re-runs simulation)
      setLoadingNarrative(true);
      try {
        const selectedLabels: Record<CouncilAdvisorId, string> = {
          guild:
            committedResolution.chronicleRecord?.selectedOptionLabels.guild ??
            pkg.advisors[0].options.find((o) => o.id === guild)?.label ??
            guild,
          commons:
            committedResolution.chronicleRecord?.selectedOptionLabels.commons ??
            pkg.advisors[1].options.find((o) => o.id === commons)?.label ??
            commons,
          directorate:
            committedResolution.chronicleRecord?.selectedOptionLabels.directorate ??
            pkg.advisors[2].options.find((o) => o.id === directorate)?.label ??
            directorate,
        };

        const narrRes = await requestCouncilNarrative({
          deliberationId: pkg.deliberationId,
          sessionId: councilSession.sessionId,
          question: pkg.question,
          turns: councilSession.turns,
          selectedOptions: selectedLabels,
          appliedChanges: committedResolution.appliedChanges ?? [],
          resolution: committedResolution,
          regionName: committedResolution.save.regions[committedResolution.save.activeRegionId].name,
          budget: councilSession.budget,
          forceOffline: councilSession.offlineMode || pkg.offlineMode,
        });

        setCouncilSession((prev) => ({
          ...prev,
          narrative: narrRes.narrative ?? prev.narrative,
          budget: narrRes.budget ?? prev.budget,
          updatedAt: Date.now(),
        }));
      } finally {
        setLoadingNarrative(false);
      }
    } finally {
      setResolvingDeliberation(false);
    }
  }

  function handleAdvanceDay() {
    const nextDay = activeRegion.dayCount + 1;
    setSave((prev) => advanceDay(prev));
    pushNotification(`Day ${nextDay}`, {
      detail: `${activeRegion.name} daily upkeep & revenue settled.`,
      tone: "neutral",
    });
  }

  function runAtomicTransaction(
    fn: (latestSave: LivingRealmSave) => { save: LivingRealmSave; ok: boolean; reason: string }
  ) {
    if (txLockRef.current) return;
    txLockRef.current = true;
    try {
      let outcomeReason = "";
      let outcomeOk = false;
      setSave((prev) => {
        const res = fn(prev);
        outcomeReason = res.reason;
        outcomeOk = res.ok;
        return res.ok ? res.save : prev;
      });
      queueMicrotask(() => {
        if (outcomeReason) {
          pushNotification(outcomeOk ? "City Action Applied" : "Action Blocked", {
            detail: outcomeReason,
            tone: outcomeOk ? "positive" : "warning",
          });
        }
        txLockRef.current = false;
      });
    } catch {
      txLockRef.current = false;
    }
  }

  function handleBuildFacility(facility: Exclude<FacilityType, "none">) {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) =>
      attemptConstructFacility(prev, targetRow, targetCol, facility)
    );
  }

  function handleUpgradeFacility() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) => attemptUpgradeFacility(prev, targetRow, targetCol));
  }

  function handleDemolishParcel() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) => attemptDemolishFacility(prev, targetRow, targetCol));
  }

  function handleRepairParcel() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) => attemptRepairFacility(prev, targetRow, targetCol));
  }

  function handlePurchaseUpgrade(category: UpgradeCategory) {
    runAtomicTransaction((prev) => attemptUpgradeDistrict(prev, category));
  }

  function handleCompleteContract(contractId: string) {
    runAtomicTransaction((prev) => attemptCompleteContract(prev, contractId));
  }

  function handleFocusParcel(row: number, col: number) {
    setSelectedBlock({ row, col });
    worldCtrlRef.current?.focusBlock(row, col);
  }

  function handleSelectVacantPlot(preferredFacility?: Exclude<FacilityType, "none">) {
    if (preferredFacility) {
      setSelectedBlueprint(preferredFacility);
    }
    const vacant = activeRegion.grid.find(
      (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
    );
    if (vacant) {
      setSelectedBlock({ row: vacant.row, col: vacant.col });
      worldCtrlRef.current?.focusBlock(vacant.row, vacant.col);
      pushNotification(`Open Parcel (${vacant.row + 1},${vacant.col + 1})`, {
        detail: QUARTER_LABELS[vacant.quarter],
        tone: "neutral",
      });
    } else {
      pushNotification("No Open Parcels", {
        detail: "Expand city tier or clear an existing parcel.",
        tone: "warning",
      });
    }
  }

  function handleSwitchRegion(regionId: RegionId) {
    const target = save.regions[regionId];
    if (!target || (!target.unlocked && !save.judgeDemoMode)) return;
    setSelectedBlock(null);
    setOverviewOpen(false);
    setResolutionWindowOpen(false);
    setSave((prev) => ({ ...prev, activeRegionId: regionId }));
    const switchQuestion = `What is the priority in ${target.name} today?`;
    setTopicInput(switchQuestion);
    setCouncilSession(createFreshCouncilSession(regionId, switchQuestion));
    pushNotification(`Switched to ${target.name}`, {
      detail: `Day ${target.dayCount} · Tier ${target.tier}`,
      tone: "neutral",
    });
  }

  function handleExportSave() {
    const json = exportRealmSaveJson(save);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `living-realm-${save.activeRegionId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const imported = importRealmSaveJson(text);
      if (imported) {
        const nextReg = imported.regions[imported.activeRegionId];
        setSave(imported);
        setSelectedBlock(null);
        setOverviewOpen(false);
        setResolutionWindowOpen(false);
        setCouncilSession(createFreshCouncilSession(imported.activeRegionId, topicInput));
        pushNotification(`Loaded ${nextReg.name}`, {
          detail: `Day ${nextReg.dayCount}`,
          tone: "positive",
        });
      } else {
        pushNotification("Import Failed", {
          detail: "Selected file is not a valid War Room save.",
          tone: "negative",
        });
      }
    };
    reader.onerror = () => {
      pushNotification("Read Error", {
        detail: "Unable to read selected save file.",
        tone: "negative",
      });
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleResetRealm() {
    const fresh = createDefaultRealmSave(save.governor);
    setSave(fresh);
    setSelectedBlock(null);
    setOverviewOpen(false);
    setResolutionWindowOpen(false);
    setCouncilSession(createFreshCouncilSession(fresh.activeRegionId, DEFAULT_COUNCIL_QUESTION));
    setTopicInput(DEFAULT_COUNCIL_QUESTION);
    pushNotification("Realm Reset", {
      detail: "Sunlit Valley initialized on Day 1.",
      tone: "neutral",
    });
  }

  const resolvedSelectedLabels = useMemo<Record<CouncilAdvisorId, string>>(() => {
    const crLabels = councilSession.resolutionResult?.chronicleRecord?.selectedOptionLabels;
    if (crLabels) return crLabels;
    const pkg = councilSession.deliberationPackage;
    return {
      guild:
        pkg?.advisors[0].options.find((o) => o.id === councilSession.selections.guild)?.label ??
        councilSession.selections.guild ??
        "Guild Selection",
      commons:
        pkg?.advisors[1].options.find((o) => o.id === councilSession.selections.commons)?.label ??
        councilSession.selections.commons ??
        "Commons Selection",
      directorate:
        pkg?.advisors[2].options.find((o) => o.id === councilSession.selections.directorate)
          ?.label ??
        councilSession.selections.directorate ??
        "Directorate Selection",
    };
  }, [
    councilSession.resolutionResult,
    councilSession.deliberationPackage,
    councilSession.selections,
  ]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-stone-100 select-none">
      {/* Full-Bleed 3D City Viewport */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {/* Pointer-Isolated Minimal HUD Layer */}
      <div className="pointer-events-none absolute inset-0 z-20">
        <TopHudBar
          region={activeRegion}
          playerWalletBalance={save.playerWallet.balance}
          alerts={cityAlerts}
          quotaLabel={quotaLabel}
          activeMissionCount={activeMissions.length}
          zoningOverlay={zoningOverlay}
          missionsOpen={missionsOpen}
          overviewOpen={overviewOpen}
          councilOpen={councilOpen}
          councilResumeLabel={councilResumeLabel}
          onToggleZoning={() => setZoningOverlay((v) => !v)}
          onOpenDirector={() => {
            setMissionsOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setCouncilOpen((o) => !o);
          }}
          onToggleMissions={() => {
            setCouncilOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setMissionsOpen((o) => !o);
          }}
          onToggleOverview={() => {
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setOverviewOpen((o) => !o);
          }}
          onOpenChronicle={() => {
            setMissionsOpen(false);
            setOverviewOpen(false);
            setCouncilOpen(false);
            setResolutionWindowOpen(false);
            setChronicleOpen((o) => !o);
          }}
          onAdvanceDay={handleAdvanceDay}
          onOpenAlertOverview={() => {
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setOverviewOpen(true);
          }}
          stopCanvasPropagation={stopCanvasPropagation}
        />

        {/* Contextual Parcel Drawer (appears only when player selects a parcel) */}
        {inspectedBlock ? (
          <ParcelDrawer
            region={activeRegion}
            block={inspectedBlock}
            selectedBlueprint={selectedBlueprint}
            openContracts={openContracts}
            onSelectBlueprint={setSelectedBlueprint}
            onBuild={handleBuildFacility}
            onUpgrade={handleUpgradeFacility}
            onRepair={handleRepairParcel}
            onDemolish={handleDemolishParcel}
            onCompleteContract={handleCompleteContract}
            onFocusParcel={handleFocusParcel}
            onClose={() => setSelectedBlock(null)}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        ) : (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-3 rounded-xl bg-slate-950/76 backdrop-blur-xl border border-white/15 px-3.5 py-2 text-xs text-stone-300 shadow-lg"
          >
            <span>Click any parcel to inspect or build</span>
            <button
              type="button"
              onClick={() => handleSelectVacantPlot()}
              className="text-sky-300 hover:text-sky-200 font-medium whitespace-nowrap"
            >
              Find Open Plot
            </button>
          </div>
        )}

        {/* Restructured Tycoon Notifications */}
        <HudNotifications
          items={notifications}
          onDismiss={(id) =>
            setNotifications((prev) => prev.filter((item) => item.id !== id))
          }
          stopCanvasPropagation={stopCanvasPropagation}
        />

        {/* Camera Zoom Controls */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-2"
        >
          <div className="flex items-center rounded-xl bg-slate-950/76 backdrop-blur-xl border border-white/15 p-1 shadow-lg">
            <button
              type="button"
              onClick={() => worldCtrlRef.current?.adjustZoom(-16)}
              className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => worldCtrlRef.current?.adjustZoom(16)}
              className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-white/10 transition"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Dev-Only Spatial Tier Preview */}
        {import.meta.env.DEV && (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 hidden xl:flex items-center gap-1 rounded-xl bg-slate-950/76 backdrop-blur-xl border border-white/15 px-2 py-1 text-[11px] text-stone-300 shadow-lg"
          >
            <span className="text-amber-300 px-1">Proto</span>
            {PREVIEW_TIER_OPTIONS.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => setPreviewTier(opt.value)}
                className={`px-2 py-0.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  previewTier === opt.value
                    ? "bg-emerald-600 text-white font-semibold"
                    : "hover:bg-white/10 text-stone-300"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {/* Closed-by-Default Missions Drawer */}
        {missionsOpen && (
          <MissionsDrawer
            region={activeRegion}
            openContracts={openContracts}
            canAskToday={canAskToday}
            loadingDilemma={loadingTurn || loadingOptions}
            onFocusVacantPlot={handleSelectVacantPlot}
            onFocusParcel={handleFocusParcel}
            onCompleteContract={handleCompleteContract}
            onOpenDirector={(followUpTopic) => {
              setMissionsOpen(false);
              if (followUpTopic) {
                void handleStartDialogue(followUpTopic);
              } else {
                openOnlyCouncil();
              }
            }}
            onClose={() => setMissionsOpen(false)}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        )}
      </div>

      {/* Separate City Overview Modal */}
      {overviewOpen && (
        <CityOverviewModal
          save={save}
          region={activeRegion}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onSwitchRegion={handleSwitchRegion}
          onToggleUnlimited={() =>
            setSave((prev) => ({ ...prev, judgeDemoMode: !prev.judgeDemoMode }))
          }
          onExportSave={handleExportSave}
          onImportFile={handleImportFile}
          onResetRealm={handleResetRealm}
          onClose={() => setOverviewOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* NPC-Style Floating Glass Council Dialogue & 12-Option Selector */}
      {councilOpen && (
        <WorldDirectorModal
          region={activeRegion}
          session={councilSession}
          topicInput={topicInput}
          loadingTurn={loadingTurn}
          loadingOptions={loadingOptions}
          resolvingDeliberation={resolvingDeliberation}
          errorMessage={councilError}
          retryAfterSec={councilRetryAfterSec}
          onChangeTopic={setTopicInput}
          onStartDialogue={(qp, forceOff) => void handleStartDialogue(qp, forceOff)}
          onReplyAndAdvance={(reply, mode) => void handleReplyAndAdvance(reply, mode)}
          onRequestFinalOptions={(forceOff) => void handleRequestFinalOptions(forceOff)}
          onSelectActiveAdvisor={(idx) =>
            setCouncilSession((prev) => ({
              ...prev,
              activeAdvisorIndex: Math.max(0, Math.min(2, idx)),
              updatedAt: Date.now(),
            }))
          }
          onSelectOption={handleSelectOption}
          onCommitSelections={() => void handleCommitSelections()}
          onContinueOffline={() => void handleContinueOffline()}
          onResetSession={() => handleResetCouncilSession()}
          onReopenResolution={() => {
            setCouncilOpen(false);
            setResolutionWindowOpen(true);
          }}
          onClose={() => setCouncilOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* Dedicated Floating Glass Resolution Window */}
      {resolutionWindowOpen && councilSession.resolutionResult?.ok && (
        <ResolutionGlassWindow
          question={councilSession.question}
          regionName={activeRegion.name}
          dayCount={activeRegion.dayCount}
          selectedOptions={resolvedSelectedLabels}
          resolution={councilSession.resolutionResult}
          narrative={councilSession.narrative}
          loadingNarrative={loadingNarrative}
          budget={councilSession.budget}
          onFocusParcel={handleFocusParcel}
          onStartNewSession={() => {
            handleResetCouncilSession();
            setCouncilOpen(true);
          }}
          onClose={() => setResolutionWindowOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* Chronicle Modal */}
      {chronicleOpen && (
        <ChronicleModal
          region={activeRegion}
          onClose={() => setChronicleOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}
    </div>
  );
}

export default App;
