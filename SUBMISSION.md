# Newleaf — Hackathon Submission Notes

## Short project description

**Newleaf: A Little Town, A Big Future.**

Newleaf is a colourful 3D town-building tycoon game. Players build homes, shops, parks, and community facilities, welcome residents, earn money, unlock new buildings, and grow a town people love.

The game includes **Community Requests**, a focused AI feature powered by the Google Gemini API. Gemini receives a structured snapshot of the player's town and generates a small set of achievable building goals. The game—not the model—checks construction progress and calculates rewards through deterministic rules. When Gemini is unavailable, Newleaf clearly identifies its built-in requests instead of pretending they came from live AI.

## Why we built it

AI should have a useful job inside a game, not just appear as a chatbot. In Newleaf, AI gives players grounded goals that respond to their actual town. It adds variety and direction while keeping the core experience simple: build, welcome people, earn, unlock, and expand.

## Theme connection

Newleaf explores how a small community can grow through thoughtful building choices. Players balance available money, open plots, housing, local services, and town progression as they shape their neighbourhood.

## Tools and API use

- **Google Gemini API**, accessed only from the Express server through the `@google/genai` SDK, generates structured Community Requests when `GEMINI_API_KEY` is configured.
- **Zod** validates incoming town snapshots and generated request data.
- The game independently checks construction progress and calculates each reward. The model cannot directly modify the save, place buildings, or award money.
- Built-in requests provide a clearly disclosed fallback if Gemini is not configured or cannot be reached.
- **React, TypeScript, Three.js, Vite, Tailwind CSS, and Express** power the game, simulation, interface, 3D world, and API.

Only describe Gemini as live in the submitted demo if the deployed build has a valid server-side key and a real Community Requests generation has succeeded. Otherwise, disclose that built-in requests were used.

## Suggested 2–3 minute demo recording

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Open Newleaf and show the 3D town and four main HUD indicators. | “This is Newleaf. The goal is simple: build a town people want to live in.” |
| 0:20–0:55 | Select an open plot, choose a building using its illustrated card, and construct it. | “I can choose a building, see what it does, and place it directly into my town.” |
| 0:55–1:20 | Advance a day and show money and residents changing. | “Buildings affect the town's growth and daily income.” |
| 1:20–1:55 | Open Community Requests and generate goals. Show whether the source is Gemini or built-in. | “Gemini looks at the town's actual numbers and suggests achievable goals—not generic chatbot advice.” |
| 1:55–2:25 | Complete a request by constructing the required building, then collect its reward. | “The game checks the objective and calculates the reward itself. The AI cannot edit the town or grant money.” |
| 2:25–2:45 | Close on the expanded town. | “Build a little town, welcome new neighbours, and grow a place people love.” |

Never present built-in fallback requests as live Gemini output. If live API generation is unavailable in the final deployment, show the fallback transparently.

## Final submission checklist

- [ ] Run `npm run test`, `npm run lint`, and `npm run build` on the exact final commit.
- [ ] Launch the game in the target browser and complete the demo path.
- [ ] Confirm whether Community Requests uses Gemini or built-in fallback.
- [ ] If claiming live AI, generate at least one request using the real deployed Gemini API.
- [ ] Verify that building progress is checked by the game and rewards are calculated by game logic.
- [ ] Inspect the 3D town, construction cards, HUD, and responsive layout.
- [ ] Record a 2–3 minute video from the verified build.
- [ ] Submit the repository URL, video, project description, and team members.
- [ ] Never include API keys, session secrets, or credentials in the repository or recording.
