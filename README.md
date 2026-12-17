# Newleaf

**Build your city. Shape its future.**

Newleaf is a single-player 3D city-building and management simulation. Develop a growing town, plan roads and infrastructure, construct facilities, manage resources and public services, expand into new territory, and respond to the needs of your community.

The project is built with React, TypeScript, Three.js, Vite, and an Express API server.

## Features

- **3D city building:** Explore an interactive 3D town and develop individual parcels.
- **Roads and infrastructure:** Plan road networks and provide essential city services.
- **City simulation:** Manage the economy, workforce, utilities, facilities, and upgrades.
- **Territory progression:** Expand through regional development and unlockable areas.
- **Community systems:** Respond to requests, missions, and city-management challenges.
- **Save portability:** Save progress locally and use the in-game JSON export/import tools to move save data.
- **AI-assisted guidance:** Ask questions about your town and access AI-powered city guidance through the server-side API.
- **Adaptive rendering work:** Includes performance-focused rendering and simulation optimizations; actual performance depends on the player's device and browser.

## Technology

| Area | Technology |
|---|---|
| Frontend | React 19, TypeScript |
| 3D rendering | Three.js |
| Build tooling | Vite |
| API server | Node.js, Express 5 |
| AI integration | Google GenAI SDK (Gemini) |
| Styling and motion | Tailwind CSS, Framer Motion |
| Linting and tests | Oxlint, Node.js test runner |

## Getting started

### Requirements

- Node.js compatible with the versions specified by the project dependencies
- npm
- A Gemini API key only if you want to use live AI features

### Install dependencies

```bash
npm ci
```

### Configure environment variables

Create a local `.env` file using `.env.example` as the template.

Set `GEMINI_API_KEY` on the server if you want live AI features. Never put this secret in frontend code, commit it to Git, or expose it in a public issue or screenshot.

For production, configure a strong, private `AI_SESSION_SECRET` as well. Keep real secret values out of `.env.example`.

### Run locally

```bash
npm run dev
```

The development command starts the Express server with the Vite development middleware. The default server port is `3000`, configurable through `PORT`.

## Available commands

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm start` | Start the production Express server |
| `npm test` | Run the automated test suite |
| `npm run lint` | Run Oxlint |
| `npm run build` | Type-check and create the production frontend build |
| `npm run preview` | Run Vite's frontend preview server |

Before submitting code changes, run:

```bash
npm test
npm run lint
npm run build
```

Also test the game in a browser, especially 3D rendering, camera movement, building interactions, save/load behavior, and API-backed features.

## Project structure

```text
.
├── src/
│   ├── ai/          # Client-side AI integration
│   ├── components/  # Game UI and reusable components
│   ├── state/       # City state, saves, and simulation logic
│   ├── types/       # Shared TypeScript domain types
│   └── world/       # Three.js world, assets, and rendering
├── tests/           # Automated tests
├── server.ts        # Express server and API routes
├── ARCHITECTURE.md  # Runtime and system architecture
└── .env.example     # Environment variable template
```

For more detail about the runtime, persistence model, API routes, and deployment considerations, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Saves and data

Game saves are stored in the player's browser. The export/import functionality supports manual save portability.

**Cloud synchronization and automatic cross-device save syncing are not currently provided.** Clearing browser site data may remove locally stored progress, so export important saves before clearing it.

## Deployment

Newleaf uses an Express server to serve the built frontend and provide API routes. A deployment host must correctly support the Node.js server and its API endpoints, as well as static frontend assets.

Configure server environment variables in the hosting provider's secure environment-variable settings. Do not commit production secrets.

See [ARCHITECTURE.md](ARCHITECTURE.md) for deployment considerations. After deployment, verify the live game in a browser and test both gameplay and API-backed features.

## Project status

Newleaf is under active development. Features and systems may continue to change, and automated tests do not replace full interactive browser testing.

## Contributing

Changes should be made on a feature branch and tested before being merged into the main project branch. Prefer focused changes over broad, unreviewed merges, especially when integrating work from separate project copies.

## License

No open-source license has been specified yet. Unless a license is added, the repository's code is not granted the standard permissions associated with an open-source license.
