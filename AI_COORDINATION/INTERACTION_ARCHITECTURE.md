# The War Room — Product, Interaction & Simulation Architecture

## 1. Purpose and authority

This document is the product and technical reference for The War Room's core gameplay loop. It describes intended behaviour; it does not claim every item is already implemented in the repository.

The War Room is an AI-driven 3D town-building and Socratic strategy game. The player submits a strategic or life dilemma, considers three distinct advisor perspectives, makes a combined decision, earns in-game money for successfully completing that decision, and sees the consequences transform the simulated town.

**This specification supersedes older descriptions of a single World Director proposal, a single selected option, or a separate post-decision narration API.** Do not implement those older flows in place of the three-advisor, single-call loop.

The current repository is the implementation baseline. During an audit, distinguish between already implemented and verified, partially implemented, missing, and conflicting functionality. Do not claim planned behaviour is already present. Do not begin a broad rewrite merely to make the code resemble this document. Preserve compatible existing systems and integrate the intended loop with them.

## 2. Core gameplay loop — one deliberation, one LLM call

1. **Player submits a dilemma.** The player enters an open-ended life, governance, economic, or strategic question.
2. **Backend builds context.** The server supplies the question with a bounded, relevant snapshot of current world state and recent Chronicle history.
3. **One-shot generation.** The backend makes at most **one LLM API call for that deliberation**. That call generates the complete package for all three advisors and all twelve choices. Never make separate LLM calls for individual advisors, options, resolution, rewards, or follow-up narration during the same turn.
4. **Three sequential advisor experiences.** The frontend reveals pre-generated advisor content in sequence: Guild, Commons, then Directorate. This is local frontend state; changing advisors or selecting options causes no additional LLM calls.
5. **Player makes three selections.** The player selects exactly one of the four options from each advisor: three selections from twelve available options.
6. **Deterministic resolution.** The local simulation engine validates the selections, combines their precomputed deltas, calculates the economic reward using trusted game rules, applies consequences, and updates the Chronicle.
7. **Visible world response.** The 3D town updates to reflect the resulting metrics, environmental condition, civic/security condition, disasters, and economic state.

A cached response or curated offline scenario may serve a deliberation without an LLM call. The one-call rule is a maximum, not a requirement to call the provider when a safe cache or fallback is available.

## 3. The three neutral Socratic advisors

Each deliberation package contains all three advisors. They are presented sequentially, but all content is generated in the same backend response.

### 3.1 The Guild
Perspective: capability, production, resources, infrastructure, labour, and execution. The Guild asks what can actually be built, funded, staffed, maintained, and delivered.

### 3.2 The Commons
Perspective: civic stability, morale, everyday quality of life, social cohesion, public services, and human cost. The Commons asks who benefits, who bears the costs, and how daily life may change.

### 3.3 The Directorate
Perspective: risk, long-term security, leverage, resilience, enforcement, and contingency readiness. The Directorate asks what could fail, what dependencies are being created, and whether the city can withstand adverse outcomes.

### 3.4 Mandatory advisor writing rules

- Strictly neutral and non-directive. Never lecture, scold, flatter, moralize, or announce a correct choice.
- Avoid directive or judgmental wording such as “you should,” “wise,” “reckless,” “bad idea,” and “correct choice.”
- Use sharp, relevant Socratic questions to expose assumptions, priorities, trade-offs, and blind spots.
- Each advisor supplies exactly four plausible, distinct strategic commitments.
- All four options must have genuine advantages and costs. No obvious “right answer” surrounded by joke or straw-man answers.
- Each option must be understandable, actionable within the simulation, and meaningfully different from the other options.

## 4. Single-payload response contract

The single deliberation response must contain all three advisors and all twelve options. Define and enforce a strict TypeScript schema (and Zod validation where used by the project) for the complete response.

Each advisor should include a stable advisor identifier and display name, a concise perspective/introduction, a Socratic question or short sequence of clarifying questions, and exactly four options.

Each option must include:
- stable option identifier;
- concise label and explanatory text;
- a short, specific chronicleSnippet;
- bounded integer deltas for the four core meters, each within -15 to +15;
- any additional typed, bounded simulation effects required by the existing game;
- economic reward proposal or reward inputs only if needed, clearly separated from authoritative payout calculation.

