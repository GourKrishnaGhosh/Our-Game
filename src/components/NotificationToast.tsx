import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Hammer, Info, X } from "lucide-react";
import { notificationStore, type AppNotification } from "../state/notificationStore";

interface NotificationToastContainerProps {
  stopCanvasPropagation: (e: React.SyntheticEvent) => void;
}

export function NotificationToastContainer({
  stopCanvasPropagation,
}: NotificationToastContainerProps) {
  const [toasts, setToasts] = useState<AppNotification[]>([]);

  useEffect(() => {
    return notificationStore.subscribe((list) => {
      setToasts(list);
    });
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      onPointerDown={stopCanvasPropagation}
      onPointerUp={stopCanvasPropagation}
      onWheel={stopCanvasPropagation}
      className="pointer-events-auto fixed top-16 right-4 z-40 flex flex-col gap-2 max-w-sm w-full select-none"
    >
      {toasts.map((toast) => {
        let borderTone = "border-white/15 bg-slate-950/95";
        let icon = <Info className="w-4 h-4 text-sky-400 shrink-0" />;

        if (toast.type === "success") {
          borderTone = "border-emerald-500/40 bg-slate-950/95";
          icon = <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
        } else if (toast.type === "warning") {
          borderTone = "border-amber-500/40 bg-slate-950/95";
          icon = <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />;
        } else if (toast.type === "construction") {
          borderTone = "border-sky-500/40 bg-slate-950/95";
          icon = <Hammer className="w-4 h-4 text-sky-400 shrink-0" />;
        }

        return (
          <div
            key={toast.id}
            className={`flex items-start justify-between gap-3 p-3 rounded-xl border shadow-xl text-stone-100 text-xs backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200 ${borderTone}`}
          >
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5">{icon}</div>
              <div className="space-y-0.5">
                <div className="font-semibold text-stone-100 text-xs">{toast.title}</div>
                {toast.message && (
                  <div className="text-[11px] text-stone-300 leading-snug">
                    {toast.message}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => notificationStore.dismiss(toast.id)}
              className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition shrink-0"
              title="Dismiss notification"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
