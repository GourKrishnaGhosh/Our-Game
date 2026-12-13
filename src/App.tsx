import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpCircle,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Crosshair,
  Grid3x3,
  Minus,
  Plus,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import {
  buildFallbackDilemma,
  generateCouncilDilemma,
  type DilemmaOption,
  type GeneratedDilemma,
} from "./ai/dilemmaEngine";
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
  computeServicesFromGrid,
  createDefaultRealmSave,
  evaluateParcelInfrastructure,
  exportRealmSaveJson,
  FACILITY_CATALOG,
  getDistrictUpgradeValidation,
  getFacilityLevelStats,
  getMissionProgress,
  getParcelProgressionBadge,
  importRealmSaveJson,
  loadRealmSave,
  MAX_BUILDING_LEVEL,
  persistRealmSave,
  refreshDailyQuota,
  validateFacilityConstruction,
  validateFacilityUpgrade,
} from "./state/cityStore";
import type {
  BuildingLevel,
  FacilityCategory,
  FacilityType,
  FactionId,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";
import type { PreviewTierOption } from "./world/PrototypePreviewControl";

const REGION_ORDER: RegionId[] = [
  "sunlit_valley",
  "coastal_harbor",
  "alpine_hub",
  "arid_oasis",
];

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Commercial",
  residential_ne: "NE Residential",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit & Craft",
  outskirts: "Outskirts",
};

const PREVIEW_TIER_OPTIONS: Array<{ label: string; value: PreviewTierOption }> = [
  { label: "Region Tier", value: "region" },
  { label: "T1 (6×6)", value: 1 },
  { label: "T2 (8×8)", value: 2 },
  { label: "T3 (10×10)", value: 3 },
  { label: "T4 (12×12)", value: 4 },
];

const BUILDABLE_FACILITIES: Array<Exclude<FacilityType, "none">> = [
  "clinic",
  "school",
  "housing",
  "park",
  "market",
  "workshop",
  "water_plant",
  "solar_array",
  "recycling",
  "transit_hub",
];

const CATEGORY_FILTERS: Array<{ id: "all" | FacilityCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "civic", label: "Civic" },
  { id: "utilities", label: "Utilities" },
  { id: "economy", label: "Economy" },
  { id: "housing", label: "Housing" },
];

const QUICK_PROMPTS = [
  "How can I improve the quality of life in this town?",
  "Why is pollution rising and what can we do?",
  "How should we upgrade infrastructure, schools, and transit safely?",
];

const UPGRADE_HINTS: Record<UpgradeCategory, string> = {
  infrastructure: "Mains +18 W/P · Unlocks L2/L3 buildings",
  transit: "Bus/Tram fleet · +Capacity & fare revenue",
  workers: "Training · Raises skilled workforce share",
};