The response must be structured JSON, schema-constrained at generation time, and validated again on the server before reaching the client. Reject malformed, missing, duplicated, out-of-range, or unsafe values. Do not trust free-form model output as executable code or unrestricted simulation commands.

The client must be able to complete the turn offline after the initial response arrives: all three advisors' content, all twelve choices, meter deltas, Chronicle snippets, and required typed effects must already be present. Do not call the LLM again to resolve selected choices or write the Chronicle.

## 5. Four core city meters and deterministic consequences

The four core meters are bounded from 0 to 100 and start at 50 in a new game, unless a deliberate, documented game mode or migration specifies otherwise.

1. **environment** — ecology, green cover, pollution, air and water quality, and resource sustainability.
2. **publicHealth** — sanitation, healthcare capacity/load, stress, well-being, and livability.
3. **prosperity** — economic capacity, production, skills/education, wealth, and urban development.
4. **order** — civic stability, trust, security, emergency reserves, and disaster preparedness.

These are central strategic indicators. They do not automatically replace existing game systems or HUD metrics such as treasury, population, utility balance, workforce, transit, region progression, or facilities. Integrate them with the current save/state architecture without deleting compatible systems.

### 5.1 Applying choices

- The player chooses one option from each advisor.
- The deterministic engine combines the three selected options' precomputed deltas.
- Apply the combined result using bounded, documented rules; clamp the four meters to 0–100.
- Secondary effects must be typed, validated, deterministic, and covered by tests.
- The LLM does not invent additional punishments or change outcomes after the player has selected options.
- Repeated application of the same valid inputs to the same state must produce the same result, except where a separately specified seeded simulation mechanic is intentionally used.

### 5.2 Synergy and imbalance

**Thriving / sustainable synergy:** When the combined result satisfies the defined positive/balanced conditions and all four meters remain above 45, apply the specified synergy bonus of +3 to each core meter, subject to the 0–100 cap. Define the exact “high net positive gain” calculation in code and tests; do not leave it ambiguous.

**Extractive / severe imbalance:** A strategy that increases one meter while driving another below a critical threshold must create corresponding consequences. High prosperity alone does not mean the whole city is thriving.

Threshold rules:
- environment below 30: elevated ecological-disaster risk, such as severe smog, flash flooding, drought, or crop failure.
- publicHealth below 30: elevated health-crisis risk, such as epidemic conditions, hospital overload, or reduced productivity.
- order below 30: elevated civic/systemic-crisis risk, such as strikes, supply-chain disruption, or blackouts.
- **Compound collapse:** two or more core meters below 25 trigger a major catastrophe, physically damaging eligible built structures in the simulation and requiring a recovery turn.

“High probability” must be implemented as an explicit, testable deterministic or seeded probability model, not arbitrary LLM judgement. Use a documented seed/state source so the same saved state and action sequence can be reproduced. Avoid unseeded randomness in replay-critical resolution.

### 5.3 World and renderer consequences

The simulation result must expose typed, renderer-consumable state such as skyState, foliageHealth, buildingCondition, activeDisaster, and any required pollution, water, lighting, citizen-activity, or recovery indicators.

Good outcomes should visibly improve the world: cleaner skies, healthier foliage, better public spaces, maintained or upgraded buildings, healthier/busier streets, and stronger civic conditions.

Bad outcomes should visibly degrade the world in ways corresponding to the actual simulation result: smog or haze, polluted water, damaged or neglected structures, reduced street activity, health-crisis indicators, civic instability, or disaster effects.

These are not merely text descriptions. The renderer must receive real state flags/data and display corresponding visual changes. Do not redesign or overwrite the graphics asset pipeline unnecessarily; preserve and coordinate with existing graphics contracts and the graphics contributor's work.

## 6. Decision completion, player income, and economic balance

**The player's income is a central part of the gameplay loop.** Completing an AI-generated decision earns the player in-game money. The reward must feel meaningful and be balanced against the actual economic costs and expenses associated with the task and the current game economy.

### 6.1 Reward principles

