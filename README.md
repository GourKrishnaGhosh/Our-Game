# Newleaf

**A Little Town, A Big Future.**

Newleaf is a 3D town-building tycoon game. Build homes and local businesses, welcome residents, earn money, unlock new buildings, and grow a town people love.

## Core gameplay

- Build and upgrade residential, commercial, civic, utility, and recreation facilities.
- Grow the resident population and expand available housing.
- Earn daily revenue while managing building costs.
- Unlock more construction options as the town develops.
- Explore a living 3D town with pedestrians, vehicles, vegetation, and changing environments.

## Community Requests (Gemini AI)

Newleaf includes a server-side Google Gemini integration that generates a small set of town-building goals from a structured snapshot of the active region.

The model can suggest goals, but it cannot directly change the simulation or issue rewards. The game checks construction progress and handles rewards through its own logic. If Gemini is not configured or unavailable, the interface clearly identifies and uses built-in requests instead.

### Configure the Gemini API

1. Create or select a Gemini API key in Google AI Studio.
2. Add it to the server environment as `GEMINI_API_KEY`.
3. Optionally set `GEMINI_MODEL` to a model available to your API key. The current default is `gemini-4-hydrogen`.
4. Restart the server and open Community Requests to generate a live request.

For local development, put the key in a local `.env` file if the runtime loads environment files, or set it in your shell/hosting environment. Never put the key in frontend code, a `VITE_*` variable, a save file, or a committed file. AI Studio's secure Secrets panel may be used when that environment injects the secret into the server process.

The status endpoint reports whether a key is configured; a successful generation request is the actual test that Gemini is reachable.

## Development

Requirements: Node.js 22 and npm.

```bash
npm ci
npm run dev
```

The Express server and Vite development middleware run together on port 3000 by default.

## Quality checks

```bash
npm run test
npm run lint
npm run build
```

## Technical overview

- React + TypeScript
- Three.js for the 3D world
- Vite for frontend development and production bundling
- Express for server-side API routes
- Google GenAI SDK for Gemini
- Zod for request and model-output validation

## Save data

Player progress is stored locally in the browser. The game supports JSON save export/import. Keep a copy of important saves before testing major changes.
