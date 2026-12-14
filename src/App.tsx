import React, { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  buildFallbackDilemma,
  generateCouncilDilemma,
  type DilemmaOption,
  type GeneratedDilemma,
} from "./ai/dilemmaEngine";
import { ChronicleModal } from "./components/ChronicleModal";
import { CityOverviewModal } from "./components/CityOverviewModal";
import { MissionsDrawer } from "./components/MissionsDrawer";
import { ParcelDrawer } from "./components/ParcelDrawer";
import { TopHudBar } from "./components/TopHudBar";
import { WorldDirectorModal } from "./components/WorldDirectorModal";
import { deriveCityAlerts } from "./state/cityAlerts";
import {
  advanceDay,
  appendCouncilHistory,
  applyChronicleResolution,
  attemptCompleteContract,
  attemptConstructFacility,
  attemptDemolishFacility,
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
  FacilityType,
  FactionId,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";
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
  const [topicInput, setTopicInput] = useState<string>(
    "How can we improve residents' daily quality of life?"
  );
  const [focusAdvisor, setFocusAdvisor] = useState<FactionId | "all">("all");
  const [loadingDilemma, setLoadingDilemma] = useState<boolean>(false);

  // Contextual panels: closed by default so the 3D city is the primary focus.
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number } | null>(null);
  const [missionsOpen, setMissionsOpen] = useState<boolean>(false);
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
  const [chronicleOpen, setChronicleOpen] = useState<boolean>(false);

  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none">>("clinic");
  const [previewTier, setPreviewTier] = useState<PreviewTierOption>("region");
  const [statusNote, setStatusNote] = useState<string>("");

  const activeRegion = save.regions[save.activeRegionId];
  const activeRegionRef = useRef(activeRegion);
  const previewTierRef = useRef<PreviewTierOption>(previewTier);
  const zoningOverlayRef = useRef<boolean>(zoningOverlay);
  const selectedBlockRef = useRef(selectedBlock);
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
    if (!statusNote) return;
    const timer = window.setTimeout(() => setStatusNote(""), 4500);
    return () => window.clearTimeout(timer);
  }, [statusNote]);

  const quota = useMemo(() => refreshDailyQuota(save.quota), [save.quota]);
  const canAskToday = canAskDilemmaToday(save);
  const quotaLabel = save.judgeDemoMode
    ? "∞"
    : `${quota.questionsUsed}/${quota.maxQuestionsPerDay}`;

  const [dilemma, setDilemma] = useState<GeneratedDilemma>(() =>
    buildFallbackDilemma(topicInput, save.governor, activeRegion)
  );
  const [hasPendingDilemma, setHasPendingDilemma] = useState<boolean>(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);

  useEffect(() => {
    persistRealmSave(save);
  }, [save]);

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

  async function runDirectorQuery(
    promptOverride?: string,
    advisorOverride?: FactionId | "all"
  ) {
    const query = (promptOverride ?? topicInput).trim();
    const targetAdv = advisorOverride ?? focusAdvisor;
    if (!query || loadingDilemma) return;
    if (!canAskToday) {
      setStatusNote(
        `Daily Director limit reached (${quota.questionsUsed}/${quota.maxQuestionsPerDay})`
      );
      return;
    }

    if (promptOverride) setTopicInput(promptOverride);
    if (advisorOverride) setFocusAdvisor(advisorOverride);
    setLoadingDilemma(true);
    try {
      const next = await generateCouncilDilemma(query, save.governor, activeRegion, {
        focusAdvisor: targetAdv,
        conversationHistory: activeRegion.councilHistory ?? [],
      });
      setDilemma(next);
      setHasPendingDilemma(true);
      setMissionsOpen(false);
      setOverviewOpen(false);
      setChronicleOpen(false);
      setCouncilOpen(true);

      setSave((prev) => {
        const withHistory = appendCouncilHistory(prev, [
          {
            role: "governor",
            focusAdvisor: targetAdv,
            message: query,
            day: prev.regions[prev.activeRegionId].dayCount,
          },
          {
            role: "director",
            focusAdvisor: targetAdv,
            message: next.diagnosis,
            day: prev.regions[prev.activeRegionId].dayCount,
          },
        ]);
        if (withHistory.judgeDemoMode) return withHistory;
        const freshQuota = refreshDailyQuota(withHistory.quota);
        return {
          ...withHistory,
          quota: {
            ...freshQuota,
            questionsUsed: Math.min(
              freshQuota.maxQuestionsPerDay,
              freshQuota.questionsUsed + 1
            ),
          },
        };
      });
    } finally {
      setLoadingDilemma(false);
    }
  }

  function handleAskCouncil(e: React.FormEvent) {
    e.preventDefault();
    void runDirectorQuery();
  }

  function handleResolveOption(option: DilemmaOption) {
    if (!canAskToday && !hasPendingDilemma) return;

    const monumentTarget = selectedBlock ?? { row: 4, col: 6 };
    const monument = option.erectsMonument
      ? {
          id: `mon_${Date.now()}`,
          title: option.erectsMonument.title,
          inscription: option.erectsMonument.inscription,
          row: monumentTarget.row,
          col: monumentTarget.col,
        }
      : undefined;

    setSave((prev) => {
      const resolved = applyChronicleResolution(
        prev,
        {
          question: dilemma.question,
          chosenStance: `${option.id}: ${option.stanceLabel}`,
          advisorPushback: option.advisorPushback,
          consequenceSummary: option.consequenceSummary,
          pillarDelta: option.pillarDelta,
          factionDelta: option.factionDelta,
          commands: option.commands,
          erectedMonument: monument,
        },
        false
      );
      return appendCouncilHistory(resolved, [
        {
          role: "governor",
          focusAdvisor: dilemma.focusAdvisor,
          message: `Enacted ${option.id}: ${option.stanceLabel}`,
          day: resolved.regions[resolved.activeRegionId].dayCount,
        },
      ]);
    });
    setStatusNote(`Applied: ${option.stanceLabel}`);
    setCouncilOpen(false);
    setHasPendingDilemma(false);
  }

  function handleIndependentDismiss() {
    setSave((prev) =>
      applyChronicleResolution(
        prev,
        {
          question: dilemma.question,
          chosenStance: "Independent Governance (Declined All Proposals)",
          advisorPushback: "All three advisors noted your refusal to adopt their templates.",
          consequenceSummary: "Maintained current policy without accepting faction conditions.",
          pillarDelta: { trust: 1 },
          factionDelta: { guild: -1, commons: -1, directorate: -1 },
        },
        false
      )
    );
    setStatusNote("Decided independently");
    setCouncilOpen(false);
    setHasPendingDilemma(false);
  }

  function handleAdvanceDay() {
    setSave((prev) => advanceDay(prev));
    setStatusNote(`Advanced to Day ${activeRegion.dayCount + 1}`);
  }

  function runAtomicTransaction(
    fn: (latestSave: LivingRealmSave) => { save: LivingRealmSave; ok: boolean; reason: string }
  ) {
    if (txLockRef.current) return;
    txLockRef.current = true;
    try {
      let outcomeReason = "";
      setSave((prev) => {
        const res = fn(prev);
        outcomeReason = res.reason;
        return res.ok ? res.save : prev;
      });
      queueMicrotask(() => {
        if (outcomeReason) setStatusNote(outcomeReason);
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
    setSave((prev) => ({ ...prev, activeRegionId: regionId }));
    setDilemma(
      buildFallbackDilemma(
        `What is the priority in ${target.name} today?`,
        save.governor,
        target,
        { focusAdvisor: "all", conversationHistory: target.councilHistory ?? [] }
      )
    );
    setHasPendingDilemma(false);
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
        setDilemma(
          buildFallbackDilemma(topicInput, imported.governor, nextReg, {
            focusAdvisor: "all",
            conversationHistory: nextReg.councilHistory ?? [],
          })
        );
        setHasPendingDilemma(false);
        setStatusNote(`Loaded ${nextReg.name} (Day ${nextReg.dayCount})`);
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
    const fresh = createDefaultRealmSave(save.governor);
    setSave(fresh);
    setSelectedBlock(null);
    setOverviewOpen(false);
    setDilemma(buildFallbackDilemma(topicInput, fresh.governor, fresh.regions.sunlit_valley));
    setHasPendingDilemma(false);
    setStatusNote("City reset");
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
          quotaLabel={quotaLabel}
          activeMissionCount={activeMissions.length}
          zoningOverlay={zoningOverlay}
          missionsOpen={missionsOpen}
          overviewOpen={overviewOpen}
          onToggleZoning={() => setZoningOverlay((v) => !v)}
          onOpenDirector={() => {
            setMissionsOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setCouncilOpen((o) => !o);
          }}
          onToggleMissions={() => {
            setCouncilOpen(false);
            setOverviewOpen(false);
            setChronicleOpen(false);
            setMissionsOpen((o) => !o);
          }}
          onToggleOverview={() => {
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
            setOverviewOpen((o) => !o);
          }}
          onOpenChronicle={() => {
            setMissionsOpen(false);
            setOverviewOpen(false);
            setCouncilOpen(false);
            setChronicleOpen((o) => !o);
          }}
          onAdvanceDay={handleAdvanceDay}
          onOpenAlertOverview={() => {
            setMissionsOpen(false);
            setCouncilOpen(false);
            setChronicleOpen(false);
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
            className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-3 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/12 px-3.5 py-2 text-xs text-stone-300 shadow-lg"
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

        {/* Quiet Bottom-Right Feedback & Camera Zoom */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-2"
        >
          {statusNote && (
            <div className="hidden sm:block rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/12 px-3 py-1.5 text-[11px] text-stone-200 shadow-lg max-w-[280px] truncate">
              {statusNote}
            </div>
          )}

          <div className="flex items-center rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/12 p-1 shadow-lg">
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
            className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 hidden xl:flex items-center gap-1 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/12 px-2 py-1 text-[11px] text-stone-300 shadow-lg"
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
            loadingDilemma={loadingDilemma}
            onFocusVacantPlot={handleSelectVacantPlot}
            onFocusParcel={handleFocusParcel}
            onCompleteContract={handleCompleteContract}
            onOpenDirector={(followUpTopic) => {
              setMissionsOpen(false);
              if (followUpTopic) {
                void runDirectorQuery(followUpTopic, "all");
              } else {
                setCouncilOpen(true);
              }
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

      {/* World Director Modal */}
      {councilOpen && (
        <WorldDirectorModal
          region={activeRegion}
          dilemma={dilemma}
          topicInput={topicInput}
          focusAdvisor={focusAdvisor}
          loadingDilemma={loadingDilemma}
          canAskToday={canAskToday}
          hasPendingDilemma={hasPendingDilemma}
          onChangeTopic={setTopicInput}
          onChangeFocusAdvisor={setFocusAdvisor}
          onSubmitQuery={handleAskCouncil}
          onRunQuickPrompt={(prompt) => void runDirectorQuery(prompt)}
          onResolveOption={handleResolveOption}
          onIndependentDismiss={handleIndependentDismiss}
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
