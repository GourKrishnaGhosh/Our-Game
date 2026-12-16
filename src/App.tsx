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
import { DevelopmentPanel } from "./components/DevelopmentPanel";
import {
  HudNotifications,
  type HudNotificationItem,
} from "./components/HudNotifications";
import { JudgeMenuModal } from "./components/JudgeMenuModal";
import { MissionsDrawer } from "./components/MissionsDrawer";
import { ParcelDrawer } from "./components/ParcelDrawer";
import { ResolutionGlassWindow } from "./components/ResolutionGlassWindow";
import { CommunityRequestsPanel } from "./components/CommunityRequestsPanel";
import { TopHudBar } from "./components/TopHudBar";
import { WorldDirectorModal } from "./components/WorldDirectorModal";
import { soundEngine } from "./audio/soundEngine";
import { deriveCityAlerts } from "./state/cityAlerts";
import {
  advanceDay,
  attemptAddVehicles,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptHireWorkers,
  attemptRepairFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  buildJudgePresetSave,
  buildPowerCrisisDemoSave,
  canAskDilemmaToday,
  computeCityEconomySummary,
  computeServicesFromGrid,
  createDefaultRealmSave,
  exportRealmSaveJson,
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
  JudgeShowcaseTierId,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";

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
  const [judgeMenuOpen, setJudgeMenuOpen] = useState<boolean>(false);
  const [onboardingBannerDismissed, setOnboardingBannerDismissed] = useState<boolean>(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Non-destructive Judge Showcase state (isolated in memory; never overwrites localStorage save)
  const [judgePreviewTier, setJudgePreviewTier] = useState<JudgeShowcaseTierId | null>(null);
  const [judgePreviewSave, setJudgePreviewSave] = useState<LivingRealmSave | null>(null);

  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none">>("clinic");
  const [notifications, setNotifications] = useState<HudNotificationItem[]>([]);

  const displaySave = judgePreviewSave ?? save;
  const activeRegion = displaySave.regions[displaySave.activeRegionId];
  const activeRegionRef = useRef(activeRegion);
  const zoningOverlayRef = useRef<boolean>(zoningOverlay);
  const selectedBlockRef = useRef(selectedBlock);
  const txLockRef = useRef<boolean>(false);

  const applySaveMutation = useCallback(
    (updater: (prev: LivingRealmSave) => LivingRealmSave) => {
      if (judgePreviewTier !== null) {
        setJudgePreviewSave((prev) => (prev ? updater(prev) : prev));
      } else {
        setSave(updater);
      }
    },
    [judgePreviewTier]
  );

  const pushNotification = useCallback(
    (
      title: string,
      options?: {
        detail?: string;
        deltaText?: string;
        tone?: HudNotificationItem["tone"];
      }
    ) => {
      const nextDetail = options?.detail;
      const nextDelta = options?.deltaText;
      const item: HudNotificationItem = {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        detail: nextDetail,
        deltaText: nextDelta,
        tone: options?.tone ?? "neutral",
        createdAt: Date.now(),
      };
      setNotifications((prev) => {
        const filtered = prev.filter(
          (existing) =>
            !(
              existing.title === title &&
              existing.detail === nextDetail &&
              existing.deltaText === nextDelta
            )
        );
        return [...filtered.slice(-2), item];
      });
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
    zoningOverlayRef.current = zoningOverlay;
  }, [zoningOverlay]);

  useEffect(() => {
    selectedBlockRef.current = selectedBlock;
  }, [selectedBlock]);

  useEffect(() => {
    // Only persist the player's real save — never persist Judge Showcase preview states
    persistRealmSave(save);
  }, [save]);

  useEffect(() => {
    persistCouncilSession(councilSession);
  }, [councilSession]);

  const quota = useMemo(() => refreshDailyQuota(displaySave.quota), [displaySave.quota]);
  const canAskToday = canAskDilemmaToday(displaySave);
  const quotaLabel = displaySave.judgeDemoMode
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
      },
    });
    if (selectedBlockRef.current) {
      ctrl.setSelectedBlock(selectedBlockRef.current.row, selectedBlockRef.current.col);
    }
    ctrl.setZoningOverlay(zoningOverlayRef.current);
    worldCtrlRef.current = ctrl;

    return () => {
      ctrl.dispose();
      worldCtrlRef.current = null;
    };
  }, [displaySave.activeRegionId]);

  useEffect(() => {
    worldCtrlRef.current?.updateRegion(activeRegion);
  }, [activeRegion]);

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
    setJudgeMenuOpen(false);
    setCouncilOpen(true);
  }

  function handleResetCouncilSession(questionOverride?: string) {
    const nextQ = questionOverride?.trim() || DEFAULT_COUNCIL_QUESTION;
    setTopicInput(nextQ);
    setCouncilError(null);
    setCouncilRetryAfterSec(null);
    setResolutionWindowOpen(false);
    setCouncilSession(createFreshCouncilSession(displaySave.activeRegionId, nextQ));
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
      speakerName: displaySave.governor.name || "Governor",
      message: query,
      source: forceOffline ? "offline_fallback" : "gemini",
      createdAt: Date.now(),
    };

    const initialBudget = createDefaultCouncilBudget();
    setCouncilSession({
      sessionId: freshSessionId,
      regionId: displaySave.activeRegionId,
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
        speakerName: displaySave.governor.name || "Governor",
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
        save: displaySave,
        pkg,
        selections,
        sessionId: councilSession.sessionId,
      });
      if (!apiRes.ok || !apiRes.resolution?.ok) {
        soundEngine.playAlert();
        setCouncilError(
          apiRes.error ?? apiRes.resolution?.error ?? "Unable to resolve council selections."
        );
        return;
      }

      const committedResolution = apiRes.resolution;
      applySaveMutation(() => committedResolution.save);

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
      if (collapsed) {
        soundEngine.playAlert();
      } else {
        soundEngine.playCouncilCommit();
      }
      pushNotification(
        collapsed ? "Compound Collapse!" : synergy ? "Thriving Synergy!" : "Council Enacted",
        {
          detail: collapsed
            ? "Repair damaged parcels and lift Core Meters above 25."
            : "Committed to Chronicle.",
          deltaText: `+$${earned} Bonus`,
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

  function handleCommunityReward(requestId: string, amount: number) {
    const ledgerKey = `newleaf_claimed_community_rewards_${activeRegion.id}`;
    try {
      const previous = JSON.parse(window.localStorage.getItem(ledgerKey) ?? "[]") as string[];
      if (previous.includes(requestId)) return;
      window.localStorage.setItem(ledgerKey, JSON.stringify([...previous, requestId]));
    } catch {
      // The panel also tracks claimed requests; keep the reward flow available if storage is blocked.
    }

    applySaveMutation((prev) => {
      const regionId = prev.activeRegionId;
      const region = prev.regions[regionId];
      return {
        ...prev,
        regions: {
          ...prev.regions,
          [regionId]: {
            ...region,
            metrics: {
              ...region.metrics,
              cash: region.metrics.cash + amount,
            },
          },
        },
      };
    });
    soundEngine.playCoin();
    pushNotification("Community goal complete!", {
      detail: `Your town earned ${amount.toLocaleString()}.`,
      deltaText: `+${amount.toLocaleString()}`,
      tone: "positive",
    });
  }

  function handleAdvanceDay() {
    const nextDay = activeRegion.dayCount + 1;
    const summary = computeCityEconomySummary(activeRegion);
    applySaveMutation((prev) => advanceDay(prev));
    soundEngine.playDayAdvance();
    pushNotification(`Day ${nextDay}`, {
      detail: `${activeRegion.name} daily revenue $${summary.dailyRevenue} vs upkeep $${summary.dailyUpkeep}.`,
      deltaText:
        summary.netDailyIncome >= 0
          ? `+$${summary.netDailyIncome}`
          : `-$${Math.abs(summary.netDailyIncome)}`,
      tone: summary.netDailyIncome >= 0 ? "positive" : "warning",
    });
  }

  function runAtomicTransaction(
    fn: (latestSave: LivingRealmSave) => { save: LivingRealmSave; ok: boolean; reason: string },
    onSuccessSound?: () => void
  ) {
    if (txLockRef.current) return;
    txLockRef.current = true;
    try {
      let outcomeReason = "";
      let outcomeOk = false;
      applySaveMutation((prev) => {
        const res = fn(prev);
        outcomeReason = res.reason;
        outcomeOk = res.ok;
        return res.ok ? res.save : prev;
      });
      queueMicrotask(() => {
        if (outcomeOk) {
          onSuccessSound?.();
        } else if (outcomeReason) {
          soundEngine.playAlert();
        }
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
    runAtomicTransaction(
      (prev) => attemptConstructFacility(prev, targetRow, targetCol, facility),
      () => soundEngine.playBuild()
    );
  }

  function handleUpgradeFacility() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptUpgradeFacility(prev, targetRow, targetCol),
      () => soundEngine.playUpgrade()
    );
  }

  function handleDemolishParcel() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptDemolishFacility(prev, targetRow, targetCol),
      () => soundEngine.playClick()
    );
  }

  function handleRepairParcel() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptRepairFacility(prev, targetRow, targetCol),
      () => soundEngine.playCoin()
    );
  }

  function handlePurchaseUpgrade(category: UpgradeCategory) {
    runAtomicTransaction(
      (prev) => attemptUpgradeDistrict(prev, category),
      () => soundEngine.playUpgrade()
    );
  }

  function handleHireWorkers() {
    runAtomicTransaction(
      (prev) => attemptHireWorkers(prev),
      () => soundEngine.playHire()
    );
  }

  function handleAddVehicles() {
    runAtomicTransaction(
      (prev) => attemptAddVehicles(prev),
      () => soundEngine.playVehicle()
    );
  }

  function handleCompleteContract(contractId: string) {
    runAtomicTransaction(
      (prev) => attemptCompleteContract(prev, contractId),
      () => soundEngine.playCoin()
    );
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

  function handleSelectJudgeTier(tier: JudgeShowcaseTierId) {
    const preset = buildJudgePresetSave(tier);
    setSelectedBlock(null);
    setOverviewOpen(false);
    setMissionsOpen(false);
    setChronicleOpen(false);
    setResolutionWindowOpen(false);
    setCouncilOpen(false);
    setJudgePreviewTier(tier);
    setJudgePreviewSave(preset);
    soundEngine.playUpgrade();
    pushNotification(`Showcase Tier ${tier} Loaded`, {
      detail: "Non-destructive preview active. Your saved town is untouched.",
      tone: "positive",
    });
  }

  function handleSelectJudgeCrisisDemo() {
    const crisisSave = buildPowerCrisisDemoSave();
    setSelectedBlock({ row: 4, col: 5 });
    setOverviewOpen(false);
    setMissionsOpen(false);
    setChronicleOpen(false);
    setResolutionWindowOpen(false);
    setCouncilOpen(false);
    setJudgeMenuOpen(false);
    setJudgePreviewTier(null);
    setJudgePreviewSave(crisisSave);
    worldCtrlRef.current?.focusBlock(4, 5);
    soundEngine.playAlert();
    pushNotification("Power Brownout Crisis Active", {
      detail: "Workshop at (5, 6) is throttled to 72% output due to a 6-unit grid power deficit. Click 'Open Community Requests' to resolve.",
      tone: "warning",
    });
  }

  function handleTriageParcel(row: number, col: number) {
    const block = activeRegion.grid.find((b) => b.row === row && b.col === col);
    if (!block) return;
    const services =
      activeRegion.services ??
      computeServicesFromGrid(
        activeRegion.grid,
        activeRegion.population.total,
        activeRegion.upgrades.infrastructure
      );
    const powerSurplus = services.powerSupply - services.powerDemand;
    const waterSurplus = services.waterSupply - services.waterDemand;

    let triageQuestion = "How can we improve residents' daily quality of life?";
    if (powerSurplus < 0) {
      triageQuestion = `How should we resolve our urgent electric power deficit (${Math.abs(powerSurplus)} P) and restore full workshop output?`;
    } else if (waterSurplus < 0) {
      triageQuestion = `What immediate infrastructure projects will resolve the town's water shortage (${Math.abs(waterSurplus)} W)?`;
    } else if (block.damaged) {
      triageQuestion = `How should we fund emergency repairs and structural rehabilitation for the damaged facility at (${row + 1}, ${col + 1})?`;
    } else if (activeRegion.workforce && activeRegion.workforce.workerEfficiency < 90) {
      triageQuestion = `How can we rapidly upskill workers and expand school capacity for advanced buildings?`;
    }

    soundEngine.playClick();
    worldCtrlRef.current?.focusBlock(row, col);
    setTopicInput(triageQuestion);
    setMissionsOpen(false);
    setOverviewOpen(false);
    setChronicleOpen(false);
    setResolutionWindowOpen(false);
    setJudgeMenuOpen(false);
    setCouncilOpen(true);
    void handleStartDialogue(triageQuestion);
  }

  function handleExitJudgePreview() {
    setJudgePreviewTier(null);
    setJudgePreviewSave(null);
    setSelectedBlock(null);
    soundEngine.playClick();
    pushNotification("Returned to Saved Town", {
      detail: "Restored your persistent city state.",
      tone: "neutral",
    });
  }

  function handleSwitchRegion(regionId: RegionId) {
    const target = displaySave.regions[regionId];
    if (!target || (!target.unlocked && !displaySave.judgeDemoMode)) return;
    setSelectedBlock(null);
    setOverviewOpen(false);
    setResolutionWindowOpen(false);
    applySaveMutation((prev) => ({ ...prev, activeRegionId: regionId }));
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
        setJudgePreviewTier(null);
        setJudgePreviewSave(null);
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
          detail: "Selected file is not a valid Newleaf save.",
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
    setJudgePreviewTier(null);
    setJudgePreviewSave(null);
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
          alerts={cityAlerts}
          quotaLabel={quotaLabel}
          activeMissionCount={activeMissions.length}
          zoningOverlay={zoningOverlay}
          missionsOpen={missionsOpen}
          overviewOpen={overviewOpen}
          councilOpen={councilOpen}
          judgeMenuOpen={judgeMenuOpen}
          sfxMuted={sfxMuted}
          councilResumeLabel={councilResumeLabel}
          onToggleMute={() => setSfxMuted(soundEngine.toggleMute())}
          onToggleJudgeMenu={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setCouncilOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen((o) => !o);
          }}
          onToggleZoning={() => {
            soundEngine.playClick();
            setZoningOverlay((v) => !v);
          }}
          onOpenDirector={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen(false);
            setCouncilOpen((o) => !o);
          }}
          onToggleMissions={() => {
            soundEngine.playClick();
            setCouncilOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen(false);
            setMissionsOpen((o) => !o);
          }}
          onToggleOverview={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen(false);
            setOverviewOpen((o) => !o);
          }}
          onOpenChronicle={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setOverviewOpen(false);
            setCouncilOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen(false);
            setChronicleOpen((o) => !o);
          }}
          onAdvanceDay={handleAdvanceDay}
          onOpenAlertOverview={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setResolutionWindowOpen(false);
            setJudgeMenuOpen(false);
            setOverviewOpen(true);
          }}
          stopCanvasPropagation={stopCanvasPropagation}
        />

        {/* Judge Showcase Preview Banner */}
        {judgePreviewTier !== null && (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto mx-auto mt-1 w-fit flex items-center gap-3 rounded-xl border border-amber-300/45 bg-amber-950/95 backdrop-blur-xl px-3.5 py-1.5 text-xs text-amber-100 shadow-lg"
          >
            <span>
              <strong>Showcase Preview: Tier {judgePreviewTier}</strong> · Your saved town is safely
              preserved
            </span>
            <button
              type="button"
              onClick={handleExitJudgePreview}
              className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold px-2.5 py-1 text-[11px]"
            >
              Exit Showcase
            </button>
          </div>
        )}

        {/* Day 1 Gentle Onboarding Strip */}
        {judgePreviewTier === null &&
          !onboardingBannerDismissed &&
          activeRegion.dayCount === 1 &&
          activeRegion.chronicle.length === 0 && (
            <div
              onPointerDown={stopCanvasPropagation}
              onPointerUp={stopCanvasPropagation}
              onWheel={stopCanvasPropagation}
              className="pointer-events-auto mx-auto mt-1 w-fit max-w-[calc(100vw-24px)] flex flex-wrap items-center gap-2.5 rounded-xl border border-white/20 bg-slate-950/90 backdrop-blur-xl px-3.5 py-1.5 text-[11px] text-stone-100 shadow-lg"
            >
              <span>
                Grow your town: <strong>Earn</strong> daily revenue, <strong>Invest</strong> below,
                and <strong>Expand</strong> parcels.
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setJudgeMenuOpen(true);
                }}
                className="text-amber-300 hover:text-amber-200 font-semibold underline"
              >
                Open 1-Minute Guide
              </button>
              <button
                type="button"
                onClick={() => setOnboardingBannerDismissed(true)}
                className="text-stone-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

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
            onTriageParcel={handleTriageParcel}
            onClose={() => setSelectedBlock(null)}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        ) : (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-3 rounded-xl bg-slate-950/90 backdrop-blur-xl border border-white/20 px-3 py-2 text-xs text-stone-200 shadow-lg"
          >
            <span>Click any parcel to inspect or build</span>
            <button
              type="button"
              onClick={() => handleSelectVacantPlot()}
              className="text-sky-300 hover:text-sky-200 font-semibold whitespace-nowrap"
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

        {/* Primary Tycoon Development Bar (4 Core Actions) */}
        {!councilOpen && !resolutionWindowOpen && (
          <DevelopmentPanel
            region={activeRegion}
            onHireWorkers={handleHireWorkers}
            onAddVehicles={handleAddVehicles}
            onUpgradeInfrastructure={() => handlePurchaseUpgrade("infrastructure")}
            onUpgradeSchools={() => handlePurchaseUpgrade("schools")}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        )}

        {/* Camera Zoom Controls */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-2"
        >
          <div className="flex items-center rounded-xl bg-slate-950/90 backdrop-blur-xl border border-white/20 p-1 shadow-lg">
            <button
              type="button"
              onClick={() => worldCtrlRef.current?.adjustZoom(-16)}
              className="p-1.5 rounded-lg text-stone-200 hover:text-white hover:bg-white/15 transition"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => worldCtrlRef.current?.adjustZoom(16)}
              className="p-1.5 rounded-lg text-stone-200 hover:text-white hover:bg-white/15 transition"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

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

      {/* Judge Guide & 4-Tier Non-Destructive Showcase Menu */}
      {judgeMenuOpen && (
        <JudgeMenuModal
          activeJudgeTier={judgePreviewTier}
          onSelectJudgeTier={handleSelectJudgeTier}
          onSelectCrisisDemo={handleSelectJudgeCrisisDemo}
          onExitJudgePreview={handleExitJudgePreview}
          onClose={() => setJudgeMenuOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* City Overview Modal */}
      {overviewOpen && (
        <CityOverviewModal
          save={displaySave}
          region={activeRegion}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onHireWorkers={handleHireWorkers}
          onAddVehicles={handleAddVehicles}
          onSwitchRegion={handleSwitchRegion}
          onExportSave={handleExportSave}
          onImportFile={handleImportFile}
          onResetRealm={handleResetRealm}
          onClose={() => setOverviewOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* Community Requests replaces the former War Room interface */}
      {councilOpen && (
        <CommunityRequestsPanel
          region={activeRegion}
          onReward={handleCommunityReward}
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
