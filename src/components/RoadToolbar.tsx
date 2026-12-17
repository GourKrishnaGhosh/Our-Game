import React, { useState } from "react";
import {
  BookOpen,
  Bus,
  Hammer,
  MousePointer,
  Move,
  Plane,
  RotateCw,
  Route,
  Trash2,
  X,
} from "lucide-react";
import { BUS_STOP_PLACEMENT_COST } from "../state/cityStore";
import {
  getRoadClassificationGuide,
  ROAD_CATEGORY_ORDER,
  ROAD_CATEGORY_SPECS,
} from "../state/roadNetwork";
import type { RoadCategory } from "../types/city";
import type {
  AirportPreviewFeedback,
  BusStopPreviewFeedback,
  MovePreviewFeedback,
  RoadPreviewFeedback,
  WorldInteractionMode,
} from "../world/CityWorldBuilder";

interface RoadToolbarProps {
  mode: WorldInteractionMode;
  preview: RoadPreviewFeedback | null;
  airportPreview: AirportPreviewFeedback | null;
  busStopPreview?: BusStopPreviewFeedback | null;
  movePreview?: MovePreviewFeedback | null;
  demoMode?: boolean;
  regionalAirportCost: number;
  internationalAirportCost: number;
  onChangeMode: (next: WorldInteractionMode) => void;
  onCancelDraft: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
  embedded?: boolean;
  leadingSlot?: React.ReactNode;
}

const SHORT_CATEGORY_NAMES: Record<RoadCategory, string> = {
  local: "Local",
  collector: "Collector",
  boulevard: "Boulevard",
  transit: "Transit",
};

