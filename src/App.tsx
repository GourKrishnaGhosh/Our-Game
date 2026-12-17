import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { ChronicleModal } from "./components/ChronicleModal";
import { CityOverviewModal } from "./components/CityOverviewModal";
import { CommunityRequestsDrawer } from "./components/CommunityRequestsDrawer";
import {
  HudNotifications,
  type HudNotificationItem,
} from "./components/HudNotifications";
import { JudgeMenuModal } from "./components/JudgeMenuModal";
import { ParcelDrawer } from "./components/ParcelDrawer";
import { TopHudBar } from "./components/TopHudBar";
import { TownPlannerDrawer } from "./components/TownPlannerDrawer";
import { soundEngine } from "./audio/soundEngine";
import { deriveCityAlerts } from "./state/cityAlerts";
import {
  attemptAddVehicles,
  attemptBuildRoadPath,
  attemptCompleteContract,
  attemptConstructAirport,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptRemoveRoadPath,
  attemptHireWorkers,
  attemptRepairFacility,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  buildTownPresetSave,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
  tickTownSimulation,
  validateFacilityConstruction,
  validateFacilityUpgrade,
} from "./state/cityStore";
import {
  attemptClaimCommunityRequest,
  buildBoundedTownSnapshot,
  evaluateCommunityRequestProgress,
  generateBuiltInRequests,
  mergeIncomingRequests,
} from "./state/communityRequests";
import {
  buildTownPlannerSnapshot,
  generateBuiltInPlannerAdvice,
  TOWN_PLANNER_FALLBACK_BANNER,
} from "./state/townPlanner";
import type {
  CommunityRequestsGenerateResponse,
  CommunityRequestsStatusResponse,
  FacilityType,
  LivingRealmSave,
  QuarterId,
  RegionId,
  RoadCategory,
  SimSpeed,
  TownPlannerAskResponse,
  TownPlannerRecommendation,
  TownPlannerSource,
  TownPlannerStatusResponse,
  TownPresetTierId,
  UpgradeCategory,
} from "./types/city";
import { disposeBuildingThumbnailRenderer } from "./world/BuildingThumbnails";
import {
  createCityWorld,
  type CityWorldController,
  type RoadPathPreviewInfo,
} from "./world/CityWorldBuilder";
import type { RoadNodeCoord } from "./state/roadNetwork";

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "Market Quarter",
  residential_ne: "Maple Homes",
  waterfront_sw: "Meadow Parkland",
  transit_se: "Craft & Transit",
  outskirts: "Outer Meadow",
};

function stopCanvasPropagation(e: React.SyntheticEvent) {
  e.stopPropagation();
}

