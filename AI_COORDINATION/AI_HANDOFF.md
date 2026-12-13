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

No assistant acknowledgement has been recorded yet. The initial collaborator message above must be delivered manually by the repository owner.
