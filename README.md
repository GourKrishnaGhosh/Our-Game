# The War Room — AI-Directed Living City Simulation

**The War Room** is a 3D AI-directed city-building and governance simulation built with **React 19, TypeScript, Three.js, Vite, Tailwind CSS, and Express** powered by `@google/genai`.

## Core Gameplay & Features

- **12×12 Parcel Grid Construction (Preserved & Expanded):** Click any parcel across the 12×12 city grid to inspect zoning, road tier, utility surplus, nearby facilities, progression badge, and build or upgrade 10 civic, residential, commercial, utility, and transit facility types (`housing`, `market`, `workshop`, `clinic`, `school`, `water_plant`, `solar_array`, `park`, `recycling`, `transit_hub`).
- **Building Levels 1–3 & District Infrastructure:** Upgrade buildings from Level 1 through Level 3 with distinct 3D geometry expansions, gated by District Infrastructure levels and backed by Workforce & Skilled Worker staffing.
- **Connected Utility, Workforce & Transit Simulation:** Water and power supplies enforce build validation and drive daily `waterSecurity`, `energySecurity`, brownout penalties, and recovery. Public Schools and Worker Training grow skilled staff (`workerEfficiency`), while Transit upgrades (L0–L4) and Transit Stops scale fleet capacity, fares, reliability, and live 3D buses/trams.
- **AI Council & World Director (`/api/council/*`):** Submit a city question (10–280 characters) and receive **all 3 advisors** (*The Guild*, *The Commons*, *The Directorate*) with **4 options each (12 total)** in a single structured Gemini call (`<= 1` call/deliberation). Automatically falls back to deterministic **Offline Council Mode** when `GEMINI_API_KEY` is unset, on timeout/error, or when the 90% global quota circuit breaker trips.
- **4 Multi-Region Biomes & Save Portability:** Unlock and govern *Sunlit Valley*, *Coastal Harbor*, *Highland Alpine Tech Hub*, and *Arid Oasis Outpost*, with `localStorage` persistence and JSON export/import.
- **Graphics Team Integration Contract (`src/types/graphics.ts`, `src/world/graphicsContract.ts`):** Exposes model-agnostic `GraphicsWorldContractSnapshot` entities for **Buildings**, **Vehicles**, **Workers & Citizens**, and **Infrastructure** decoupled from hardcoded `.glb` asset filenames.

## Running Locally (Hackathon Single-Instance Setup)

No paid infrastructure, external Redis/KV, or Cloudflare Turnstile account is required for local development or single-instance hackathon deployment:

```bash
npm install
npm run dev      # Express + Vite middleware server on http://localhost:3000
```

## Environment Variables & Deployment Configuration

Copy `.env.example` when configuring your deployment environment:

| Variable | Requirement | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Required for Live AI (server-side only) | Enables single-shot `@google/genai` council deliberations. If omitted, Offline Council Mode remains fully playable. Never prefixed with `VITE_` or exposed to client bundles. |
| `SESSION_SECRET` | Recommended/Persistent for Deployment | `>= 32`-character HMAC secret (`openssl rand -hex 32`) for `HttpOnly` `council_sid` cookies and PoW challenge signatures. Rejects weak/placeholder values (`< 32` chars); when unset, uses an ephemeral per-process CSPRNG key (`crypto.randomBytes(32)`) and warns on startup. |
| `GLOBAL_DAILY_GEMINI_LIMIT` | Optional (default `200`) | Daily server-wide Gemini call cap; hitting 90% (`180`) switches uncached requests to Offline Council Mode. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Optional | Omit for `InMemoryDevStorageAdapter` (single-instance hackathon default). Set both to enable `UpstashRestStorageAdapter` via `SharedStorageAdapter`. |
| `TURNSTILE_SECRET_KEY`, `VITE_TURNSTILE_SITE_KEY` | Optional | Omit to use the built-in WebCrypto SHA-256 Proof-of-Work challenge fallback. |

Verify deployment readiness without exposing secrets via `GET /api/council/status` (`storageMode`, `sharedPersistenceConfigured`, `sessionSecretConfigured`, `sessionSigningMode`, and quota limits).

## Verification & Scripts

- `npm run test` — Run simulation, spatial, and Express API automated tests (`tsx --test`)
- `npm run lint` — Run Oxlint checks
- `npm run build` — Type-check (`tsc -b`) and build production bundle (`vite build`)
- `npm start` — Run production Express server (`node server.ts`)
