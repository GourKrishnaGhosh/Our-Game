import React from "react";
import { X } from "lucide-react";
import type { CityRegionState } from "../types/city";

interface ChronicleModalProps {
  region: CityRegionState;
  onClose: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function ChronicleModal({
  region,
  onClose,
  stopCanvasPropagation,
}: ChronicleModalProps) {
  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(620px,100%)] max-h-[82vh] flex flex-col rounded-2xl bg-slate-950 border border-white/15 p-5 shadow-2xl space-y-3 text-xs"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-amber-200">
              Chronicle · {region.name}
            </h2>
            <p className="text-[11px] text-stone-400">
              Recorded builds, missions, decrees, and daily summaries
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close chronicle"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {region.chronicle.length === 0 ? (
            <div className="text-stone-400 py-8 text-center">
              No city history yet. Construct buildings, ask the World Director, or advance days to record events.
            </div>
          ) : (
            region.chronicle.map((entry) => (
              <div
                key={entry.id}
                className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px] text-stone-400">
                  <span className="font-semibold text-amber-300 capitalize">
                    Day {entry.day} · {entry.kind.replace("_", " ")}
                  </span>
                  <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                </div>
                <div className="font-semibold text-stone-100">{entry.chosenStance}</div>
                <div className="text-[11px] text-stone-300">{entry.consequenceSummary}</div>
                {entry.kind === "decree" && entry.advisorPushback && (
                  <div className="text-[11px] text-stone-400">{entry.advisorPushback}</div>
                )}
                {entry.erectedMonument && (
                  <div className="text-[11px] text-amber-200">
                    Monument Built: {entry.erectedMonument.title}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
