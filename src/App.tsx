import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  buildFallbackDilemma,
  generateCouncilDilemma,
  type DilemmaOption,
  type GeneratedDilemma,
} from "./ai/dilemmaEngine";
import {
  calculateDailyBudget,
  canAskDilemmaToday,
  createDefaultRealmSave,
  exportRealmSaveJson,
  getUpgradeCost,
  importRealmSaveJson,
  loadRealmSave,
  persistRealmSave,
  refreshDailyQuota,
} from "./state/cityStore";
import {
  advanceSimulationDay,
  claimContract,
  purchaseUpgrade,
  recordCouncilQuestion,
  resolveCouncilDecision,
  switchActiveRegion,
  setDemoMode,
} from "./simulation/SimulationEngine";
import type {
  FactionId,
  LivingRealmSave,
  QuarterId,
  RegionId,
  UpgradeCategory,
} from "./types/city";
import { createCityWorld, type CityWorldController } from "./world/CityWorldBuilder";
import { normalizeEnvironment } from "./simulation/WorldEnvironment";
import type { PreviewTierOption } from "./world/PrototypePreviewControl";

const REGION_ORDER: RegionId[] = [
  "sunlit_valley",
  "coastal_harbor",
  "alpine_hub",
  "arid_oasis",
];

const QUARTER_LABELS: Record<QuarterId, string> = {
  civic_square: "Town Square",
  commercial_nw: "NW Market",
  residential_ne: "NE Quarters",
  waterfront_sw: "SW Parkland",
  transit_se: "SE Transit",
  outskirts: "Outskirts",
};

const PREVIEW_TIER_OPTIONS: Array<{
  label: string;
  detail: string;
  value: PreviewTierOption;
}> = [
  { label: "Live City", detail: "Actual region size", value: "region" },
  { label: "Tier 1", detail: "6 × 6 grid", value: 1 },
  { label: "Tier 2", detail: "8 × 8 grid", value: 2 },
  { label: "Tier 3", detail: "10 × 10 grid", value: 3 },
  { label: "Tier 4", detail: "12 × 12 grid", value: 4 },
];

