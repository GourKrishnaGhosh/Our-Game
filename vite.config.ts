import react from "@vitejs/plugin-react";
import type { Connect } from "vite";
import { defineConfig } from "vite";
import worldDirector from "./api/world-director";

function localWorldDirector() {
  return {
    name: "local-world-director",
    configureServer(server: { middlewares: { use: (path: string, handler: Connect.NextHandleFunction) => void } }) {
      server.middlewares.use("/api/world-director", async (req, res, next) => {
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

export default defineConfig({
  plugins: [react(), localWorldDirector()],
});
