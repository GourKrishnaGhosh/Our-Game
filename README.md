# The War Room

**A living 3D city simulation where you diagnose problems, weigh trade-offs, and turn decisions into real changes in a growing town.**

The War Room combines a hands-on city builder with an AI-assisted decision system. Build and improve a town, watch its economy and infrastructure respond, then use the War Room to examine a real city problem and choose a plan.

## What makes it different

The AI is connected to the simulation rather than sitting beside it as a generic chatbot:

1. **It reads the current city.** The game prepares a bounded snapshot of the active region, including treasury, population, services, environment, weather, upgrades, and facility counts.
2. **It explores trade-offs.** The War Room presents three distinct perspectives: production and budget, residents and public health, and infrastructure and risk. Players can discuss the issue before choosing.
3. **The player stays in control.** The player selects the final options. The server resolves the issued deliberation through deterministic simulation logic; the language model does not directly write to the game state.
4. **The city responds.** Approved changes affect the simulation and are recorded in the city chronicle. When live Gemini is unavailable, the game can continue with its disclosed local Offline Council mode.

## Play

- **Build a town:** Develop a 12×12 parcel grid with housing, markets, workshops, clinics, schools, water plants, solar arrays, parks, recycling facilities, and transit hubs.
- **Manage connected systems:** Population, employment, skilled workers, water, electricity, transit, upkeep, revenue, and environmental conditions interact.
- **Respond to changing conditions:** Weather, facility damage, brownouts, shortages, and other pressures can affect operations.
- **Grow through upgrades:** Improve buildings and district infrastructure as the town develops.
- **Explore regions:** Govern four distinct regions and keep your progress with local save persistence and JSON export/import.
- **Try the showcase:** Use the Judge Menu to preview prepared city tiers and the power-crisis scenario without replacing the player's saved town.

## AI and API disclosure

The live AI integration uses the **Google Gemini API** through the server-side @google/genai SDK.

- The browser does not need or receive the Gemini API key.
- The server uses structured responses and validates the returned deliberation data.
- Council sessions, issued options, and resolution requests are handled by the server.
- Final simulation changes are calculated by deterministic game logic from the server-issued options and the player's selections.
- If GEMINI_API_KEY is missing, the provider is unavailable, or the configured quota reserve is reached, the game transparently switches to its local Offline Council experience.

**A live Gemini response is available only when the deployment is configured with a valid GEMINI_API_KEY.** Without that key, the local simulation and offline decision experience remain available. Do not claim a live Gemini demonstration unless the running deployment confirms it.

## Run locally

Requirements: Node.js compatible with the versions in the lockfile, and npm.

~~~bash
npm ci
npm run dev
~~~

Open http://localhost:3000.

For live Gemini deliberations, configure GEMINI_API_KEY in the server environment. For a persistent deployment, also configure a strong SESSION_SECRET (at least 32 characters). Never put either secret in a VITE_* variable or commit a real secret.

See .env.example for the supported server configuration. External KV storage and Cloudflare Turnstile are optional; the single-instance development setup has built-in alternatives.

## Verification commands

~~~bash
npm run test
npm run lint
npm run build
~~~

Run all three against the exact commit being submitted. A successful build does not replace a browser play-through, and a test result from an earlier commit does not verify a later one.

## Tech stack

React 19 · TypeScript · Three.js · Vite · Tailwind CSS · Express · Google Gemini API (@google/genai)

## Project links

- Source code: [GitHub repository](https://github.com/GourKrishnaGhosh/Our-Game)
- Development and simulation notes: [Architecture](ARCHITECTURE.md)
