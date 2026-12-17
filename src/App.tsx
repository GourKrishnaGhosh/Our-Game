import React, { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { AskMyTownModal } from "./components/AskMyTownModal";
import { BottomManagementPanel } from "./components/BottomManagementPanel";
import { ChronicleModal } from "./components/ChronicleModal";
import { CityOverviewModal } from "./components/CityOverviewModal";
import { CommunityRequestsModal } from "./components/CommunityRequestsModal";
import { MissionsDrawer } from "./components/MissionsDrawer";
import { NotificationToastContainer } from "./components/NotificationToast";
import { ParcelDrawer } from "./components/ParcelDrawer";
import { ResetConfirmationModal } from "./components/ResetConfirmationModal";
import { TopHudBar } from "./components/TopHudBar";
import { TutorialOverlay } from "./components/TutorialOverlay";
import { TUTORIAL_STEPS } from "./state/tutorialSteps";
import { deriveCityAlerts } from "./state/cityAlerts";
import {
  claimCommunityReward,
  evaluateCommunityRequests,
} from "./state/communityRequests";
import { notificationStore } from "./state/notificationStore";
import { soundEngine } from "./world/soundEngine";
import {
  appendTownMemoryEntry,
  attemptBuildRoadPath,
  attemptBuyBus,
  attemptCompleteContract,
  attemptConstructAirport,
  attemptConstructFacility,
  attemptDemolishFacility,
  attemptHireStaff,
  attemptMoveFacility,
  attemptRemoveRoadPath,
  attemptToggleBusStop,
  attemptUpgradeDistrict,
  attemptUpgradeFacility,
  attemptUpgradeRoadBatch,
  createDefaultRealmSave,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  getAirportDirectCost,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
  reconcileTownProjects,
  tickRegionEconomySecond,
} from "./state/cityStore";
import type {
  AskTownConversationItem,
  FacilityType,
  LivingRealmSave,
  QuarterId,
  RegionId,
  TownMemoryEntry,
  TownProject,
  UpgradeCategory,
} from "./types/city";
import {
  createCityWorld,
  loadGraphicsQualitySetting,
  type AirportPreviewFeedback,
  type BusStopPreviewFeedback,
  type CityWorldController,
  type EffectiveGraphicsQuality,
  type GraphicsQualityMode,
  type MovePreviewFeedback,
  type RoadPreviewFeedback,
  type WorldInteractionMode,
} from "./world/CityWorldBuilder";
import type { PreviewTierOption } from "./world/PrototypePreviewControl";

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

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());

  // Contextual panels: closed by default so the 3D city is the primary focus.
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number } | null>(null);
  const [missionsOpen, setMissionsOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [askTownOpen, setAskTownOpen] = useState<boolean>(false);
  const [askTownInitialPrompt, setAskTownInitialPrompt] = useState<string | undefined>(undefined);
  const [chronicleOpen, setChronicleOpen] = useState<boolean>(false);
  const [requestsOpen, setRequestsOpen] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(() => soundEngine.isMuted());

  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none">>("clinic");
  const [previewTier, setPreviewTier] = useState<PreviewTierOption>("region");
  const [interactionMode, setInteractionMode] = useState<WorldInteractionMode>({
    type: "inspect",
  });
  const [roadPreview, setRoadPreview] = useState<RoadPreviewFeedback | null>(null);
  const [airportPreview, setAirportPreview] = useState<AirportPreviewFeedback | null>(null);
  const [busStopPreview, setBusStopPreview] = useState<BusStopPreviewFeedback | null>(null);
  const [movePreview, setMovePreview] = useState<MovePreviewFeedback | null>(null);
  const [statusNote, setStatusNote] = useState<string>("");
  const [resetConfirmOpen, setResetConfirmOpen] = useState<boolean>(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQualityMode>(() =>
    loadGraphicsQualitySetting()
  );
  const [effectiveGraphicsQuality, setEffectiveGraphicsQuality] =
    useState<EffectiveGraphicsQuality>("high");
  const graphicsQualityRef = useRef<GraphicsQualityMode>(graphicsQuality);

  useEffect(() => {
    graphicsQualityRef.current = graphicsQuality;
  }, [graphicsQuality]);

  const activeRegion = save.regions[save.activeRegionId];
  const activeRegionRef = useRef(activeRegion);
  const previewTierRef = useRef<PreviewTierOption>(previewTier);
  const zoningOverlayRef = useRef<boolean>(zoningOverlay);
  const selectedBlockRef = useRef(selectedBlock);
  const interactionModeRef = useRef<WorldInteractionMode>(interactionMode);
  const roadPreviewRef = useRef<RoadPreviewFeedback | null>(roadPreview);
  const txLockRef = useRef<boolean>(false);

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
    interactionModeRef.current = interactionMode;
  }, [interactionMode]);

  useEffect(() => {
    roadPreviewRef.current = roadPreview;
  }, [roadPreview]);

  useEffect(() => {
    if (!statusNote) return;
    const timer = window.setTimeout(() => setStatusNote(""), 4500);
    return () => window.clearTimeout(timer);
  }, [statusNote]);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);
  const latestSaveRef = useRef<LivingRealmSave>(save);
  const lastPersistedAtRef = useRef<number>(0);
  const lastPersistedSecondsRef = useRef<number>(activeRegion.realTimeSeconds ?? 0);

  useEffect(() => {
    latestSaveRef.current = save;
    const now = Date.now();
    const regSec = save.regions[save.activeRegionId].realTimeSeconds ?? 0;
    const secondsAdvanced = regSec !== lastPersistedSecondsRef.current;
    // Persist immediately on user actions, or every 5 seconds during passive economy ticks
    if (!secondsAdvanced || now - lastPersistedAtRef.current >= 5000) {
      lastPersistedSecondsRef.current = regSec;
      lastPersistedAtRef.current = now;
      persistRealmSave(save);
    }
  }, [save]);

  useEffect(() => {
    const flushSave = () => {
      persistRealmSave(latestSaveRef.current);
    };
    window.addEventListener("beforeunload", flushSave);
    return () => {
      window.removeEventListener("beforeunload", flushSave);
      flushSave();
    };
  }, []);

  // Single deterministic real-time economy loop (1s ticks, cleaned up cleanly)
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setSave((prev) => tickRegionEconomySecond(prev, 1));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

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
          setStatusNote(
            `${QUARTER_LABELS[blk.quarter]} (${row + 1},${col + 1}) · ${facLabel}`
          );
        }
      },
      onBuildRoadPath: (start, end, category) => {
        runAtomicTransaction(
          (prev) => attemptBuildRoadPath(prev, start, end, category),
          () => {
            soundEngine.playRoadPave();
            notificationStore.push({
              type: "construction",
              title: "Road Paved",
              message: `Constructed ${category} street corridor`,
            });
          }
        );
      },
      onRemoveRoadPath: (start, end) => {
        runAtomicTransaction(
          (prev) => attemptRemoveRoadPath(prev, start, end),
          () => {
            soundEngine.playDemolish();
            notificationStore.push({
              type: "warning",
              title: "Road Demolished",
              message: "Removed street corridor segment",
            });
          }
        );
      },
      onHoverRoadPreview: setRoadPreview,
      onBuildAirport: (anchorRow, anchorCol, level, rotation) => {
        if (txLockRef.current) return;
        txLockRef.current = true;
        let builtOk = false;
        let outcomeReason = "";
        try {
          setSave((prev) => {
            const res = attemptConstructAirport(prev, anchorRow, anchorCol, level, rotation);
            builtOk = res.ok;
            outcomeReason = res.reason;
            return res.ok ? res.save : prev;
          });
          queueMicrotask(() => {
            if (outcomeReason) setStatusNote(outcomeReason);
            if (builtOk) {
              soundEngine.playAviation();
              notificationStore.push({
                type: "success",
                title: level >= 2 ? "International Airport Commissioned" : "Regional Airport Commissioned",
                message: "Runways opened and air traffic control active",
              });
              setInteractionMode({ type: "inspect" });
              setAirportPreview(null);
              setSelectedBlock({ row: anchorRow, col: anchorCol });
            }
            txLockRef.current = false;
          });
        } catch {
          txLockRef.current = false;
        }
      },
      onHoverAirportPreview: setAirportPreview,
      onToggleBusStop: (segmentId) => {
        runAtomicTransaction(
          (prev) => attemptToggleBusStop(prev, segmentId),
          () => {
            soundEngine.playUpgrade();
            notificationStore.push({
              type: "construction",
              title: "Bus Stop Updated",
              message: `Updated roadside bus stop on ${segmentId}`,
            });
          }
        );
      },
      onHoverBusStopPreview: setBusStopPreview,
      onMoveFacility: (fromRow, fromCol, toRow, toCol) => {
        runAtomicTransaction(
          (prev) => attemptMoveFacility(prev, fromRow, fromCol, toRow, toCol),
          () => {
            soundEngine.playBuild();
            notificationStore.push({
              type: "construction",
              title: "Building Relocated",
              message: `Moved facility from (${fromRow + 1},${fromCol + 1}) to (${toRow + 1},${toCol + 1})`,
            });
            setInteractionMode({ type: "inspect" });
            setMovePreview(null);
            setSelectedBlock({ row: toRow, col: toCol });
          }
        );
      },
      onHoverMovePreview: setMovePreview,
      initialGraphicsQuality: graphicsQualityRef.current,
      onGraphicsQualityChange: (mode, effective) => {
        setGraphicsQuality(mode);
        setEffectiveGraphicsQuality(effective);
      },
    });
    if (selectedBlockRef.current) {
      ctrl.setSelectedBlock(selectedBlockRef.current.row, selectedBlockRef.current.col);
    }
    ctrl.setPreviewTier?.(previewTierRef.current);
    ctrl.setZoningOverlay(zoningOverlayRef.current);
    ctrl.setInteractionMode(interactionModeRef.current);
    worldCtrlRef.current = ctrl;

    return () => {
      ctrl.setPreviewTier?.("region");
      ctrl.dispose();
      worldCtrlRef.current = null;
    };
  }, [save.activeRegionId]);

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

  function handleChangeInteractionMode(next: WorldInteractionMode) {
    setInteractionMode(next);
    if (next.type !== "inspect") {
      setSelectedBlock(null);
    } else {
      setRoadPreview(null);
      setAirportPreview(null);
      setBusStopPreview(null);
      setMovePreview(null);
    }
    if (next.type !== "build_airport") {
      setAirportPreview(null);
    }
    if (next.type !== "toggle_bus_stop") {
      setBusStopPreview(null);
    }
    if (next.type !== "move_building") {
      setMovePreview(null);
    }
  }

  useEffect(() => {
    worldCtrlRef.current?.setInteractionMode(interactionMode);
  }, [interactionMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.key === "r" || e.key === "R") && interactionModeRef.current.type === "build_airport") {
        const cur = interactionModeRef.current;
        const nextRot = ((cur.rotation + 1) % 4) as 0 | 1 | 2 | 3;
        setInteractionMode({ ...cur, rotation: nextRot });
        return;
      }

      if (e.key !== "Escape") return;
      if (roadPreviewRef.current?.startNode) {
        worldCtrlRef.current?.cancelRoadDraft();
      } else if (interactionModeRef.current.type !== "inspect") {
        setInteractionMode({ type: "inspect" });
        setRoadPreview(null);
        setAirportPreview(null);
        setBusStopPreview(null);
        setMovePreview(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const inspectedBlock = useMemo(() => {
    if (!selectedBlock) return null;
    return (
      activeRegion.grid.find(
        (b) => b.row === selectedBlock.row && b.col === selectedBlock.col
      ) ?? null
    );
  }, [activeRegion.grid, selectedBlock]);

  const debtCashKey = activeRegion.metrics.cash < 0 ? activeRegion.metrics.cash : 0;
  const cityAlerts = useMemo(
    () => deriveCityAlerts(activeRegion, 2),
    [
      activeRegion.services,
      activeRegion.workforce,
      activeRegion.roadNetwork,
      activeRegion.environment,
      activeRegion.factions,
      activeRegion.population,
      activeRegion.grid,
      debtCashKey,
    ]
  );

  const activeMissions = useMemo(
    () => activeRegion.missions.filter((m) => m.status === "active"),
    [activeRegion.missions]
  );

  const openContracts = useMemo(
    () => (activeRegion.contracts ?? []).filter((c) => !c.completed),
    [activeRegion.contracts]
  );

  const communityRequests = useMemo(
    () => evaluateCommunityRequests(activeRegion),
    [
      activeRegion.grid,
      activeRegion.services,
      activeRegion.environment,
      activeRegion.population,
      activeRegion.roadNetwork,
      activeRegion.communityRequests,
      activeRegion.dayCount,
      activeRegion.id,
    ]
  );

  const tutorialState = save.tutorialState ?? {
    stepIndex: 0,
    completed: false,
    dismissed: false,
    skippedSteps: [],
  };
  const tutorialVisible = !tutorialState.dismissed && !tutorialState.completed;

  function updateTutorialState(updater: (prev: NonNullable<LivingRealmSave["tutorialState"]>) => NonNullable<LivingRealmSave["tutorialState"]>) {
    setSave((prev) => {
      const current = prev.tutorialState ?? {
        stepIndex: 0,
        completed: false,
        dismissed: false,
        skippedSteps: [],
      };
      return {
        ...prev,
        tutorialState: updater(current),
        lastSavedAt: Date.now(),
      };
    });
  }

  function handleAdoptProject(project: TownProject) {
    setSave((prev) => {
      const reg = prev.regions[prev.activeRegionId];
      const existing = reg.townProjects ?? [];
      if (existing.some((p) => p.title === project.title && p.status === "active")) {
        return prev;
      }
      const nextReg = {
        ...reg,
        townProjects: reconcileTownProjects({
          ...reg,
          townProjects: [project, ...existing].slice(0, 6),
        }),
        townMemory: appendTownMemoryEntry(reg.townMemory, {
          day: reg.dayCount,
          kind: "project",
          summary: `Adopted project: ${project.title}`,
          detail: project.summary,
        }),
      };
      return {
        ...prev,
        regions: { ...prev.regions, [reg.id]: nextReg },
        lastSavedAt: Date.now(),
      };
    });
    setStatusNote(`Adopted plan: ${project.title}`);
  }

  function handleAbandonProject(projectId: string) {
    setSave((prev) => {
      const reg = prev.regions[prev.activeRegionId];
      const nextProjects = (reg.townProjects ?? []).map((p) =>
        p.id === projectId ? { ...p, status: "abandoned" as const } : p
      );
      return {
        ...prev,
        regions: {
          ...prev.regions,
          [reg.id]: { ...reg, townProjects: nextProjects },
        },
        lastSavedAt: Date.now(),
      };
    });
  }

  function handleRecordTownMemory(entry: Omit<TownMemoryEntry, "id" | "timestamp">) {
    setSave((prev) => {
      const reg = prev.regions[prev.activeRegionId];
      return {
        ...prev,
        regions: {
          ...prev.regions,
          [reg.id]: {
            ...reg,
            townMemory: appendTownMemoryEntry(reg.townMemory, entry),
          },
        },
        lastSavedAt: Date.now(),
      };
    });
    setStatusNote("Saved note to Town Memory");
  }

  function handleRecordAskHistory(item: AskTownConversationItem) {
    setSave((prev) => {
      const reg = prev.regions[prev.activeRegionId];
      if (!reg) return prev;
      const existing = reg.askTownHistory ?? [];
      const idx = existing.findIndex((e) => e.id === item.id);
      const updatedHistory =
        idx >= 0
          ? existing.map((e, i) => (i === idx ? item : e))
          : [item, ...existing];
      return {
        ...prev,
        regions: {
          ...prev.regions,
          [reg.id]: {
            ...reg,
            askTownHistory: updatedHistory.slice(0, 50),
          },
        },
        lastSavedAt: Date.now(),
      };
    });
  }

  function handleClearAskHistory() {
    setSave((prev) => {
      const reg = prev.regions[prev.activeRegionId];
      if (!reg) return prev;
      return {
        ...prev,
        regions: {
          ...prev.regions,
          [reg.id]: {
            ...reg,
            askTownHistory: [],
          },
        },
        lastSavedAt: Date.now(),
      };
    });
  }

  function openAskMyTownModal(initialPrompt?: string) {
    setAskTownInitialPrompt(initialPrompt);
    setMissionsOpen(false);
    setOverviewOpen(false);
    setChronicleOpen(false);
    setRequestsOpen(false);
    setAskTownOpen(true);
  }

  function handlePreviewPlacement(
    row: number,
    col: number,
    facility?: Exclude<FacilityType, "none">
  ) {
    setInteractionMode({ type: "inspect" });
    setSelectedBlock({ row, col });
    if (facility) {
      setSelectedBlueprint(facility);
    }
    worldCtrlRef.current?.focusBlock(row, col);
    setStatusNote(
      facility
        ? `Previewing ${FACILITY_CATALOG[facility].label} at (${row + 1},${col + 1})`
        : `Focused parcel (${row + 1},${col + 1})`
    );
  }

  function handleHireStaff() {
    runAtomicTransaction(
      (prev) => attemptHireStaff(prev),
      () => {
        soundEngine.playUpgrade();
        notificationStore.push({
          type: "success",
          title: "Staff Hired",
          message: "Recruited new municipal staff (+4 workers, +3 skilled)",
        });
      }
    );
  }

  function handleBuyBus() {
    runAtomicTransaction(
      (prev) => attemptBuyBus(prev),
      () => {
        soundEngine.playUpgrade();
        notificationStore.push({
          type: "success",
          title: "Transit Bus Added",
          message: "Commissioned a new municipal bus onto active routes",
        });
      }
    );
  }

  function handleUpgradeRoadBatch() {
    runAtomicTransaction(
      (prev) => attemptUpgradeRoadBatch(prev),
      () => {
        soundEngine.playRoadPave();
        notificationStore.push({
          type: "construction",
          title: "Corridors Upgraded",
          message: "Modernized connected street segments",
        });
      }
    );
  }

  function handleUpgradeFacilityAt(row: number, col: number) {
    setSelectedBlock({ row, col });
    runAtomicTransaction(
      (prev) => attemptUpgradeFacility(prev, row, col),
      () => {
        soundEngine.playUpgrade();
        notificationStore.push({
          type: "success",
          title: "Facility Upgraded",
          message: `Upgraded facility on parcel (${row + 1},${col + 1})`,
        });
      }
    );
  }

  function runAtomicTransaction(
    fn: (latestSave: LivingRealmSave) => { save: LivingRealmSave; ok: boolean; reason: string },
    onSuccess?: () => void
  ) {
    if (txLockRef.current) return;
    txLockRef.current = true;
    try {
      let outcomeReason = "";
      let wasOk = false;
      setSave((prev) => {
        const res = fn(prev);
        outcomeReason = res.reason;
        wasOk = res.ok;
        return res.ok ? res.save : prev;
      });
      queueMicrotask(() => {
        if (outcomeReason) setStatusNote(outcomeReason);
        if (wasOk) onSuccess?.();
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
      () => {
        soundEngine.playBuild();
        notificationStore.push({
          type: "construction",
          title: `${FACILITY_CATALOG[facility].label} Built`,
          message: `Finished construction on parcel (${targetRow + 1},${targetCol + 1})`,
        });
      }
    );
  }

  function handleUpgradeFacility() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptUpgradeFacility(prev, targetRow, targetCol),
      () => {
        soundEngine.playUpgrade();
        notificationStore.push({
          type: "success",
          title: "Facility Upgraded",
          message: `Upgraded facility on parcel (${targetRow + 1},${targetCol + 1})`,
        });
      }
    );
  }

  function handleDemolishParcel() {
    if (!inspectedBlock) return;
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction(
      (prev) => attemptDemolishFacility(prev, targetRow, targetCol),
      () => {
        soundEngine.playDemolish();
        notificationStore.push({
          type: "warning",
          title: "Parcel Cleared",
          message: `Demolished building on parcel (${targetRow + 1},${targetCol + 1})`,
        });
      }
    );
  }

  function handlePurchaseUpgrade(category: UpgradeCategory) {
    runAtomicTransaction(
      (prev) => attemptUpgradeDistrict(prev, category),
      () => {
        soundEngine.playUpgrade();
        notificationStore.push({
          type: "success",
          title: "District Upgraded",
          message: `Enhanced municipal ${category} level`,
        });
      }
    );
  }

  function handleCompleteContract(contractId: string) {
    runAtomicTransaction(
      (prev) => attemptCompleteContract(prev, contractId),
      () => {
        soundEngine.playCelebration();
        notificationStore.push({
          type: "success",
          title: "Inspection Complete",
          message: "Claimed municipal contract inspection reward",
        });
      }
    );
  }

  function handleClaimCommunityReward(requestId: string) {
    runAtomicTransaction(
      (prev) => claimCommunityReward(prev, requestId),
      () => {
        soundEngine.playCelebration();
        notificationStore.push({
          type: "success",
          title: "Community Request Fulfilled",
          message: "Delivered municipal petition with rewards and citizen goodwill",
        });
      }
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
      setStatusNote(
        `Open parcel (${vacant.row + 1},${vacant.col + 1}) in ${QUARTER_LABELS[vacant.quarter]}`
      );
    } else {
      setStatusNote("No open buildable parcels available at current tier");
    }
  }

  function handleSwitchRegion(regionId: RegionId) {
    const target = save.regions[regionId];
    if (!target || (!target.unlocked && !save.judgeDemoMode)) return;
    setSelectedBlock(null);
    setOverviewOpen(false);
    setAskTownOpen(false);
    setSave((prev) => ({ ...prev, activeRegionId: regionId }));
    setStatusNote(`Switched to ${target.name}`);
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
        setAskTownOpen(false);
        setStatusNote(`Loaded ${nextReg.name} (Cycle ${nextReg.dayCount})`);
      } else {
        setStatusNote("Invalid save file");
      }
    };
    reader.onerror = () => {
      setStatusNote("Unable to read selected save file");
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleResetRealm() {
    // 1. Create canonical starting save preserving the governor profile
    const fresh = createDefaultRealmSave(save.governor);
    const freshRegion = fresh.regions[fresh.activeRegionId];

    // 2. Immediately update React save state and persist canonical clean save to localStorage
    setSave(fresh);
    persistRealmSave(fresh);

    // 3. Clear all transient React state, tool previews, and close all drawers/modals
    setSelectedBlock(null);
    setMissionsOpen(false);
    setOverviewOpen(false);
    setAskTownOpen(false);
    setAskTownInitialPrompt(undefined);
    setChronicleOpen(false);
    setRequestsOpen(false);
    setZoningOverlay(false);
    setSelectedBlueprint("clinic");
    setPreviewTier("region");
    setInteractionMode({ type: "inspect" });
    setRoadPreview(null);
    setAirportPreview(null);
    setBusStopPreview(null);
    setMovePreview(null);
    setResetConfirmOpen(false);
    setStatusNote("City reset to beginning");

    // 4. Clear any active toast notifications
    notificationStore.clear();

    // 5. Guaranteed world & camera synchronization: cancel drafts -> update region -> reset camera to starting framing
    worldCtrlRef.current?.cancelRoadDraft();
    worldCtrlRef.current?.setZoningOverlay(false);
    worldCtrlRef.current?.setInteractionMode({ type: "inspect" });
    worldCtrlRef.current?.setPreviewTier?.("region");
    worldCtrlRef.current?.updateRegion(freshRegion);
    worldCtrlRef.current?.resetCamera?.();
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-stone-100 select-none">
      {/* Full-Bleed 3D City Viewport */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {/* Pointer-Isolated Minimal HUD Layer */}
      <div className="pointer-events-none absolute inset-0 z-20">
        <TopHudBar
          region={activeRegion}
          alerts={cityAlerts}
          activeMissionCount={activeMissions.length}
          zoningOverlay={zoningOverlay}
          missionsOpen={missionsOpen}
          overviewOpen={overviewOpen}
          requestsOpen={requestsOpen}
          askTownOpen={askTownOpen}
          tutorialVisible={tutorialVisible}
          demoMode={Boolean(save.judgeDemoMode)}
          isMuted={isMuted}
          communityRequestsCount={communityRequests.filter((r) => !r.claimed).length}
          onToggleZoning={() => setZoningOverlay((v) => !v)}
          onOpenAskTown={() => {
            if (askTownOpen) {
              setAskTownOpen(false);
            } else {
              openAskMyTownModal();
            }
          }}
          onToggleTutorial={() =>
            updateTutorialState((cur) => ({
              ...cur,
              dismissed: tutorialVisible,
              completed: tutorialVisible ? cur.completed : false,
            }))
          }
          onToggleMissions={() => {
            setAskTownOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setRequestsOpen(false);
            setMissionsOpen((o) => !o);
          }}
          onToggleOverview={() => {
            setMissionsOpen(false);
            setAskTownOpen(false);
            setChronicleOpen(false);
            setRequestsOpen(false);
            setOverviewOpen((o) => !o);
          }}
          onToggleRequests={() => {
            setMissionsOpen(false);
            setAskTownOpen(false);
            setChronicleOpen(false);
            setOverviewOpen(false);
            setRequestsOpen((o) => !o);
          }}
          onToggleSound={() => {
            const nextMuted = soundEngine.toggleMute();
            setIsMuted(nextMuted);
            setStatusNote(nextMuted ? "Audio muted" : "Audio unmuted");
          }}
          onOpenChronicle={() => {
            setMissionsOpen(false);
            setOverviewOpen(false);
            setAskTownOpen(false);
            setRequestsOpen(false);
            setChronicleOpen((o) => !o);
          }}
          onOpenAlertOverview={() => {
            setMissionsOpen(false);
            setAskTownOpen(false);
            setChronicleOpen(false);
            setRequestsOpen(false);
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
            demoMode={Boolean(save.judgeDemoMode)}
            onSelectBlueprint={setSelectedBlueprint}
            onBuild={handleBuildFacility}
            onUpgrade={handleUpgradeFacility}
            onStartMove={(row, col) => {
              handleChangeInteractionMode({ type: "move_building", fromRow: row, fromCol: col });
              setStatusNote(`Click an open connected parcel to move (${row + 1},${col + 1})`);
            }}
            onDemolish={handleDemolishParcel}
            onCompleteContract={handleCompleteContract}
            onFocusParcel={handleFocusParcel}
            onClose={() => setSelectedBlock(null)}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        ) : (
          interactionMode.type === "inspect" && (
            <div
              onPointerDown={stopCanvasPropagation}
              onPointerUp={stopCanvasPropagation}
              onWheel={stopCanvasPropagation}
              className="pointer-events-auto hidden lg:flex absolute bottom-14 2xl:bottom-3 left-3 items-center gap-3 rounded-xl bg-slate-950/90 border border-white/15 px-3.5 py-2 text-xs text-stone-300 shadow-lg"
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
          )
        )}

        {/* Unified Bottom Management Panel & Road/Airport Dock */}
        <BottomManagementPanel
          region={activeRegion}
          inspectedBlock={inspectedBlock}
          mode={interactionMode}
          roadPreview={roadPreview}
          airportPreview={airportPreview}
          busStopPreview={busStopPreview}
          movePreview={movePreview}
          demoMode={Boolean(save.judgeDemoMode)}
          regionalAirportCost={getAirportDirectCost(activeRegion, 1)}
          internationalAirportCost={getAirportDirectCost(activeRegion, 2)}
          onHireStaff={handleHireStaff}
          onBuyBus={handleBuyBus}
          onUpgradeRoadBatch={handleUpgradeRoadBatch}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onUpgradeFacilityAt={handleUpgradeFacilityAt}
          onFocusParcel={handleFocusParcel}
          onChangeMode={handleChangeInteractionMode}
          onCancelDraft={() => worldCtrlRef.current?.cancelRoadDraft()}
          stopCanvasPropagation={stopCanvasPropagation}
        />

        {/* Progressive Non-Blocking Tutorial Guide */}
        {tutorialVisible && !askTownOpen && !overviewOpen && (
          <TutorialOverlay
            stepIndex={tutorialState.stepIndex}
            onNext={() =>
              updateTutorialState((cur) => ({
                ...cur,
                stepIndex: Math.min(TUTORIAL_STEPS.length - 1, cur.stepIndex + 1),
              }))
            }
            onPrev={() =>
              updateTutorialState((cur) => ({
                ...cur,
                stepIndex: Math.max(0, cur.stepIndex - 1),
              }))
            }
            onSkipStep={(stepId) =>
              updateTutorialState((cur) => ({
                ...cur,
                skippedSteps: cur.skippedSteps.includes(stepId)
                  ? cur.skippedSteps
                  : [...cur.skippedSteps, stepId],
                stepIndex: Math.min(TUTORIAL_STEPS.length - 1, cur.stepIndex + 1),
              }))
            }
            onDismiss={() =>
              updateTutorialState((cur) => ({
                ...cur,
                dismissed: true,
                completed: cur.stepIndex >= TUTORIAL_STEPS.length - 1 ? true : cur.completed,
              }))
            }
            stopCanvasPropagation={stopCanvasPropagation}
          />
        )}

        {/* Quiet Bottom-Right Feedback & Camera Zoom */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-2"
        >
          {statusNote && (
            <div className="hidden sm:block rounded-xl bg-slate-950/90 border border-white/15 px-3 py-1.5 text-[11px] text-stone-200 shadow-lg max-w-[260px] truncate">
              {statusNote}
            </div>
          )}

          <div className="flex items-center rounded-xl bg-slate-950/90 border border-white/15 p-1 shadow-lg">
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
            className="pointer-events-auto fixed bottom-14 right-3 hidden xl:flex items-center gap-1 rounded-xl bg-slate-950/90 border border-white/15 px-2 py-1 text-[11px] text-stone-300 shadow-lg"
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
            onFocusVacantPlot={handleSelectVacantPlot}
            onFocusParcel={handleFocusParcel}
            onCompleteContract={handleCompleteContract}
            onOpenAskTown={(followUpTopic) => {
              setMissionsOpen(false);
              openAskMyTownModal(followUpTopic);
            }}
            onClose={() => setMissionsOpen(false)}
            stopCanvasPropagation={stopCanvasPropagation}
          />
        )}
      </div>

      {/* Separate City Overview Modal (Detailed Services, Workforce, Transit, Economy, Regions) */}
      {overviewOpen && (
        <CityOverviewModal
          save={save}
          region={activeRegion}
          graphicsQuality={graphicsQuality}
          effectiveGraphicsQuality={effectiveGraphicsQuality}
          onChangeGraphicsQuality={(mode) => {
            setGraphicsQuality(mode);
            worldCtrlRef.current?.setGraphicsQuality?.(mode);
          }}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onSwitchRegion={handleSwitchRegion}
          onToggleUnlimited={() =>
            setSave((prev) => ({ ...prev, judgeDemoMode: !prev.judgeDemoMode }))
          }
          onReplayTutorial={() =>
            updateTutorialState(() => ({
              stepIndex: 0,
              completed: false,
              dismissed: false,
              skippedSteps: [],
            }))
          }
          onExportSave={handleExportSave}
          onImportFile={handleImportFile}
          onResetRealm={() => setResetConfirmOpen(true)}
          onClose={() => setOverviewOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* City Reset Confirmation Dialog */}
      <ResetConfirmationModal
        isOpen={resetConfirmOpen}
        onConfirm={handleResetRealm}
        onCancel={() => setResetConfirmOpen(false)}
        stopCanvasPropagation={stopCanvasPropagation}
      />

      {/* Ask My Town Unified Advisor Modal */}
      {askTownOpen && (
        <AskMyTownModal
          region={activeRegion}
          initialPrompt={askTownInitialPrompt}
          demoMode={Boolean(save.judgeDemoMode)}
          onFocusParcel={handleFocusParcel}
          onPreviewPlacement={handlePreviewPlacement}
          onHireStaff={handleHireStaff}
          onBuyBus={handleBuyBus}
          onUpgradeRoads={handleUpgradeRoadBatch}
          onPurchaseUpgrade={handlePurchaseUpgrade}
          onUpgradeFacilityAt={handleUpgradeFacilityAt}
          onAdoptProject={handleAdoptProject}
          onAbandonProject={handleAbandonProject}
          onRecordTownMemory={handleRecordTownMemory}
          onRecordAskHistory={handleRecordAskHistory}
          onClearAskHistory={handleClearAskHistory}
          onClose={() => setAskTownOpen(false)}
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

      {/* Community Petitions & Requests Modal */}
      {requestsOpen && (
        <CommunityRequestsModal
          region={activeRegion}
          requests={communityRequests}
          onClaimReward={handleClaimCommunityReward}
          onFocusParcel={handleFocusParcel}
          onClose={() => setRequestsOpen(false)}
          stopCanvasPropagation={stopCanvasPropagation}
        />
      )}

      {/* Dynamic Notification Toast Queue */}
      <NotificationToastContainer stopCanvasPropagation={stopCanvasPropagation} />
    </div>
  );
}

export default App;
