import React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export interface HudNotificationItem {
  id: string;
  title: string;
  detail?: string;
  deltaText?: string;
  tone: "positive" | "negative" | "warning" | "neutral";
  createdAt: number;
}

interface HudNotificationsProps {
  items: HudNotificationItem[];
  onDismiss: (id: string) => void;
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

function toneClasses(tone: HudNotificationItem["tone"]): string {
  switch (tone) {
    case "positive":
      return "border-emerald-400/45 bg-[#0F1E24]/95 text-emerald-100";
    case "negative":
      return "border-rose-400/50 bg-[#0F1E24]/95 text-rose-100";
    case "warning":
      return "border-amber-400/45 bg-[#0F1E24]/95 text-amber-100";
    default:
      return "border-white/20 bg-[#0F1E24]/95 text-stone-100";
  }
}

function ToneIcon({ tone }: { tone: HudNotificationItem["tone"] }) {
  if (tone === "positive") {
    return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0 mt-0.5" />;
  }
  if (tone === "negative" || tone === "warning") {
    return (
      <AlertTriangle
        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
          tone === "negative" ? "text-rose-300" : "text-amber-300"
        }`}
      />
    );
  }
  return <Info className="w-3.5 h-3.5 text-sky-300 shrink-0 mt-0.5" />;
}

export function HudNotifications({
  items,
  onDismiss,
  stopCanvasPropagation,
}: HudNotificationsProps) {
  if (items.length === 0) return null;

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed bottom-36 sm:bottom-32 lg:bottom-20 left-1/2 -translate-x-1/2 z-30 flex flex-col gap-2 w-[min(340px,calc(100vw-24px))] tabular-nums"
      aria-live="polite"
    >
      {items.slice(-3).map((item) => (
        <div
          key={item.id}
          className={`flex items-start justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs shadow-xl ${toneClasses(item.tone)}`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <ToneIcon tone={item.tone} />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-baseline gap-2">
                <span className="font-semibold leading-snug truncate">{item.title}</span>
                {item.deltaText && (
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 ${
                      item.tone === "positive"
                        ? "text-emerald-300"
                        : item.tone === "negative"
                          ? "text-rose-300"
                          : "text-amber-300"
                    }`}
                  >
                    {item.deltaText}
                  </span>
                )}
              </div>
              {item.detail && (
                <p className="text-[11px] text-stone-200 leading-snug line-clamp-2">
                  {item.detail}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss(item.id)}
            className="p-0.5 rounded text-stone-400 hover:text-white shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
