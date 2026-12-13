import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import worldDirector from "./api/world-director.js";

function localWorldDirector(): Plugin {
  return {
    name: "local-world-director",
    configureServer(server) {
      server.middlewares.use("/api/world-director", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: "Method not allowed" }));
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const request = Object.assign(req, { body });
          const response = {
            status(code: number) {
              res.statusCode = code;
              return this;
            },
            json(value: unknown) {
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(value));
            },
          };
          await worldDirector(request as never, response as never);
        } catch {
          if (!res.headersSent) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Invalid world-director request" }));
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (!process.env.GEMINI_API_KEY && env.GEMINI_API_KEY) {
    process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
  }
  return {
    plugins: [react(), localWorldDirector()],
  };
});
