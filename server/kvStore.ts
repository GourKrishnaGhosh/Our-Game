export type StorageBackendMode = "shared_rest_kv" | "dev_memory";

export interface SharedStorageAdapter {
  readonly mode: StorageBackendMode;
  readonly isSharedPersistent: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  getNumber(key: string): Promise<number>;
  incrementBy(key: string, delta: number, ttlSec: number): Promise<number>;
  recordAndCountSlidingWindow(
    key: string,
    windowMs: number,
    maxAllowed: number,
    nowMs?: number
  ): Promise<{ allowed: boolean; count: number; retryAfterSec: number }>;
  consumeOnce(key: string, ttlSec: number): Promise<boolean>;
}

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

/**
 * Single-instance in-memory adapter for local development, automated tests,
 * and single-instance hackathon deployments (zero external KV credentials required).
 * Multi-instance production deployments can enable UpstashRestStorageAdapter via KV_REST_API_*.
 */
export class InMemoryDevStorageAdapter implements SharedStorageAdapter {
  readonly mode: StorageBackendMode = "dev_memory";
  readonly isSharedPersistent = false;

  private readonly kv = new Map<string, MemoryEntry>();
  private readonly windows = new Map<string, number[]>();

  private pruneExpired(nowMs: number) {
    if (this.kv.size > 2000) {
      for (const [k, entry] of this.kv.entries()) {
        if (entry.expiresAt <= nowMs) this.kv.delete(k);
      }
    }
    if (this.windows.size > 1000) {
      for (const [k, list] of this.windows.entries()) {
        if (list.length === 0 || list[list.length - 1] <= nowMs - 86_400_000) {
          this.windows.delete(k);
        }
      }
    }
  }

  async get(key: string): Promise<string | null> {
    const now = Date.now();
    const entry = this.kv.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.kv.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSec: number): Promise<void> {
    const now = Date.now();
    this.pruneExpired(now);
    this.kv.set(key, {
      value,
      expiresAt: now + Math.max(1, ttlSec) * 1000,
    });
  }

  async getNumber(key: string): Promise<number> {
    const raw = await this.get(key);
    if (raw === null) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  async incrementBy(key: string, delta: number, ttlSec: number): Promise<number> {
    const now = Date.now();
    const existing = this.kv.get(key);
    const active = existing && existing.expiresAt > now ? Number(existing.value) : 0;
    const next = (Number.isFinite(active) ? active : 0) + delta;
    const expiresAt =
      existing && existing.expiresAt > now
        ? existing.expiresAt
        : now + Math.max(1, ttlSec) * 1000;
    this.kv.set(key, { value: String(next), expiresAt });
    return next;
  }

  async recordAndCountSlidingWindow(
    key: string,
    windowMs: number,
    maxAllowed: number,
    nowMs = Date.now()
  ): Promise<{ allowed: boolean; count: number; retryAfterSec: number }> {
    this.pruneExpired(nowMs);
    const cutoff = nowMs - windowMs;
    const prev = this.windows.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxAllowed) {
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.windows.set(key, active);
      return { allowed: false, count: active.length, retryAfterSec };
    }
    active.push(nowMs);
    this.windows.set(key, active);
    return { allowed: true, count: active.length, retryAfterSec: 0 };
  }

  async consumeOnce(key: string, ttlSec: number): Promise<boolean> {
    const existing = await this.get(key);
    if (existing !== null) return false;
    await this.set(key, "1", ttlSec);
    return true;
  }
}

/**
 * Production REST Redis/KV adapter (compatible with Upstash Redis REST API).
 * Activated automatically when KV_REST_API_URL and KV_REST_API_TOKEN are configured.
 */
export class UpstashRestStorageAdapter implements SharedStorageAdapter {
  readonly mode: StorageBackendMode = "shared_rest_kv";
  readonly isSharedPersistent = true;

  private readonly baseUrl: string;
  private readonly token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.token = token;
  }

  private async command<T = unknown>(args: Array<string | number>): Promise<T> {
    const res = await fetch(this.baseUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      throw new Error(`KV store HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { result: T; error?: string };
    if (payload.error) {
      throw new Error(`KV store error: ${payload.error}`);
    }
    return payload.result;
  }

  async get(key: string): Promise<string | null> {
    const val = await this.command<string | null>(["GET", key]);
    return val ?? null;
  }

  async set(key: string, value: string, ttlSec: number): Promise<void> {
    await this.command(["SET", key, value, "EX", Math.max(1, Math.round(ttlSec))]);
  }

  async getNumber(key: string): Promise<number> {
    const val = await this.get(key);
    if (val === null) return 0;
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async incrementBy(key: string, delta: number, ttlSec: number): Promise<number> {
    const next = await this.command<number>(["INCRBY", key, delta]);
    if (next === delta) {
      await this.command(["EXPIRE", key, Math.max(1, Math.round(ttlSec))]);
    }
    return next;
  }

  async recordAndCountSlidingWindow(
    key: string,
    windowMs: number,
    maxAllowed: number,
    nowMs = Date.now()
  ): Promise<{ allowed: boolean; count: number; retryAfterSec: number }> {
    const cutoff = nowMs - windowMs;
    await this.command(["ZREMRANGEBYSCORE", key, "-inf", cutoff]);
    const existing = await this.command<string[]>(["ZRANGE", key, 0, -1, "WITHSCORES"]);
    const currentCount = Math.floor((existing?.length ?? 0) / 2);
    if (currentCount >= maxAllowed) {
      const oldestScore = Number(existing?.[1] ?? nowMs);
      const retryAfterSec = Math.max(1, Math.ceil((oldestScore + windowMs - nowMs) / 1000));
      return { allowed: false, count: currentCount, retryAfterSec };
    }
    const member = `${nowMs}:${Math.random().toString(36).slice(2, 8)}`;
    await this.command(["ZADD", key, nowMs, member]);
    await this.command(["PEXPIRE", key, windowMs + 5000]);
    return { allowed: true, count: currentCount + 1, retryAfterSec: 0 };
  }

  async consumeOnce(key: string, ttlSec: number): Promise<boolean> {
    const result = await this.command<string | null>([
      "SET",
      key,
      "1",
      "EX",
      Math.max(1, Math.round(ttlSec)),
      "NX",
    ]);
    return result === "OK";
  }
}

export function createStorageAdapterFromEnv(): SharedStorageAdapter {
  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  if (url && token) {
    return new UpstashRestStorageAdapter(url, token);
  }
  return new InMemoryDevStorageAdapter();
}
