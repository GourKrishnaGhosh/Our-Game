import express from "express";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { GoogleGenAI } from "@google/genai";
import { createCouncilService, type CouncilServiceConfig } from "./server/councilService.ts";
import { getSessionSecretStatus } from "./server/security.ts";
import { createCommunityRequestsRouter, type CommunityRequestsRouterConfig } from "./server/communityRequests.ts";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(maxRequests = 18, windowMs = 60_000) {
  const buckets = new Map<string, RateBucket>();
  return function checkRateLimit(ip: string, now = Date.now()): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const key = ip || "unknown";
    const cutoff = now - windowMs;
    const prev = buckets.get(key)?.timestamps ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, { timestamps: recent });
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, { timestamps: recent });
    // Periodic pruning for inactive IPs
    if (buckets.size > 500) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  };
}

export function createCouncilRouter(options?: CouncilServiceConfig) {
  const router = express.Router();
  const service = createCouncilService(options);

  router.get("/challenge", (_req, res) => {
    res.json(service.issueChallenge());
  });

  router.post("/session", (req, res) => {
    void service.initSession(req, res);
  });

  router.post("/turn", (req, res) => {
    void service.turn(req, res);
  });

  router.post("/deliberate", (req, res) => {
    void service.deliberate(req, res);
  });

  router.post("/resolve", (req, res) => {
    void service.resolve(req, res);
  });

  router.post("/narrate", (req, res) => {
    void service.narrate(req, res);
  });

  router.get("/status", (_req, res) => {
    res.json(service.getLimitsSummary());
  });

  return router;
}

export function createApp(options?: {
  maxRequestsPerMinute?: number;
  geminiClientFactory?: () => GoogleGenAI | null;
  council?: CouncilServiceConfig;
  communityRequests?: CommunityRequestsRouterConfig;
}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/community-requests", createCommunityRequestsRouter(options?.communityRequests));
  app.use(
    "/api/council",
    createCouncilRouter({
      geminiClientFactory: options?.geminiClientFactory,
      ...options?.council,
    })
  );
  return app;
}

async function startServer() {
  const secretStatus = getSessionSecretStatus();
  if (!secretStatus.configured) {
    if (process.env.NODE_ENV === "production") {
      console.error(`[security] WARNING: ${secretStatus.warning}`);
    } else {
      console.info(`[security] ${secretStatus.warning}`);
    }
  }

  const app = createApp();

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        res.sendFile(path.join(distDir, "index.html"));
        return;
      }
      next();
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