export function RoadToolbar({
  mode,
  preview,
  airportPreview,
  busStopPreview = null,
  movePreview = null,
  demoMode = false,
  regionalAirportCost,
  internationalAirportCost,
  onChangeMode,
  onCancelDraft,
  stopCanvasPropagation,
  embedded = false,
  leadingSlot,
}: RoadToolbarProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const isBuildMode = mode.type !== "inspect";
  const roadGuide = getRoadClassificationGuide();

  const rotateAirport = () => {
    if (mode.type !== "build_airport") return;
    const nextRot = ((mode.rotation + 1) % 4) as 0 | 1 | 2 | 3;
    onChangeMode({ ...mode, rotation: nextRot });
  };

  const inner = (
    <>
      {guideOpen && (
        <div className="w-[min(740px,100%)] rounded-xl bg-slate-950/95 border border-white/15 p-3 shadow-2xl text-[11px] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-200">
              Road Classification Guide (Roads upgrade up cleanly & never silently downgrade)
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="p-0.5 rounded text-stone-400 hover:text-white hover:bg-white/10"
              aria-label="Close road guide"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {roadGuide.map((item) => (
              <div
                key={item.category}
                className="rounded-lg bg-slate-900/90 border border-white/10 p-2 space-y-1"
              >
                <div className="flex items-center justify-between font-semibold text-stone-100">
                  <span>{item.label}</span>
                  <span className="text-amber-300">{demoMode ? "Free" : `$${item.cost}/seg`}</span>
                </div>
                <div className="text-[10px] text-sky-300">
                  Cap {item.capacity} ·{" "}
                  {item.supportsTram
                    ? "Cars + Bus + Tram"
                    : item.supportsBus
                      ? "Cars + Bus Stops"
                      : "Cars & Service"}
                </div>
                <p className="text-[10px] text-stone-400 leading-snug">{item.whenToUse}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {isBuildMode && (
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-950/95 border border-white/15 px-3 py-1.5 text-[11px] shadow-xl tabular-nums">
          {mode.type === "build_airport" ? (
            <>
              <Plane className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="text-stone-100 font-medium">
                  {mode.level === 2 ? "Intl. Airport (3×2)" : "Reg. Airport (2×2)"} ·{" "}
                  <span className="text-amber-200 font-semibold">
                    {demoMode
                      ? "Free"
                      : `$${airportPreview?.cost ?? (mode.level === 2 ? internationalAirportCost : regionalAirportCost)}`}
                  </span>
                </span>
                {!airportPreview ? (
                  <span className="text-stone-300">Hover & click plot to construct</span>
                ) : airportPreview.permitted ? (
                  <span className="text-emerald-300 font-medium">
                    Click to build ({airportPreview.spanRows}×{airportPreview.spanCols})
                  </span>
                ) : (
                  <span className="text-rose-300 font-medium">
                    {airportPreview.reason ?? "Cannot place airport here"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={rotateAirport}
                data-testid="rotate-airport"
                title="Rotate runway orientation (R)"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-sky-200 text-[10px] font-medium"
              >
                <RotateCw className="w-3 h-3" />
                <span>Rotate</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode({ type: "inspect" })}
                className="p-0.5 rounded text-stone-400 hover:text-white hover:bg-white/10"
                title="Exit airport tool (Esc)"
                aria-label="Exit airport tool"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : mode.type === "toggle_bus_stop" ? (
            <>
              <Bus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="text-stone-100 font-medium">
                  Bus Stop Tool ·{" "}
                  <span className="text-amber-200 font-semibold">
                    {demoMode ? "Free" : `$${BUS_STOP_PLACEMENT_COST}`}
                  </span>
                </span>
                {!busStopPreview || !busStopPreview.segmentId ? (
                  <span className="text-stone-300">
                    Click any Collector, Boulevard, or Transit segment to add/remove a bus stop
                  </span>
                ) : busStopPreview.permitted ? (
                  <span
                    className={
                      busStopPreview.action === "remove"
                        ? "text-amber-200 font-medium"
                        : "text-emerald-300 font-medium"
                    }
                  >
                    {busStopPreview.action === "remove"
                      ? `Click to remove stop (${busStopPreview.segmentId})`
                      : `Click to place Bus Stop (${demoMode ? "Free" : `$${busStopPreview.cost}`})`}
                  </span>
                ) : (
                  <span className="text-rose-300 font-medium">
                    {busStopPreview.reason ?? "Cannot place bus stop here"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onChangeMode({ type: "inspect" })}
                className="p-0.5 rounded text-stone-400 hover:text-white hover:bg-white/10"
                title="Exit bus stop tool (Esc)"
                aria-label="Exit bus stop tool"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : mode.type === "move_building" ? (
            <>
              <Move className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="text-stone-100 font-medium">
                  Relocate ({mode.fromRow + 1},{mode.fromCol + 1})
                </span>
                {!movePreview ? (
                  <span className="text-stone-300">
                    Click any vacant road-connected parcel to move building
                  </span>
                ) : movePreview.permitted ? (
                  <span className="text-emerald-300 font-medium">
                    Click ({movePreview.toRow + 1},{movePreview.toCol + 1}) to relocate (
                    {demoMode ? "Free" : `$${movePreview.cost}`})
                  </span>
                ) : (
                  <span className="text-rose-300 font-medium">
                    {movePreview.reason ?? "Choose an open connected parcel"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onChangeMode({ type: "inspect" })}
                className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-stone-200 text-[10px] font-medium"
                title="Cancel relocation (Esc)"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              {mode.type === "build_road" ? (
                <Hammer className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              ) : (
                <Trash2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}

              {!preview || !preview.startNode ? (
                <span className="text-stone-200 whitespace-nowrap">
                  {mode.type === "build_road"
                    ? `${ROAD_CATEGORY_SPECS[mode.category].label}: click start intersection`
                    : "Remove Road: click start intersection"}
                </span>
              ) : mode.type === "build_road" ? (
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-stone-200">
                    {preview.segmentCount} seg{preview.segmentCount === 1 ? "" : "s"} ·{" "}
                    <span className="text-amber-200 font-semibold">
                      {demoMode ? "Free" : `$${preview.cost}`}
                    </span>
                  </span>
                  {preview.permitted ? (
                    <span className="text-emerald-300 font-medium">Click end to pave</span>
                  ) : (
                    <span className="text-rose-300 font-medium">
                      {preview.reason ?? "Cannot build here"}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-stone-200">
                    {preview.segmentCount} seg{preview.segmentCount === 1 ? "" : "s"} ·{" "}
                    <span className="text-emerald-300 font-semibold">+${preview.refund}</span>
                  </span>
                  {preview.permitted ? (
                    <span className="text-amber-200 font-medium">Click end to remove</span>
                  ) : (
                    <span className="text-rose-300 font-medium">
                      {preview.reason ?? "Select existing road"}
                    </span>
                  )}
                </div>
              )}

              {preview?.startNode ? (
                <button
                  type="button"
                  onClick={onCancelDraft}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-stone-200 text-[10px] font-medium"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeMode({ type: "inspect" })}
                  className="p-0.5 rounded text-stone-400 hover:text-white hover:bg-white/10"
                  title="Exit road tool (Esc)"
                  aria-label="Exit road tool"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 rounded-xl bg-slate-950/95 border border-white/15 p-1 shadow-xl text-xs tabular-nums overflow-x-auto max-w-full">
        {leadingSlot}
        <button
          type="button"
          onClick={() => onChangeMode({ type: "inspect" })}
          data-testid="mode-inspect"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            mode.type === "inspect"
              ? "bg-amber-400 text-slate-950 font-semibold"
              : "text-stone-300 hover:text-white hover:bg-white/10"
          }`}
        >
          <MousePointer className="w-3.5 h-3.5" />
          <span>Inspect</span>
        </button>

        <div className="h-4 w-px bg-white/15 mx-0.5 shrink-0" />

        {ROAD_CATEGORY_ORDER.map((cat) => {
          const spec = ROAD_CATEGORY_SPECS[cat];
          const active = mode.type === "build_road" && mode.category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onChangeMode({ type: "build_road", category: cat })}
              data-testid={`mode-road-${cat}`}
              title={`${spec.label} (${demoMode ? "Free" : `$${spec.cost}/segment`})`}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
                active
                  ? "bg-sky-500 text-slate-950 font-semibold"
                  : "text-stone-200 hover:text-white hover:bg-white/10"
              }`}
            >
              <Route className="w-3.5 h-3.5 opacity-85" />
              <span>{SHORT_CATEGORY_NAMES[cat]}</span>
              <span
                className={`text-[10px] ${
                  active ? "text-slate-900 font-semibold" : "text-amber-300"
                }`}
              >
                {demoMode ? "Free" : `$${spec.cost}`}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onChangeMode({ type: "toggle_bus_stop" })}
          data-testid="mode-bus-stop"
          title={`Place or remove a roadside Bus Stop (${demoMode ? "Free" : `$${BUS_STOP_PLACEMENT_COST}`})`}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            mode.type === "toggle_bus_stop"
              ? "bg-amber-400 text-slate-950 font-semibold"
              : "text-amber-200 hover:text-white hover:bg-amber-950/60"
          }`}
        >
          <Bus className="w-3.5 h-3.5" />
          <span>Bus Stop</span>
          <span
            className={`text-[10px] ${
              mode.type === "toggle_bus_stop" ? "text-slate-900 font-semibold" : "text-amber-300"
            }`}
          >
            {demoMode ? "Free" : `$${BUS_STOP_PLACEMENT_COST}`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          data-testid="toggle-road-guide"
          title="Open Road Classification Guide"
          className={`flex items-center gap-1 px-2 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            guideOpen
              ? "bg-white/20 text-white"
              : "text-stone-300 hover:text-white hover:bg-white/10"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 text-sky-300" />
          <span>Guide</span>
        </button>

        <div className="h-4 w-px bg-white/15 mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => onChangeMode({ type: "remove_road" })}
          data-testid="mode-remove-road"
          title="Demolish road segments and recover partial cost"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            mode.type === "remove_road"
              ? "bg-rose-500 text-white font-semibold"
              : "text-rose-200 hover:text-white hover:bg-rose-950/60"
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Remove</span>
        </button>

        <div className="h-4 w-px bg-white/15 mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={() =>
            onChangeMode({
              type: "build_airport",
              level: 1,
              rotation: mode.type === "build_airport" ? mode.rotation : 0,
            })
          }
          data-testid="mode-airport-regional"
          title={`Regional Airport (2×2 parcels · ${demoMode ? "Free" : `$${regionalAirportCost}`})`}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            mode.type === "build_airport" && mode.level === 1
              ? "bg-emerald-500 text-slate-950 font-semibold"
              : "text-emerald-200 hover:text-white hover:bg-emerald-950/60"
          }`}
        >
          <Plane className="w-3.5 h-3.5" />
          <span>Reg. Airport</span>
          <span
            className={`text-[10px] ${
              mode.type === "build_airport" && mode.level === 1
                ? "text-slate-900 font-semibold"
                : "text-amber-300"
            }`}
          >
            {demoMode ? "Free" : `$${regionalAirportCost}`}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            onChangeMode({
              type: "build_airport",
              level: 2,
              rotation: mode.type === "build_airport" ? mode.rotation : 0,
            })
          }
          data-testid="mode-airport-intl"
          title={`International Airport (3×2 parcels · ${demoMode ? "Free" : `$${internationalAirportCost}`})`}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium transition whitespace-nowrap shrink-0 ${
            mode.type === "build_airport" && mode.level === 2
              ? "bg-emerald-500 text-slate-950 font-semibold"
              : "text-emerald-200 hover:text-white hover:bg-emerald-950/60"
          }`}
        >
          <Plane className="w-3.5 h-3.5" />
          <span>Intl. Airport</span>
          <span
            className={`text-[10px] ${
              mode.type === "build_airport" && mode.level === 2
                ? "text-slate-900 font-semibold"
                : "text-amber-300"
            }`}
          >
            {demoMode ? "Free" : `$${internationalAirportCost}`}
          </span>
        </button>
      </div>
    </>
  );

  if (embedded) return inner;

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[calc(100vw-24px)]"
    >
      {inner}
    </div>
  );
}
