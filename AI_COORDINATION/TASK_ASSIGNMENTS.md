# The War Room — Task Assignments

Last updated: 2026-12-13

This document defines working ownership to reduce conflicting edits. It does not override the repository owner or a direct task assignment.

## 1. Project owner + systems assistant

### Primary ownership
- Simulation architecture and authoritative city state.
- Construction, purchase, upgrade and demolition transactions.
- Economy, water, power, district infrastructure and progression rules.
- Workforce, staffing, skills, facility efficiency and employment logic.
- Transit/fleet simulation and gameplay effects.
- World Director, structured AI output, command validation, missions and advisor logic.
- Chronicle, persistence, region state and save migration.
- Express/Gemini API, server validation, secrets, rate limiting and fallback.
- Automated tests, debugging, integration review and release readiness.

### Expected workflow
- Inspect relevant code before changing it.
- Keep state changes in canonical simulation functions.
- Preserve stable interfaces for the graphics collaborator.
- Create focused branches/PRs and test before requesting merge.
- Update the shared status and handoff files after meaningful changes.

## 2. Graphics / 3D collaborator

### Primary ownership
- Create and refine building, vehicle, pedestrian/character and prop models.
- Produce materials, textures, lighting, environment, terrain and animation assets.
- Improve visual fidelity, readability, scale consistency and presentation.
- Integrate assets using the renderer's existing asset-loading/building interfaces.
- Supply asset metadata (names, dimensions, pivots/origins, scale, animations, materials, licensing/source) needed for reliable integration.

### Expected workflow
- Inspect the existing asset pipeline before replacing or restructuring it.
- Prefer additive asset integration over renderer rewrites.
- Preserve current gameplay hitboxes, parcel coordinates, road corridors and simulation ownership.
- Do not encode gameplay outcomes only in a model or animation.
- Coordinate before changing `CityWorldBuilder`, `AssetFactory`, shared type contracts, scene ownership, or core renderer lifecycle.
- Submit work on a feature branch and open a PR with screenshots/video and a list of changed assets/interfaces.

## 3. Shared ownership / coordinate first

These areas affect both workstreams:
- `src/types/city.ts` and any shared data contracts.
- `src/world/CityWorldBuilder.ts`.
- `src/world/AssetFactory.ts`.
- Any code that maps simulation parcel/facility/vehicle/worker data to Three.js objects.
- Asset naming, loading, caching, disposal and animation lifecycle.
- HUD selection and pointer-event boundaries.

Before modifying shared areas, post a short proposal in the PR or handoff file:
1. What is changing and why.
2. Which files/interfaces are affected.
3. Whether existing data remains backward compatible.
4. What the other workstream must adapt.
5. How the change will be tested.

## 4. Branch and merge protocol

- Never both edit the same file concurrently without an explicit agreement.
- Use descriptive feature branches; do not push experimental work directly to `main`.
- Pull the latest `main` before starting and check `git status`.
- Keep PRs focused and explain behavior changes.
- Do not merge a PR solely because it compiles; review the diff and test behavior.
- The repository owner decides merge order and resolves conflicts.
- If two PRs overlap, coordinate a single integration owner before merging.

## 5. Priority order

1. Correctness of authoritative simulation and transaction safety.
2. Construction/HUD interaction reliability.
3. Progression consistency across infrastructure, facilities, workforce and transit.
4. AI command validation and truthful context-awareness.
5. Save/load compatibility and regression tests.
6. Graphics integration without breaking simulation interfaces.
7. Visual polish and performance optimisation.

The owner may reprioritise based on deadlines and playtesting.
