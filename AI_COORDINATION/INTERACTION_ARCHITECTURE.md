# Clean Interface and API Interaction Architecture

## Scope

This document defines the next interaction architecture for The War Room. It preserves the existing 12×12 parcel construction model and keeps the simulation authoritative. It does not claim that every gameplay action is already routed through an API.

## Clean interface principles

1. The 3D city remains the primary surface.
2. The default HUD shows only region/day, treasury, population, health, tier, trust, utility balance, and weather.
3. The operations panel is closed by default and opened only when needed.
4. The selected parcel inspector remains contextual to the selected grid cell.
5. World Director, Advance Day, Zoning Grid, and Chronicle remain direct top-level actions.
6. Detailed service, workforce, transit, mission, faction, region, and save controls stay in the existing operations/secondary panels.
7. No feature is removed merely to reduce visual density. The 12×12 grid, parcel selection, facility categories, upgrades, missions, contracts, and regional progression remain intact.

## Interaction architecture

### A. Player questions

`Player question + current city snapshot + recent council history`
→ `POST /api/dilemma`
→ schema-validated Director response
→ client maps response into typed `WorldCommand[]`
→ player reviews the proposal
→ player explicitly chooses an option.

The existing `POST /api/dilemma` route already performs the server-side Gemini request and validates the basic request payload. The client currently falls back to a deterministic local Director response when the API is unavailable.

### B. Player decisions

A decision must not be treated as successful merely because the AI suggested it.

`Player selects an option`
→ client passes the selected option's typed commands to the deterministic simulation reducer
→ reducer validates and applies allowed effects to the current save
→ client compares the before/after state
→ UI reports the actual result and records the Chronicle entry
→ optional `POST /api/decision` receives the decision and actual result for contextual follow-up narration.

The API must never be allowed to directly mutate the save or bypass simulation validation. If the optional decision-narrative request fails, the committed simulation result remains valid and the UI uses the reducer's local result text.

### C. Ordinary gameplay actions

Construction, upgrades, demolition, contracts, and day advancement remain deterministic simulation operations. They should not require a Gemini round-trip. Each operation must use the simulation's validation/transaction functions and display the reducer's actual success or rejection reason.

This distinction is intentional: AI interprets natural language and provides context; the simulation engine owns money, unlocks, utilities, workforce, construction, progression, and final state.

## API contract requirements

Any future `POST /api/decision` endpoint must:

- Accept a bounded request containing the player question, selected option identifier/label, a minimal before/after world summary, and the simulation's actual result.
- Validate all required strings, enum values, numeric bounds, and payload size.
- Treat client-provided state as context for narration, not as trusted authoritative state.
- Return a short explanation grounded only in the supplied actual result.
- Never return executable commands or a replacement city save.
- Use the existing server-side API key and rate-limiting pattern.
- Return explicit non-2xx errors for invalid payloads, missing API configuration, and rate limiting.
- Have deterministic client-side fallback narration.

## Current verified boundary

At the current `main` revision, the World Director question path uses `POST /api/dilemma`. The selected option is applied through the local `applyChronicleResolution` simulation function in `App.tsx`; there is no separate decision API route in the inspected source. Therefore, it would be inaccurate to say that decisions already receive API responses.

## Implementation sequence

1. Reduce default HUD density and keep secondary operations hidden until requested.
2. Preserve and verify all existing parcel and gameplay interactions.
3. Add a decision-result narration endpoint with strict input validation and no authority to mutate simulation state.
4. Call it after the local reducer commits a decision; show the actual reducer result even when the API is unavailable.
5. Add tests for invalid decision payloads, missing API configuration, successful response mapping, fallback behavior, and ensuring AI output cannot change simulation state.
6. Only then consider server-authoritative persistence/multiplayer. That requires a separate state ownership and concurrency design; it is not implied by adding an endpoint.

## Safety and integrity invariants

- The simulation reducer is the sole authority for game-state changes.
- AI output is untrusted input and must be schema-validated.
- A UI message must never claim a facility was built, an upgrade purchased, or a mission started unless the reducer confirms it.
- No ordinary simulation action should fail solely because the Gemini service is offline.
