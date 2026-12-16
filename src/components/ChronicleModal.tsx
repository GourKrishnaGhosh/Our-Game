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
        data-testid="town-journal-modal"
        className="w-[min(620px,100%)] max-h-[82vh] flex flex-col rounded-2xl bg-[#0F1E24] border border-white/15 p-5 shadow-2xl space-y-3 text-xs tabular-nums"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F6F3EB]">
              Town Journal · {region.name}
            </h2>
            <p className="text-[11px] text-stone-300">
              Recent buildings, resident requests, level milestones, and daily notes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white"
            aria-label="Close Town Journal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {region.chronicle.length === 0 ? (
            <div className="text-stone-300 py-8 text-center">
              Your town journal is empty so far. Build a plot, fulfill a resident request, or advance to the next day.
            </div>
          ) : (
            region.chronicle.map((entry) => (
              <div
                key={entry.id}
                className="p-3 rounded-xl bg-[#152830] border border-white/10 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px] text-stone-400">
                  <span className="font-semibold text-amber-200 capitalize">
                    Day {entry.day} · {entry.kind.replace(/_/g, " ")}
                  </span>
                  {typeof entry.cashDelta === "number" && entry.cashDelta !== 0 ? (
                    <span
                      className={`font-mono font-semibold ${
                        entry.cashDelta > 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {entry.cashDelta > 0
                        ? `+$${entry.cashDelta}`
                        : `-$${Math.abs(entry.cashDelta)}`}
                    </span>
                  ) : (
                    <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  )}
                </div>
                <div className="font-semibold text-stone-100">{entry.title}</div>
                <div className="text-[11px] text-stone-200">{entry.summary}</div>
                {entry.detail && (
                  <div className="text-[11px] text-stone-400">{entry.detail}</div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
