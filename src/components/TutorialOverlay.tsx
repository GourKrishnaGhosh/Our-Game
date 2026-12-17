import React from "react";
import { ArrowRight, BookOpen, CheckCircle2, X } from "lucide-react";

import { TUTORIAL_STEPS } from "../state/tutorialSteps";

interface TutorialOverlayProps {
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onSkipStep: (stepId: string) => void;
  onDismiss: () => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function TutorialOverlay({
  stepIndex,
  onNext,
  onPrev,
  onSkipStep,
  onDismiss,
  stopCanvasPropagation,
}: TutorialOverlayProps) {
  const safeIndex = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
  const step = TUTORIAL_STEPS[safeIndex];
  const isLast = safeIndex >= TUTORIAL_STEPS.length - 1;

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed top-20 right-3 z-20 w-[min(320px,calc(100vw-24px))] rounded-2xl bg-slate-950/95 border border-amber-400/35 p-3.5 shadow-2xl text-xs space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-amber-300 font-semibold">
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>{step.title}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/10"
          title="Hide guide"
          aria-label="Hide guide"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="text-[11px] text-stone-200 leading-relaxed">{step.body}</p>
      <p className="text-[10px] text-sky-300 leading-snug">{step.hint}</p>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
        <span className="text-[10px] text-stone-400">
          Step {safeIndex + 1} / {TUTORIAL_STEPS.length}
        </span>
        <div className="flex items-center gap-1.5">
          {safeIndex > 0 && (
            <button
              type="button"
              onClick={onPrev}
              className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-stone-200 text-[11px]"
            >
              Back
            </button>
          )}
          {!isLast && (
            <button
              type="button"
              onClick={() => onSkipStep(step.id)}
              className="px-2 py-1 rounded-lg text-stone-400 hover:text-stone-200 text-[11px]"
            >
              Skip
            </button>
          )}
          <button
            type="button"
            onClick={isLast ? onDismiss : onNext}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11px]"
          >
            {isLast ? (
              <>
                <CheckCircle2 className="w-3 h-3" />
                <span>Finish</span>
              </>
            ) : (
              <>
                <span>Next</span>
                <ArrowRight className="w-3 h-3" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
