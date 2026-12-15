# ARCHITECTURE.md — The War Room

## 1. Stack Overview

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS v3 + Lucide Icons + Framer Motion
- **3D Engine:** Three.js (`src/world/`) with procedural + GLB assets (`/public/models/*.glb`), procedural canvas textures (`TownTexturePack.ts`), regional biome lighting/ground tints, dynamic weather/flood overlays, validated sidewalk pedestrians, and lane-accurate vehicles/trams.
- **Backend Proxy:** Express 5 (`server.ts`) serving `POST /api/council/deliberate` (single-shot 3×4 advisor deliberation with `@google/genai`, strict Zod validation, `SharedStorageAdapter` defaulting to single-instance `InMemoryDevStorageAdapter`, WebCrypto PoW + signed `HttpOnly` `council_sid` sessions, context-tier cache, cooldowns, quotas, and Offline Council Mode fallback) plus legacy `POST /api/dilemma`. No API keys are exposed to the browser.

## 2. Directory Structure

```text
├── server.ts                         # Express entry point + /api/council/* & /api/dilemma
├── server/
│   ├── councilService.ts             # Single-call Gemini orchestration, cache, quotas, circuit breaker
│   ├── kvStore.ts                    # SharedStorageAdapter (InMemoryDevStorageAdapter default, optional Upstash REST)
│   └── security.ts                   # SESSION_SECRET validation, HttpOnly cookies, PoW & optional Turnstile
├── src/
│   ├── App.tsx                       # Root viewport shell & state orchestration
│   ├── main.tsx                      # React bootstrap
│   ├── index.css                     # Tailwind CSS imports
│   ├── ai/
│   │   ├── deliberationSchema.ts     # Strict 3x4 Zod schemas & bounded world snapshot sanitizer
│   │   ├── offlineCouncilDeck.ts     # Deterministic 3x4 Offline Council Mode scenario deck
│   │   └── dilemmaEngine.ts          # Client council PoW session + deliberation caller & offline fallback
│   ├── components/
│   │   ├── TopHudBar.tsx             # Minimal top bar (Treasury, Population, Day, 1-2 alerts, actions)
│   │   ├── ParcelDrawer.tsx          # Contextual parcel inspector/builder with progressive disclosure
│   │   ├── CityOverviewModal.tsx     # Tabbed management overview (Services, Upgrades, Factions/Regions)
│   │   ├── MissionsDrawer.tsx        # Closed-by-default missions and civic inspections drawer
│   │   ├── WorldDirectorModal.tsx    # Sequential Guild -> Commons -> Directorate council deliberation modal
│   │   └── ChronicleModal.tsx        # City history modal
│   ├── state/
│   │   ├── cityAlerts.ts             # Prioritized top-HUD alert derivation
│   │   └── cityStore.ts              # Deterministic simulation, atomic build/upgrade/demolish/contract txns
│   ├── types/
│   │   ├── city.ts                   # Shared TypeScript domain contracts
│   │   └── graphics.ts               # Model-agnostic Graphics Team Integration Contract types
│   └── world/
│       ├── AssetFactory.ts           # Level 1-3 procedural + cached GLB building/actor builders
│       ├── CityWorldBuilder.ts       # Three.js scene, pointer gating, road/plaza/traffic/pedestrian loops
│       ├── graphicsContract.ts       # Pure adapter exporting buildGraphicsWorldSnapshot(region)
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
3. **Connected Progression:** `computeRegionServicesAndWorkforce` converges `educationCoverage`, `upgrades.workers`, `skilledWorkers`, and `workerEfficiency`; `computeTransitFromState` ties `upgrades.transit` and `transit_hub` levels to fleet capacity, reliability, fare revenue, and 3D traffic visibility. Advanced transit levels (`L2–L4`) require District Infrastructure prerequisites (`L1–L2`).
4. **HUD & WebGL Pointer Isolation:** All HUD overlays wrap interactive cards inside `pointer-events-none` shells with `pointer-events-auto` + event propagation stops, while `CityWorldBuilder.ts` strictly requires `e.target === renderer.domElement` for parcel hover and selection.

## 4. Graphics Team Integration Interfaces (`src/types/graphics.ts` & `src/world/graphicsContract.ts`)

`buildGraphicsWorldSnapshot(region)` produces a deterministic, model-agnostic `GraphicsWorldContractSnapshot` (also exposed via `CityWorldController.getGraphicsSnapshot()`) so the 3D/art team can map semantic `assetId` keys to any `.glb`/procedural mesh without touching simulation code:

1. **Buildings (`GraphicsBuildingEntity[]`):** Exposes `instanceId`, `parcelId`, `row`, `col`, `quarter`, `facilityType`, world `position` & `rotationY`, `currentLevel` (`0–3`), `constructionStatus` (`"vacant" | "built" | "locked" | "protected"`), `operationalStatus` (`"operational" | "understaffed" | "brownout" | "water_shortage" | "protest_disrupted" | "offline"`), `efficiencyPct`, and semantic `assetId` (e.g. `facility.clinic.l2`).
2. **Vehicles (`GraphicsVehicleEntity[]`):** Exposes `instanceId`, `vehicleType` (`"scooter" | "pickup" | "bus" | "tram"`), `tier` (`0–4`), `position`, `route` (`axis`, `laneCoord`, `direction`, `roadExtent`, `speed`, `corridor`), `operationalState`, `passengerCapacity`, and semantic `assetId` (e.g. `vehicle.tram.t3`).
3. **Workers & Citizens (`GraphicsWorkerCitizenEntity[]`):** Exposes `agentId`, `role` (`"resident" | "commuter" | "skilled_specialist" | "general_worker" | "protester"`), `skillLevel`, `workplaceParcelId`, `pathIndex`, `progress`, `speed`, `operationalState`, and semantic `assetId`.
4. **Infrastructure (`GraphicsInfrastructureNode[]`):** Exposes `category` (`"infrastructure" | "transit" | "workers" | "water" | "power"`), `currentLevel`, `maxLevel`, `capacity`, `demand`, `operationalState`, `upgradeInfo` (`nextLevel`, `cost`, `permitted`, `reason`, `unlocksLabel`), and semantic `assetId`.