- A reward is granted for a successfully completed decision, not merely for opening the council, viewing an advisor, or selecting an option.
- The reward is applied exactly once after the deterministic engine validates and commits the completed three-advisor decision.
- The reward must account for actual or estimated implementation costs, resource requirements, difficulty/effort, and current economy/treasury context.
- Avoid trivial payouts that make completion unrewarding and excessive payouts that trivialize the economy or allow unlimited wealth generation.
- Reward values must be bounded by game-defined minimums, maximums, budget rules, and progression tuning. Do not let the LLM freely mint currency.
- The AI may provide structured, bounded reward-related inputs or a proposed reward if useful, but the authoritative amount must be validated and calculated/clamped by trusted deterministic game logic using defined economy rules and cost context.
- Reward formula and tuning constants must be explicit, centralized, configurable, and tested. Do not scatter magic numbers across prompts, UI components, and reducers.
- Keep player reward/income distinct from city treasury, project spending, operating expenses, and other currency ledgers unless the current domain model explicitly defines them as the same account.
- Show the earned amount and a concise explanation. Chronicle the completed decision and its reward.

### 6.2 Reward calculation contract

Design a deterministic reward calculation using validated inputs such as decision category/type, bounded difficulty or effort, estimated/defined implementation cost and recurring expense impact, relevant available budget/economic context, task completion value, and progression/economy limits.

The result should include the calculated reward, a safe breakdown for UI/Chronicle, and a stable reason/code for any floor, cap, or rejection. Use actual simulation transaction results wherever possible rather than trusting model-estimated costs as facts.

Do not invent final numerical payout constants without inspecting the existing economy model and discussing/tuning them against the game's progression. First audit current currency fields, expenses, and transaction functions; then propose justified initial values and tests. Prevent duplicate reward claims through a stable decision/turn identifier or equivalent idempotency guard.

## 7. API security, anti-abuse, and quota protection

The LLM provider key must remain server-side. All deliberation generation goes through a secure server endpoint; no provider key may appear in frontend source, client bundles, logs, or responses.

The intended endpoint is **POST /api/council/deliberate**.

The server should:
- validate and sanitize the player question (minimum 10 characters, maximum 280 characters, subject to product tuning);
- accept only a bounded, allowlisted world snapshot and relevant Chronicle context;
- enforce a signed, HTTP-only session cookie and a privacy-conscious session/IP/device abuse-control strategy;
- enforce a per-player daily cap in the intended range of 3–5 deliberations per rolling 24-hour window (initial target: 4/day);
- enforce a 15–20 second cooldown and no more than 2 requests per minute per IP;
- reject empty, duplicate/rapid, malformed, or obviously abusive submissions;
- use lightweight bot prevention such as Cloudflare Turnstile or a reviewed proof-of-work alternative at session initialization;
- use persistent shared storage (Redis/KV or an equivalent production-ready store) for quotas, cooldowns, global usage, and cache state when deployed across instances. An in-memory limiter alone is insufficient for a multi-instance production deployment;
- return a clear retry/countdown time when a player reaches a limit;
- validate provider output against the strict full deliberation schema before returning it;
- use strict structured output and a tight output-token cap to control latency and cost.

### 7.1 Global quota circuit breaker and fallback

Track global daily provider usage in persistent server storage. Reserve 10% of the configured daily quota as a safety buffer. When usage reaches 90% of the configured quota, stop spending provider calls and serve curated deterministic fallback scenarios from a local scenario deck. Clearly identify this state in the UI with a subtle **Offline Council Mode** badge.

Fallback scenarios must obey the same response schema: three advisors, four options each, bounded deltas, Chronicle snippets, and valid reward inputs. The game must remain playable without the LLM provider.

### 7.2 Caching

Normalize and cache common starter/example questions using a key derived from the normalized question and a quantized world-state tier/context. Exact normalized matches should be reliable. If semantic similarity is implemented, it must not introduce another LLM call or unbounded infrastructure cost. Cached packages must be schema-valid and context-appropriate; never reuse a response whose world-state assumptions make its options or reward inputs invalid.

Cache hits cost zero provider requests. Cache TTL, key versioning, invalidation, and privacy boundaries must be documented.

### 7.3 Errors and observability

