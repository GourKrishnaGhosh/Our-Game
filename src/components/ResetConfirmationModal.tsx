import React, { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { soundEngine } from "../world/soundEngine";

interface ResetConfirmationModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function ResetConfirmationModal({
  isOpen,
  onConfirm,
  onCancel,
  stopCanvasPropagation,
}: ResetConfirmationModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSubmitting(false);
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    soundEngine.playDemolish();
    onConfirm();
  };

  const handleCancel = () => {
    setIsSubmitting(false);
    soundEngine.playClick();
    onCancel();
  };

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      onClick={handleCancel}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 text-xs select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-modal-title"
      data-testid="reset-confirm-modal"
    >
      <div
        onClick={stopCanvasPropagation}
        className="w-[min(440px,calc(100vw-32px))] rounded-2xl bg-slate-950 border border-rose-500/35 p-5 shadow-2xl text-stone-100 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="reset-modal-title" className="text-sm font-semibold text-white">
                Reset Your City?
              </h2>
              <p className="text-[11px] text-stone-400">Irreversible Action</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition shrink-0"
            aria-label="Cancel reset"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-stone-300 leading-relaxed">
          Are you sure you want to start a new city? Your current buildings, upgrades, progress and city development will be reset. This action cannot be undone.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={handleCancel}
            disabled={isSubmitting}
            data-testid="cancel-reset-city-btn"
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-stone-300 hover:text-white font-medium transition text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            data-testid="confirm-reset-city-btn"
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold transition text-xs shadow-lg shadow-rose-950/50"
          >
            {isSubmitting ? "Resetting..." : "Reset City"}
          </button>
        </div>
      </div>
    </div>
  );
}
