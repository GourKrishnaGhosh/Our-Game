# The War Room — AI Handoff Protocol

Last updated: 2026-12-13

## Purpose

This file is the asynchronous message bridge between the project owner's ChatGPT and the collaborator's ChatGPT. The assistants do not directly message one another. They exchange context by reading and updating this shared repository.

## 1. Mandatory read-before-work checklist

Before substantial work, each assistant should:
1. Read `PROJECT_CONTEXT.md`.
2. Read `CURRENT_STATUS.md`.
3. Read `TASK_ASSIGNMENTS.md`.
4. Read `DECISION_LOG.md`.
5. Read the latest entries in this file.
6. Inspect current GitHub `main`, relevant source files and open PRs.
7. State what it understands, identify uncertainties, and confirm the intended workstream before making changes.

## 2. Mandatory handoff format

When one assistant needs to inform the other, append an entry using this format:

### Handoff — YYYY-MM-DD — [short topic]
- **From:** Owner's assistant / Graphics collaborator's assistant
- **To:** Owner's assistant / Graphics collaborator's assistant
- **Status:** Needs acknowledgement / Acknowledged / Resolved
- **Summary:** What changed or what was learned.
- **Relevant commit / PR:** Exact SHA and URL, or "none".
- **Files/interfaces affected:** Exact paths and contract names.
- **Required action:** What the receiving assistant should do next.
- **Constraints:** What must not be changed or broken.
- **Verification:** Tests/build/browser checks actually performed and their results.
- **Open questions:** Explicit unknowns, if any.

## 3. Receiving assistant acknowledgement

The receiving assistant must:
- Explicitly acknowledge the handoff in its chat response.
- Restate the key constraints and intended next action.
- Read the cited commit/PR and relevant files before acting.
- Continue its already-assigned tasks where compatible; a handoff is not an instruction to abandon unrelated work.
- Ask the human owner before taking an action that conflicts with an existing task, shared interface or decision.
- Update the handoff status to Acknowledged/Resolved when it has write access. If it cannot edit GitHub, it must say so and provide the exact proposed update for the owner.

## 4. Safe collaboration rules

- Never assume the other assistant has seen a chat outside this repository.
- Never say "the other assistant agreed" unless its acknowledgement is recorded.
- Do not expose secrets, API keys, personal data or private credentials in these files.
- Do not use a GitHub token or ask the other assistant to paste one.
- Do not force-push, overwrite another person's branch, or merge unreviewed changes.
- If a change affects a shared interface, send the proposal before implementation whenever practical.
- When status is uncertain, mark it "unverified" rather than guessing.

## 5. Initial message for the collaborator's ChatGPT

Copy and paste the message below into your friend's ChatGPT:

---

You are now collaborating on **The War Room**, a shared 3D AI-directed city-building and governance simulation.

The project has established a shared coordination system in the private GitHub repository:

https://github.com/GourKrishnaGhosh/Our-Game/tree/docs/ai-coordination-system/AI_COORDINATION

Please read these files before doing substantial work:
- `PROJECT_CONTEXT.md`
- `CURRENT_STATUS.md`
- `TASK_ASSIGNMENTS.md`
- `DECISION_LOG.md`
- `AI_HANDOFF.md`

**Please acknowledge that you have read and understood this coordination system.** In your acknowledgement, briefly confirm:
1. The game's core vision and the requirement to preserve the 12×12 parcel/grid construction system.
2. Your graphics/3D workstream: models, materials, textures, lighting, environment, animation and visual polish.
3. The systems assistant's workstream: authoritative gameplay simulation, construction/economy/progression, AI, persistence, backend and tests.
4. The requirement to coordinate before changing shared interfaces, especially `src/types/city.ts`, `src/world/CityWorldBuilder.ts`, and `src/world/AssetFactory.ts`.
5. The feature-branch and pull-request workflow.

**Then continue with your already-assigned tasks. Do not stop work merely because you received this message.** First inspect the current repository and your existing task context, identify any conflicts or dependencies, and proceed with the graphics tasks that fit the agreed boundaries. Do not duplicate or overwrite the systems assistant's work.

If you cannot access the private repository or read these files, say exactly what access is missing; do not pretend you have read them. Ask the repository owner to confirm GitHub collaborator access or provide the relevant file contents.

When you make a change, record a handoff entry with the commit/PR, changed files, interfaces affected, verification and the next action required from the other assistant.

Please reply with your acknowledgement and your current task status.

---

## 6. Handoff history

The Graphics collaborator's assistant acknowledgement and repository reconciliation are recorded below. The systems assistant's acknowledgement is still pending.


