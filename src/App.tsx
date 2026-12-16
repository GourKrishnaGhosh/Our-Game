import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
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
import { CommunityRequestsPanel } from "./components/CommunityRequestsPanel";
import { TopHudBar } from "./components/TopHudBar";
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
  computeCityEconomySummary,
  createDefaultRealmSave,
  exportRealmSaveJson,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
} from "./state/cityStore";
import type {
  FacilityType,
  JudgeShowcaseTierId,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";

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

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());
  // Contextual panels: closed by default so the 3D city is the primary focus.
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number } | null>(null);
  const [missionsOpen, setMissionsOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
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
    worldCtrlRef.current?.focusBlock(row, col);
    setSelectedBlock({ row, col });
    setCouncilOpen(true);
    pushNotification("Community Requests", {
      detail: "Check what your residents would like you to build next.",
      tone: "neutral",
    });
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
    applySaveMutation((prev) => ({ ...prev, activeRegionId: regionId }));
    const switchQuestion = `What is the priority in ${target.name} today?`;pushNotification(`Switched to ${target.name}`, {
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
        setOverviewOpen(false);pushNotification(`Loaded ${nextReg.name}`, {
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
    setOverviewOpen(false);pushNotification("Realm Reset", {
      detail: "Sunlit Valley initialized on Day 1.",
      tone: "neutral",
    });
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
          councilOpen={councilOpen}
          judgeMenuOpen={judgeMenuOpen}
          sfxMuted={sfxMuted}
          onToggleMute={() => setSfxMuted(soundEngine.toggleMute())}
          onToggleJudgeMenu={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setCouncilOpen(false);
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
            setJudgeMenuOpen(false);
            setCouncilOpen((o) => !o);
          }}
          onToggleMissions={() => {
            soundEngine.playClick();
            setCouncilOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setJudgeMenuOpen(false);
            setMissionsOpen((o) => !o);
          }}
          onToggleOverview={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setJudgeMenuOpen(false);
            setOverviewOpen((o) => !o);
          }}
          onOpenChronicle={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setOverviewOpen(false);
            setCouncilOpen(false);
            setJudgeMenuOpen(false);
            setChronicleOpen((o) => !o);
          }}
          onAdvanceDay={handleAdvanceDay}
          onOpenAlertOverview={() => {
            soundEngine.playClick();
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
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
        {!councilOpen && (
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
            canAskToday={true}
            loadingDilemma={false}
            onFocusVacantPlot={handleSelectVacantPlot}
            onFocusParcel={handleFocusParcel}
            onCompleteContract={handleCompleteContract}
            onOpenDirector={() => {
              setMissionsOpen(false);
              setCouncilOpen(true);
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