Use explicit, safe error responses for invalid input, failed bot verification, rate limits, missing provider configuration, provider quota exhaustion, and malformed provider output. Never return secrets or sensitive internal details. Log operational metrics without storing unnecessary raw personal data. Provider failure must trigger a safe fallback where possible; it must not corrupt the save or award a reward for an uncompleted decision.

## 8. Deterministic simulation transaction and Chronicle

The simulation engine, not the LLM, owns final state changes.

A completed turn should be processed as one validated transaction:
1. Verify the deliberation package and selected option IDs.
2. Verify exactly one valid option was selected from each advisor.
3. Verify the deliberation/turn has not already been applied.
4. Snapshot the relevant before-state.
5. Combine the three bounded option deltas and calculate deterministic consequences.
6. Calculate the authoritative player reward from trusted economy rules and actual validated costs.
7. Apply city-state changes and reward atomically, or reject without partial mutation.
8. Produce a structured before/after result and renderer flags.
9. Append a concise Chronicle entry containing the dilemma, three selected commitments, major consequences, and reward.
10. Persist the resulting state through the existing save/version/migration architecture.

The Chronicle should use the selected options' chronicleSnippet values as source material, but the final entry must reflect the actual reducer result. Do not claim a predicted effect occurred if the simulation did not apply it.

If the initial deliberation response is unavailable, use the validated offline scenario deck. Once a valid package is available, the player must be able to complete the deliberation and resolve it locally without any further LLM call.

## 9. Interface and presentation principles

- The 3D town remains the primary game surface.
- Keep the default HUD legible and focused on useful city and player-economy indicators.
- Present the three advisors sequentially, with a clear sense of each advisor stepping forward.
- Clearly show each advisor's perspective, Socratic question, and four balanced options.
- Make the player's three selections and progress through the council obvious.
- Show the actual decision outcome, city meter changes, player reward, relevant expenses, and any triggered disaster or synergy.
- The Chronicle should make the relationship between past decisions and current world condition understandable.
- Keep detailed service, workforce, transit, mission, faction, region, save, and parcel controls accessible in appropriate secondary/contextual panels.
- Preserve the existing 12×12 parcel grid, parcel selection, facility categories, upgrades, missions, contracts, regional progression, and other compatible gameplay. Do not remove a feature merely to simplify the interface.
- Do not claim that a feature is implemented until verified in the current code and browser.

## 10. Expansion mechanics — no additional LLM calls

Propose and implement these only after the core deliberation, reward, simulation, and visual consequence loop is stable. They must be deterministic/local systems and must not add LLM calls.

1. **Advisor Trust / Alignment:** Track how the city/player's history affects each advisor's trust, credibility, or alignment. Keep the mechanic transparent and avoid turning advisors into directive moral judges.
2. **City Projects / Policies:** Unlock projects or policies at defined meter/progression milestones. Costs, requirements, effects, and eligibility must be deterministic and visible.
3. **Chronicle Legacy Traits:** Derive persistent traits from accumulated decision history. Traits should influence later simulation in documented, bounded ways and survive save/load.

Do not let these expansion mechanics delay a reliable playable core loop.

## 11. Existing project compatibility and implementation boundaries

Before changing code, inspect the actual current main baseline and map this specification to existing files, types, routes, reducers, tests, save formats, and graphics contracts.

Preserve compatible existing systems, including the current parcel/facility model, regions, upgrades, workforce, utilities, transit, missions, contracts, weather/environment systems, Chronicle, and graphics snapshot interfaces.

The simulation reducer/store is the sole authority for state mutation. AI output is untrusted input and must never directly mutate the save, bypass transaction validation, or return a replacement save.

Do not introduce a separate post-choice LLM call or a separate decision-narration endpoint as part of the core loop. The selected options already contain the data required for local resolution and Chronicle creation.

Coordinate changes to shared graphics files and contracts with the graphics contributor. Avoid unnecessary edits to shared asset-factory code or wholesale renderer rewrites. Preserve model-agnostic interfaces where possible.

Keep complex systems implementation in the designated primary coding workspace. Use feature branches, never force-push shared branches, and keep changes reviewable.

## 12. Required deliverables and recommended implementation order

### Stage 1 — Baseline audit and gap analysis (no code changes)

