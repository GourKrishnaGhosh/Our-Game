# ARCHITECTURE.md — The War Room

## 1. Stack Overview

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS v3 + Lucide Icons + Framer Motion
- **3D Engine:** Three.js (`src/world/`) with procedural + GLB assets (`/public/models/*.glb`), procedural canvas textures (`TownTexturePack.ts`), regional biome lighting/ground tints, dynamic weather/flood overlays, validated sidewalk pedestrians, and lane-accurate vehicles/trams.
- **Backend Proxy:** Express 5 (`server.ts`) serving `POST /api/dilemma` with `@google/genai`, strict payload validation (`400`), per-IP sliding-window rate limiting (`429`), and explicit missing-key errors (`503`). No API keys are exposed to the browser.

## 2. Directory Structure

```text
├── server.ts                         # Express entry point + /api/dilemma World Director endpoint
├── src/
│   ├── App.tsx                       # Root HUD, parcel inspector, World Director drawer, region/save state
│   ├── main.tsx                      # React bootstrap
│   ├── index.css                     # Tailwind CSS imports
│   ├── ai/
│   │   └── dilemmaEngine.ts          # Client World Director API caller + transparent fallback engine
│   ├── state/
│   │   └── cityStore.ts              # Deterministic simulation, atomic build/upgrade/demolish/contract txns
│   ├── types/
│   │   └── city.ts                   # Shared TypeScript domain contracts
│   └── world/
│       ├── AssetFactory.ts           # Level 1-3 procedural + cached GLB building/actor builders
│       ├── CityWorldBuilder.ts       # Three.js scene, pointer gating, road/plaza/traffic/pedestrian loops
│       ├── MaterialLibrary.ts        # Shared PBR stylized material atlas & cleanup
│       ├── PrototypePreviewControl.ts# Dev tier preview types
│       ├── SpatialPrototype.ts       # Dev spatial layout preview builder
│       ├── StreetNetwork.ts          # 12x12 grid center math & hierarchical street builder
│       └── TownTexturePack.ts        # Procedural canvas textures & bump maps
└── tests/
    ├── simulation.test.ts            # Economy, progression, missions, persistence, & spatial invariants
    └── server.test.ts                # Rate limiting, payload validation, & fallback transparency tests
```

## 3. Simulation & State Invariants

1. **Atomic Parcel Transactions:** Player UI actions and AI `CONSTRUCT_FACILITY` / `UPGRADE_FACILITY` commands both execute through `attemptConstructFacility` and `attemptUpgradeFacility` in `src/state/cityStore.ts`, checking parcel unlock tier, plaza protection, cash balance, utility headroom, and infrastructure prerequisites.
2. **Exact Demolition Reversal:** Constructed and upgraded parcels record `appliedMetricBonus` and `appliedEnvDelta` so `attemptDemolishFacility` reverses exact structure bonuses without metric/pollution farming.
3. **Connected Progression:** `computeRegionServicesAndWorkforce` converges `educationCoverage`, `upgrades.workers`, `skilledWorkers`, and `workerEfficiency`; `computeTransitFromState` ties `upgrades.transit` and `transit_hub` levels to fleet capacity, reliability, fare revenue, and 3D traffic visibility.
4. **HUD & WebGL Pointer Isolation:** All HUD overlays wrap interactive cards inside `pointer-events-none` shells with `pointer-events-auto` + event propagation stops, while `CityWorldBuilder.ts` strictly requires `e.target === renderer.domElement` for parcel hover and selection.