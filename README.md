# The War Room — AI-Directed Living City Simulation

**The War Room** is a 3D AI-directed city-building and governance simulation built with **React 19, TypeScript, Three.js, Vite, Tailwind CSS, and Express** powered by `@google/genai`.

## Core Gameplay & Features

- **12×12 Parcel Grid Construction (Preserved & Expanded):** Click any parcel across the 12×12 city grid to inspect zoning, road tier, utility surplus, nearby facilities, progression badge, and build or upgrade 10 civic, residential, commercial, utility, and transit facility types (`housing`, `market`, `workshop`, `clinic`, `school`, `water_plant`, `solar_array`, `park`, `recycling`, `transit_hub`).
- **Building Levels 1–3 & District Infrastructure:** Upgrade buildings from Level 1 through Level 3 with distinct 3D geometry expansions, gated by District Infrastructure levels and backed by Workforce & Skilled Worker staffing.
- **Connected Utility, Workforce & Transit Simulation:** Water and power supplies enforce build validation and drive daily `waterSecurity`, `energySecurity`, brownout penalties, and recovery. Public Schools and Worker Training grow skilled staff (`workerEfficiency`), while Transit upgrades (L0–L4) and Transit Stops scale fleet capacity, fares, reliability, and live 3D buses/trams.
- **AI World Director & Council Advisors:** Ask questions to all advisors or focus on the Guild, Commons, or Directorate. With `GEMINI_API_KEY` configured on the server, `/api/dilemma` returns structured dilemmas, multi-turn references, advisor recommendations, `WorldCommand` directives, and multi-stage missions with `followUpTopic` chains (falling back transparently to local simulation heuristics when offline or unconfigured).
- **4 Multi-Region Biomes & Save Portability:** Unlock and govern *Sunlit Valley*, *Coastal Harbor*, *Highland Alpine Tech Hub*, and *Arid Oasis Outpost*, with `localStorage` persistence and JSON export/import.

## Running Locally

```bash
npm install
npm run dev      # Express + Vite middleware server on http://localhost:3000
```

Set `GEMINI_API_KEY` in your environment (see `.env.example`) to enable live Gemini World Director responses.

## Verification & Scripts

- `npm run test` — Run simulation, spatial, and Express API automated tests (`tsx --test`)
- `npm run lint` — Run Oxlint checks
- `npm run build` — Type-check (`tsc -b`) and build production bundle (`vite build`)
- `npm start` — Run production Express server (`server.ts`)
