# The War Room — Hackathon Submission Notes

## Short project description

The War Room is a 3D city-building simulation in which players develop a town, manage connected systems such as jobs, utilities, transport, public health, and the environment, and respond to problems as they emerge.

Its AI feature is grounded in the live game state. The War Room examines a snapshot of the player's city, explores trade-offs through distinct civic perspectives, and presents structured options. The player chooses the plan; the server validates the issued choices and deterministic simulation logic applies the resulting changes. The city then reflects those changes in its economy, infrastructure, and chronicle.

The goal is to make AI useful inside a game loop: not just generating dialogue, but helping the player understand a problem, compare consequences, and make a decision that changes the simulated world.

## Why we built it

City-building games often present many numbers without helping players understand the relationships between them. The War Room makes those relationships playable. A power shortage, for example, can reduce facility output; the player can inspect the problem, consider a response, commit a project, and advance the simulation to see whether the town recovers.

## Theme connection

The project explores decision-making under pressure. Players must balance economic growth, public services, infrastructure reliability, and environmental quality rather than maximizing one score in isolation.

## Tools and API use

- **Google Gemini API**, accessed server-side through the @google/genai SDK, for live AI advisor dialogue, structured deliberation, and post-decision explanation when a valid server-side GEMINI_API_KEY is configured.
- **React, TypeScript, Three.js, Vite, Tailwind CSS, and Express** for the game, simulation, 3D world, interface, and server.
- A deterministic local Offline Council mode keeps the decision experience available when live Gemini is not configured or cannot be reached.

Only describe Gemini as live in the submitted demo if the actual deployed build has a valid key and the demo confirms a live response. Otherwise disclose that the recorded run used Offline Council mode.

## Suggested 2–3 minute demo recording

Keep the recording to one continuous, understandable gameplay story. Use the prepared power-crisis showcase if it is available in the Judge Menu.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Open the 3D town and show the main HUD. | “This is The War Room, a living city simulation. Every decision affects connected systems.” |
| 0:20–0:45 | Open the prepared power-crisis scenario; show the power shortage and affected workshop. | “The problem is not just a warning: the electricity deficit reduces real facility output.” |
| 0:45–1:20 | Open the War Room and run the crisis diagnosis. Show the city context and different perspectives. | “The AI receives the current city context and helps compare the budget, resident, and infrastructure trade-offs.” |
| 1:20–1:55 | Show the proposed options and select the solar/infrastructure response. | “I choose the plan. The model does not directly edit the city; the server resolves the selected, issued options through the simulation.” |
| 1:55–2:30 | Show the committed result, new facility, treasury change, then advance a day and show the changed power status. | “The decision has a cost and a consequence. Advancing the simulation shows whether the intervention actually helped.” |
| 2:30–2:45 | Close on the city and project name. | “The War Room turns AI-assisted reasoning into playable, measurable city decisions.” |

If the power-crisis preset or the live AI service is unavailable in the final deployment, do not pretend otherwise. Use a verified scenario and state clearly whether the run used Gemini or Offline Council mode.

## Final submission checklist

- [ ] Open the exact final commit and run npm run test.
- [ ] Run npm run lint and npm run build.
- [ ] Launch the game in the target browser and complete the demo path once.
- [ ] Confirm the AI mode shown in the running build: Gemini or Offline Council.
- [ ] Check that the selected intervention changes the city and that advancing a day updates the simulation.
- [ ] Record a 2–3 minute video from the verified build.
- [ ] Submit the repository URL, video, this project description, and all team members.
- [ ] Do not include API keys, session secrets, or other credentials in the repository or recording.
