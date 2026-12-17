import React, { useEffect, useState } from "react";
import {
  ArrowUpCircle,
  Bus,
  GraduationCap,
  Route,
  SlidersHorizontal,
  TrainFront,
  UserPlus,
  Wrench,
} from "lucide-react";
import {
  FACILITY_CATALOG,
  findUpgradeableFacilityCandidate,
  getDistrictUpgradeValidation,
  getRegisteredBusStopSegmentIds,
  getRoadBatchUpgradeValidation,
  validateBuyBus,
  validateFacilityUpgrade,
  validateHireStaff,
} from "../state/cityStore";
import { ROAD_CATEGORY_SPECS } from "../state/roadNetwork";
import type { CityBlock, CityRegionState, UpgradeCategory } from "../types/city";
import type {
  AirportPreviewFeedback,
  BusStopPreviewFeedback,
  MovePreviewFeedback,
  RoadPreviewFeedback,
  WorldInteractionMode,
} from "../world/CityWorldBuilder";
import { soundEngine } from "../world/soundEngine";
import { RoadToolbar } from "./RoadToolbar";

interface BottomManagementPanelProps {
  region: CityRegionState;
  inspectedBlock: CityBlock | null;
  mode: WorldInteractionMode;
  roadPreview: RoadPreviewFeedback | null;
  airportPreview: AirportPreviewFeedback | null;
  busStopPreview?: BusStopPreviewFeedback | null;
  movePreview?: MovePreviewFeedback | null;
  demoMode?: boolean;
  regionalAirportCost: number;
  internationalAirportCost: number;
  onHireStaff: () => void;
  onBuyBus: () => void;
  onUpgradeRoadBatch: () => void;
  onPurchaseUpgrade: (category: UpgradeCategory) => void;
  onUpgradeFacilityAt: (row: number, col: number) => void;
  onFocusParcel: (row: number, col: number) => void;
  onChangeMode: (next: WorldInteractionMode) => void;
  onCancelDraft: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

type DockTab = "manage" | "roads";

const EXPENSIVE_CONFIRM_THRESHOLD = 300;

export function BottomManagementPanel({
  region,
  inspectedBlock,
  mode,
  roadPreview,
  airportPreview,
  busStopPreview = null,
  movePreview = null,
  demoMode = false,
  regionalAirportCost,
  internationalAirportCost,
  onHireStaff,
  onBuyBus,
  onUpgradeRoadBatch,
  onPurchaseUpgrade,
  onUpgradeFacilityAt,
  onFocusParcel,
  onChangeMode,
  onCancelDraft,
  stopCanvasPropagation,
}: BottomManagementPanelProps) {
  const [selectedTab, setSelectedTab] = useState<DockTab>("manage");
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);

