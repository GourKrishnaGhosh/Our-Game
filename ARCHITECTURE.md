# Newleaf Architecture

## Overview

Newleaf is a single-player 3D city-building and management game.

The application consists of a React frontend, a Three.js rendering
layer, deterministic simulation/state modules, and an Express API
server for server-side AI functionality.

## Technology

- React and TypeScript
- Vite
- Three.js
- Express 5
- Google GenAI SDK
- Tailwind CSS
- Oxlint and Node.js test runner

## Runtime

`server.ts` is the Express entry point.

In development, Express integrates Vite middleware.
In production, Express serves the built frontend from `dist`.

The server exposes API functionality under `/api`, including:

- `/api/health`
- `/api/ask-town`
- `/api/ask-town/quota`
- `/api/dilemma`

The Gemini API key must remain server-side.

## Main source areas

- `src/App.tsx`: application shell, UI state and game coordination.
- `src/components/`: game interface and modal components.
- `src/state/`: simulation and save-state logic.
- `src/types/`: shared domain types.
- `src/world/`: Three.js scene, world construction, assets and camera.
- `src/ai/`: AI client-side integration.
- `tests/`: automated regression and API tests.
- `server.ts`: Express server and API routes.

## Persistence

Game saves are stored client-side. Save portability includes
the application's export/import functionality.

Do not assume localStorage provides cloud synchronization or
cross-device persistence.

## AI and security

AI requests are proxied through the Express backend.
Never put `GEMINI_API_KEY` in Vite client-side environment variables.

`AI_SESSION_SECRET` can be configured to provide a stable session
signing secret. Production deployments should set it explicitly.

In-memory rate limits and caches are process-local. They should not
be treated as globally shared durable storage across serverless
instances.

## Testing

Run:

```bash
npm test
npm run lint
npm run build
```

Automated tests do not replace interactive browser testing of
Three.js rendering, camera movement and user interactions.

## Deployment considerations

The frontend build is generated in `dist`.
The API requires a compatible Node.js Express runtime.

Before deploying to a serverless platform, verify API routing,
static asset delivery, session behavior, rate limits and persistence.