function shouldAutostartFromQuery(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("autostart") === "1";
}

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());
  const [hasEnteredTown, setHasEnteredTown] = useState<boolean>(() =>
    shouldAutostartFromQuery()
  );
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);

  // Contextual panels: closed by default so the 3D town is front and center.
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number } | null>(null);
  const [plannerOpen, setPlannerOpen] = useState<boolean>(false);
  const [requestsOpen, setRequestsOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [journalOpen, setJournalOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Community Requests fetch state
  const [loadingRequests, setLoadingRequests] = useState<boolean>(false);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [requestsRetryAfterSec, setRequestsRetryAfterSec] = useState<number | null>(null);

  // Town Planner AI advisor state
  const [plannerAiConfigured, setPlannerAiConfigured] = useState<boolean>(false);
  const [plannerLoading, setPlannerLoading] = useState<boolean>(false);
  const [plannerSource, setPlannerSource] = useState<TownPlannerSource | null>(null);
  const [plannerFallbackBanner, setPlannerFallbackBanner] = useState<string | null>(null);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [plannerDiagnosis, setPlannerDiagnosis] = useState<string | null>(null);
  const [plannerRecommendations, setPlannerRecommendations] = useState<TownPlannerRecommendation[]>([]);
  const [plannerLastQuestion, setPlannerLastQuestion] = useState<string | null>(null);

  // Non-destructive Town Level Showcase state
  const [previewTier, setPreviewTier] = useState<TownPresetTierId | null>(null);
  const [previewSave, setPreviewSave] = useState<LivingRealmSave | null>(null);

  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none" | "airport">>("housing");
  const [hoveredBlueprint, setHoveredBlueprint] =
    useState<Exclude<FacilityType, "none" | "airport"> | null>(null);
  const [roadToolActive, setRoadToolActive] = useState(false);
  const [roadRemoveToolActive, setRoadRemoveToolActive] = useState(false);
  const [roadToolCategory, setRoadToolCategory] = useState<RoadCategory>("local");
  const [roadStartNode, setRoadStartNode] = useState<RoadNodeCoord | null>(null);
  const [roadPreviewInfo, setRoadPreviewInfo] = useState<RoadPathPreviewInfo | null>(null);
  const [airportToolActive, setAirportToolActive] = useState(false);
  const [airportRotation, setAirportRotation] = useState<0 | 1 | 2 | 3>(0);
  const [notifications, setNotifications] = useState<HudNotificationItem[]>([]);

  const displaySave = previewSave ?? save;
  const activeRegion = displaySave.regions[displaySave.activeRegionId];
  const activeRegionRef = useRef(activeRegion);
  const zoningOverlayRef = useRef<boolean>(zoningOverlay);
  const selectedBlockRef = useRef(selectedBlock);
  const simSpeedRef = useRef<0 | 1 | 2>(simSpeed);
  const txLockRef = useRef<boolean>(false);

  const applySaveMutation = useCallback(
    (updater: (prev: LivingRealmSave) => LivingRealmSave) => {
      if (previewTier !== null) {
        setPreviewSave((prev) => (prev ? updater(prev) : prev));
      } else {
        setSave(updater);
      }
    },
    [previewTier]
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

  const handleStartTown = useCallback(() => {
    document.body.dataset.state = "playing";
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    soundEngine.playClick();
    setHasEnteredTown(true);
  }, []);

  useEffect(() => {
    document.body.dataset.state = hasEnteredTown ? "playing" : "title";
  }, [hasEnteredTown]);

  useEffect(() => {
    if (hasEnteredTown) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleStartTown();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasEnteredTown, handleStartTown]);

  // Continuous real-time tycoon simulation tick (Pause = 0x, 1x, 2x)
  useEffect(() => {
    if (!hasEnteredTown || simSpeed === 0) return;
    const tickMs = 250;
    const timer = window.setInterval(() => {
      applySaveMutation((prev) => tickTownSimulation(prev, tickMs / 1000, simSpeed));
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [applySaveMutation, hasEnteredTown, simSpeed]);

  useEffect(() => {
    if (notifications.length === 0) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 5200;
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
    persistRealmSave(save);
  }, [save]);

  // Check whether Gemini API key is configured on the server for Community Requests & Town Planner
  useEffect(() => {
    let cancelled = false;
    fetch("/api/requests/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CommunityRequestsStatusResponse | null) => {
        if (cancelled || !data) return;
        setSave((prev) => ({
          ...prev,
          requests: {
            ...prev.requests,
            aiConfigured: Boolean(data.aiConfigured),
            fallbackReason: data.aiConfigured
              ? undefined
              : "Using built-in requests tailored to your town. Live resident notes activate when GEMINI_API_KEY is added in Settings > Secrets.",
          },
        }));
      })
      .catch(() => {
        // Keep current honest fallback status
      });

    fetch("/api/planner/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TownPlannerStatusResponse | null) => {
        if (cancelled || !data) return;
        const configured = Boolean(data.aiConfigured);
        setPlannerAiConfigured(configured);
        setPlannerFallbackBanner(configured ? null : TOWN_PLANNER_FALLBACK_BANNER);
      })
      .catch(() => {
        if (cancelled) return;
        setPlannerAiConfigured(false);
        setPlannerFallbackBanner(TOWN_PLANNER_FALLBACK_BANNER);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      disposeBuildingThumbnailRenderer();
    };
  }, []);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);
  const worldBlockClickRef = useRef<(row: number, col: number) => void>(() => {});
  const worldRoadPathClickRef = useRef<
    (start: RoadNodeCoord, end: RoadNodeCoord, mode: "build" | "remove", category: RoadCategory) => void
  >(() => {});
  const worldRoadDraftChangeRef = useRef<(node: RoadNodeCoord | null) => void>(() => {});
  const worldRoadPreviewRef = useRef<(preview: RoadPathPreviewInfo | null) => void>(() => {});

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const ctrl = createCityWorld(host, activeRegionRef.current, {
      onSelectBlock: (row, col) => worldBlockClickRef.current(row, col),
      onRoadDraftChange: (node) => worldRoadDraftChangeRef.current(node),
      onRoadPathPreview: (preview) => worldRoadPreviewRef.current(preview),
      onSelectRoadPath: (start, end, mode, category) =>
        worldRoadPathClickRef.current(start, end, mode, category),
    });
    if (selectedBlockRef.current) {
      ctrl.setSelectedBlock(selectedBlockRef.current.row, selectedBlockRef.current.col);
    }
    ctrl.setZoningOverlay(zoningOverlayRef.current);
    ctrl.setSimSpeed?.(simSpeedRef.current);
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
    simSpeedRef.current = simSpeed;
    worldCtrlRef.current?.setSimSpeed?.(simSpeed);
  }, [simSpeed]);

  useEffect(() => {
    if (selectedBlock) {
      worldCtrlRef.current?.setSelectedBlock(selectedBlock.row, selectedBlock.col);
    } else {
      worldCtrlRef.current?.setSelectedBlock(null, null);
    }
  }, [selectedBlock]);

  useEffect(() => {
    worldCtrlRef.current?.setZoningOverlay(zoningOverlay);
  }, [zoningOverlay]);

  useEffect(() => {
    const mode = roadToolActive ? "build" : roadRemoveToolActive ? "remove" : null;
    worldCtrlRef.current?.setRoadToolMode(mode, roadToolCategory);
  }, [roadToolActive, roadRemoveToolActive, roadToolCategory]);

  const inspectedBlock = useMemo(() => {
    if (!selectedBlock) return null;
    return (
      activeRegion.grid.find(
        (b) => b.row === selectedBlock.row && b.col === selectedBlock.col
      ) ?? null
    );
  }, [activeRegion.grid, selectedBlock]);
  const selectedAirportAnchor = useMemo(() => {
    if (!inspectedBlock?.airportFootprint) return null;
    const footprint = inspectedBlock.airportFootprint;
    return (
      activeRegion.grid.find(
        (block) =>
          block.facility === "airport" &&
          block.row === footprint.anchorRow &&
          block.col === footprint.anchorCol
      ) ?? null
    );
  }, [activeRegion.grid, inspectedBlock]);

  // Sync 3D Placement Preview Ghost on vacant plots
  useEffect(() => {
    const ctrl = worldCtrlRef.current;
    if (!ctrl) return;
    if (
      !inspectedBlock ||
      !inspectedBlock.unlocked ||
      inspectedBlock.quarter === "civic_square" ||
      inspectedBlock.facility !== "none"
    ) {
      ctrl.setPlacementPreview(null);
      return;
    }
    const previewFacility = hoveredBlueprint ?? selectedBlueprint;
    const validation = validateFacilityConstruction(
      activeRegion,
      inspectedBlock,
      previewFacility
    );
    ctrl.setPlacementPreview({
      row: inspectedBlock.row,
      col: inspectedBlock.col,
      facility: previewFacility,
      valid: validation.permitted,
    });
  }, [activeRegion, hoveredBlueprint, inspectedBlock, selectedBlueprint]);

  const cityAlerts = useMemo(() => deriveCityAlerts(activeRegion, 2), [activeRegion]);

  const openContracts = useMemo(
    () => (activeRegion.contracts ?? []).filter((c) => !c.completed),
    [activeRegion.contracts]
  );

  const readyRequestCount = useMemo(
    () =>
      displaySave.requests.active.filter(
        (req) => evaluateCommunityRequestProgress(activeRegion, req).satisfied
      ).length,
    [activeRegion, displaySave.requests.active]
  );

  async function handleAskPlanner(question: string) {
    if (plannerLoading) return;
    const trimmed = question.trim();
    if (trimmed.length < 2) return;

    setPlannerLoading(true);
    setPlannerError(null);
    const snapshot = buildTownPlannerSnapshot(activeRegion);

    try {
      const res = await fetch("/api/planner/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, snapshot }),
      });

      const payload = (await res.json().catch(() => null)) as TownPlannerAskResponse | null;
      if (!res.ok || !payload?.ok) {
        setPlannerError(
          payload?.error ?? "Unable to reach the Town Planner right now."
        );
        return;
      }

      setPlannerAiConfigured(Boolean(payload.aiConfigured));
      setPlannerSource(payload.source);
      setPlannerFallbackBanner(
        payload.fallbackBanner ??
          (payload.source === "gemini" ? null : TOWN_PLANNER_FALLBACK_BANNER)
      );
      setPlannerDiagnosis(payload.diagnosis);
      setPlannerRecommendations(payload.recommendations ?? []);
      setPlannerLastQuestion(trimmed);
      soundEngine.playClick();
    } catch {
      const builtIn = generateBuiltInPlannerAdvice(snapshot, trimmed);
      setPlannerSource("built_in");
      setPlannerFallbackBanner(TOWN_PLANNER_FALLBACK_BANNER);
      setPlannerDiagnosis(builtIn.diagnosis);
      setPlannerRecommendations(builtIn.recommendations);
      setPlannerLastQuestion(trimmed);
    } finally {
      setPlannerLoading(false);
    }
  }

  async function handleAskResidents() {
    if (loadingRequests) return;
    setLoadingRequests(true);
    setRequestsError(null);
    setRequestsRetryAfterSec(null);

    const snapshot = buildBoundedTownSnapshot(activeRegion, displaySave.requests);

    try {
      const res = await fetch("/api/requests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot }),
      });

      const payload = (await res.json().catch(() => null)) as CommunityRequestsGenerateResponse | null;
      if (!res.ok || !payload?.ok) {
        if (payload?.retryAfterSec) {
          setRequestsRetryAfterSec(payload.retryAfterSec);
        }
        setRequestsError(
          payload?.error ?? "Unable to check for new requests right now."
        );
        return;
      }

      applySaveMutation((prev) => {
        const nextReqState = mergeIncomingRequests(
          prev.requests,
          payload.requests,
          payload.source,
          payload.aiConfigured,
          payload.fallbackReason
        );
        return {
          ...prev,
          requests: nextReqState,
          lastSavedAt: Date.now(),
        };
      });

      soundEngine.playClick();
      pushNotification(
        payload.source === "gemini" ? "New Resident Notes" : "New Town Requests Ready",
        {
          detail:
            payload.source === "gemini"
              ? "Fresh requests arrived from Newleaf neighbors."
              : "Using built-in requests matched to your town.",
          tone: "positive",
        }
      );
    } catch {
      const builtIn = generateBuiltInRequests(snapshot, 3);
      applySaveMutation((prev) => ({
        ...prev,
        requests: mergeIncomingRequests(
          prev.requests,
          builtIn,
          "built_in",
          false,
          "Using built-in requests because the server could not be reached."
        ),
        lastSavedAt: Date.now(),
      }));
    } finally {
      setLoadingRequests(false);
    }
  }

  function handleClaimRequest(requestId: string) {
    let claimResult: ReturnType<typeof attemptClaimCommunityRequest> | null = null;
    applySaveMutation((prev) => {
      claimResult = attemptClaimCommunityRequest(prev, requestId);
      return claimResult.ok ? claimResult.save : prev;
    });

    queueMicrotask(() => {
      if (!claimResult) return;
      if (claimResult.ok) {
        soundEngine.playReward();
        pushNotification("Request Fulfilled!", {
          detail: claimResult.reason,
          deltaText: claimResult.rewardCash > 0 ? `+$${claimResult.rewardCash}` : undefined,
          tone: "positive",
        });
      } else {
        soundEngine.playAlert();
        pushNotification("Not Ready Yet", {
          detail: claimResult.reason,
          tone: "warning",
        });
      }
    });
  }

  const runAtomicTransaction = useCallback((
    fn: (latestSave: LivingRealmSave) => { save: LivingRealmSave; ok: boolean; reason: string },
    onSuccessSound?: () => void
  ) => {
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
          pushNotification(outcomeOk ? "Town Updated" : "Cannot Complete Action", {
            detail: outcomeReason,
            tone: outcomeOk ? "positive" : "warning",
          });
        }
        txLockRef.current = false;
      });
    } catch {
      txLockRef.current = false;
    }
  }, [applySaveMutation, pushNotification]);

  function handleBuildFacility(facility: Exclude<FacilityType, "none" | "airport">) {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptConstructFacility(prev, targetRow, targetCol, facility),
      () => soundEngine.playBuild()
    );
  }

  const handleWorldSelectBlock = useCallback((row: number, col: number) => {
    if (airportToolActive) {
      runAtomicTransaction(
        (prev) => attemptConstructAirport(prev, row, col, airportRotation),
        () => soundEngine.playBuild()
      );
      setAirportToolActive(false);
      return;
    }

    setSelectedBlock({ row, col });
  }, [airportToolActive, airportRotation, runAtomicTransaction]);
  const handleWorldSelectRoadPath = useCallback((
    start: RoadNodeCoord,
    end: RoadNodeCoord,
    mode: "build" | "remove",
    category: RoadCategory
  ) => {
    setRoadStartNode(null);
    setRoadPreviewInfo(null);
    if (mode === "build") {
      runAtomicTransaction(
        (prev) => attemptBuildRoadPath(prev, start, end, category),
        () => soundEngine.playBuild()
      );
      return;
    }
    runAtomicTransaction(
      (prev) => attemptRemoveRoadPath(prev, start, end),
      () => soundEngine.playClick()
    );
  }, [runAtomicTransaction]);
  useEffect(() => {
    worldBlockClickRef.current = handleWorldSelectBlock;
    worldRoadPathClickRef.current = handleWorldSelectRoadPath;
    worldRoadDraftChangeRef.current = setRoadStartNode;
    worldRoadPreviewRef.current = setRoadPreviewInfo;
  }, [handleWorldSelectBlock, handleWorldSelectRoadPath]);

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

  function handleSelectVacantPlot(preferredFacility?: Exclude<FacilityType, "none" | "airport">) {
    if (preferredFacility) {
      setSelectedBlueprint(preferredFacility);
    }
    const vacant = activeRegion.grid.find(
      (b) => b.unlocked && b.quarter !== "civic_square" && b.facility === "none"
    );
    if (vacant) {
      setSelectedBlock({ row: vacant.row, col: vacant.col });
      worldCtrlRef.current?.focusBlock(vacant.row, vacant.col);
      const specLabel = preferredFacility ? FACILITY_CATALOG[preferredFacility].label : "Building";
      pushNotification(`Open Plot (${vacant.row + 1},${vacant.col + 1})`, {
        detail: `${QUARTER_LABELS[vacant.quarter]} · Ready for ${specLabel}`,
        tone: "neutral",
      });
    } else {
      pushNotification("No Open Plots", {
        detail: "Grow your Town Level to unlock outer blocks, or clear an existing plot.",
        tone: "warning",
      });
    }
  }

  function handleSelectPresetTier(tier: TownPresetTierId) {
    const preset = buildTownPresetSave(tier);
    setSelectedBlock(null);
    setPlannerOpen(false);
    setOverviewOpen(false);
    setRequestsOpen(false);
    setJournalOpen(false);
    setPreviewTier(tier);
    setPreviewSave(preset);
    soundEngine.playUpgrade();
    const labelMap: Record<TownPresetTierId, string> = {
      1: "Cozy Town",
      2: "Growing Town",
      3: "Bustling City",
      4: "Metropolis",
    };
    pushNotification(`Level ${tier} · ${labelMap[tier]}`, {
      detail: "Previewing safely without changing your saved town.",
      tone: "positive",
    });
  }

  function handleExitPresetPreview() {
    setPreviewTier(null);
    setPreviewSave(null);
    setSelectedBlock(null);
    soundEngine.playClick();
    pushNotification("Returned to Your Town", {
      detail: "Restored your saved town.",
      tone: "neutral",
    });
  }

  function handleSwitchRegion(regionId: RegionId) {
    const target = displaySave.regions[regionId];
    if (!target || (!target.unlocked && !displaySave.showcaseMode)) return;
    setSelectedBlock(null);
    setOverviewOpen(false);
    applySaveMutation((prev) => ({ ...prev, activeRegionId: regionId }));
    pushNotification(`Moved to ${target.name}`, {
      detail: `Level ${target.tier} · Day ${target.dayCount}`,
      tone: "neutral",
    });
  }

  function handleExportSave() {
    const json = exportRealmSaveJson(save);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `newleaf-${save.activeRegionId}.json`;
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
        setPreviewTier(null);
        setPreviewSave(null);
        setSave(imported);
        setSelectedBlock(null);
        setOverviewOpen(false);
        pushNotification(`Loaded ${nextReg.name}`, {
          detail: `Day ${nextReg.dayCount}`,
          tone: "positive",
        });
      } else {
        pushNotification("Import Failed", {
          detail: "That file is not a valid Newleaf town save.",
          tone: "negative",
        });
      }
    };
    reader.onerror = () => {
      pushNotification("Read Error", {
        detail: "Unable to read the selected save file.",
        tone: "negative",
      });
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleResetRealm() {
    const fresh = createDefaultRealmSave(save.governor);
    setPreviewTier(null);
    setPreviewSave(null);
    setSave(fresh);
    setSelectedBlock(null);
    setOverviewOpen(false);
    pushNotification("Started a Fresh Town", {
      detail: "Sunlit Valley begins on Day 1.",
      tone: "neutral",
    });
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0F1E24] text-[#F6F3EB] select-none">
      {/* Full-Bleed 3D Town Viewport */}
      <div
        ref={canvasHostRef}
        data-testid="newleaf-canvas-host"
        className="w-full h-full"
      />

      {/* Title Screen Overlay (Live 3D Town Tour Backdrop) */}
      {!hasEnteredTown && (
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="fixed inset-0 z-40 flex flex-col justify-between p-6 sm:p-10 bg-black/35"
        >
          <div className="max-w-md rounded-2xl bg-[#0F1E24]/95 border border-white/15 p-6 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <svg
                viewBox="0 0 40 40"
                className="w-10 h-10 shrink-0"
                aria-hidden="true"
              >
                <rect width="40" height="40" rx="10" fill="#234F3E" />
                <path
                  d="M20 8C14.5 11.5 11.5 17 12.5 23C13.5 28 17.2 31 20 31C22.8 31 26.5 28 27.5 23C28.5 17 25.5 11.5 20 8Z"
                  fill="#76C876"
                />
                <path
                  d="M20 13V32M20 20L24.5 16.5M20 24L15.5 20.5"
                  stroke="#F6F3EB"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#F6F3EB]">
                  Newleaf
                </h1>
                <p className="text-xs text-amber-200 font-medium">
                  A Little Town, A Big Future
                </p>
              </div>
            </div>

            <p className="text-sm text-stone-200 leading-relaxed">
              Turn a quiet green square into a lively neighborhood. Place homes and shops, earn continuous income, ask your AI Town Planner for advice, and watch your town grow block by block.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                onClick={handleStartTown}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm shadow-lg transition"
              >
                Enter Town
              </button>
              <button
                type="button"
                onClick={() => {
                  handleStartTown();
                  setGuideOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-stone-100 font-medium text-sm transition"
              >
                How to Play
              </button>
            </div>
          </div>

          <div className="text-xs text-[#F6F3EB] font-medium drop-shadow">
            Click plots to build · Drag or WASD to explore · Scroll to zoom · Press Enter to start
          </div>
        </div>
      )}

      {/* Playing HUD Layer */}
      {hasEnteredTown && (
        <div className="pointer-events-none absolute inset-0 z-20">
          <TopHudBar
            region={activeRegion}
            alerts={cityAlerts}
            activeRequestCount={displaySave.requests.active.length}
            readyRequestCount={readyRequestCount}
            simSpeed={simSpeed}
            zoningOverlay={zoningOverlay}
            plannerOpen={plannerOpen}
            requestsOpen={requestsOpen}
            overviewOpen={overviewOpen}
            guideOpen={guideOpen}
            journalOpen={journalOpen}
            sfxMuted={sfxMuted}
            onChangeSimSpeed={(speed) => {
              soundEngine.playClick();
              setSimSpeed(speed);
            }}
            onToggleMute={() => setSfxMuted(soundEngine.toggleMute())}
            onToggleGuide={() => {
              soundEngine.playClick();
              setPlannerOpen(false);
              setRequestsOpen(false);
              setOverviewOpen(false);
              setJournalOpen(false);
              setGuideOpen((o) => !o);
            }}
            onTogglePlots={() => {
              soundEngine.playClick();
              setZoningOverlay((v) => !v);
            }}
            onTogglePlanner={() => {
              soundEngine.playClick();
              setRequestsOpen(false);
              setOverviewOpen(false);
              setJournalOpen(false);
              setGuideOpen(false);
              setPlannerOpen((o) => !o);
            }}
            onToggleRequests={() => {
              soundEngine.playClick();
              setPlannerOpen(false);
              setOverviewOpen(false);
              setJournalOpen(false);
              setGuideOpen(false);
              setRequestsOpen((o) => !o);
            }}
            onToggleTownHall={() => {
              soundEngine.playClick();
              setPlannerOpen(false);
              setRequestsOpen(false);
              setJournalOpen(false);
              setGuideOpen(false);
              setOverviewOpen((o) => !o);
            }}
            onToggleJournal={() => {
              soundEngine.playClick();
              setPlannerOpen(false);
              setRequestsOpen(false);
              setOverviewOpen(false);
              setGuideOpen(false);
              setJournalOpen((o) => !o);
            }}
            onOpenAlertOverview={() => {
              soundEngine.playClick();
              setPlannerOpen(false);
              setRequestsOpen(false);
              setJournalOpen(false);
              setGuideOpen(false);
              setOverviewOpen(true);
            }}
            stopCanvasPropagation={stopCanvasPropagation}
          />

          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#0F1E24]/95 px-2.5 py-2 shadow-lg"
          >
            <button
              type="button"
              data-testid="road-tool-toggle"
              aria-pressed={roadToolActive}
              onClick={() => {
                setSelectedBlock(null);
                setAirportToolActive(false);
                setRoadRemoveToolActive(false);
                setRoadStartNode(null);
                setRoadPreviewInfo(null);
                setRoadToolActive((active) => !active);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roadToolActive
                  ? "bg-emerald-400 text-slate-950"
                  : "bg-white/10 text-stone-100 hover:bg-white/15"
              }`}
            >
              {roadToolActive ? "Cancel Roads" : "Build Roads"}
            </button>
            <button
              type="button"
              data-testid="road-remove-tool-toggle"
              aria-pressed={roadRemoveToolActive}
              onClick={() => {
                setSelectedBlock(null);
                setAirportToolActive(false);
                setRoadToolActive(false);
                setRoadStartNode(null);
                setRoadPreviewInfo(null);
                setRoadRemoveToolActive((active) => !active);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roadRemoveToolActive
                  ? "bg-rose-300 text-slate-950"
                  : "bg-white/10 text-stone-100 hover:bg-white/15"
              }`}
            >
              {roadRemoveToolActive ? "Cancel Removal" : "Remove Road Path"}
            </button>
            {roadToolActive && (
              <>
                <select
                  aria-label="Road type"
                  value={roadToolCategory}
                  onChange={(event) => setRoadToolCategory(event.target.value as RoadCategory)}
                  className="rounded-lg border border-white/15 bg-[#182C30] px-2 py-1.5 text-xs text-stone-100"
                >
                  <option value="local">Local Street</option>
                  <option value="collector">Collector</option>
                  <option value="boulevard">Boulevard</option>
                  <option value="transit">Transit Corridor</option>
                </select>
                <span className="max-w-56 text-[10px] text-stone-300">
                  {roadPreviewInfo
                    ? `${roadPreviewInfo.permitted ? "" : `${roadPreviewInfo.reason ?? "Unavailable"} · `}${roadPreviewInfo.segmentCount} segment${roadPreviewInfo.segmentCount === 1 ? "" : "s"} · $${roadPreviewInfo.amount}`
                    : roadStartNode
                      ? `Start ${roadStartNode.rLine},${roadStartNode.cLine} · choose endpoint`
                      : "Click two intersections; preview shows cost and access"}
                </span>
              </>
            )}
            {roadRemoveToolActive && (
              <span className="max-w-56 text-[10px] text-stone-300">
                {roadPreviewInfo
                  ? `${roadPreviewInfo.permitted ? "" : `${roadPreviewInfo.reason ?? "Unavailable"} · `}${roadPreviewInfo.segmentCount} segment${roadPreviewInfo.segmentCount === 1 ? "" : "s"} · $${roadPreviewInfo.amount} salvage`
                  : roadStartNode
                    ? `Start ${roadStartNode.rLine},${roadStartNode.cLine} · choose endpoint`
                    : "Click two intersections to preview a connected road path"}
              </span>
            )}
            <button
              type="button"
              data-testid="airport-tool-toggle"
              aria-pressed={airportToolActive}
              disabled={activeRegion.tier < 2}
              title={activeRegion.tier < 2 ? "Reach Town Level 2 to build an airport" : "Place a Regional Airport"}
              onClick={() => {
                setSelectedBlock(null);
                setRoadToolActive(false);
                setRoadRemoveToolActive(false);
                setRoadStartNode(null);
                setAirportToolActive((active) => !active);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                airportToolActive
                  ? "bg-sky-300 text-slate-950"
                  : "bg-white/10 text-stone-100 hover:bg-white/15"
              }`}
            >
              {airportToolActive ? "Cancel Airport" : "Airport"}
            </button>
            {airportToolActive && (
              <>
                <button
                  type="button"
                  aria-label="Rotate airport"
                  onClick={() =>
                    setAirportRotation((rotation) => ((rotation + 1) % 4) as 0 | 1 | 2 | 3)
                  }
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-stone-100 hover:bg-white/15"
                >
                  Rotate {airportRotation * 90}°
                </button>
                <span className="text-[10px] text-stone-300">Click the top-left parcel of a clear 2×2 site</span>
              </>
            )}
            {roadRemoveToolActive && (
              <span className="text-[10px] text-stone-300">
                Click two intersections · building access is protected
              </span>
            )}
          </div>

          {/* Level Showcase Preview Banner */}
          {previewTier !== null && (
            <div
              onPointerDown={stopCanvasPropagation}
              onPointerUp={stopCanvasPropagation}
              onWheel={stopCanvasPropagation}
              data-testid="showcase-preview-banner"
              className="pointer-events-auto mx-auto mt-1 w-fit flex items-center gap-3 rounded-xl border border-amber-300/45 bg-[#1B2B25]/95 px-3.5 py-1.5 text-xs text-amber-100 shadow-lg"
            >
              <span>
                <strong>Town Preview: Level {previewTier}</strong> · Your saved town is safe
              </span>
              <button
                type="button"
                data-testid="exit-showcase-btn"
                onClick={handleExitPresetPreview}
                className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold px-2.5 py-1 text-[11px]"
              >
                Return to My Town
              </button>
            </div>
          )}

          {/* Contextual Plot Drawer */}
          {selectedAirportAnchor ? (
            <section
              onPointerDown={stopCanvasPropagation}
              onPointerUp={stopCanvasPropagation}
              onWheel={stopCanvasPropagation}
              className="pointer-events-auto absolute bottom-16 left-3 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-sky-300/25 bg-[#0F1E24]/95 p-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-200">Aviation</p>
                  <h2 className="mt-1 text-lg font-bold text-stone-100">
                    {selectedAirportAnchor.facilityLevel === 2 ? "International Airport" : "Regional Airport"}
                  </h2>
                  <p className="mt-1 text-xs text-stone-300">
                    Level {selectedAirportAnchor.facilityLevel ?? 1} · {activeRegion.aviation?.passengerCapacity ?? 0} passenger capacity ·
                    {" "}${activeRegion.aviation?.dailyAviationRevenue ?? 0}/day revenue
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close airport panel"
                  onClick={() => setSelectedBlock(null)}
                  className="rounded-lg px-2 py-1 text-stone-300 hover:bg-white/10"
                >
                  ×
                </button>
              </div>
              {validateFacilityUpgrade(activeRegion, selectedAirportAnchor).permitted ? (
                <button
                  type="button"
                  data-testid="airport-upgrade-button"
                  onClick={() =>
                    runAtomicTransaction(
                      (prev) =>
                        attemptUpgradeFacility(
                          prev,
                          selectedAirportAnchor.row,
                          selectedAirportAnchor.col
                        ),
                      () => soundEngine.playUpgrade()
                    )
                  }
                  className="mt-3 w-full rounded-lg bg-sky-300 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-200"
                >
                  Expand to International Airport · ${validateFacilityUpgrade(activeRegion, selectedAirportAnchor).cost}
                </button>
              ) : (
                <p className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-stone-300">
                  {validateFacilityUpgrade(activeRegion, selectedAirportAnchor).reason ?? "Airport is fully upgraded"}
                </p>
              )}
              <button
                type="button"
                data-testid="airport-demolish-button"
                onClick={() =>
                  runAtomicTransaction(
                    (prev) =>
                      attemptDemolishFacility(
                        prev,
                        selectedAirportAnchor.row,
                        selectedAirportAnchor.col
                      ),
                    () => soundEngine.playClick()
                  )
                }
                className="mt-2 w-full rounded-lg border border-rose-300/20 bg-rose-950/30 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-950/50"
              >
                Demolish airport
              </button>
            </section>
          ) : inspectedBlock ? (
            <div className={plannerOpen || requestsOpen ? "hidden md:block" : ""}>
              <ParcelDrawer
                region={activeRegion}
                block={inspectedBlock}
                selectedBlueprint={selectedBlueprint}
                openContracts={openContracts}
                onSelectBlueprint={setSelectedBlueprint}
                onHoverBlueprint={setHoveredBlueprint}
                onBuild={handleBuildFacility}
                onUpgrade={handleUpgradeFacility}
                onRepair={handleRepairParcel}
                onDemolish={handleDemolishParcel}
                onCompleteContract={handleCompleteContract}
                onFocusParcel={handleFocusParcel}
                onClose={() => setSelectedBlock(null)}
                stopCanvasPropagation={stopCanvasPropagation}
              />
            </div>
          ) : (
            <div
              onPointerDown={stopCanvasPropagation}
              onPointerUp={stopCanvasPropagation}
              onWheel={stopCanvasPropagation}
              className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-3 rounded-xl bg-[#0F1E24]/95 border border-white/15 px-3 py-2 text-xs text-stone-200 shadow-lg"
            >
              <span className="hidden sm:inline">
                {roadToolActive || roadRemoveToolActive
                  ? "Click two intersections to place or remove a road path"
                  : airportToolActive
                    ? "Select a clear airport site"
                    : "Click any plot to build or inspect"}
              </span>
              <button
                type="button"
                data-testid="find-open-plot-btn"
                onClick={() => handleSelectVacantPlot()}
                className="text-emerald-300 hover:text-emerald-200 font-semibold whitespace-nowrap"
              >
                Find Open Plot
              </button>
            </div>
          )}

          {/* Notifications */}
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
            <div className="flex items-center rounded-xl bg-[#0F1E24]/95 border border-white/15 p-1 shadow-lg">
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

          {/* Newleaf Town Planner Advisory Drawer */}
          {plannerOpen && (
            <TownPlannerDrawer
              region={activeRegion}
              aiConfigured={plannerAiConfigured}
              loading={plannerLoading}
              lastSource={plannerSource}
              fallbackBanner={plannerFallbackBanner}
              errorMessage={plannerError}
              diagnosis={plannerDiagnosis}
              recommendations={plannerRecommendations}
              lastQuestion={plannerLastQuestion}
              onAskQuestion={(q) => void handleAskPlanner(q)}
              onClose={() => setPlannerOpen(false)}
              stopCanvasPropagation={stopCanvasPropagation}
            />
          )}

          {/* Community Requests Drawer */}
          {requestsOpen && (
            <CommunityRequestsDrawer
              region={activeRegion}
              requestState={displaySave.requests}
              loading={loadingRequests}
              errorMessage={requestsError}
              retryAfterSec={requestsRetryAfterSec}
              onAskResidents={() => void handleAskResidents()}
              onClaimRequest={handleClaimRequest}
              onFocusVacantPlot={(fac) => {
                setRequestsOpen(false);
                handleSelectVacantPlot(fac);
              }}
              onClose={() => setRequestsOpen(false)}
              stopCanvasPropagation={stopCanvasPropagation}
            />
          )}
        </div>
      )}

      {/* Town Guide & Level 1-4 Showcase */}
      {guideOpen && (
        <JudgeMenuModal
          activeTier={previewTier}
          onSelectPresetTier={handleSelectPresetTier}
          onExitPresetPreview={handleExitPresetPreview}
          onClose={() => setGuideOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* Town Hall Modal */}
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

      {/* Town Journal Modal */}
      {journalOpen && (
        <ChronicleModal
          region={activeRegion}
          onClose={() => setJournalOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}
    </div>
  );
}

export default App;