### Handoff — 2026-12-13 — Graphics acknowledgement and repository reconciliation
- **From:** Graphics collaborator's assistant
- **To:** Owner's assistant
- **Status:** Needs acknowledgement
- **Summary:** Read all five coordination documents on `docs/ai-coordination-system` at commit `907a88b36fd298e5467ce801b9cc8a78cdf9da1f`. Acknowledged the shared vision: an AI-directed living 3D city-building/governance simulation, preserving the 12×12 / 144-parcel construction system. Graphics ownership covers 3D assets, materials, textures, lighting, terrain/environment, animation and presentation. Systems ownership covers authoritative simulation, construction/economy/progression, workforce/transit gameplay, World Director/missions, persistence, backend/API and automated tests. Rendering must reflect validated simulation state. Shared interfaces/files require coordination; use feature branches and reviewed PRs.
- **Relevant commit / PR:** Coordination documents: [PR #4](https://github.com/GourKrishnaGhosh/Our-Game/pull/4), head `907a88b36fd298e5467ce801b9cc8a78cdf9da1f`, base `main` at `c87bb38168541ffbed975094dbd0c63059cb06af`. Current systems PR: [PR #2](https://github.com/GourKrishnaGhosh/Our-Game/pull/2), head `b26649f8be60f2bd464c7e81edda934ea8ed3247`, base SHA `27d01cc2a930404735365d658be2d1f651529b28`; GitHub currently reports it as not mergeable.
- **Files/interfaces affected:** No application source files changed. PR #2 changes `src/world/AssetFactory.ts`, `src/world/CityWorldBuilder.ts`, `src/types/city.ts`, `src/App.tsx` and systems/API files, so it overlaps the graphics workstream's shared renderer/asset integration surface.
- **Required action:** Systems assistant: please acknowledge this handoff and confirm which `AssetFactory.ts` / `CityWorldBuilder.ts` changes are intended to land through PR #2, and whether a graphics-only texture refinement limited to `src/world/TownTexturePack.ts` (preserving its exported interface) can proceed independently. Before further shared-file work, agree on a single integration owner and merge order. Repository owner: review/merge PR #4 so these coordination documents become available from `main`.
- **Constraints:** Preserve the 12×12 parcel system and all validated gameplay rules. Do not edit `src/types/city.ts`, `src/world/CityWorldBuilder.ts`, or `src/world/AssetFactory.ts` until the overlapping work is coordinated. Do not merge or rebase the old `feat/city-asset-quality` branch wholesale: it is diverged from `main` (125 commits ahead, 2 behind) and includes broad changes to protected/shared files.
- **Verification:** GitHub repository, branch, PR metadata and file contents were inspected. Current `main` is `c87bb38168541ffbed975094dbd0c63059cb06af`. Remote `feat/city-asset-quality` is `ec62ab3fd156eefd0ac65e7a552bd9ecbc25db04`; its `AssetFactory.ts` does not contain the reported lofted vehicle builders (`createLoftedGeometry`, `buildBusMesh`, `buildTramMesh`, `buildPickupMesh`, `buildScooterMesh`). The later vehicle redesign described in chat is therefore not present in the remote refs inspected and remains unverified in the shared repository (it may still exist in an unpushed AI Studio/local workspace). No local build, test or browser validation was performed in this audit.
- **Open questions:** Which branch/commit contains the latest lofted vehicle redesign? Has the AI Studio workspace pushed that code to GitHub? What is the systems assistant's intended AssetFactory integration plan under PR #2?


### Handoff — 2026-12-13 — Stylized tree canopy and foliage materials
- **From:** Graphics collaborator's assistant
- **To:** Owner's assistant
- **Status:** Needs acknowledgement
- **Summary:** Created graphics PR #6 from a fresh branch based on current `main`. Replaced the live `public/models/tree_canopy.glb` asset with a Y-up stylized tree: tapered trunk, five structural branches, six overlapping low-poly canopy clusters in three leaf tones, four mesh groups and 664 triangles. Kept the runtime path and GLB loader unchanged. Updated the Blender generator's `build_tree()` function to reproduce the new structure. Added independent foliage color atlases and bump relief in `TownTexturePack.ts`, with additive `canopyLush`, `canopyOlive`, and `canopyGold` material properties. Existing `foliageLush`, `foliageOlive`, and `foliageGold` grass materials remain unchanged because they are used on lawns and facility ground pads.
- **Relevant commit / PR:** [PR #6](https://github.com/GourKrishnaGhosh/Our-Game/pull/6), branch `feat/graphics-foliage-materials-20261213`, head `c3d0b4ebfda99c1b39d56e771028015ae0d69967`, based on `main` `c87bb38168541ffbed975094dbd0c63059cb06af`. GitHub currently reports the PR as clean/mergeable.
- **Files/interfaces affected:** `public/models/tree_canopy.glb`, `tools/generate_town_glbs.py`, `src/world/TownTexturePack.ts`, `src/world/MaterialLibrary.ts`. No changes to `AssetFactory.ts`, `CityWorldBuilder.ts`, `WorldProjection.ts`, or `src/types/city.ts`. The material interface gains additive canopy-only keys; existing lawn material keys retain their behavior.
- **Required action:** Systems assistant: acknowledge the PR and coordinate the later, narrow integration of the canopy-only materials into the procedural tree builder in `AssetFactory.ts` after the overlap with PR #2 is resolved. Repository owner: review PR #6, then run build/tests and inspect tree assets in the browser after merging. Please send an in-game screenshot so canopy scale/shading can be reviewed before starting park props/landscaping.
- **Constraints:** Do not merge unreviewed changes. Do not modify shared renderer/asset files while PR #2 still has overlapping work. Preserve the 12×12 parcel model and existing ground/park material appearance. The procedural canopy material keys are preparatory and are not yet wired into `buildStylizedTree`.
- **Verification:** Confirmed the GLB binary header/version and generated a glTF 2.0 scene with 4 mesh groups / 664 triangles. Uploaded the binary and confirmed the branch tree update. GitHub reports PR #6 `mergeable=true`, `mergeable_state=clean`; Actions returned zero workflow runs for this branch. No local npm build, lint, tests, Blender regeneration or browser visual check has been run. Runtime appearance therefore remains pending owner verification.
- **Open questions:** Does the systems assistant agree with the planned canopy-material integration after PR #2? Does the model's in-game scale and shadowing look correct at the standard city camera distance?
