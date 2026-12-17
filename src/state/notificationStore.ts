export interface AppNotification {
  id: string;
  type: "info" | "success" | "warning" | "construction";
  title: string;
  message?: string;
  timestamp: number;
  duration?: number;
}

type NotificationListener = (notifications: AppNotification[]) => void;

class NotificationManager {
  private notifications: AppNotification[] = [];
  private listeners: Set<NotificationListener> = new Set();
  private maxToasts = 4;

  public subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener);
    listener([...this.notifications]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const copy = [...this.notifications];
    for (const l of this.listeners) {
      l(copy);
    }
  }

  public push(notif: Omit<AppNotification, "id" | "timestamp">): string {
    const id = `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const full: AppNotification = {
      ...notif,
      id,
      timestamp: Date.now(),
      duration: notif.duration ?? 4500,
    };

    this.notifications = [full, ...this.notifications].slice(0, this.maxToasts);
    this.notify();

    if (full.duration && full.duration > 0 && typeof window !== "undefined") {
      window.setTimeout(() => {
        this.dismiss(id);
      }, full.duration);
    }

    return id;
  }

  public dismiss(id: string): void {
    const prevLen = this.notifications.length;
    this.notifications = this.notifications.filter((n) => n.id !== id);
    if (this.notifications.length !== prevLen) {
      this.notify();
    }
  }

  public clear(): void {
    this.notifications = [];
    this.notify();
  }
}

export const notificationStore = new NotificationManager();
