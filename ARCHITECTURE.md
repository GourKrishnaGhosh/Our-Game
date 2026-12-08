# ARCHITECTURE.md — The War Room (*The Chamber of Seals*)

## 1. System Overview & Aesthetic Contract

**The War Room** (*The Chamber of Seals*) is an adversarial decision-stress-testing application built with **React + Vite + TypeScript + Tailwind CSS + Framer Motion**, backed by a single **Vercel Serverless Function** (`/api/council.ts`) powered by `@google/genai` (`gemini-4-hydrogen`).

### Design System & Visual Direction
- **Theme:** Grounded 16th-century illuminated manuscripts, brass astrolabes, Mughal/Deccan-inspired royal statecraft, and wax-sealed decrees. Zero generic Western fantasy tropes; zero third-party fantasy IP.
- **Color Palette (CSS Custom Properties / Tailwind Tokens):**
  - `--bg-obsidian`: `#0B0D10` (Primary canvas)
  - `--bg-slate`: `#14181F` (Advisor cards, dossier panels)
  - `--bg-parchment-dark`: `#1B1916` (War Table Blueprint / Decree inset)
  - `--accent-brass`: `#C9A24D` (Borders, astrolabe rings, primary CTAs, active seals)
  - `--accent-gold-bright`: `#E6C674` (High allegiance highlights, Amended Decree badge)
  - `--accent-crimson`: `#9E2A2B` (Betrayal state, broken coalition links, Coup d'État verdict)
  - `--accent-verdigris`: `#3A7D6B` (Throne Secured, positive allegiance delta)
  - `--text-ivory`: `#EDE6D6` (Primary copy)
  - `--text-muted`: `#968E7E` (Metadata, axis labels)
- **Typography:**
  - Display / Decree Headers: Serif (`Cinzel` or `Cormorant Garamond`, fallback `Georgia, serif`)
  - Body / Bengali Support: `Noto Sans` + `Noto Sans Bengali` for seamless EN/BN rendering
  - Telemetry / Metrics: Monospace (`JetBrains Mono`) for allegiance percentages, deltas, and round counters

---

## 2. Exact Project Folder Structure

```text
the-war-room/
├── api/
│   └── council.ts                  # Single Vercel Serverless Function (Gemini + Rate Limit + Fallback)
├── public/
│   └── textures/
│       └── astrolabe-grid.svg      # Subtle SVG geometric astrolabe watermark
├── src/
│   ├── main.tsx                    # React entry point
│   ├── App.tsx                     # Root 4-phase state machine orchestrator
│   ├── index.css                   # Tailwind directives + custom CSS tokens + typography imports
│   ├── types/
│   │   └── warRoom.ts              # Strict shared TypeScript interfaces & enums
│   ├── constants/
│   │   ├── advisors.ts             # Static advisor metadata (titles, domains, sigil paths)
│   │   ├── presets.ts              # 3 preset sample dilemmas (EN + BN)
│   │   └── i18n.ts                 # UI chrome dictionary (EN / BN toggle strings)
│   ├── hooks/
│   │   └── useWarRoomSession.ts    # State machine reducer, API client, coalition & betrayal diffing
│   ├── utils/
│   │   ├── coalitionDiff.ts        # Computes active coalitions vs. BETRAYAL transitions between rounds
│   │   └── dossierFormatter.ts     # Formats final Verdict Dossier into clean Markdown/text for clipboard
│   └── components/
│       ├── layout/
│       │   ├── ChamberShell.tsx    # Obsidian canvas, astrolabe ring SVG backdrop, EN/BN & Reset header
│       │   └── PhaseProgressBar.tsx# Round indicator (Input → Round I → Round II → Round III → Verdict)
│       ├── phases/
│       │   ├── InputPhase.tsx      # Thesis textarea, EN/BN language toggle, 3 preset dilemma cards
│       │   ├── CouncilPhase.tsx    # Shared view for ROUND_1, ROUND_2, ROUND_3 (Blueprint + Advisors + Rebuttal)
│       │   └── VerdictPhase.tsx    # Final Royal Decree Dossier (Throne Secured / Coup d'État + Copy/Reset)
│       ├── council/
│       │   ├── WarTableBlueprint.tsx   # Core Claim, Hidden Assumption, Biggest Vulnerability
│       │   ├── AdvisorCard.tsx         # Persona header, allegiance meter, challenge question, rebuttal reaction
│       │   ├── WaxSealStamp.tsx        # Framer Motion animated wax-seal stamp (allegiance state & delta)
│       │   ├── CoalitionOverlay.tsx    # SVG bezier arcs connecting allied advisors & animated BETRAYAL snap
│       │   └── RebuttalComposer.tsx    # User defense textarea + "Amended Decree" honesty hint + submit
│       └── ui/
│           ├── BrassButton.tsx         # Chamfered brass-bordered interactive button
│           └── AmendedDecreeBadge.tsx  # Animated gold seal badge when `amended_decree_awarded === true`
├── .env.local.example              # GEMINI_API_KEY=
├── index.html
├── package.json
├── tailwind.config.ts
├── tsconfig.json
└── vercel.json                     # Vercel routing & function timeout config