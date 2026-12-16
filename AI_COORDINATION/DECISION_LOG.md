# The War Room — Shared Decision Log

Last updated: 2026-12-13

This file records decisions that both assistants must respect. New entries should include date, decision, rationale and affected areas. If a decision is superseded, add a new entry; do not silently erase history.

## D-001 — Preserve grid-based parcel construction
**Date:** 2026-12-13  
**Status:** Active

The 12×12 parcel/grid system remains the underlying construction and management model. Players must be able to select parcels and assign facilities/amenities. The grid overlay may be contextual, but the construction system must not be removed or replaced with free-placement-only building.

## D-002 — Continuous city-builder presentation
**Date:** 2026-12-13  
**Status:** Active

The visual presentation should feel like a continuous city-builder world. The grid is a management abstraction and should not dominate the scene permanently. Visual direction is inspired by the readability and city-scale presentation of established city-builder games, without copying their protected assets or interfaces.

## D-003 — Separate gameplay systems from graphics production
**Date:** 2026-12-13  
**Status:** Active

The systems workstream owns simulation, AI, gameplay, progression, economy, persistence, API and tests. The graphics workstream owns 3D assets, materials, textures, lighting, environment, animation and visual polish. Both must coordinate on shared renderer and type interfaces.

## D-004 — Simulation state is authoritative
**Date:** 2026-12-13  
**Status:** Active

The simulation owns whether a build, upgrade, demolition, mission, contract or AI command succeeds. The renderer displays the validated state; it must not independently decide or fabricate gameplay outcomes.

## D-005 — Transactions must be atomic and idempotent
**Date:** 2026-12-13  
**Status:** Active

Validate all requirements before committing a transaction. A failed action must not partially mutate state or deduct currency. Repeated/double-clicked actions must not charge twice or create duplicate facilities. Successful actions must update all dependent state exactly once.

## D-006 — Keep secrets server-side
**Date:** 2026-12-13  
**Status:** Active

Gemini/API secrets must never be committed to the repository or exposed to browser code. Keep AI requests behind the server endpoint, validate payloads, and preserve clear fallback/error behavior.

## D-007 — Verify before claiming completion
**Date:** 2026-12-13  
**Status:** Active

A source change, README claim, test definition or AI-generated report is not proof of runtime correctness. Report exactly which tests/builds/browser checks were actually run and on which commit.

## D-008 — Feature branches and reviewed merges
**Date:** 2026-12-13  
**Status:** Active

Use feature branches and pull requests. Do not force-push or directly overwrite shared work on `main` as a routine collaboration method. Review overlapping changes before merge.

## Add new decisions below

Use this format:

### D-009 — [Short decision title]
- **Date:**
- **Status:** Proposed / Active / Superseded
- **Decision:**
- **Rationale:**
- **Affected files/interfaces:**
- **Supersedes:** None
