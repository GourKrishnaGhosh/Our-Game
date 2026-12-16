# The War Room — Shared Project Context

Last updated: 2026-12-13  
Repository: https://github.com/GourKrishnaGhosh/Our-Game  
Default branch: `main`

## 1. Project vision

The War Room is an AI-directed, living 3D city-building and governance simulation. It is not intended to be only a conventional city builder. The player builds and manages a city, asks the World Director questions in natural language, receives context-aware dilemmas and missions, makes decisions, and experiences persistent consequences in the simulation.

The AI must reason from the actual current city state. It must not invent city statistics, claim an action succeeded before the game validates it, or bypass the simulation's rules.

## 2. Core gameplay principles

- Preserve the 12×12 parcel/grid construction system. Players select parcels and assign facilities. The grid is the underlying construction and management model; it is not to be removed.
- The world should feel like a continuous city-builder environment. Grid overlays should be contextual to selection, construction, or zoning rather than an unnecessary permanent checkerboard.
- Construction, upgrades, demolition, utilities, workforce, transit, economy, missions, and AI commands must use consistent authoritative simulation rules.
- Player decisions should have meaningful, persistent consequences.
- The three council perspectives are Guild, Commons, and Directorate. They should offer distinct perspectives and trade-offs, not simply repeat one another.
- The Chronicle should preserve significant decisions and outcomes.
- Systems should be coherent and testable before visual polish is prioritised.

## 3. Current technical architecture (as described by the latest repository commit)

- Frontend: React 19, TypeScript, Vite 8, Tailwind CSS, Framer Motion, Lucide icons.
- 3D: Three.js under `src/world/`.
- Backend: Express 5 in root `server.ts`.
- AI integration: `@google/genai`; the client calls the server-side `POST /api/dilemma` endpoint. The API key must remain server-side.
- Main application/UI: `src/App.tsx`.
- Simulation and authoritative state: `src/state/cityStore.ts`.
- Shared domain contracts: `src/types/city.ts`.
- Client AI caller/fallback: `src/ai/dilemmaEngine.ts`.
- World rendering and spatial systems: `src/world/CityWorldBuilder.ts`, `AssetFactory.ts`, `StreetNetwork.ts`, `MaterialLibrary.ts`, and related modules.
- Automated tests: `tests/simulation.test.ts` and `tests/server.test.ts`.

Consult the current source code before changing any of these interfaces. This document is a map, not a substitute for code inspection.

## 4. Gameplay systems represented in the latest commit and README

The latest inspected commit is `c87bb38168541ffbed975094dbd0c63059cb06af` (2026-12-13), titled "feat: enhance 3D city simulation with advanced infrastructure and testing".

The README and commit diff describe:
- A 12×12 grid containing 144 parcels.
- Ten facility categories: housing, market, workshop, clinic, school, water plant, solar array, park, recycling, and transit hub.
- Facility levels 1–3 and district infrastructure progression.
- Workforce/skilled-worker progression and staffing/efficiency effects.
- Transit upgrades and fleet/capacity/revenue/reliability effects.
- Water and power supply/security effects.
- World Director / council advisors and structured world commands.
- Missions, contracts, Chronicle, save export/import, and four regions.
- Express API payload validation, rate limiting, and fallback behavior.
- Automated simulation, spatial-invariant, and server tests.

These are repository-documented capabilities. Do not treat every item as fully verified in a running browser merely because it appears in the README or tests.

## 5. Visual and systems ownership

The project owner and systems-focused assistant primarily coordinate:
- Gameplay architecture and authoritative simulation.
- Construction and purchase reliability.
- Economy, utilities, infrastructure and progression.
- Workforce, transport and citizen simulation logic.
- AI World Director, missions, advisors and Chronicle.
- Persistence, backend/API safety, tests and integration contracts.

The graphics/3D collaborator primarily coordinates:
- 3D models for buildings, vehicles, people and props.
- Materials, textures, lighting, terrain, environment and visual polish.
- Model quality, animation and visual asset production.
- Integrating supplied assets with the existing renderer and agreed data interfaces.

These are working ownership boundaries, not permission to make incompatible changes. Both sides must coordinate before changing shared interfaces, scene ownership, core state schemas, or files used by both workstreams.

## 6. Non-negotiable engineering rules

1. Inspect the current implementation before proposing or changing it.
2. Preserve working systems and existing player-facing features unless an explicit decision authorises removal.
3. Do not replace the parcel/grid construction model.
4. Keep simulation state authoritative. Rendering must reflect validated state; visuals must not independently invent gameplay outcomes.
5. Validate every construction, upgrade, demolition, AI command and resource transaction through the canonical simulation functions.
6. Failed transactions must not deduct currency or partially mutate the city. Duplicate input must not double-charge.
7. Keep Gemini/API secrets on the server. Validate payloads and preserve transparent fallback/error behavior.
8. Do not silently change shared TypeScript contracts. Document and coordinate interface changes.
9. Do not overwrite another collaborator's work. Use feature branches and pull requests.
10. Never claim tests, builds, browser checks, API calls or merges passed unless they were actually run and their results observed.

## 7. How assistants must use this context

At the start of a substantial task:
- Read this file and the other coordination documents.
- Inspect the current GitHub branch/commit and relevant source files.
- Identify what is already implemented versus what is only planned or reported.
- State the intended files and interfaces to change.
- Check for concurrent work or an open pull request that overlaps.

At the end of a task:
- Update `CURRENT_STATUS.md`, `TASK_ASSIGNMENTS.md`, and/or `DECISION_LOG.md` when their contents materially change.
- Add a concise handoff entry to `AI_HANDOFF.md`.
- Report exact commits, PRs, tests and remaining uncertainties.