export function App() {
  const [save, setSave] = useState<LivingRealmSave>(() => loadRealmSave());
  const [topicInput, setTopicInput] = useState<string>(
    "Should we expand the commercial & transit ring now or lock in maintenance reserves for the Commons?"
  );
  const [loadingDilemma, setLoadingDilemma] = useState<boolean>(false);
  const [menuPage, setMenuPage] = useState<1 | 2>(2);
  const [menuOpen, setMenuOpen] = useState<boolean>(true);
  const [councilOpen, setCouncilOpen] = useState<boolean>(false);
  const [previewTier, setPreviewTier] = useState<PreviewTierOption>("region");
  const [previewPanelOpen, setPreviewPanelOpen] = useState<boolean>(true);
  const [hasInspectedBlock, setHasInspectedBlock] = useState<boolean>(false);
  const [inspectedLandmarks, setInspectedLandmarks] = useState<string[]>([]);
  const [selectedBlock, setSelectedBlock] = useState<{ row: number; col: number }>({
    row: 5,
    col: 5,
  });
  const [statusNote, setStatusNote] = useState<string>("Last Saved: Just Now (Auto)");
  const [budgetReport, setBudgetReport] = useState<ReturnType<typeof calculateDailyBudget> | null>(null);

  const activeRegion = save.regions[save.activeRegionId];
  const environment = normalizeEnvironment(activeRegion.environment, activeRegion.id);
  const activeRegionRef = useRef(activeRegion);
  activeRegionRef.current = activeRegion;
  const saveRef = useRef(save);
  saveRef.current = save;
  const commitSave = (next: LivingRealmSave) => {
    saveRef.current = next;
    setSave(next);
  };

  const quota = useMemo(() => refreshDailyQuota(save.quota), [save.quota]);
  const canAskToday = canAskDilemmaToday(save);

  const [dilemma, setDilemma] = useState<GeneratedDilemma>(() =>
    buildFallbackDilemma(topicInput, save.governor, activeRegion)
  );
  const [hasPendingDilemma, setHasPendingDilemma] = useState<boolean>(false);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldCtrlRef = useRef<CityWorldController | null>(null);
  const previewTierRef = useRef<PreviewTierOption>(previewTier);
  previewTierRef.current = previewTier;
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    persistRealmSave(save);
    setStatusNote("Last Saved: Just Now (Auto)");
  }, [save]);

  useEffect(() => {
    setHasInspectedBlock(false);
    setInspectedLandmarks([]);
    const host = canvasHostRef.current;
    if (!host) return;

    const ctrl = createCityWorld(host, activeRegionRef.current, {
      onSelectBlock: (row, col) => {
        setSelectedBlock({ row, col });
        setHasInspectedBlock(true);
        const currentReg = activeRegionRef.current;
        const blk =
          currentReg.grid[row * 12 + col] ??
          currentReg.grid.find((b) => b.row === row && b.col === col);
        if (blk) {
          setStatusNote(
            `${QUARTER_LABELS[blk.quarter]} (${row + 1},${col + 1}) · Tier ${blk.blockTier}`
          );
        }
      },
      onInspectLandmark: (landmarkId) => {
        setInspectedLandmarks((current) =>
          current.includes(landmarkId) ? current : [...current, landmarkId]
        );
        if (landmarkId === "central_fountain") {
          const fountainContract = activeRegionRef.current.contracts.find((item) =>
            item.id.endsWith("_c1")
          );
          if (fountainContract) {
            setSelectedBlock({ row: fountainContract.row, col: fountainContract.col });
            setHasInspectedBlock(true);
          }
          setStatusNote("Central fountain inspected · Mission objective recorded");
        }
      },
    });
    ctrl.setPreviewTier?.(previewTierRef.current);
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

  const inspectedBlock = useMemo(() => {
    return (
      activeRegion.grid.find(
        (b) => b.row === selectedBlock.row && b.col === selectedBlock.col
      ) ?? activeRegion.grid[0]
    );
  }, [activeRegion.grid, selectedBlock]);

  async function handleAskCouncil(e: React.FormEvent) {
    e.preventDefault();
    if (loadingDilemma) return;
    if (!canAskToday) {
      setStatusNote(
        `Daily council quota reached (${quota.questionsUsed}/${quota.maxQuestionsPerDay})`
      );
      return;
    }

    setLoadingDilemma(true);
    try {
      const next = await generateCouncilDilemma(
        topicInput,
        save.governor,
        activeRegion
      );
      setDilemma(next);
      setHasPendingDilemma(true);
      setCouncilOpen(true);

      // Count the question when it is generated, not only when an option is resolved.
      // This prevents repeatedly requesting new dilemmas without using the daily quota.
      commitSave(recordCouncilQuestion(saveRef.current));
    } finally {
      setLoadingDilemma(false);
    }
  }

  function handleResolveOption(option: DilemmaOption) {
    // A generated question can still be resolved even if it used the final daily slot.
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

    commitSave(resolveCouncilDecision(saveRef.current, {
      question: dilemma.question,
      chosenStance: `${option.id}: ${option.stanceLabel}`,
      advisorPushback: option.advisorPushback,
      consequenceSummary: option.consequenceSummary,
      pillarDelta: option.pillarDelta,
      factionDelta: option.factionDelta,
      worldEffects: option.worldEffects,
      erectedMonument: monument,
    }));
    setCouncilOpen(false);
    setHasPendingDilemma(false);
  }

  function handleAdvanceDay() {
    const result = advanceSimulationDay(saveRef.current);
    setBudgetReport(result.report);
    setHasInspectedBlock(false);
    setInspectedLandmarks([]);
    commitSave(result.save);
    setStatusNote("New city day started · Daily mission sites refreshed");
  }

  function handlePurchaseUpgrade(category: UpgradeCategory) {
    const result = purchaseUpgrade(saveRef.current, category);
    setStatusNote(result.message);
    if (result.ok) commitSave(result.save);
  }

  function handleClaimContract(contractId: string) {
    const result = claimContract(
      saveRef.current,
      contractId,
      hasInspectedBlock ? selectedBlock : null
    );
    setStatusNote(result.message);
    if (result.ok) commitSave(result.save);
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
      if (imported) commitSave(imported);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleResetRealm() {
    const fresh = createDefaultRealmSave(save.governor);
    commitSave(fresh);
    setDilemma(buildFallbackDilemma(topicInput, fresh.governor, fresh.regions.sunlit_valley));
  }

  const activeResistances = (["guild", "commons", "directorate"] as FactionId[])
    .map((id) => activeRegion.factions[id])
    .filter((f) => f.resistance !== "none");

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-stone-900 text-stone-100 select-none">
      {/* Full-Bleed 3D Town Viewport */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {/* Top-Left HUD Pill: Reputation / Momentum / Stability / Cash */}
      <div className="absolute top-3 left-3 z-20 rounded-xl bg-slate-900/75 backdrop-blur-md border border-white/15 px-3.5 py-2 shadow-lg space-y-1">
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold tracking-wide uppercase">
          <span className="text-amber-200">
            REPUTATION: {activeRegion.metrics.reputation}
          </span>
          <span className="text-stone-200">
            MOMENTUM: {activeRegion.metrics.momentum}%
          </span>
          <span className="text-sky-200">
            STABILITY: {activeRegion.metrics.stability}%
          </span>
        </div>
        <div className="text-xs font-semibold text-amber-100">
          CASH: {activeRegion.metrics.cash.toLocaleString()}
        </div>
        <div className="mt-1 border-t border-white/10 pt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-semibold uppercase tracking-wide">
          <span className="text-sky-200">Weather: {environment.weather.replace("_", " ")}</span>
          <span className="text-orange-200">Pollution: {environment.pollution}/100</span>
          <span className="text-cyan-200">Water: {environment.waterSecurity}/100</span>
          <span className="text-emerald-200">Greenery: {environment.greenery}/100</span>
          <span className="text-amber-200">Flood risk: {environment.floodRisk}/100</span>
          <span className="text-rose-200">Public health: {environment.publicHealth}/100</span>
        </div>
      </div>

      <div className="absolute top-[11.5rem] left-3 z-20 flex items-center gap-2">
        <div className="rounded-xl bg-slate-900/80 backdrop-blur-md border border-white/15 px-3 py-2 text-[11px] text-stone-200 shadow-lg">
          DAY {activeRegion.dayCount}
        </div>
        <button
          type="button"
          onClick={handleAdvanceDay}
          className="rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-[11px] font-bold text-slate-950 shadow-lg transition"
        >
          END DAY →
        </button>
      </div>

      {budgetReport && (
        <div className="absolute top-1/2 left-3 z-30 w-64 -translate-y-1/2 rounded-2xl bg-slate-950/95 backdrop-blur-md border border-emerald-300/30 p-3.5 shadow-2xl space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-200">Daily Budget · Settled</span>
            <button type="button" onClick={() => setBudgetReport(null)} className="text-stone-400 hover:text-white">Close</button>
          </div>
          <div className="flex justify-between"><span>Tax income</span><span className="text-emerald-200">+{budgetReport.taxIncome.toLocaleString()}</span></div>
          <div className="flex justify-between"><span>Trade income</span><span className="text-emerald-200">+{budgetReport.tradeIncome.toLocaleString()}</span></div>
          <div className="flex justify-between"><span>Operating costs</span><span className="text-rose-200">−{budgetReport.operatingCosts.toLocaleString()}</span></div>
          <div className="flex justify-between"><span>Maintenance</span><span className="text-rose-200">−{budgetReport.maintenanceCosts.toLocaleString()}</span></div>
          <div className="border-t border-white/15 pt-2 flex justify-between font-bold">
            <span>Net balance</span>
            <span className={budgetReport.netBalance >= 0 ? "text-emerald-200" : "text-rose-200"}>
              {budgetReport.netBalance >= 0 ? "+" : ""}{budgetReport.netBalance.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {/* Top-Right HUD Pill: Auto-Save + Tier/Quota */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setCouncilOpen((o) => !o)}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900/75 hover:bg-slate-800/85 backdrop-blur-md border border-amber-300/35 px-3 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            Council ({save.judgeDemoMode ? "∞" : `${quota.questionsUsed}/${quota.maxQuestionsPerDay}`})
          </span>
        </button>

        <div className="rounded-xl bg-slate-900/75 backdrop-blur-md border border-white/15 px-3 py-1.5 text-[11px] font-medium text-stone-200 shadow-lg">
          SAVE: {statusNote}
        </div>
      </div>

      {/* Developer-only map footprint preview; does not change saved city progress. */}
      {import.meta.env.DEV && (
        <section
          aria-label="World size preview controls"
          className="fixed bottom-3 left-4 z-30 w-[min(640px,calc(100vw-2rem))] rounded-2xl border border-white/20 bg-slate-950/95 px-3 py-2.5 text-stone-100 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="rounded-md bg-amber-400/15 px-2 py-1 text-[9px] font-extrabold tracking-widest text-amber-200">
                DEVELOPER TOOL
              </span>
              <span className="truncate text-[11px] font-bold tracking-wide text-white">
                WORLD SIZE PREVIEW
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewPanelOpen((open) => !open)}
              className="shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/10"
              aria-expanded={previewPanelOpen}
            >
              {previewPanelOpen ? "Collapse" : "Expand"}
            </button>
          </div>
          {previewPanelOpen && (
            <>
          <div className="mb-2 mt-2 text-right text-[10px] text-slate-300">
            {previewTier === "region"
              ? "Showing your actual region"
              : `Previewing Tier ${previewTier} map size`}
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {PREVIEW_TIER_OPTIONS.map((opt) => {
              const active = previewTier === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  aria-pressed={active}
                  title={opt.value === "region"
                    ? "Show the current region at its real size"
                    : `Preview a Tier ${opt.value} map with a ${opt.detail}`}
                  onClick={() => setPreviewTier(opt.value)}
                  className={`min-w-0 rounded-xl border px-1.5 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                    active
                      ? "border-emerald-300 bg-emerald-500/25 text-white shadow-inner shadow-emerald-950/40"
                      : "border-white/10 bg-white/5 text-slate-200 hover:border-white/25 hover:bg-white/10"
                  }`}
                >
                  <span className="block truncate text-[10px] font-bold">{opt.label}</span>
                  <span className={`mt-0.5 block truncate text-[9px] ${active ? "text-emerald-100" : "text-slate-400"}`}>
                    {opt.detail}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-center text-[9px] leading-snug text-slate-400">
            Preview only · Does not purchase upgrades, change your city tier, or modify your save.
          </p>
            </>
          )}
        </section>
      )}

      {/* Floating Right MENU Panel (Matches 2/2 Stepper + Contracts + Controls) */}
      {menuOpen && (
        <aside className="fixed top-16 bottom-3 right-3 z-20 flex flex-col w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-slate-950/95 backdrop-blur-xl border border-white/20 shadow-2xl overflow-hidden text-xs">
          <div className="flex shrink-0 items-center justify-between px-3 py-2 bg-slate-950/60 border-b border-white/10">
            <span className="font-bold tracking-wider uppercase text-[11px] text-stone-100">
              MENU
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="text-[10px] text-stone-400 hover:text-stone-200"
            >
              Hide
            </button>
          </div>

          {/* Zoom & Page Stepper Row */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="flex shrink-0 items-center justify-between px-2.5 py-1.5 border-b border-white/10 text-stone-200">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => worldCtrlRef.current?.adjustZoom(-10)}
                className="p-1 rounded hover:bg-white/10"
                title="Zoom In"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => worldCtrlRef.current?.adjustZoom(10)}
                className="p-1 rounded hover:bg-white/10"
                title="Zoom Out"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 font-semibold text-[11px]">
              <button
                type="button"
                onClick={() => setMenuPage(1)}
                className="p-0.5 rounded hover:bg-white/10"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span>{menuPage}/2</span>
              <button
                type="button"
                onClick={() => setMenuPage(2)}
                className="p-0.5 rounded hover:bg-white/10"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {menuPage === 2 ? (
            <div className="p-2 space-y-1.5">
              {activeRegion.contracts.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={c.completed}
                  onClick={() => handleClaimContract(c.id)}
                  title={c.completed ? "Contract completed" : "Inspect the target in the city, then click here to claim its reward"}
                  className="w-full min-w-0 flex items-center gap-2.5 px-3 py-3 rounded-xl bg-slate-800/75 hover:bg-slate-700/90 active:scale-[0.99] disabled:opacity-50 disabled:cursor-default border border-white/10 hover:border-sky-300/30 text-left transition-colors"
                >
                  {idx === 0 ? (
                    <Wrench className="w-4 h-4 text-amber-300 shrink-0" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <span className="w-full truncate font-semibold text-[11px] text-stone-100">
                      {c.completed ? `${c.title} ✓` : c.title}
                    </span>
                    <span className="w-full whitespace-normal break-words text-[10px] leading-snug text-stone-300">
                      {c.completed
                        ? "Completed · Reward collected"
                        : c.id.endsWith("_c1")
                          ? inspectedLandmarks.includes("central_fountain")
                            ? "Objective inspected · Click to claim reward"
                            : "Step 1: Inspect the central fountain in the city"
                          : hasInspectedBlock && selectedBlock.row === c.row && selectedBlock.col === c.col
                            ? "Site inspected · Click to claim reward"
                            : `Step 1: Inspect city block ${c.row + 1}, ${c.col + 1}`}
                    </span>
                  </span>
                  {!c.completed && (
                    <span className="shrink-0 rounded-lg bg-sky-400/15 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-sky-200">
                      {c.id.endsWith("_c1")
                        ? inspectedLandmarks.includes("central_fountain")
                          ? "Claim"
                          : "Inspect"
                        : hasInspectedBlock && selectedBlock.row === c.row && selectedBlock.col === c.col
                          ? "Claim"
                          : "Inspect"}
                    </span>
                  )}
                </button>
              ))}

              <div className="pt-1 border-t border-white/10 space-y-1">
                {(["infrastructure", "transit", "workers"] as UpgradeCategory[]).map((cat) => {
                  const lvl = activeRegion.upgrades[cat];
                  const cost = getUpgradeCost(activeRegion, cat);
                  const nextEffect =
                    cat === "infrastructure"
                      ? [
                          "Public lighting · safer streets",
                          "Solar power · stronger civic reliability",
                          "Maintenance resilience",
                          "Pedestrian crossings · civic access",
                        ][lvl]
                      : cat === "transit"
                        ? [
                            "Bus stops · higher trade capacity",
                            "Bus service · commuter access",
                            "Tram service · expanded commerce",
                            "Transit hub · daily reputation growth",
                          ][lvl]
                        : [
                            "Larger workforce · higher tax output",
                            "Productive teams · daily momentum",
                            "Skilled services · stronger operations",
                            "Full workforce · daily momentum growth",
                          ][lvl];
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={lvl >= 4 || activeRegion.metrics.cash < cost}
                      onClick={() => handlePurchaseUpgrade(cat)}
                      title={lvl >= 4 ? "Maximum level reached" : activeRegion.metrics.cash < cost ? `Need ${(cost - activeRegion.metrics.cash).toLocaleString()} more cash` : `Purchase ${cat} upgrade for ${cost.toLocaleString()}`}
                      className="w-full min-w-0 flex items-center justify-between gap-3 px-3 py-3 rounded-xl border border-white/10 bg-slate-800/70 hover:bg-slate-700/90 hover:border-emerald-300/30 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed transition-all text-left"
                    >
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                        <span className="capitalize font-semibold text-[11px] text-stone-100">{cat} · Level {lvl}/4</span>
                        {lvl < 4 && (
                          <span className="w-full whitespace-normal break-words text-[10px] leading-snug text-stone-300">{nextEffect}</span>
                        )}
                        {lvl < 4 && activeRegion.metrics.cash < cost && (
                          <span className="text-[9px] text-rose-300">Need {(cost - activeRegion.metrics.cash).toLocaleString()} more cash</span>
                        )}
                      </span>
                      <span className="shrink-0 flex flex-col items-end gap-1">
                        <span className="text-amber-200 font-bold tabular-nums">
                          {lvl >= 4 ? "MAX" : cost.toLocaleString()}
                        </span>
                        {lvl < 4 && (
                          <span className="rounded-md bg-emerald-400/15 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-emerald-200">
                            Upgrade
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-2 space-y-2 text-[11px]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-stone-200 font-bold uppercase tracking-wide text-[10px]">
                    Faction Status
                  </div>
                  <span className="text-[9px] text-stone-500">Day {activeRegion.dayCount}</span>
                </div>
                {(["guild", "commons", "directorate"] as FactionId[]).map((fId) => {
                  const faction = activeRegion.factions[fId];
                  const status =
                    faction.resistance !== "none"
                      ? "Resisting"
                      : faction.loyalty >= 70
                        ? "Supportive"
                        : faction.loyalty >= 50
                          ? "Cooperative"
                          : "Unhappy";
                  const statusStyle =
                    status === "Resisting"
                      ? "bg-rose-400/15 text-rose-200 border-rose-300/20"
                      : status === "Supportive"
                        ? "bg-emerald-400/15 text-emerald-200 border-emerald-300/20"
                        : status === "Cooperative"
                          ? "bg-sky-400/15 text-sky-200 border-sky-300/20"
                          : "bg-amber-400/15 text-amber-200 border-amber-300/20";
                  const consequence: Record<FactionId, string> = {
                    guild: "Construction strike: upgrades cost 40% more.",
                    commons: "Plaza protest: city blocks show protest effects.",
                    directorate: "Maintenance decay: council decisions can lose cash.",
                  };
                  const guidance: Record<FactionId, string> = {
                    guild: "Improve trade income and keep the daily budget positive.",
                    commons: "Improve public health, water security, greenery and public trust.",
                    directorate: "Maintain stability, a positive budget and infrastructure investment.",
                  };
                  return (
                    <div key={fId} className="rounded-xl border border-white/10 bg-slate-800/65 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold leading-snug text-stone-100">
                            {faction.name}
                          </div>
                          <div className="mt-0.5 text-[9px] leading-snug text-stone-400">
                            {faction.role}
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide ${statusStyle}`}>
                          {status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="text-stone-400">Loyalty</span>
                        <span className="font-bold tabular-nums text-stone-100">{faction.loyalty}%</span>
                      </div>
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-slate-950/80"
                        role="progressbar"
                        aria-label={`${faction.name} loyalty`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={faction.loyalty}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${faction.loyalty < 30 ? "bg-rose-400" : faction.loyalty < 50 ? "bg-amber-400" : faction.loyalty < 70 ? "bg-sky-400" : "bg-emerald-400"}`}
                          style={{ width: `${faction.loyalty}%` }}
                        />
                      </div>
                      <p className="text-[9px] leading-snug text-stone-400">{faction.grievance}</p>
                      {faction.resistance !== "none" ? (
                        <div className="rounded-lg border border-rose-300/15 bg-rose-400/10 px-2 py-1.5 text-[9px] leading-snug text-rose-100">
                          <span className="font-bold">Active effect: </span>
                          {consequence[fId]}
                        </div>
                      ) : (
                        <div className="rounded-lg bg-white/5 px-2 py-1.5 text-[9px] leading-snug text-stone-300">
                          <span className="font-bold text-emerald-200">Improve relations: </span>
                          {guidance[fId]}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1 pt-1 border-t border-white/10">
                {REGION_ORDER.map((rId) => {
                  const reg = save.regions[rId];
                  const open = reg.unlocked || save.judgeDemoMode;
                  return (
                    <button
                      key={rId}
                      type="button"
                      disabled={!open}
                      onClick={() => {
                        const result = switchActiveRegion(saveRef.current, rId);
                        setStatusNote(result.message);
                        if (result.ok) {
                          setHasInspectedBlock(false);
                          commitSave(result.save);
                        }
                      }}
                      className={`w-full flex justify-between px-2 py-1 rounded text-left ${
                        rId === save.activeRegionId
                          ? "bg-amber-400/25 text-amber-200 font-bold"
                          : "hover:bg-white/10 disabled:opacity-40"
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
          </div>
        </aside>
      )}

      {!menuOpen && (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="absolute top-1/2 -translate-y-1/2 right-3 z-20 rounded-xl bg-slate-900/75 backdrop-blur-md border border-white/15 px-3 py-2 text-xs font-bold shadow-lg"
        >
          MENU
        </button>
      )}

      {/* Council & Living Chronicle Modal Drawer (On Demand) */}
      {councilOpen && (
        <div className="absolute bottom-4 left-3 z-30 w-[min(460px,calc(100vw-24px))] rounded-2xl bg-slate-950/90 backdrop-blur-md border border-white/15 p-3.5 shadow-2xl space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-200">
              Council & Chronicle · {activeRegion.name} (Tier {activeRegion.tier})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  commitSave(setDemoMode(saveRef.current, !saveRef.current.judgeDemoMode))
                }
                className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-semibold"
              >
                Demo: {save.judgeDemoMode ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() => setCouncilOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                Close
              </button>
            </div>
          </div>

          <form onSubmit={handleAskCouncil} className="flex gap-1.5">
            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              className="flex-1 rounded-lg bg-slate-900 border border-white/15 px-2.5 py-1.5 text-xs focus:outline-none focus:border-amber-300"
            />
            <button
              type="submit"
              disabled={loadingDilemma || !canAskToday}
              className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold disabled:opacity-40"
            >
              {loadingDilemma ? "..." : "Ask"}
            </button>
          </form>

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {dilemma.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={!canAskToday && !hasPendingDilemma}
                onClick={() => handleResolveOption(opt)}
                className="w-full text-left p-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 disabled:opacity-40 space-y-0.5"
              >
                <div className="font-bold text-amber-200">
                  {opt.id} · {opt.stanceLabel}
                </div>
                <div className="text-stone-200">{opt.summary}</div>
                <div className="text-[11px] text-stone-400">{opt.consequenceSummary}</div>
                <div className="mt-1 rounded-lg border border-white/10 bg-slate-950/45 px-2 py-1.5">
                  <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Expected faction impact
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ["guild", "Guild"],
                      ["commons", "Commons"],
                      ["directorate", "Directorate"],
                    ] as const).map(([factionId, label]) => {
                      const delta = opt.factionDelta?.[factionId] ?? 0;
                      return (
                        <span
                          key={factionId}
                          className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold ${
                            delta > 0
                              ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                              : delta < 0
                                ? "border-rose-300/20 bg-rose-400/10 text-rose-200"
                                : "border-white/10 bg-white/5 text-slate-400"
                          }`}
                        >
                          {label} {delta > 0 ? "+" : ""}{delta}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {activeResistances.length > 0 && (
            <div className="text-[11px] text-rose-300">
              Active Resistance: {activeResistances.map((r) => r.resistance).join(", ")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