function stopCanvasPropagation(e: React.SyntheticEvent) {
  e.stopPropagation();
}

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());
  const [topicInput, setTopicInput] = useState<string>(
    "How can I improve the quality of life in this town?"
  );
  const [focusAdvisor, setFocusAdvisor] = useState<FactionId | "all">("all");
  const [loadingDilemma, setLoadingDilemma] = useState<boolean>(false);
  const [menuPage, setMenuPage] = useState<1 | 2>(2);
  const [menuOpen, setMenuOpen] = useState<boolean>(true);
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
  const [chronicleOpen, setChronicleOpen] = useState<boolean>(false);
  const [builderOpen, setBuilderOpen] = useState<boolean>(true);
  const [zoningOverlay, setZoningOverlay] = useState<boolean>(false);
  const [facilityFilter, setFacilityFilter] = useState<"all" | FacilityCategory>("all");
  const [selectedBlueprint, setSelectedBlueprint] =
    useState<Exclude<FacilityType, "none">>("clinic");
  const [previewTier, setPreviewTier] = useState<PreviewTierOption>("region");
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number }>({
    row: 4,
    col: 6,
  });
  const [statusNote, setStatusNote] = useState<string>("Auto-saved");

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

  const quota = useMemo(() => refreshDailyQuota(save.quota), [save.quota]);
  const canAskToday = canAskDilemmaToday(save);

  const [dilemma, setDilemma] = useState<GeneratedDilemma>(() =>
    buildFallbackDilemma(topicInput, save.governor, activeRegion)
  );
  const [hasPendingDilemma, setHasPendingDilemma] = useState<boolean>(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    persistRealmSave(save);
  }, [save]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const ctrl = createCityWorld(host, activeRegionRef.current, {
      onSelectBlock: (row, col) => {
        setSelectedBlock({ row, col });
        setBuilderOpen(true);
        const currentReg = activeRegionRef.current;
        const blk =
          currentReg.grid[row * 12 + col] ??
          currentReg.grid.find((b) => b.row === row && b.col === col);
        if (blk) {
          const facLabel =
            blk.facility && blk.facility !== "none"
              ? `${FACILITY_CATALOG[blk.facility].label} L${blk.facilityLevel ?? 1}`
              : blk.unlocked
                ? "Vacant Parcel"
                : "Locked Outskirts";
          setStatusNote(
            `${QUARTER_LABELS[blk.quarter]} (${row + 1},${col + 1}) · ${facLabel}`
          );
        }
      },
    });
    ctrl.setSelectedBlock(selectedBlockRef.current.row, selectedBlockRef.current.col);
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
    worldCtrlRef.current?.setSelectedBlock(selectedBlock.row, selectedBlock.col);
  }, [selectedBlock]);

  useEffect(() => {
    worldCtrlRef.current?.setZoningOverlay(zoningOverlay);
  }, [zoningOverlay]);

  const inspectedBlock = useMemo(() => {
    return (
      activeRegion.grid.find(
        (b) => b.row === selectedBlock.row && b.col === selectedBlock.col
      ) ?? activeRegion.grid[0]
    );
  }, [activeRegion.grid, selectedBlock]);

  const services = useMemo(
    () =>
      activeRegion.services ??
      computeServicesFromGrid(
        activeRegion.grid,
        activeRegion.population.total,
        activeRegion.upgrades.infrastructure
      ),
    [activeRegion]
  );

  const parcelReport = useMemo(
    () => evaluateParcelInfrastructure(activeRegion, inspectedBlock),
    [activeRegion, inspectedBlock]
  );

  const parcelBadge = useMemo(
    () => getParcelProgressionBadge(activeRegion, inspectedBlock),
    [activeRegion, inspectedBlock]
  );

  const upgradeValidation = useMemo(
    () => validateFacilityUpgrade(activeRegion, inspectedBlock),
    [activeRegion, inspectedBlock]
  );

  const filteredFacilities = useMemo(() => {
    if (facilityFilter === "all") return BUILDABLE_FACILITIES;
    return BUILDABLE_FACILITIES.filter(
      (id) => FACILITY_CATALOG[id].category === facilityFilter
    );
  }, [facilityFilter]);

  const activeBlueprintSpec = FACILITY_CATALOG[selectedBlueprint];
  const blueprintValidation = useMemo(
    () => validateFacilityConstruction(activeRegion, inspectedBlock, selectedBlueprint),
    [activeRegion, inspectedBlock, selectedBlueprint]
  );

  const activeMissions = useMemo(
    () => activeRegion.missions.filter((m) => m.status === "active"),
    [activeRegion.missions]
  );
  const completedMissions = useMemo(
    () => activeRegion.missions.filter((m) => m.status === "completed"),
    [activeRegion.missions]
  );
  const failedMissionsCount = useMemo(
    () => activeRegion.missions.filter((m) => m.status === "failed").length,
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
        `Daily Director quota reached (${quota.questionsUsed}/${quota.maxQuestionsPerDay})`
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

    const monument = option.erectsMonument
      ? {
          id: `mon_${Date.now()}`,
          title: option.erectsMonument.title,
          inscription: option.erectsMonument.inscription,
          row: inspectedBlock.row,
          col: inspectedBlock.col,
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
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) =>
      attemptConstructFacility(prev, targetRow, targetCol, facility)
    );
  }

  function handleUpgradeFacility() {
    const targetRow = inspectedBlock.row;
    const targetCol = inspectedBlock.col;
    runAtomicTransaction((prev) => attemptUpgradeFacility(prev, targetRow, targetCol));
  }

  function handleDemolishParcel() {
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
      setBuilderOpen(true);
      setStatusNote(
        `Focused vacant parcel (${vacant.row + 1},${vacant.col + 1}) in ${QUARTER_LABELS[vacant.quarter]}`
      );
    }
  }

  function handleSwitchRegion(regionId: RegionId) {
    const target = save.regions[regionId];
    if (!target || (!target.unlocked && !save.judgeDemoMode)) return;
    setSelectedBlock({ row: 4, col: 6 });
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
        setSave(imported);
        setStatusNote("Save imported");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleResetRealm() {
    const fresh = createDefaultRealmSave(save.governor);
    setSave(fresh);
    setSelectedBlock({ row: 4, col: 6 });
    setDilemma(buildFallbackDilemma(topicInput, fresh.governor, fresh.regions.sunlit_valley));
    setStatusNote("Realm reset");
  }

  const activeResistances = (["guild", "commons", "directorate"] as FactionId[])
    .map((id) => activeRegion.factions[id])
    .filter((f) => f.resistance !== "none");

  const env = activeRegion.environment;
  const pop = activeRegion.population;
  const wf = activeRegion.workforce;
  const tr = activeRegion.transit;
  const occupiedSpec =
    inspectedBlock.facility !== "none"
      ? FACILITY_CATALOG[inspectedBlock.facility]
      : null;
  const occupiedLevel: BuildingLevel = inspectedBlock.facilityLevel ?? 1;
  const occupiedStats =
    inspectedBlock.facility !== "none"
      ? getFacilityLevelStats(inspectedBlock.facility, occupiedLevel)
      : null;
  const nextLevelStats =
    inspectedBlock.facility !== "none" && upgradeValidation.nextLevel
      ? getFacilityLevelStats(inspectedBlock.facility, upgradeValidation.nextLevel)
      : null;

  const badgeTone =
    parcelBadge.badge === "Available" || parcelBadge.badge === "Fully Upgraded"
      ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
      : parcelBadge.badge === "Upgradeable"
        ? "bg-sky-500/20 text-sky-200 border-sky-400/40"
        : parcelBadge.badge === "Understaffed"
          ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
          : "bg-slate-700/80 text-stone-200 border-white/20";

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-stone-100 select-none">
      {/* Full-Bleed 3D City Viewport */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {/* Pointer-Isolated HUD Layer (never leaks clicks or drags to WebGL) */}
      <div className="pointer-events-none absolute inset-0 z-20">
        {/* Top-Left HUD: Authoritative Metrics, Population, Services & Environment */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute top-3 left-3 rounded-xl bg-slate-950/[0.94] border border-white/15 px-3.5 py-2 shadow-xl space-y-1 max-w-[min(660px,calc(100vw-24px))] tabular-nums"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold tracking-wide">
            <span className="text-amber-300 font-bold">
              {activeRegion.name} · Day {activeRegion.dayCount} · Tier {activeRegion.tier}
            </span>
            <span
              className={
                activeRegion.metrics.cash < 0
                  ? "text-rose-300 font-bold"
                  : "text-emerald-300 font-bold"
              }
            >
              {activeRegion.metrics.cash < 0
                ? `Debt -$${Math.abs(activeRegion.metrics.cash).toLocaleString()}`
                : `Cash $${activeRegion.metrics.cash.toLocaleString()}`}
            </span>
            <span className="text-amber-200">Rep {activeRegion.metrics.reputation}</span>
            <span className="text-stone-200">Mom {activeRegion.metrics.momentum}%</span>
            <span className="text-sky-200">Stab {activeRegion.metrics.stability}%</span>
            <span className="text-teal-200">Trust {activeRegion.metrics.trust}%</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-stone-300">
            <span className="flex items-center gap-1 text-stone-100">
              <Users className="w-3 h-3 text-sky-300 shrink-0" />
              Pop {pop.total}/{pop.housingCapacity} ({pop.employed} emp · {wf?.workerEfficiency ?? 100}% staff)
            </span>
            <span aria-hidden="true" className="text-stone-600">·</span>
            <span className={env.publicHealth < 50 ? "text-rose-300 font-semibold" : "text-emerald-200"}>
              Health {env.publicHealth}%
            </span>
            <span className={services.healthcareCoverage < 55 ? "text-amber-300" : "text-stone-300"}>
              Care {services.healthcareCoverage}%
            </span>
            <span className={services.educationCoverage < 55 ? "text-amber-300" : "text-stone-300"}>
              Edu {services.educationCoverage}%
            </span>
            <span aria-hidden="true" className="text-stone-600">·</span>
            <span className={services.waterSupply < services.waterDemand ? "text-rose-300 font-semibold" : "text-sky-200"}>
              Water {services.waterDemand}/{services.waterSupply} ({env.waterSecurity}%)
            </span>
            <span className={services.powerSupply < services.powerDemand ? "text-rose-300 font-semibold" : "text-amber-200"}>
              Power {services.powerDemand}/{services.powerSupply} ({env.energySecurity}%)
            </span>
            <span className={env.pollution >= 55 ? "text-amber-300 font-semibold" : "text-stone-300"}>
              Smog {env.pollution}%
            </span>
            <span className="flex items-center gap-1 capitalize text-amber-100">
              {env.weather === "clear" || env.weather === "heatwave" ? (
                <Sun className="w-3 h-3 text-amber-300 shrink-0" />
              ) : (
                <CloudRain className="w-3 h-3 text-sky-300 shrink-0" />
              )}
              {env.weather}
            </span>
          </div>
        </div>

        {/* Top-Right HUD: Zoning Grid Toggle + World Director + Advance Day + Chronicle */}
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="pointer-events-auto absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2 max-w-[calc(100vw-24px)]"
        >
          <button
            type="button"
            onClick={() => setZoningOverlay((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold shadow-lg transition whitespace-nowrap shrink-0 ${
              zoningOverlay
                ? "bg-sky-500 border-sky-300 text-slate-950 font-bold"
                : "bg-slate-950/[0.94] hover:bg-slate-900 border-white/15 text-stone-100"
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" />
            <span>{zoningOverlay ? "Zoning Grid: ON" : "Zoning Grid"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCouncilOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-[11px] font-bold shadow-lg transition whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              World Director ({save.judgeDemoMode ? "∞" : `${quota.questionsUsed}/${quota.maxQuestionsPerDay}`})
            </span>
          </button>

          <button
            type="button"
            onClick={handleAdvanceDay}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-[11px] font-bold shadow-lg transition whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Advance Day</span>
          </button>

          <button
            type="button"
            onClick={() => setChronicleOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-xl bg-slate-950/[0.94] hover:bg-slate-900 border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-stone-100 shadow-lg transition whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-200" />
            <span>Chronicle ({activeRegion.chronicle.length})</span>
          </button>

          <div className="hidden xl:block rounded-xl bg-slate-950/[0.92] border border-white/15 px-3 py-1.5 text-[11px] font-medium text-stone-300 shadow-lg max-w-[260px] truncate">
            {statusNote}
          </div>
        </div>

        {/* Dev-Only Spatial Prototype Tier Preview Bar */}
        {import.meta.env.DEV && (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto fixed bottom-3.5 left-1/2 -translate-x-1/2 hidden lg:flex items-center gap-1.5 rounded-xl bg-slate-950/[0.94] border border-white/20 px-2.5 py-1.5 text-[11px] font-semibold text-stone-100 shadow-2xl"
          >
            <span className="text-amber-300 mr-1 whitespace-nowrap">Proto Tier:</span>
            {PREVIEW_TIER_OPTIONS.map((opt) => {
              const active = previewTier === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setPreviewTier(opt.value)}
                  className={`px-2 py-1 rounded-lg border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-emerald-600 border-emerald-400 text-white"
                      : "bg-white/10 border-white/15 text-stone-200 hover:bg-white/15"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom-Left Parcel Inspector & Facility Construction Workbench */}
        {builderOpen ? (
          <div
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto absolute bottom-3 left-3 w-[362px] max-w-[calc(100vw-24px)] rounded-2xl bg-slate-950/[0.95] border border-white/15 p-3 shadow-2xl text-xs space-y-2.5 tabular-nums max-h-[calc(100vh-110px)] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-amber-200 min-w-0">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Parcel ({inspectedBlock.row + 1},{inspectedBlock.col + 1}) · {QUARTER_LABELS[inspectedBlock.quarter]}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => worldCtrlRef.current?.focusBlock(inspectedBlock.row, inspectedBlock.col)}
                  className="flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200 whitespace-nowrap"
                  title="Focus camera on selected parcel"
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderOpen(false)}
                  className="text-[10px] text-stone-400 hover:text-white whitespace-nowrap"
                >
                  Hide
                </button>
              </div>
            </div>

            {/* Land Status, Progression Badge & Nearby Infrastructure Assessment */}
            <div className="rounded-xl bg-slate-900 border border-white/10 p-2 space-y-1 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-100 truncate">
                  {inspectedBlock.quarter === "civic_square"
                    ? "Central Town Square (Protected)"
                    : !inspectedBlock.unlocked
                      ? `Locked Land (Tier ${parcelReport.requiredTier})`
                      : occupiedSpec
                        ? `${occupiedSpec.label} (Level ${occupiedLevel}/${MAX_BUILDING_LEVEL})`
                        : "Vacant Parcel · Ready"}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wide shrink-0 ${badgeTone}`}
                >
                  {parcelBadge.badge}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[10px] text-stone-300">
                <span className="truncate">{parcelBadge.detail}</span>
                <button
                  type="button"
                  onClick={() => handleSelectVacantPlot()}
                  className="text-sky-300 hover:underline whitespace-nowrap shrink-0"
                >
                  Find Vacant
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-300">
                <span>Road: {parcelReport.roadTier}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    parcelReport.utilityStatus === "Deficit"
                      ? "text-rose-300 font-semibold"
                      : parcelReport.utilityStatus === "Strained"
                        ? "text-amber-300"
                        : "text-emerald-300"
                  }
                >
                  Utilities: {parcelReport.utilityStatus} ({parcelReport.waterSurplus >= 0 ? `+${parcelReport.waterSurplus}` : parcelReport.waterSurplus} W,{" "}
                  {parcelReport.powerSurplus >= 0 ? `+${parcelReport.powerSurplus}` : parcelReport.powerSurplus} P)
                </span>
              </div>

              {parcelReport.synergyNotes.length > 0 && (
                <div className="text-[10px] text-stone-400">
                  {parcelReport.synergyNotes[0]}
                  {parcelReport.nearbyFacilities.length > 0 &&
                    ` · Nearby: ${Array.from(
                      new Set(parcelReport.nearbyFacilities.map((f) => f.label))
                    )
                      .slice(0, 3)
                      .join(", ")}`}
                </div>
              )}
            </div>

            {/* Active Contract Callout on Selected Parcel */}
            {openContracts
              .filter(
                (c) => c.row === inspectedBlock.row && c.col === inspectedBlock.col
              )
              .map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl bg-amber-950/60 border border-amber-400/40 p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-200 text-[11px]">{c.title}</span>
                    <span className="text-[10px] text-emerald-300 font-semibold shrink-0">
                      +${c.cashReward} · +{c.reputationReward} Rep
                    </span>
                  </div>
                  <p className="text-[10px] text-stone-300">{c.description}</p>
                  <button
                    type="button"
                    onClick={() => handleCompleteContract(c.id)}
                    className="w-full py-1 px-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px]"
                  >
                    Complete Civic Inspection
                  </button>
                </div>
              ))}

            {/* Occupied Parcel Details, Level Progression & Redevelopment */}
            {inspectedBlock.unlocked &&
              inspectedBlock.quarter !== "civic_square" &&
              occupiedSpec &&
              occupiedStats && (
                <div className="rounded-xl bg-slate-900 border border-white/10 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-100">
                      {occupiedSpec.label} · Level {occupiedLevel}
                    </span>
                    <span className="text-[10px] text-stone-300">
                      {occupiedStats.dailyRevenue > 0 ? `+$${occupiedStats.dailyRevenue}/d · ` : ""}
                      Upkeep -${occupiedStats.dailyUpkeep}/d
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-snug">{occupiedSpec.purpose}</p>
                  <div className="text-[10px] text-emerald-300 leading-snug">
                    {occupiedStats.housingBonus > 0 && `+${occupiedStats.housingBonus} Housing · `}
                    {occupiedStats.jobsBonus > 0 && `+${occupiedStats.jobsBonus} Jobs · `}
                    {occupiedStats.healthcareCapacity > 0 && `+${occupiedStats.healthcareCapacity} Care · `}
                    {occupiedStats.educationCapacity > 0 && `+${occupiedStats.educationCapacity} Edu · `}
                    {occupiedStats.waterSupply > 0 && `+${occupiedStats.waterSupply} Water · `}
                    {occupiedStats.powerSupply > 0 && `+${occupiedStats.powerSupply} Power · `}
                    Staff Req: {occupiedStats.requiredWorkers} ({occupiedStats.requiredSkilledWorkers} skilled)
                  </div>

                  {/* Building Upgrade Box */}
                  <div className="rounded-lg bg-slate-950 border border-white/10 p-2 space-y-1.5">
                    {upgradeValidation.nextLevel && nextLevelStats ? (
                      <>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-sky-200">
                            Upgrade to Level {upgradeValidation.nextLevel}
                          </span>
                          <span className="text-amber-200 font-semibold">
                            Cost ${upgradeValidation.cost} · Req Infra L{upgradeValidation.requiredInfraLevel}
                          </span>
                        </div>
                        <div className="text-[10px] text-stone-400">
                          Next output: {nextLevelStats.dailyRevenue > 0 ? `+$${nextLevelStats.dailyRevenue}/d · ` : ""}
                          Upkeep -${nextLevelStats.dailyUpkeep}/d · Staff {nextLevelStats.requiredWorkers} ({nextLevelStats.requiredSkilledWorkers} skilled)
                        </div>
                        {!upgradeValidation.permitted && upgradeValidation.reason && (
                          <div className="text-[10px] text-rose-300 font-semibold">
                            {upgradeValidation.reason}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!upgradeValidation.permitted}
                          onClick={handleUpgradeFacility}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-bold text-[11px] transition"
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          <span>
                            {upgradeValidation.permitted
                              ? `Upgrade to Level ${upgradeValidation.nextLevel} ($${upgradeValidation.cost})`
                              : upgradeValidation.status === "locked_prereq"
                                ? `Locked (Need Infra L${upgradeValidation.requiredInfraLevel})`
                                : "Upgrade Blocked"}
                          </span>
                        </button>
                      </>
                    ) : (
                      <div className="text-[10px] text-emerald-300 font-semibold text-center py-0.5">
                        Fully Upgraded · Maximum Level {MAX_BUILDING_LEVEL} Reached
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDemolishParcel}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/30 text-rose-200 font-semibold text-[11px] transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      Demolish & Clear (Reverses Stats · Salvage)
                    </span>
                  </button>
                </div>
              )}

            {/* Vacant Parcel Construction Catalog & Blueprint Validator */}
            {inspectedBlock.unlocked &&
              inspectedBlock.quarter !== "civic_square" &&
              !occupiedSpec && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-white/10 overflow-x-auto">
                    {CATEGORY_FILTERS.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFacilityFilter(cat.id)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition whitespace-nowrap shrink-0 ${
                          facilityFilter === cat.id
                            ? "bg-amber-400 text-slate-950"
                            : "text-stone-300 hover:text-white hover:bg-white/15"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1 max-h-32 overflow-y-auto pr-0.5">
                    {filteredFacilities.map((facId) => {
                      const spec = FACILITY_CATALOG[facId];
                      const check = validateFacilityConstruction(
                        activeRegion,
                        inspectedBlock,
                        facId
                      );
                      const isSelected = selectedBlueprint === facId;
                      return (
                        <button
                          key={facId}
                          type="button"
                          onClick={() => setSelectedBlueprint(facId)}
                          className={`flex flex-col items-start px-2 py-1.5 rounded-lg border text-left transition ${
                            isSelected
                              ? "bg-amber-400/20 border-amber-300 text-white"
                              : check.permitted
                                ? "bg-white/5 hover:bg-white/15 border-white/10 text-stone-100"
                                : "bg-white/5 border-white/5 text-stone-400 opacity-75"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="font-semibold text-[11px] truncate">
                              {spec.label}
                            </span>
                            <span className="text-[10px] text-amber-200 shrink-0">
                              ${check.cost}
                            </span>
                          </div>
                          <span className="text-[10px] text-stone-400 truncate w-full">
                            -${spec.dailyUpkeep}/d{spec.dailyRevenue > 0 ? ` · +$${spec.dailyRevenue}/d` : ""}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Facility Spec & Requirements Panel */}
                  <div className="rounded-xl bg-slate-900 border border-white/10 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-200">
                        {activeBlueprintSpec.label}
                      </span>
                      <span className="text-[10px] text-stone-300">
                        Build ${blueprintValidation.cost} · Upkeep -${activeBlueprintSpec.dailyUpkeep}/d
                        {activeBlueprintSpec.dailyRevenue > 0
                          ? ` · Rev +$${activeBlueprintSpec.dailyRevenue}/d`
                          : ""}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-300 leading-snug">
                      {activeBlueprintSpec.purpose}
                    </p>
                    <div className="text-[10px] text-emerald-300 leading-snug">
                      {activeBlueprintSpec.benefits.join(" · ")}
                    </div>
                    <div className="text-[10px] text-stone-400">
                      Req: {activeBlueprintSpec.requirementsLabel}
                    </div>

                    {!blueprintValidation.permitted && blueprintValidation.reason && (
                      <div className="text-[10px] text-rose-300 font-semibold">
                        Blocked: {blueprintValidation.reason}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!blueprintValidation.permitted}
                      onClick={() => handleBuildFacility(selectedBlueprint)}
                      className="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-stone-500 text-white font-bold text-[11px] transition"
                    >
                      {blueprintValidation.permitted
                        ? `Construct ${activeBlueprintSpec.label} ($${blueprintValidation.cost})`
                        : "Requirements Not Met"}
                    </button>
                  </div>
                </div>
              )}
          </div>
        ) : (
          <button
            type="button"
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onClick={() => setBuilderOpen(true)}
            className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-1.5 rounded-xl bg-slate-950/[0.94] border border-white/15 px-3 py-2 text-xs font-bold shadow-lg"
          >
            <Building2 className="w-3.5 h-3.5 text-amber-200" />
            <span>Parcel ({inspectedBlock.row + 1},{inspectedBlock.col + 1})</span>
          </button>
        )}

        {/* Floating Right MENU Panel (Services, Workforce, Transit, Missions, Contracts, Upgrades, Factions, Regions) */}
        {menuOpen && (
          <aside
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onWheel={stopCanvasPropagation}
            className="pointer-events-auto absolute top-16 right-3 w-72 rounded-2xl bg-slate-950/[0.95] border border-white/15 shadow-2xl overflow-hidden text-xs tabular-nums"
          >
            <div className="flex items-center justify-between px-3 py-2 bg-slate-950 border-b border-white/10">
              <span className="font-bold tracking-wide text-[11px] text-stone-100">
                {menuPage === 2 ? "Operations, Missions & Upgrades" : "Council Factions & Regions"}
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-[10px] text-stone-400 hover:text-stone-200"
              >
                Hide
              </button>
            </div>

            <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 text-stone-200">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => worldCtrlRef.current?.adjustZoom(-12)}
                  className="p-1 rounded hover:bg-white/15"
                  title="Zoom In"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => worldCtrlRef.current?.adjustZoom(12)}
                  className="p-1 rounded hover:bg-white/15"
                  title="Zoom Out"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <button
                  type="button"
                  onClick={() => setMenuPage(1)}
                  className="p-0.5 rounded hover:bg-white/15"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span>{menuPage}/2</span>
                <button
                  type="button"
                  onClick={() => setMenuPage(2)}
                  className="p-0.5 rounded hover:bg-white/15"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {menuPage === 2 ? (
              <div className="p-2.5 space-y-2.5 max-h-[70vh] overflow-y-auto">
                {/* Authoritative Service, Workforce & Transit Capacities */}
                <div className="rounded-xl bg-slate-900 border border-white/10 p-2 space-y-1 text-[10px]">
                  <div className="font-semibold text-stone-200">Services, Workforce & Transit</div>
                  <div className="flex justify-between text-stone-300">
                    <span>Healthcare</span>
                    <span className={services.healthcareCoverage < 60 ? "text-amber-300" : "text-emerald-300"}>
                      {services.healthcareCapacity}/{services.healthcareDemand} ({services.healthcareCoverage}%)
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-300">
                    <span>Education</span>
                    <span className={services.educationCoverage < 60 ? "text-amber-300" : "text-emerald-300"}>
                      {services.educationCapacity}/{services.educationDemand} ({services.educationCoverage}%)
                    </span>
                  </div>
                  <div className="flex justify-between text-stone-300">
                    <span>Water / Power</span>
                    <span className={services.waterSupply < services.waterDemand || services.powerSupply < services.powerDemand ? "text-rose-300 font-semibold" : "text-sky-200"}>
                      {services.waterDemand}/{services.waterSupply} W · {services.powerDemand}/{services.powerSupply} P
                    </span>
                  </div>
                  {wf && (
                    <div className="flex justify-between text-stone-300">
                      <span>Skilled Workforce</span>
                      <span className={wf.workerEfficiency < 92 ? "text-amber-300 font-semibold" : "text-emerald-300"}>
                        {wf.skilledWorkers}/{wf.requiredSkilledWorkers} req ({wf.workerEfficiency}%)
                      </span>
                    </div>
                  )}
                  {tr && (
                    <div className="flex justify-between text-stone-300">
                      <span>Transit ({tr.fleetVehicles} veh)</span>
                      <span className="text-sky-200">
                        Cap {tr.passengerCapacity} · {tr.reliability}% rel
                      </span>
                    </div>
                  )}
                </div>

                {/* Active & Follow-up Missions */}
                <div className="flex items-center justify-between text-[10px] text-stone-400 font-semibold">
                  <span className="flex items-center gap-1">
                    <Compass className="w-3 h-3 text-amber-300" />
                    Active Missions ({activeMissions.length})
                  </span>
                  <span>
                    {completedMissions.length} done · {failedMissionsCount} missed
                  </span>
                </div>

                {activeMissions.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setCouncilOpen(true)}
                    className="w-full p-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/30 text-left text-[11px] text-amber-100"
                  >
                    No active missions. Consult the World Director to generate the next objective.
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    {activeMissions.map((m) => {
                      const prog = getMissionProgress(activeRegion, m);
                      return (
                        <div
                          key={m.id}
                          className="p-2 rounded-xl bg-slate-900 border border-white/10 space-y-1"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-bold text-amber-200 leading-tight">
                              {m.title}
                            </span>
                            <span className="text-[10px] text-stone-400 shrink-0">
                              Due D{m.deadlineDay}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-300 leading-snug">
                            {m.objective.label}
                          </div>
                          <div className="flex items-center justify-between text-[10px] pt-0.5">
                            <span className="text-emerald-300 font-semibold">
                              {prog.progressText}
                            </span>
                            {m.objective.type === "build_facility" && (
                              <button
                                type="button"
                                onClick={() => handleSelectVacantPlot(
                                  m.objective.facility && m.objective.facility !== "none"
                                    ? m.objective.facility
                                    : undefined
                                )}
                                className="text-sky-300 hover:underline"
                              >
                                Focus Plot
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {completedMissions[0]?.followUpTopic && (
                  <button
                    type="button"
                    disabled={loadingDilemma || !canAskToday}
                    onClick={() => void runDirectorQuery(completedMissions[0].followUpTopic)}
                    className="w-full flex items-center gap-1.5 p-2 rounded-xl bg-emerald-950 hover:bg-emerald-900 border border-emerald-400/30 text-left text-[10px] text-emerald-200 disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span className="line-clamp-2">
                      Next Stage: {completedMissions[0].followUpTopic}
                    </span>
                  </button>
                )}

                {/* Civic Contracts */}
                {openContracts.length > 0 && (
                  <div className="pt-1.5 border-t border-white/10 space-y-1">
                    <div className="text-[10px] text-stone-400 font-semibold">
                      Civic Inspections ({openContracts.length})
                    </div>
                    {openContracts.slice(0, 2).map((c) => (
                      <div
                        key={c.id}
                        className="p-2 rounded-lg bg-slate-900 border border-white/10 space-y-1 text-[10px]"
                      >
                        <div className="flex justify-between gap-1 font-semibold text-stone-100">
                          <span className="truncate">{c.title}</span>
                          <span className="text-emerald-300 shrink-0">+${c.cashReward}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBlock({ row: c.row, col: c.col });
                              worldCtrlRef.current?.focusBlock(c.row, c.col);
                              setBuilderOpen(true);
                            }}
                            className="text-sky-300 hover:underline"
                          >
                            Focus ({c.row + 1},{c.col + 1})
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCompleteContract(c.id)}
                            className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold"
                          >
                            Complete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* District Progression Upgrades */}
                <div className="pt-1.5 border-t border-white/10 space-y-1">
                  <div className="text-[10px] text-stone-400 font-semibold">
                    District Upgrades
                  </div>
                  {(["infrastructure", "transit", "workers"] as UpgradeCategory[]).map((cat) => {
                    const check = getDistrictUpgradeValidation(activeRegion, cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        disabled={!check.permitted}
                        onClick={() => handlePurchaseUpgrade(cat)}
                        className="w-full flex flex-col px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 disabled:opacity-40 text-left text-[11px]"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="capitalize font-semibold">
                            {cat} (L{check.level}/4)
                          </span>
                          <span className="text-amber-200 font-semibold">
                            {check.level >= 4 ? "MAX" : `$${check.cost}`}
                          </span>
                        </div>
                        <span className="text-[9px] text-stone-400">{UPGRADE_HINTS[cat]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-2.5 space-y-2 text-[11px]">
                <div className="space-y-1">
                  <div className="text-stone-400 font-semibold text-[10px]">
                    Factions & Resistance
                  </div>
                  {(["guild", "commons", "directorate"] as FactionId[]).map((fId) => {
                    const fac = activeRegion.factions[fId];
                    return (
                      <div key={fId} className="flex justify-between text-stone-200">
                        <span className="truncate">{fac.name}</span>
                        <span className={fac.resistance !== "none" ? "text-rose-300 font-bold" : ""}>
                          {fac.loyalty}%
                        </span>
                      </div>
                    );
                  })}
                  {activeResistances.length > 0 && (
                    <div className="flex items-center gap-1 text-[10px] text-rose-300 pt-0.5">
                      <ShieldAlert className="w-3 h-3 shrink-0" />
                      <span>{activeResistances.map((r) => r.resistance.replace("_", " ")).join(", ")}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1 pt-1 border-t border-white/10">
                  <div className="text-stone-400 font-semibold text-[10px]">
                    Regions
                  </div>
                  {REGION_ORDER.map((rId) => {
                    const reg = save.regions[rId];
                    const open = reg.unlocked || save.judgeDemoMode;
                    return (
                      <button
                        key={rId}
                        type="button"
                        disabled={!open}
                        onClick={() => handleSwitchRegion(rId)}
                        className={`w-full flex justify-between px-2 py-1 rounded text-left ${
                          rId === save.activeRegionId
                            ? "bg-amber-400/25 text-amber-200 font-bold"
                            : "hover:bg-white/15 disabled:opacity-40"
                        }`}
                      >
                        <span className="truncate">{reg.name}</span>
                        <span>T{reg.tier}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={handleExportSave}
                    className="flex-1 py-1 rounded bg-white/10 hover:bg-white/20 font-semibold"
                  >
                    Export
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="flex-1 py-1 rounded bg-white/10 hover:bg-white/20 font-semibold"
                  >
                    Import
                  </button>
                  <button
                    type="button"
                    onClick={handleResetRealm}
                    className="px-2 py-1 rounded bg-rose-900/50 hover:bg-rose-800/60 text-rose-200 font-semibold"
                  >
                    Reset
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </div>
              </div>
            )}
          </aside>
        )}

        {!menuOpen && (
          <button
            type="button"
            onPointerDown={stopCanvasPropagation}
            onPointerUp={stopCanvasPropagation}
            onClick={() => setMenuOpen(true)}
            className="pointer-events-auto absolute top-16 right-3 rounded-xl bg-slate-950/[0.94] border border-white/15 px-3 py-2 text-xs font-bold shadow-lg"
          >
            Menu
          </button>
        )}
      </div>

      {/* World Director & Three Advisors Modal Drawer */}
      {councilOpen && (
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-3"
        >
          <div className="w-[min(800px,100%)] max-h-[88vh] overflow-y-auto rounded-2xl bg-slate-950 border border-white/15 p-4 shadow-2xl space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-bold text-amber-200">
                  World Director · {activeRegion.name} · Day {activeRegion.dayCount}
                </span>
                <span className="text-[11px] text-stone-400">
                  {dilemma.source === "gemini" ? "Live Gemini AI" : "Offline Simulation Director"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSave((prev) => ({ ...prev, judgeDemoMode: !prev.judgeDemoMode }))
                  }
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px] font-semibold"
                >
                  Unlimited Mode: {save.judgeDemoMode ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => setCouncilOpen(false)}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-stone-300 hover:text-white"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Advisor Focus Selector */}
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="text-stone-400 font-semibold mr-1">Address:</span>
              {(
                [
                  { id: "all", label: "Full Council" },
                  { id: "guild", label: activeRegion.factions.guild.name },
                  { id: "commons", label: activeRegion.factions.commons.name },
                  { id: "directorate", label: activeRegion.factions.directorate.name },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFocusAdvisor(item.id)}
                  className={`px-2 py-1 rounded-lg border transition ${
                    focusAdvisor === item.id
                      ? "bg-amber-400 text-slate-950 border-amber-300 font-bold"
                      : "bg-white/5 hover:bg-white/15 border-white/10 text-stone-300"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleAskCouncil} className="flex gap-2">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Ask a follow-up question, address an advisor, or propose a policy..."
                className="flex-1 rounded-xl bg-slate-900 border border-white/15 px-3 py-2 text-xs focus:outline-none focus:border-amber-300"
              />
              <button
                type="submit"
                disabled={loadingDilemma || !canAskToday}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {loadingDilemma ? "Directing..." : "Consult"}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  disabled={loadingDilemma || !canAskToday}
                  onClick={() => void runDirectorQuery(qp)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] text-stone-300 disabled:opacity-40"
                >
                  {qp}
                </button>
              ))}
            </div>

            {/* Retained Conversation Context */}
            {(activeRegion.councilHistory?.length ?? 0) > 0 && (
              <div className="rounded-xl bg-slate-900/70 border border-white/10 px-3 py-2 space-y-1 text-[10px] text-stone-400">
                <div className="font-semibold text-stone-300">Recent Council Exchange</div>
                {activeRegion.councilHistory!.slice(-3).map((turn, idx) => (
                  <div key={`${turn.day}_${idx}`} className="truncate">
                    <span className="text-amber-300 font-semibold">
                      [D{turn.day} · {turn.role === "governor" ? "You" : "Director"}]
                    </span>{" "}
                    {turn.message}
                  </div>
                ))}
              </div>
            )}

            {/* World State Diagnosis & Chronicle Echo */}
            <div className="rounded-xl bg-slate-900 border border-white/10 p-3 space-y-1">
              <div className="text-[11px] text-amber-300 font-bold capitalize">
                Situation Diagnosis · {dilemma.mode}
              </div>
              <div className="text-stone-100 leading-relaxed">{dilemma.diagnosis}</div>
              {dilemma.chronicleEcho && (
                <div className="text-[11px] text-sky-300 italic pt-0.5">
                  {dilemma.chronicleEcho}
                </div>
              )}
            </div>

            {/* Three Distinct Neutral Advisors with Recommendations */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {dilemma.advisors.map((adv) => (
                <div
                  key={adv.factionId}
                  className={`rounded-xl border p-2.5 space-y-1.5 ${
                    focusAdvisor === adv.factionId
                      ? "bg-amber-400/10 border-amber-300/40"
                      : "bg-white/5 border-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-amber-100 truncate">
                      {adv.advisorName}
                    </span>
                    <span
                      className={`text-[10px] font-semibold capitalize shrink-0 ${
                        adv.stance === "support"
                          ? "text-emerald-300"
                          : adv.stance === "oppose"
                            ? "text-rose-300"
                            : "text-amber-200"
                      }`}
                    >
                      {adv.stance}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 leading-snug">{adv.analysis}</p>
                  <p className="text-[10px] text-sky-200 leading-snug">
                    Rec: {adv.recommendation}
                  </p>
                  <p className="text-[10px] text-amber-200/90 leading-snug">
                    Trade-off: {adv.tradeOffWarning}
                  </p>
                </div>
              ))}
            </div>

            {/* Actionable Options + Independent Override */}
            <div className="space-y-1.5">
              {dilemma.options.map((opt) => {
                const missionCmd = opt.commands.find((c) => c.type === "START_MISSION");
                const buildCmd = opt.commands.find((c) => c.type === "CONSTRUCT_FACILITY");
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!canAskToday && !hasPendingDilemma}
                    onClick={() => handleResolveOption(opt)}
                    className="w-full text-left p-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 disabled:opacity-40 space-y-1 transition"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-amber-200">
                        {opt.id} · {opt.stanceLabel}
                      </span>
                      <div className="flex gap-2 text-[10px] font-semibold">
                        {missionCmd && <span className="text-emerald-300">Starts Mission</span>}
                        {buildCmd && <span className="text-sky-300">Builds Facility</span>}
                      </div>
                    </div>
                    <div className="text-stone-100">{opt.summary}</div>
                    <div className="text-[11px] text-stone-400">{opt.consequenceSummary}</div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleIndependentDismiss}
                className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-stone-300 font-semibold text-[11px]"
              >
                Decline All Advisor Proposals (Govern Independently)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Living Chronicle Modal */}
      {chronicleOpen && (
        <div
          onPointerDown={stopCanvasPropagation}
          onPointerUp={stopCanvasPropagation}
          onWheel={stopCanvasPropagation}
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-3"
        >
          <div className="w-[min(640px,100%)] max-h-[82vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 p-4 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm text-amber-200">
                Living Chronicle · {activeRegion.name}
              </span>
              <button
                type="button"
                onClick={() => setChronicleOpen(false)}
                className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-stone-300"
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {activeRegion.chronicle.length === 0 ? (
                <div className="text-stone-400 py-6 text-center">
                  No historical entries yet. Build facilities, consult the World Director, or advance days to record history.
                </div>
              ) : (
                activeRegion.chronicle.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px] text-stone-400">
                      <span className="font-bold text-amber-300 capitalize">
                        Day {entry.day} · {entry.kind.replace("_", " ")}
                      </span>
                      <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="font-semibold text-stone-100">{entry.chosenStance}</div>
                    <div className="text-[11px] text-stone-300">{entry.consequenceSummary}</div>
                    {entry.erectedMonument && (
                      <div className="text-[10px] text-amber-200">
                        Monument Erected: {entry.erectedMonument.title}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