- Confirm the exact repository commit and branch being audited.
- Inspect current API routes, Gemini prompt/schema, request validation, rate limiting, session handling, persistence, cache, and fallback behaviour.
- Inspect current city state, currency/economy model, expenses, save/migrations, Chronicle, and transaction/reducer functions.
- Inspect current advisor UI and determine whether the three-advisor sequential flow exists.
- Inspect the four core meters, combined delta logic, synergy/threshold/disaster rules, and renderer state flags.
- Inspect tests and browser behaviour.
- Produce a table of implemented, partial, missing, and conflicting functionality.
- Identify the safest file-level implementation plan and graphics/teammate conflicts.
- **Do not modify files during this stage.**

### Stage 2 — Core deliberation contract

- Implement the authoritative prompt and strict full-response schema.
- Implement or adapt **POST /api/council/deliberate** using the existing secure server architecture.
- Guarantee at most one provider call per uncached, non-fallback deliberation.
- Generate all three advisors and twelve options in that single call.
- Validate all provider output server-side.
- Implement quota controls, cooldowns, bot verification, shared persistence, circuit breaker, caching, and offline scenario deck to the extent supported by the deployment environment.
- Never expose the provider key.

### Stage 3 — Deterministic resolution and player economy

- Implement/verify exactly three selections, one per advisor.
- Combine precomputed deltas deterministically.
- Implement the four core meters, synergy, imbalance, disaster escalation, and reproducible resolution.
- Audit existing currency and expenses before designing the reward formula.
- Implement a bounded, deterministic reward calculation based on task value/difficulty and actual or validated costs.
- Pay exactly once after successful completion; prevent duplicate claims.
- Update Chronicle atomically with the actual outcome and reward.

### Stage 4 — Visible 3D consequences

- Connect simulation state to renderer-consumable flags and data.
- Show positive and negative consequences in weather/sky, foliage, buildings, water, street activity, health, civic/security conditions, and disasters as supported by the graphics architecture.
- Preserve current graphics contracts and coordinate shared files with the graphics contributor.
- Verify effects in browser; do not count text-only descriptions as completed visual consequences.

### Stage 5 — Tests, balance, and expansion

- Add unit and integration tests for schema validation, one-call behaviour, advisor/option counts, delta bounds, selection validation, deterministic resolution, synergy, thresholds, disaster triggers, reward floors/caps/cost-awareness, duplicate reward prevention, Chronicle, quota enforcement, cache, circuit breaker, fallback, and provider failure.
- Test save/load and migrations.
- Test the full browser loop from question submission through all three advisors, three selections, reward, Chronicle, and visible world transformation.
- Tune reward/economy constants against the actual game economy; document assumptions and avoid arbitrary payouts.
- Only after the core loop is stable, add Advisor Trust/Alignment, City Projects/Policies, and Chronicle Legacy Traits.

## 13. Acceptance criteria for the core playable loop

The core loop is not complete until all of the following work together:

- A player can submit a valid dilemma.
- One backend deliberation call returns all three advisors and twelve balanced options, or a schema-compatible cache/fallback response is served.
- Advisors appear sequentially without additional provider calls.
- The player selects one option from each advisor.
- The simulation deterministically applies all three selected options.
- The four core meters and relevant existing city/economic systems update correctly.
- The player receives a meaningful, bounded reward only after successful completion, with actual costs and economic context accounted for.
- The Chronicle records actual decisions, consequences, and reward.
- Good and bad outcomes produce corresponding visible changes in the 3D town.
- API limits and provider failure do not corrupt the save or make fallback gameplay impossible.
- Automated tests and a browser test verify the complete flow.

## 14. Explicit non-goals and prohibited shortcuts

- No three-call or twelve-call advisor generation. One LLM call maximum per deliberation.
- No additional LLM call for each selection, outcome, reward, or Chronicle entry.
- No LLM authority to directly change city state, mint unrestricted money, or invent post-selection consequences.
- No arbitrary or unbounded reward payouts.
- No unseeded randomness in replay-critical deterministic resolution.
- No removal of existing gameplay systems to make implementation easier.
- No claim that a planned feature already exists.
- No broad rewrite before the baseline audit and a reviewed implementation plan.
