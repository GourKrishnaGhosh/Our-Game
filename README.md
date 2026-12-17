# Newleaf

Newleaf is a 3D city-building and management simulation where players
develop a growing town, construct facilities, manage infrastructure,
expand territory, and respond to community needs.

## Technology

- React 19 and TypeScript
- Three.js for the 3D world
- Vite for frontend bundling
- Express 5 for the API server
- Google Gemini through the server-side Google GenAI SDK
- Tailwind CSS and Framer Motion

## Features

- 3D city construction and parcel management
- Roads, utilities, buildings and upgrades
- Economy, workforce and public services simulation
- Territory progression and regional environments
- Community requests, missions and city management
- Save/load and JSON export/import
- AI-assisted city guidance and World Director features

## Requirements

- Node.js compatible with the installed Vite version
- npm
- A Gemini API key for live AI features

## Local development

Install dependencies:

```bash
npm ci
```

Create a local `.env` file based on `.env.example` and configure
`GEMINI_API_KEY` if you want live AI functionality.

Start the development server:

```bash
npm run dev
```

The server listens on port 3000 by default.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start Express and Vite development server |
| `npm test` | Run automated tests |
| `npm run lint` | Run Oxlint |
| `npm run build` | Type-check and build production frontend |
| `npm start` | Start production Express server |

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | HTTP server port; defaults to 3000 |
| `GEMINI_API_KEY` | For live AI | Server-side Gemini API key |
| `AI_SESSION_SECRET` | Recommended in production | Stable session signing secret |

Never commit `.env` or expose API keys in frontend code.

## Deployment

The application has a Vite frontend and an Express API.
Deployment must support both the static frontend and the API routes.
See [ARCHITECTURE.md](ARCHITECTURE.md) before configuring hosting.

## Verification

Before submitting changes, run:

```bash
npm ci
npm test
npm run lint
npm run build
```

## Project status

Newleaf is under active development. Some gameplay systems and
interactions may still require further manual browser testing.
