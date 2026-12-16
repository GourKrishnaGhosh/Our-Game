import express from "express";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { GoogleGenAI } from "@google/genai";
import {
  createCommunityRequestsService,
  type CommunityRequestsServiceConfig,
} from "./server/communityRequestsService.ts";
import {
  createTownPlannerService,
  type TownPlannerServiceConfig,
} from "./server/townPlannerService.ts";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createRequestsRouter(options?: CommunityRequestsServiceConfig) {
  const router = express.Router();
  const service = createCommunityRequestsService(options);

  router.get("/status", (_req, res) => {
    res.json(service.getStatus());
  });

  router.post("/generate", (req, res) => {
    void service.generateRequests(req, res);
  });

  return router;
}

export function createPlannerRouter(options?: TownPlannerServiceConfig) {
  const router = express.Router();
  const service = createTownPlannerService(options);

  router.get("/status", (_req, res) => {
    res.json(service.getStatus());
  });

  router.post("/ask", (req, res) => {
    void service.askPlanner(req, res);
  });

  return router;
}

export function createApp(options?: {
  geminiClientFactory?: () => GoogleGenAI | null;
  requests?: CommunityRequestsServiceConfig;
  planner?: TownPlannerServiceConfig;
}) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "256kb" }));

  app.use(
    "/api/requests",
    createRequestsRouter({
      geminiClientFactory: options?.geminiClientFactory,
      ...options?.requests,
    })
  );

  app.use(
    "/api/planner",
    createPlannerRouter({
      geminiClientFactory: options?.geminiClientFactory,
      ...options?.planner,
    })
  );

  return app;
}

async function startServer() {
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
    console.log(`Newleaf server listening on http://${HOST}:${PORT}`);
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