  useEffect(() => {
    if (!confirmKey) return;
    const t = window.setTimeout(() => setConfirmKey(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmKey]);

  const activeTab: DockTab = mode.type !== "inspect" ? "roads" : selectedTab;

  const staffCheck = validateHireStaff(region, demoMode);
  const busCheck = validateBuyBus(region, demoMode);
  const roadCheck = getRoadBatchUpgradeValidation(region, undefined, 6, demoMode);
  const infraCheck = getDistrictUpgradeValidation(region, "infrastructure", demoMode);
  const transitCheck = getDistrictUpgradeValidation(region, "transit", demoMode);
  const workersCheck = getDistrictUpgradeValidation(region, "workers", demoMode);
  const busStopCount = getRegisteredBusStopSegmentIds(region).length;

  const inspectedUpgrade =
    inspectedBlock &&
    inspectedBlock.unlocked &&
    inspectedBlock.quarter !== "civic_square" &&
    inspectedBlock.facility !== "none"
      ? {
          block: inspectedBlock,
          validation: validateFacilityUpgrade(region, inspectedBlock, demoMode),
        }
      : null;

  const targetUpgradeCandidate =
    inspectedUpgrade && inspectedUpgrade.validation.nextLevel !== null
      ? inspectedUpgrade
      : findUpgradeableFacilityCandidate(region, demoMode);

  const facilityLabel =
    targetUpgradeCandidate && targetUpgradeCandidate.block.facility !== "none"
      ? FACILITY_CATALOG[targetUpgradeCandidate.block.facility].label
      : "Facility";

  const handleSelectTab = (next: DockTab) => {
    soundEngine.playClick();
    setConfirmKey(null);
    setSelectedTab(next);
    if (next === "manage" && mode.type !== "inspect") {
      onChangeMode({ type: "inspect" });
    }
  };

  const runGuardedAction = (actionKey: string, cost: number, fn: () => void) => {
    if (busyAction) return;
    soundEngine.playClick();
    if (!demoMode && cost >= EXPENSIVE_CONFIRM_THRESHOLD && confirmKey !== actionKey) {
      setConfirmKey(actionKey);
      return;
    }
    setConfirmKey(null);
    setBusyAction(true);
    fn();
    window.setTimeout(() => setBusyAction(false), 180);
  };

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[calc(100vw-24px)]"
    >
      {activeTab === "roads" ? (
        <RoadToolbar
          embedded
          mode={mode}
          preview={roadPreview}
          airportPreview={airportPreview}
          busStopPreview={busStopPreview}
          movePreview={movePreview}
          demoMode={demoMode}
          regionalAirportCost={regionalAirportCost}
          internationalAirportCost={internationalAirportCost}
          onChangeMode={onChangeMode}
          onCancelDraft={onCancelDraft}
          stopCanvasPropagation={stopCanvasPropagation}
          leadingSlot={
            <div className="flex items-center gap-1 pr-1 border-r border-white/15 shrink-0">
              <button
                type="button"
                onClick={() => handleSelectTab("manage")}
                data-testid="dock-tab-manage"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium text-stone-300 hover:text-white hover:bg-white/10 transition whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
                <span>Manage</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectTab("roads")}
                data-testid="dock-tab-roads"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold bg-amber-400 text-slate-950 transition whitespace-nowrap"
              >
                <Route className="w-3.5 h-3.5" />
                <span>Roads & Air</span>
              </button>
            </div>
          }
        />
      ) : (
        <div className="flex items-center gap-1 rounded-xl bg-slate-950/95 border border-white/15 p-1 shadow-xl text-xs tabular-nums overflow-x-auto max-w-full">
          {/* Dock Switcher */}
          <div className="flex items-center gap-1 pr-1 border-r border-white/15 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab("manage")}
              data-testid="dock-tab-manage"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold bg-amber-400 text-slate-950 transition whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Manage</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab("roads")}
              data-testid="dock-tab-roads"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium text-stone-300 hover:text-white hover:bg-white/10 transition whitespace-nowrap"
            >
              <Route className="w-3.5 h-3.5 text-sky-300" />
              <span>Roads & Air</span>
            </button>
          </div>

          {/* 1. Hire Staff */}
          <button
            type="button"
            disabled={!staffCheck.permitted || busyAction}
            onClick={() => runGuardedAction("staff", staffCheck.cost, onHireStaff)}
            data-testid="manage-hire-staff"
            title={
              staffCheck.reason ??
              `Hire municipal staff (+4 workers, +3 skilled, boost output; wage -$5/cycle). Active hired: ${staffCheck.hiredStaff}, Efficiency: ${region.workforce?.workerEfficiency ?? 100}%`
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:hover:bg-white/5 disabled:text-stone-400 ${
              confirmKey === "staff"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-emerald-950/70 hover:text-emerald-200 text-stone-100"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{confirmKey === "staff" ? `Confirm $${staffCheck.cost}?` : `Staff (${staffCheck.hiredStaff})`}</span>
            {confirmKey !== "staff" && (
              <span className="text-[10px] text-amber-300">
                {demoMode && staffCheck.permitted
                  ? "Free"
                  : staffCheck.cost > 0
                    ? `$${staffCheck.cost}`
                    : "Max"}
              </span>
            )}
          </button>

          {/* 2. Add Bus + Bus Stop shortcut */}
          <button
            type="button"
            disabled={!busCheck.permitted || busyAction}
            onClick={() => runGuardedAction("bus", busCheck.cost, onBuyBus)}
            data-testid="manage-add-bus"
            title={
              busCheck.reason ??
              `Commission municipal bus (+24 transit capacity, +$24/cycle fares, -$7/cycle upkeep, +1 live road bus). Fleet: ${region.transit?.fleetVehicles ?? 0} · Active stops: ${busStopCount}`
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:hover:bg-white/5 disabled:text-stone-400 ${
              confirmKey === "bus"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-sky-950/70 hover:text-sky-200 text-stone-100"
            }`}
          >
            <Bus className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span>{confirmKey === "bus" ? `Confirm $${busCheck.cost}?` : `Buses (${region.transit?.fleetVehicles ?? 0})`}</span>
            {confirmKey !== "bus" && (
              <span className="text-[10px] text-amber-300">
                {demoMode && busCheck.permitted
                  ? "Free"
                  : busCheck.cost > 0
                    ? `$${busCheck.cost}`
                    : "Max"}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeMode({ type: "toggle_bus_stop" })}
            data-testid="manage-bus-stop-tool"
            title={`Place/Remove explicit roadside Bus Stops on Collector+ roads (active stops: ${busStopCount})`}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 bg-white/5 hover:bg-amber-950/60 text-amber-200"
          >
            <span>Stops ({busStopCount})</span>
          </button>

          {/* 3. Upgrade Roads */}
          <button
            type="button"
            disabled={!roadCheck.permitted || busyAction}
            onClick={() => runGuardedAction("roads", roadCheck.cost, onUpgradeRoadBatch)}
            data-testid="manage-upgrade-roads"
            title={
              roadCheck.reason ??
              `Upgrade ${roadCheck.segmentCount} connected ${roadCheck.fromCategory ? ROAD_CATEGORY_SPECS[roadCheck.fromCategory].label : ""} segments to ${roadCheck.toCategory ? ROAD_CATEGORY_SPECS[roadCheck.toCategory].label : ""} (${roadCheck.totalEligibleCount} eligible)`
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:hover:bg-white/5 disabled:text-stone-400 ${
              confirmKey === "roads"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-indigo-950/70 hover:text-indigo-200 text-stone-100"
            }`}
          >
            <Route className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
            <span>
              {confirmKey === "roads"
                ? `Confirm $${roadCheck.cost}?`
                : roadCheck.toCategory
                  ? `Roads→${roadCheck.toCategory === "collector" ? "Col" : roadCheck.toCategory === "boulevard" ? "Blvd" : "Trn"}`
                  : "Roads Max"}
            </span>
            {confirmKey !== "roads" && roadCheck.toCategory && (
              <span className="text-[10px] text-amber-300">
                {demoMode ? "Free" : roadCheck.cost > 0 ? `$${roadCheck.cost}` : ""}
              </span>
            )}
          </button>

          <div className="h-4 w-px bg-white/15 mx-0.5 shrink-0" />

          {/* 4. Town Facilities Upgrade */}
          {targetUpgradeCandidate ? (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                if (targetUpgradeCandidate.validation.permitted) {
                  runGuardedAction(
                    `fac_${targetUpgradeCandidate.block.row}_${targetUpgradeCandidate.block.col}`,
                    targetUpgradeCandidate.validation.cost,
                    () =>
                      onUpgradeFacilityAt(
                        targetUpgradeCandidate.block.row,
                        targetUpgradeCandidate.block.col
                      )
                  );
                } else {
                  soundEngine.playClick();
                  onFocusParcel(
                    targetUpgradeCandidate.block.row,
                    targetUpgradeCandidate.block.col
                  );
                }
              }}
              data-testid="manage-upgrade-facility"
              title={
                targetUpgradeCandidate.validation.reason
                  ? `${facilityLabel} (${targetUpgradeCandidate.block.row + 1},${targetUpgradeCandidate.block.col + 1}): ${targetUpgradeCandidate.validation.reason}. Click to inspect.`
                  : `Upgrade ${facilityLabel} at (${targetUpgradeCandidate.block.row + 1},${targetUpgradeCandidate.block.col + 1}) to L${targetUpgradeCandidate.validation.nextLevel} for ${demoMode ? "Free" : `$${targetUpgradeCandidate.validation.cost}`}`
              }
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                confirmKey ===
                `fac_${targetUpgradeCandidate.block.row}_${targetUpgradeCandidate.block.col}`
                  ? "bg-amber-400 text-slate-950 font-semibold"
                  : targetUpgradeCandidate.validation.permitted
                    ? "bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-400/30"
                    : "bg-white/5 hover:bg-white/10 text-stone-300"
              }`}
            >
              <ArrowUpCircle className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>
                {confirmKey ===
                `fac_${targetUpgradeCandidate.block.row}_${targetUpgradeCandidate.block.col}`
                  ? `Confirm $${targetUpgradeCandidate.validation.cost}?`
                  : `${facilityLabel} L${targetUpgradeCandidate.validation.nextLevel}`}
              </span>
              {confirmKey !==
                `fac_${targetUpgradeCandidate.block.row}_${targetUpgradeCandidate.block.col}` && (
                <span className="text-[10px] text-amber-300">
                  {demoMode && targetUpgradeCandidate.validation.permitted
                    ? "Free"
                    : `$${targetUpgradeCandidate.validation.cost}`}
                </span>
              )}
            </button>
          ) : (
            <span className="px-2 py-1 text-[11px] text-stone-400 whitespace-nowrap shrink-0">
              Facilities Max
            </span>
          )}

          <div className="h-4 w-px bg-white/15 mx-0.5 shrink-0" />

          {/* 5. District Systems */}
          <button
            type="button"
            disabled={!infraCheck.permitted || busyAction}
            onClick={() =>
              runGuardedAction("infra", infraCheck.cost, () => onPurchaseUpgrade("infrastructure"))
            }
            data-testid="manage-upgrade-infrastructure"
            title={
              infraCheck.reason ??
              `Upgrade District Infrastructure to L${infraCheck.level + 1} (expands water/power grid & unlocks L2–L3 buildings)`
            }
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:text-stone-500 ${
              confirmKey === "infra"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-amber-950/60 hover:text-amber-200 text-stone-200"
            }`}
          >
            <Wrench className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{confirmKey === "infra" ? `Confirm $${infraCheck.cost}?` : `Infra L${infraCheck.level}`}</span>
            {confirmKey !== "infra" && infraCheck.level < 4 && (
              <span className="text-[10px] text-amber-300">
                {demoMode ? "Free" : `$${infraCheck.cost}`}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={!transitCheck.permitted || busyAction}
            onClick={() =>
              runGuardedAction("transit", transitCheck.cost, () => onPurchaseUpgrade("transit"))
            }
            data-testid="manage-upgrade-transit"
            title={
              transitCheck.reason ??
              `Upgrade Public Transit Tier to L${transitCheck.level + 1} (expands fleet, reliability & clean transit)`
            }
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:text-stone-500 ${
              confirmKey === "transit"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-sky-950/60 hover:text-sky-200 text-stone-200"
            }`}
          >
            <TrainFront className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span>{confirmKey === "transit" ? `Confirm $${transitCheck.cost}?` : `Transit L${transitCheck.level}`}</span>
            {confirmKey !== "transit" && transitCheck.level < 4 && (
              <span className="text-[10px] text-amber-300">
                {demoMode ? "Free" : `$${transitCheck.cost}`}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={!workersCheck.permitted || busyAction}
            onClick={() =>
              runGuardedAction("workers", workersCheck.cost, () => onPurchaseUpgrade("workers"))
            }
            data-testid="manage-upgrade-workers"
            title={
              workersCheck.reason ??
              `Upgrade Workforce Training to L${workersCheck.level + 1} (trains skilled specialists & raises output)`
            }
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 disabled:opacity-45 disabled:text-stone-500 ${
              confirmKey === "workers"
                ? "bg-amber-400 text-slate-950 font-semibold"
                : "bg-white/5 hover:bg-emerald-950/60 hover:text-emerald-200 text-stone-200"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>{confirmKey === "workers" ? `Confirm $${workersCheck.cost}?` : `Training L${workersCheck.level}`}</span>
            {confirmKey !== "workers" && workersCheck.level < 4 && (
              <span className="text-[10px] text-amber-300">
                {demoMode ? "Free" : `$${workersCheck.cost}`}
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
