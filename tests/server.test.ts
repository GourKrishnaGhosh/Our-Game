import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { GoogleGenAI } from "@google/genai";
import { createApp, createRateLimiter } from "../server.ts";
import {
  getSessionSecretStatus,
  resolveSessionSecret,
  solveProofOfWorkForTest,
} from "../server/security.ts";
import {
  buildBoundedWorldSnapshot,
  CouncilDeliberationPackageSchema,
  CouncilProviderPayloadSchema,
} from "../src/ai/deliberationSchema.ts";
import {
  createDefaultCouncilBudget,
  generateCouncilDilemma,
  requestCouncilDeliberation,
  requestCouncilNarrative,
  requestCouncilResolution,
  requestCouncilTurn,
} from "../src/ai/dilemmaEngine.ts";
import { buildOfflineCouncilPackage } from "../src/ai/offlineCouncilDeck.ts";
import { createDefaultRealmSave } from "../src/state/cityStore.ts";
import type { CouncilConversationTurn } from "../src/types/city.ts";

test("Test K1: sliding-window rate limiter enforces max requests and retryAfter", () => {
  const check = createRateLimiter(3, 60_000);
  const t0 = 1_000_000;
  assert.equal(check("1.2.3.4", t0).allowed, true);
  assert.equal(check("1.2.3.4", t0 + 100).allowed, true);
  assert.equal(check("1.2.3.4", t0 + 200).allowed, true);

  const blocked = check("1.2.3.4", t0 + 300);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 59);

  // Separate IP unaffected
  assert.equal(check("5.6.7.8", t0 + 300).allowed, true);

  // Window expires cleanly
  assert.equal(check("1.2.3.4", t0 + 60_500).allowed, true);
});

test("Test K2: legacy unauthenticated POST /api/dilemma endpoint is disabled (404)", async () => {
  const app = createApp({
    council: {
      geminiClientFactory: () => null,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const save = createDefaultRealmSave({ name: "Verifier" });

    const res = await fetch(`${baseUrl}/api/dilemma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: "Water planning",
        governor: save.governor,
        region: save.regions.sunlit_valley,
      }),
    });
    assert.equal(res.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test K3: client generateCouncilDilemma returns transparent fallback with recommendations & advisor focus", async () => {
  const save = createDefaultRealmSave({ name: "Counselor" });
  // No server running in unit context -> fetch fails and cleanly returns fallback marked source="fallback"
  const result = await generateCouncilDilemma(
    "Should we upgrade infrastructure and transit?",
    save.governor,
    save.regions.sunlit_valley,
    {
      focusAdvisor: "directorate",
      conversationHistory: [
        { role: "governor", message: "Inspect water grid", day: 1, focusAdvisor: "directorate" },
      ],
    }
  );

  assert.equal(result.source, "fallback");
  assert.equal(result.focusAdvisor, "directorate");
  assert.equal(result.advisors.length, 3);
  assert.equal(result.options.length, 3);
  for (const adv of result.advisors) {
    assert.ok(adv.analysis.length > 5);
    assert.ok(adv.tradeOffWarning.length > 5);
    assert.ok(adv.recommendation.length > 5);
  }
  assert.ok(result.chronicleEcho?.includes("Inspect water grid"));
});

function buildValidProviderJson(labelSuffix = "Live") {
  const makeOptions = (advisorId: "guild" | "commons" | "directorate") =>
    [1, 2, 3, 4].map((idx) => ({
      id: `${advisorId}_live_${idx}`,
      advisorId,
      label: `${advisorId} Option ${idx} (${labelSuffix})`,
      explanation: `Structured policy ${idx} prepared for ${advisorId} evaluation.`,
      chronicleSnippet: `Enacted ${advisorId} option ${idx} (${labelSuffix}).`,
      meterDeltas: {
        environment: idx === 1 ? 5 : idx === 2 ? -4 : 2,
        publicHealth: idx === 2 ? 6 : idx === 3 ? -2 : 3,
        prosperity: idx === 3 ? 7 : idx === 1 ? -2 : 2,
        order: idx === 4 ? 6 : 1,
      },
      secondaryEffects: {
        constructFacility: "none",
        weatherShift: "unchanged",
        cashProjectCost: idx * 25,
      },
      rewardInput: {
        category: "governance",
        difficulty: ((idx % 3) + 1) as 1 | 2 | 3,
        estimatedCost: 100 + idx * 20,
        recurringUpkeepImpact: 4,
      },
    }));

  return JSON.stringify({
    councilContext: "Sunlit Valley Council · Day 1 (Tier 1)",
    situationSummary: "Treasury, water, and public health trade-offs require balanced action.",
    chronicleEcho: null,
    advisors: [
      {
        id: "guild",
        name: "The Guild",
        perspective: "Production, infrastructure capacity, and operating budgets.",
        socraticQuestions: ["Can municipal cash sustain this build alongside upkeep?"],
        options: makeOptions("guild"),
      },
      {
        id: "commons",
        name: "The Commons",
        perspective: "Quality of life, public services, and neighborhood fairness.",
        socraticQuestions: ["Which households bear daily costs first?"],
        options: makeOptions("commons"),
      },
      {
        id: "directorate",
        name: "The Directorate",
        perspective: "Long-term resilience, risk mitigation, and contingency planning.",
        socraticQuestions: ["What cascade failure follows if weather worsens?"],
        options: makeOptions("directorate"),
      },
    ],
  });
}

async function createVerifiedSessionCookie(baseUrl: string): Promise<string> {
  const chRes = await fetch(`${baseUrl}/api/council/challenge`);
  assert.equal(chRes.status, 200);
  const ch = (await chRes.json()) as {
    challengeId: string;
    nonce: string;
    difficulty: number;
    expiresAt: number;
    signature: string;
  };
  const solution = solveProofOfWorkForTest(ch.nonce, ch.difficulty);
  const sessRes = await fetch(`${baseUrl}/api/council/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...ch, solution }),
  });
  assert.equal(sessRes.status, 200);
  const setCookie = sessRes.headers.get("set-cookie");
  assert.ok(setCookie?.includes("council_sid="));
  assert.ok(setCookie?.includes("HttpOnly"));
  return setCookie!.split(";")[0];
}

test("Test C1: response contract enforces 3 advisors, 4 options each (12 total), bounded deltas & offline deck", () => {
  const save = createDefaultRealmSave({ name: "ContractTester" });
  const snapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);
  const pkg = buildOfflineCouncilPackage({
    question: "How should we stabilize municipal water and power?",
    snapshot,
  });

  const validated = CouncilDeliberationPackageSchema.parse(pkg);
  assert.equal(validated.advisors.length, 3);
  assert.deepEqual(
    validated.advisors.map((a) => a.id),
    ["guild", "commons", "directorate"]
  );
  const allOptionIds = validated.advisors.flatMap((a) => a.options.map((o) => o.id));
  assert.equal(allOptionIds.length, 12);
  assert.equal(new Set(allOptionIds).size, 12);
  for (const adv of validated.advisors) {
    assert.equal(adv.options.length, 4);
    for (const opt of adv.options) {
      for (const delta of Object.values(opt.meterDeltas)) {
        assert.ok(Number.isInteger(delta) && delta >= -15 && delta <= 15);
      }
    }
  }

  // Invalid out-of-range delta (+16) must fail strict Zod validation
  const badPayload = JSON.parse(buildValidProviderJson("Bad"));
  badPayload.advisors[0].options[0].meterDeltas.prosperity = 16;
  assert.equal(CouncilProviderPayloadSchema.safeParse(badPayload).success, false);

  // Duplicate option ID across advisors must fail strict Zod validation
  const dupPayload = JSON.parse(buildValidProviderJson("Dup"));
  dupPayload.advisors[1].options[0].id = dupPayload.advisors[0].options[0].id;
  assert.equal(CouncilProviderPayloadSchema.safeParse(dupPayload).success, false);
});

test("Test C2: /api/council/deliberate enforces session cookie, replay-protected PoW, and question/snapshot bounds", async () => {
  const app = createApp({
    council: {
      geminiClientFactory: () => null,
      maxIpRequestsPerMinute: 20,
      cooldownSec: 0,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const save = createDefaultRealmSave();
    const worldSnapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);

    // 1. Missing session cookie -> 401
    const noSess = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "How should we manage municipal water reserves?",
        worldSnapshot,
      }),
    });
    assert.equal(noSess.status, 401);

    // 2. Invalid PoW solution -> 403
    const chRes = await fetch(`${baseUrl}/api/council/challenge`);
    const ch = (await chRes.json()) as {
      challengeId: string;
      nonce: string;
      difficulty: number;
      expiresAt: number;
      signature: string;
    };
    const badPow = await fetch(`${baseUrl}/api/council/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ch, solution: "invalid_tamper" }),
    });
    assert.equal(badPow.status, 403);

    // 3. Valid PoW succeeds, and replaying the exact same challenge fails (403)
    const solution = solveProofOfWorkForTest(ch.nonce, ch.difficulty);
    const okSess = await fetch(`${baseUrl}/api/council/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ch, solution }),
    });
    assert.equal(okSess.status, 200);
    const cookie = okSess.headers.get("set-cookie")!.split(";")[0];

    const replaySess = await fetch(`${baseUrl}/api/council/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ch, solution }),
    });
    assert.equal(replaySess.status, 403);

    // 4. Question too short (<10 chars) -> 400
    const shortQ = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ question: "Water?", worldSnapshot }),
    });
    assert.equal(shortQ.status, 400);

    // 5. Question too long (>280 chars) -> 400
    const longQ = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ question: "w".repeat(290), worldSnapshot }),
    });
    assert.equal(longQ.status, 400);

    // 6. Malformed snapshot -> 400
    const badSnap = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        question: "How should we expand water storage?",
        worldSnapshot: { regionId: "unknown" },
      }),
    });
    assert.equal(badSnap.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C3: single-shot Gemini call (<=1 per request), context-tier cache hit & miss", async () => {
  let geminiCalls = 0;
  let nowMs = 10_000_000;
  const mockAi = {
    models: {
      generateContent: async () => {
        geminiCalls++;
        return { text: buildValidProviderJson(`Call${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      maxIpRequestsPerMinute: 10,
      cooldownSec: 15,
      maxDailyPlayerDeliberations: 10,
      now: () => nowMs,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const cookie = await createVerifiedSessionCookie(baseUrl);
    const save = createDefaultRealmSave();
    const snapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);

    // 1. Live Gemini call -> 1 provider call
    const res1 = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        question: "How should we reduce pollution while keeping jobs growing?",
        worldSnapshot: snapshot,
      }),
    });
    assert.equal(res1.status, 200);
    const pkg1 = await res1.json();
    assert.equal(pkg1.source, "gemini");
    assert.equal(pkg1.offlineMode, false);
    assert.equal(pkg1.advisors.length, 3);
    assert.equal(geminiCalls, 1);

    // Advance clock past 15s cooldown
    nowMs += 20_000;

    // 2. Normalized matching question in same quantized tier -> CACHE HIT (0 Gemini calls)
    const res2 = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        question: "  how should we reduce pollution while keeping jobs growing?! ",
        worldSnapshot: snapshot,
      }),
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.headers.get("x-council-cache"), "HIT");
    const pkg2 = await res2.json();
    assert.equal(pkg2.source, "cache");
    assert.equal(geminiCalls, 1);

    // Advance clock past cooldown & change world context tier -> CACHE MISS (calls Gemini)
    nowMs += 20_000;
    const crisisSnapshot = {
      ...snapshot,
      waterSurplus: -8,
      coreMeters: { ...snapshot.coreMeters, environment: 20 },
    };
    const res3 = await fetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        question: "How should we reduce pollution while keeping jobs growing?",
        worldSnapshot: crisisSnapshot,
      }),
    });
    assert.equal(res3.status, 200);
    assert.equal(res3.headers.get("x-council-cache"), "MISS");
    const pkg3 = await res3.json();
    assert.equal(pkg3.source, "gemini");
    assert.equal(geminiCalls, 2);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C4: cooldown (15s), IP limit (2/min), and rolling 24h quota (4/day) with Retry-After", async () => {
  let nowMs = 20_000_000;
  const app = createApp({
    council: {
      geminiClientFactory: () => null,
      maxIpRequestsPerMinute: 2,
      cooldownSec: 15,
      maxDailyPlayerDeliberations: 4,
      now: () => nowMs,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const cookie = await createVerifiedSessionCookie(baseUrl);
    const save = createDefaultRealmSave();
    const snapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);

    const ask = (q: string, c = cookie) =>
      fetch(`${baseUrl}/api/council/deliberate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: c },
        body: JSON.stringify({ question: q, worldSnapshot: snapshot }),
      });

    // Request 1 succeeds
    assert.equal((await ask("First strategic question for Sunlit Valley?")).status, 200);

    // Immediate Request 2 within 15s -> 429 PLAYER_COOLDOWN
    nowMs += 5_000;
    const cdRes = await ask("Second strategic question too soon?");
    assert.equal(cdRes.status, 429);
    const cdJson = (await cdRes.json()) as { code: string; retryAfterSec: number };
    assert.equal(cdJson.code, "PLAYER_COOLDOWN");
    assert.ok(cdJson.retryAfterSec >= 9);

    // Wait 65s so IP 1-min window clears, test 2/min IP limit using 2 rapid requests on separate sessions
    nowMs += 65_000;
    const cookieB = await createVerifiedSessionCookie(baseUrl);
    assert.equal((await ask("Second day-quota question from session A?")).status, 200);
    assert.equal((await ask("First question from session B in same minute?", cookieB)).status, 200);
    const ipBlocked = await ask("Third IP request in same minute!", cookieB);
    assert.equal(ipBlocked.status, 429);
    assert.equal(((await ipBlocked.json()) as { code: string }).code, "IP_RATE_LIMIT");

    // Advance 65s each time for Session A's 3rd and 4th daily deliberations -> succeed; 5th -> 429 PLAYER_DAILY_QUOTA
    nowMs += 65_000;
    assert.equal((await ask("Third day-quota question from session A?")).status, 200);
    nowMs += 65_000;
    assert.equal((await ask("Fourth day-quota question from session A?")).status, 200);
    nowMs += 65_000;
    const quotaBlocked = await ask("Fifth day-quota question should be blocked!");
    assert.equal(quotaBlocked.status, 429);
    const quotaJson = (await quotaBlocked.json()) as { code: string; retryAfterSec: number };
    assert.equal(quotaJson.code, "PLAYER_DAILY_QUOTA");
    assert.ok(quotaJson.retryAfterSec > 0);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C5: 90% global quota circuit breaker, timeout, provider error, and invalid JSON trigger Offline Council Mode", async () => {
  let providerMode: "ok" | "invalid_json" | "error" | "slow" = "ok";
  let geminiCalls = 0;
  let nowMs = 30_000_000;

  const mockAi = {
    models: {
      generateContent: async () => {
        geminiCalls++;
        if (providerMode === "error") throw new Error("Simulated upstream failure");
        if (providerMode === "invalid_json") return { text: "{broken json" };
        if (providerMode === "slow") {
          await new Promise((r) => setTimeout(r, 120));
          return { text: buildValidProviderJson("Slow") };
        }
        return { text: buildValidProviderJson(`Global${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  // globalDailyGeminiLimit = 10 -> 90% threshold = 9
  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      maxIpRequestsPerMinute: 50,
      cooldownSec: 0,
      maxDailyPlayerDeliberations: 50,
      globalDailyGeminiLimit: 10,
      providerTimeoutMs: 40,
      now: () => nowMs,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const cookie = await createVerifiedSessionCookie(baseUrl);
    const save = createDefaultRealmSave();
    const snapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);

    const ask = (q: string) =>
      fetch(`${baseUrl}/api/council/deliberate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ question: q, worldSnapshot: snapshot }),
      });

    // 1. Invalid JSON -> 1 attempt only + safe Offline Council Mode
    providerMode = "invalid_json";
    const badJsonRes = await (await ask("Unique question testing invalid json handling")).json();
    assert.equal(geminiCalls, 1);
    assert.equal(badJsonRes.offlineMode, true);
    assert.equal(badJsonRes.source, "offline_fallback");
    assert.equal(badJsonRes.advisors.length, 3);

    // 2. Provider error -> 1 attempt only + safe Offline Council Mode
    providerMode = "error";
    const errRes = await (await ask("Unique question testing provider throw handling")).json();
    assert.equal(geminiCalls, 2);
    assert.equal(errRes.offlineMode, true);
    assert.equal(errRes.source, "offline_fallback");

    // 3. Provider timeout -> 1 attempt only + safe Offline Council Mode
    providerMode = "slow";
    const timeoutRes = await (await ask("Unique question testing provider timeout handling")).json();
    assert.equal(geminiCalls, 3);
    assert.equal(timeoutRes.offlineMode, true);
    assert.equal(timeoutRes.source, "offline_fallback");

    // Burn calls 4..9 cleanly in "ok" mode
    providerMode = "ok";
    for (let i = 4; i <= 9; i++) {
      const okRes = await (await ask(`Unique live call number ${i} before buffer`)).json();
      assert.equal(okRes.source, "gemini");
      assert.equal(okRes.offlineMode, false);
    }
    assert.equal(geminiCalls, 9);

    // 10th uncached question hits 90% threshold (9/10) -> ZERO Gemini call + Offline Council Mode!
    const breakerRes = await ask("Unique question after 90 percent global threshold");
    assert.equal(breakerRes.headers.get("x-council-mode"), "offline_fallback");
    const breakerJson = await breakerRes.json();
    assert.equal(geminiCalls, 9);
    assert.equal(breakerJson.offlineMode, true);
    assert.equal(breakerJson.source, "offline_fallback");
    assert.equal(breakerJson.advisors.length, 3);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C6: client requestCouncilDeliberation works end-to-end with session cookie jar & falls back offline", async () => {
  const mockAi = {
    models: {
      generateContent: async () => ({ text: buildValidProviderJson("E2E") }),
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      maxIpRequestsPerMinute: 10,
      cooldownSec: 0,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave();
    const res = await requestCouncilDeliberation({
      question: "How should Sunlit Valley prioritize water and transit?",
      region: save.regions.sunlit_valley,
      baseUrl,
    });
    assert.equal(res.ok, true);
    assert.ok(res.pkg);
    assert.equal(res.pkg!.source, "gemini");
    assert.equal(res.pkg!.advisors.length, 3);
    assert.equal(
      res.pkg!.advisors.reduce((acc, adv) => acc + adv.options.length, 0),
      12
    );
    // Secret key must never appear anywhere in returned package
    assert.equal(JSON.stringify(res.pkg).includes("GEMINI_API_KEY"), false);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }

  // Unreachable server -> transparent Offline Council Mode fallback
  const offlineRes = await requestCouncilDeliberation({
    question: "How should Sunlit Valley prioritize water and transit?",
    region: createDefaultRealmSave().regions.sunlit_valley,
    baseUrl: "http://127.0.0.1:1",
  });
  assert.equal(offlineRes.ok, true);
  assert.equal(offlineRes.pkg?.offlineMode, true);
  assert.equal(offlineRes.pkg?.source, "offline_fallback");
});

test("Test C7: hackathon single-instance defaults work without KV/Turnstile/Gemini and reject weak SESSION_SECRET", async () => {
  const savedEnv = {
    KV_REST_API_URL: process.env.KV_REST_API_URL,
    KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    TURNSTILE_SECRET_KEY: process.env.TURNSTILE_SECRET_KEY,
    VITE_TURNSTILE_SITE_KEY: process.env.VITE_TURNSTILE_SITE_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
  };

  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
  delete process.env.TURNSTILE_SECRET_KEY;
  delete process.env.VITE_TURNSTILE_SITE_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.SESSION_SECRET;

  try {
    // Weak or short configured SESSION_SECRET must throw rather than silently pass
    process.env.SESSION_SECRET = "changeme";
    assert.throws(() => resolveSessionSecret(), /Invalid SESSION_SECRET/);
    assert.throws(() => getSessionSecretStatus(), /Invalid SESSION_SECRET/);

    process.env.SESSION_SECRET = "short_secret_123";
    assert.throws(() => resolveSessionSecret(), /Invalid SESSION_SECRET/);

    // Strong 32+ char SESSION_SECRET is accepted and reported cleanly
    const strongSecret = "a".repeat(16) + "b".repeat(16) + "c".repeat(16);
    process.env.SESSION_SECRET = strongSecret;
    assert.equal(resolveSessionSecret(), strongSecret);
    assert.equal(getSessionSecretStatus().configured, true);
    assert.equal(getSessionSecretStatus().mode, "persistent_env");

    // Server boots cleanly with InMemoryDevStorageAdapter + PoW + Offline Council Mode
    const app = createApp();
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    try {
      const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const status = (await (await fetch(`${baseUrl}/api/council/status`)).json()) as Record<
        string,
        unknown
      >;
      assert.equal(status.storageMode, "dev_memory");
      assert.equal(status.sharedPersistenceConfigured, false);
      assert.equal(status.sessionSecretConfigured, true);
      assert.equal(status.sessionSigningMode, "persistent_env");
      assert.equal(JSON.stringify(status).includes(strongSecret), false);

      const ch = (await (await fetch(`${baseUrl}/api/council/challenge`)).json()) as {
        challengeId: string;
        nonce: string;
        difficulty: number;
        expiresAt: number;
        signature: string;
        turnstileSiteKey?: string;
      };
      assert.equal(ch.turnstileSiteKey, undefined);

      const cookie = await createVerifiedSessionCookie(baseUrl);
      const save = createDefaultRealmSave();
      const res = await fetch(`${baseUrl}/api/council/deliberate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          question: "How should we prepare for single-instance deployment?",
          worldSnapshot: buildBoundedWorldSnapshot(save.regions.sunlit_valley),
        }),
      });
      assert.equal(res.status, 200);
      const pkg = (await res.json()) as {
        offlineMode: boolean;
        source: string;
        advisors: Array<{ options: unknown[] }>;
      };
      assert.equal(pkg.offlineMode, true);
      assert.equal(pkg.source, "offline_fallback");
      assert.equal(pkg.advisors.length, 3);
      assert.equal(
        pkg.advisors.reduce((sum, a) => sum + a.options.length, 0),
        12
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("Test C8: POST /api/council/resolve is server-authoritative, triggers 0 LLM calls, and blocks tampering or duplicate submissions", async () => {
  let geminiCalls = 0;
  const mockAi = {
    models: {
      generateContent: async () => {
        geminiCalls++;
        return { text: buildValidProviderJson(`ResolveTest${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      maxIpRequestsPerMinute: 20,
      cooldownSec: 0,
      maxDailyPlayerDeliberations: 10,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave({ name: "AuthoritativeTester" });

    // 1. Missing session cookie on /api/council/resolve -> 401
    const noSessResolve = await originalFetch(`${baseUrl}/api/council/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deliberationId: "delib_unknown",
        selections: { guild: "a", commons: "b", directorate: "c" },
        save,
      }),
    });
    assert.equal(noSessResolve.status, 401);

    // 2. Convene live council (1 Gemini call)
    const delibRes = await requestCouncilDeliberation({
      question: "How should we strengthen water and clean air?",
      region: save.regions.sunlit_valley,
      coreMeters: save.regions.sunlit_valley.coreMeters,
      baseUrl,
    });
    assert.equal(delibRes.ok, true);
    assert.ok(delibRes.pkg);
    assert.equal(geminiCalls, 1);
    const pkg = delibRes.pkg!;

    // 3. Unknown deliberationId -> 404
    const missingDelib = await originalFetch(`${baseUrl}/api/council/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: storedCookie },
      body: JSON.stringify({
        deliberationId: "delib_does_not_exist",
        selections: {
          guild: pkg.advisors[0].options[0].id,
          commons: pkg.advisors[1].options[0].id,
          directorate: pkg.advisors[2].options[0].id,
        },
        save,
      }),
    });
    assert.equal(missingDelib.status, 404);

    // 4. Tampered wrong-advisor option -> 400 (zero save mutation, zero LLM calls)
    const tampered = await requestCouncilResolution({
      save,
      pkg,
      selections: {
        guild: pkg.advisors[1].options[0].id,
        commons: pkg.advisors[1].options[0].id,
        directorate: pkg.advisors[2].options[0].id,
      },
      baseUrl,
    });
    assert.equal(tampered.ok, false);
    assert.equal(geminiCalls, 1);

    // 5. Valid resolution succeeds with 0 extra Gemini calls and credits playerWallet deterministically
    const valid = await requestCouncilResolution({
      save,
      pkg,
      selections: {
        guild: pkg.advisors[0].options[0].id,
        commons: pkg.advisors[1].options[0].id,
        directorate: pkg.advisors[2].options[0].id,
      },
      baseUrl,
    });
    assert.equal(valid.ok, true);
    assert.equal(geminiCalls, 1);
    assert.ok(valid.resolution?.ok);
    assert.ok((valid.resolution?.reward?.finalReward ?? 0) >= 40);
    assert.equal(
      valid.resolution?.save.playerWallet.balance,
      valid.resolution?.reward?.finalReward
    );

    // 6. Duplicate resolution of same deliberationId -> 409 REJECTED_DUPLICATE
    const dupRes = await originalFetch(`${baseUrl}/api/council/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: storedCookie },
      body: JSON.stringify({
        deliberationId: pkg.deliberationId,
        selections: {
          guild: pkg.advisors[0].options[0].id,
          commons: pkg.advisors[1].options[0].id,
          directorate: pkg.advisors[2].options[0].id,
        },
        save,
      }),
    });
    assert.equal(dupRes.status, 409);
    const dupJson = (await dupRes.json()) as { code?: string };
    assert.equal(dupJson.code, "REJECTED_DUPLICATE");
    assert.equal(geminiCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

function buildValidTurnJson(advisorLabel: string): string {
  return JSON.stringify({
    statement: `${advisorLabel} examined the municipal grid, cash reserves, and citizen priorities for your question.`,
    followUpQuestion: `${advisorLabel} asks: should we protect reserves or invest directly in facilities?`,
    suggestedReplies: [
      "Protect municipal cash reserves first.",
      "Invest moderately in core services.",
      "Prioritize employment and trade growth.",
    ],
  });
}

function buildValidNarrateJson(): string {
  return JSON.stringify({
    recommendation: "Your balanced package strengthened core public services while preserving treasury solvency.",
    summary: "All committed changes and personal governor stipend settled cleanly across the city.",
    nextStep: "Inspect open neighborhood parcels or advance to the next day to review utility output.",
  });
}

test("Test C9: 5-call multi-turn council session (3 turns + 12 options + resolve + narrate) passes default rate limits", async () => {
  let geminiCalls = 0;
  let lastPromptSeen = "";
  const mockAi = {
    models: {
      generateContent: async (req: { contents?: unknown }) => {
        geminiCalls++;
        const promptStr = String(req?.contents ?? "");
        lastPromptSeen = promptStr;
        if (promptStr.includes("committedSimulationResults")) {
          return { text: buildValidNarrateJson() };
        }
        if (promptStr.includes("playerQuestion")) {
          return { text: buildValidProviderJson(`Budget5_${geminiCalls}`) };
        }
        return { text: buildValidTurnJson(`AdvisorCall${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  // Uses DEFAULT rate limits (maxIpRequestsPerMinute, cooldownSec, maxDailyPlayerDeliberations)
  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave({ name: "Budget5Tester" });
    const reg = save.regions.sunlit_valley;
    const question = "How should Sunlit Valley improve daily livability without hurting jobs?";
    const sessionId = "csess_c9_budget5";
    let budget = createDefaultCouncilBudget();
    const turns: CouncilConversationTurn[] = [
      {
        id: "p0",
        turnIndex: 0,
        speaker: "player",
        speakerName: "Governor",
        message: question,
        source: "gemini",
        createdAt: Date.now(),
      },
    ];

    // Calls 1..3: Guild -> Commons -> Directorate sequential turns
    for (const advId of ["guild", "commons", "directorate"] as const) {
      const turnRes = await requestCouncilTurn({
        sessionId,
        question,
        advisorId: advId,
        turns,
        playerResponse: turns[turns.length - 1].message,
        region: reg,
        coreMeters: reg.coreMeters,
        budget,
        baseUrl,
      });
      assert.equal(turnRes.ok, true);
      assert.equal(turnRes.source, "gemini");
      budget = turnRes.budget;
      turns.push(
        {
          id: `adv_${advId}`,
          turnIndex: turns.length,
          speaker: advId,
          speakerName: turnRes.advisorName,
          message: turnRes.statement,
          followUpQuestion: turnRes.followUpQuestion,
          suggestedReplies: turnRes.suggestedReplies,
          source: turnRes.source,
          createdAt: Date.now(),
        },
        {
          id: `reply_${advId}`,
          turnIndex: turns.length + 1,
          speaker: "player",
          speakerName: "Governor",
          message: `Priority reply after ${advId}: protect public health and keep reserves positive.`,
          source: "gemini",
          createdAt: Date.now(),
        }
      );
    }
    assert.equal(geminiCalls, 3);
    assert.equal(budget.geminiCallsUsed, 3);

    // Call 4: Draft 12 options incorporating multi-turn transcript
    const delibRes = await requestCouncilDeliberation({
      question,
      region: reg,
      coreMeters: reg.coreMeters,
      sessionId,
      turns,
      budget,
      baseUrl,
    });
    assert.equal(delibRes.ok, true);
    assert.ok(delibRes.pkg);
    assert.equal(geminiCalls, 4);
    assert.equal(delibRes.budget?.geminiCallsUsed, 4);
    assert.equal(delibRes.pkg!.advisors.reduce((s, a) => s + a.options.length, 0), 12);

    // Zero LLM calls: Authoritative resolve
    const pkg = delibRes.pkg!;
    const resolveRes = await requestCouncilResolution({
      save,
      pkg,
      sessionId,
      selections: {
        guild: pkg.advisors[0].options[0].id,
        commons: pkg.advisors[1].options[0].id,
        directorate: pkg.advisors[2].options[0].id,
      },
      baseUrl,
    });
    assert.equal(resolveRes.ok, true);
    assert.equal(geminiCalls, 4);

    // Call 5: Post-commit narrative
    const narrRes = await requestCouncilNarrative({
      deliberationId: pkg.deliberationId,
      sessionId,
      question,
      turns,
      selectedOptions: {
        guild: pkg.advisors[0].options[0].label,
        commons: pkg.advisors[1].options[0].label,
        directorate: pkg.advisors[2].options[0].label,
      },
      appliedChanges: resolveRes.resolution?.appliedChanges ?? [],
      resolution: resolveRes.resolution!,
      regionName: reg.name,
      budget: delibRes.budget,
      baseUrl,
    });
    assert.equal(narrRes.ok, true);
    assert.equal(narrRes.narrative?.source, "gemini");
    assert.equal(geminiCalls, 5);
    assert.equal(narrRes.budget?.geminiCallsUsed, 5);
    assert.ok(lastPromptSeen.includes("committedSimulationResults"));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C10: 10-call session ceiling enforces budgetExhausted and transitions cleanly to Offline Council Mode", async () => {
  let geminiCalls = 0;
  const mockAi = {
    models: {
      generateContent: async () => {
        geminiCalls++;
        return { text: buildValidTurnJson(`CeilingCall${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      maxSessionGeminiCalls: 10,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const cookie = await createVerifiedSessionCookie(baseUrl);
    const save = createDefaultRealmSave();
    const snapshot = buildBoundedWorldSnapshot(save.regions.sunlit_valley);
    const sessionId = "csess_c10_ceiling";

    for (let i = 1; i <= 10; i++) {
      const res = await fetch(`${baseUrl}/api/council/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          sessionId,
          question: "How should we prioritize neighborhood transit and clean water?",
          advisorId: "guild",
          turns: [],
          playerResponse: `Follow up iteration number ${i}`,
          worldSnapshot: snapshot,
        }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as { budget: { geminiCallsUsed: number }; source: string };
      assert.equal(data.source, "gemini");
      assert.equal(data.budget.geminiCallsUsed, i);
    }
    assert.equal(geminiCalls, 10);

    // 11th request must NOT hit Gemini and must report budgetExhausted + offline_fallback
    const res11 = await fetch(`${baseUrl}/api/council/turn`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        sessionId,
        question: "How should we prioritize neighborhood transit and clean water?",
        advisorId: "commons",
        turns: [],
        playerResponse: "Attempt call 11",
        worldSnapshot: snapshot,
      }),
    });
    assert.equal(res11.status, 200);
    const data11 = (await res11.json()) as {
      source: string;
      offlineMode: boolean;
      budget: { geminiCallsUsed: number; budgetExhausted: boolean; offlineFallbackCount: number };
    };
    assert.equal(geminiCalls, 10);
    assert.equal(data11.source, "offline_fallback");
    assert.equal(data11.offlineMode, true);
    assert.equal(data11.budget.geminiCallsUsed, 10);
    assert.equal(data11.budget.budgetExhausted, true);
    assert.equal(data11.budget.offlineFallbackCount, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C11: mid-session Gemini failure recovers seamlessly into Offline Council Mode without losing turns", async () => {
  let callNum = 0;
  const mockAi = {
    models: {
      generateContent: async () => {
        callNum++;
        if (callNum === 1) {
          return { text: buildValidTurnJson("GuildOnline") };
        }
        throw new Error("Simulated mid-session Gemini outage");
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave();
    const reg = save.regions.sunlit_valley;
    const question = "How can we manage housing demand without straining water reserves?";
    const sessionId = "csess_c11_recovery";

    // Turn 1 (Guild) succeeds online
    const turn1 = await requestCouncilTurn({
      sessionId,
      question,
      advisorId: "guild",
      turns: [],
      region: reg,
      baseUrl,
    });
    assert.equal(turn1.ok, true);
    assert.equal(turn1.source, "gemini");

    const turns: CouncilConversationTurn[] = [
      {
        id: "t_g",
        turnIndex: 0,
        speaker: "guild",
        speakerName: turn1.advisorName,
        message: turn1.statement,
        followUpQuestion: turn1.followUpQuestion,
        source: "gemini",
        createdAt: Date.now(),
      },
      {
        id: "t_p1",
        turnIndex: 1,
        speaker: "player",
        speakerName: "Governor",
        message: "Keep water infrastructure priority ahead of rapid workshop expansion.",
        source: "gemini",
        createdAt: Date.now(),
      },
    ];

    // Turn 2 (Commons) hits Gemini failure -> recovers seamlessly into offline_fallback preserving context
    const turn2 = await requestCouncilTurn({
      sessionId,
      question,
      advisorId: "commons",
      turns,
      playerResponse: "Keep water infrastructure priority ahead of rapid workshop expansion.",
      region: reg,
      budget: turn1.budget,
      baseUrl,
    });
    assert.equal(turn2.ok, true);
    assert.equal(turn2.offlineMode, true);
    assert.equal(turn2.source, "offline_fallback");
    assert.ok(turn2.statement.includes("Guild"));
    assert.ok(turn2.statement.includes("Keep water infrastructure"));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C12: post-commit narrative failure never re-runs simulation or double-credits wallet and narrate is idempotent", async () => {
  let geminiCalls = 0;
  const mockAi = {
    models: {
      generateContent: async (req: { contents?: unknown }) => {
        geminiCalls++;
        const promptStr = String(req?.contents ?? "");
        if (promptStr.includes("committedSimulationResults")) {
          throw new Error("Simulated post-commit narrative failure");
        }
        return { text: buildValidProviderJson(`NarrateIsolation_${geminiCalls}`) };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave();
    const delib = await requestCouncilDeliberation({
      question: "How should we safeguard water and jobs simultaneously?",
      region: save.regions.sunlit_valley,
      baseUrl,
    });
    assert.equal(delib.ok, true);
    const pkg = delib.pkg!;

    const resolveRes = await requestCouncilResolution({
      save,
      pkg,
      sessionId: delib.sessionId,
      selections: {
        guild: pkg.advisors[0].options[0].id,
        commons: pkg.advisors[1].options[0].id,
        directorate: pkg.advisors[2].options[0].id,
      },
      baseUrl,
    });
    assert.equal(resolveRes.ok, true);
    const walletAfterCommit = resolveRes.resolution!.save.playerWallet.balance;
    assert.ok(walletAfterCommit >= 40);

    // Narrate call fails Gemini -> returns 200 honest local_fallback without re-running resolve
    const narr1 = await requestCouncilNarrative({
      deliberationId: pkg.deliberationId,
      sessionId: delib.sessionId,
      question: pkg.question,
      turns: [],
      selectedOptions: {
        guild: pkg.advisors[0].options[0].label,
        commons: pkg.advisors[1].options[0].label,
        directorate: pkg.advisors[2].options[0].label,
      },
      appliedChanges: resolveRes.resolution!.appliedChanges ?? [],
      resolution: resolveRes.resolution!,
      regionName: "Sunlit Valley",
      budget: delib.budget,
      baseUrl,
    });
    assert.equal(narr1.ok, true);
    assert.equal(narr1.narrative?.source, "local_fallback");
    assert.ok(narr1.narrative?.offlineDisclosure?.length);
    const callsAfterNarr1 = geminiCalls;

    // Second narrate call for same deliberationId is idempotent (0 extra Gemini calls)
    const narr2 = await requestCouncilNarrative({
      deliberationId: pkg.deliberationId,
      sessionId: delib.sessionId,
      question: pkg.question,
      turns: [],
      selectedOptions: {
        guild: pkg.advisors[0].options[0].label,
        commons: pkg.advisors[1].options[0].label,
        directorate: pkg.advisors[2].options[0].label,
      },
      appliedChanges: resolveRes.resolution!.appliedChanges ?? [],
      resolution: resolveRes.resolution!,
      regionName: "Sunlit Valley",
      budget: narr1.budget,
      baseUrl,
    });
    assert.equal(narr2.ok, true);
    assert.equal(geminiCalls, callsAfterNarr1);
    assert.equal(narr2.narrative?.recommendation, narr1.narrative?.recommendation);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});

test("Test C13: failed Gemini calls refund session budget, model-not-found falls back to flash-lite, cache reacts to prosperity & facilities, and resolve recovers on 401/404", async () => {
  const modelsTried: string[] = [];
  let mode: "model_not_found_once" | "throw" | "ok" = "throw";
  const mockAi = {
    models: {
      generateContent: async (req: { model?: string; contents?: unknown }) => {
        if (req.model) modelsTried.push(req.model);
        if (mode === "throw") {
          throw new Error("Transient upstream failure");
        }
        if (mode === "model_not_found_once" && req.model !== "gemini-3.5-flash-lite") {
          throw new Error("404 NOT_FOUND: model not found");
        }
        const promptStr = String(req.contents ?? "");
        if (promptStr.includes("playerQuestion")) {
          return { text: buildValidProviderJson(`C13_${modelsTried.length}`) };
        }
        return { text: buildValidTurnJson(`C13Turn_${modelsTried.length}`) };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: {
      geminiClientFactory: () => mockAi,
      cooldownSec: 0,
      maxDailyPlayerDeliberations: 20,
      maxIpRequestsPerMinute: 40,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const originalFetch = globalThis.fetch;
  let storedCookie = "";
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (storedCookie) headers.set("Cookie", storedCookie);
    const res = await originalFetch(input, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) storedCookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const save = createDefaultRealmSave();
    const reg = save.regions.sunlit_valley;
    const sessionId = "csess_c13_refund";

    // 1. Failed turn refunds session geminiCallsUsed (stays 0) while tracking offlineFallbackCount
    mode = "throw";
    const failTurn = await requestCouncilTurn({
      sessionId,
      question: "How should we expand school and clinic capacity?",
      advisorId: "guild",
      turns: [],
      region: reg,
      baseUrl,
    });
    assert.equal(failTurn.ok, true);
    assert.equal(failTurn.offlineMode, true);
    assert.equal(failTurn.budget.geminiCallsUsed, 0);
    assert.equal(failTurn.budget.offlineFallbackCount, 1);

    // 2. Model-not-found on primary retries once with gemini-3.5-flash-lite and succeeds
    mode = "model_not_found_once";
    modelsTried.length = 0;
    const fallbackModelTurn = await requestCouncilTurn({
      sessionId,
      question: "How should we expand school and clinic capacity?",
      advisorId: "commons",
      turns: [],
      playerResponse: "Focus on neighborhood clinics first.",
      region: reg,
      budget: failTurn.budget,
      baseUrl,
    });
    assert.equal(fallbackModelTurn.ok, true);
    assert.equal(fallbackModelTurn.source, "gemini");
    assert.deepEqual(modelsTried, ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
    assert.equal(fallbackModelTurn.budget.geminiCallsUsed, 1);

    // 3. Cache sensitivity: prosperity bucket and facilityCounts change cache key -> MISS
    mode = "ok";
    const snapA = buildBoundedWorldSnapshot(reg);
    const d1 = await originalFetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: storedCookie },
      body: JSON.stringify({
        question: "How do we expand workshops cleanly?",
        worldSnapshot: snapA,
      }),
    });
    assert.equal(d1.headers.get("x-council-cache"), "MISS");
    const pkg1 = (await d1.json()) as { deliberationId: string };

    const snapHigherProsperity = {
      ...snapA,
      coreMeters: { ...snapA.coreMeters, prosperity: 80 },
    };
    const d2 = await originalFetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: storedCookie },
      body: JSON.stringify({
        question: "How do we expand workshops cleanly?",
        worldSnapshot: snapHigherProsperity,
      }),
    });
    assert.equal(d2.headers.get("x-council-cache"), "MISS");

    const snapMoreClinics = {
      ...snapA,
      facilityCounts: { ...snapA.facilityCounts, clinic: 2 },
    };
    const d3 = await originalFetch(`${baseUrl}/api/council/deliberate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: storedCookie },
      body: JSON.stringify({
        question: "How do we expand workshops cleanly?",
        worldSnapshot: snapMoreClinics,
      }),
    });
    assert.equal(d3.headers.get("x-council-cache"), "MISS");

    // 4. Mid-session 401/404 recovery in requestCouncilResolution when session cookie rotates
    storedCookie = ""; // Simulate expired/missing cookie forcing 401 -> session refresh -> 404 -> local deterministic recovery
    const parsedPkg = CouncilDeliberationPackageSchema.parse(pkg1);
    const recoveredResolve = await requestCouncilResolution({
      save,
      pkg: parsedPkg,
      selections: {
        guild: parsedPkg.advisors[0].options[0].id,
        commons: parsedPkg.advisors[1].options[0].id,
        directorate: parsedPkg.advisors[2].options[0].id,
      },
      baseUrl,
    });
    assert.equal(recoveredResolve.ok, true);
    assert.ok(recoveredResolve.resolution?.ok);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});



test("Newleaf Community Requests API reports missing Gemini configuration and rejects invalid snapshots", async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  const app = createApp({
    council: {
      geminiClientFactory: () => null,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const statusResponse = await fetch(`${baseUrl}/api/community-requests/status`);
    assert.equal(statusResponse.status, 200);
    assert.deepEqual(await statusResponse.json(), {
      configured: false,
      provider: "gemini",
    });

    const invalidResponse = await fetch(`${baseUrl}/api/community-requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ regionName: "Newleaf" }),
    });
    assert.equal(invalidResponse.status, 400);

    const validSnapshot = {
      regionName: "Sunlit Valley",
      dayCount: 1,
      tier: 1,
      money: 500,
      residents: 20,
      housingCapacity: 30,
      vacantPlots: 4,
      facilityCounts: { housing: 1 },
      availableFacilities: ["housing", "market", "park"],
    };
    const missingKeyResponse = await fetch(`${baseUrl}/api/community-requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validSnapshot),
    });
    assert.equal(missingKeyResponse.status, 503);
    const missingKeyPayload = (await missingKeyResponse.json()) as { code: string };
    assert.equal(missingKeyPayload.code, "API_NOT_CONFIGURED");
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});


test("Newleaf Community Requests API validates and returns deterministic Gemini goals", async () => {
  const fakeAi = {
    models: {
      generateContent: async (input: { model: string; config?: { responseMimeType?: string } }) => {
        assert.equal(input.model, "test-community-model");
        assert.equal(input.config?.responseMimeType, "application/json");
        return {
          text: JSON.stringify({
            requests: [
              {
                title: "A Shop for Neighbours",
                description: "Build one local market for the growing town.",
                reason: "A local market creates jobs and useful services.",
                facility: "market",
                additionalBuildings: 1,
              },
            ],
          }),
        };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    council: { geminiClientFactory: () => null },
    communityRequests: {
      geminiClientFactory: () => fakeAi,
      geminiModel: "test-community-model",
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const response = await fetch(`${baseUrl}/api/community-requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        regionName: "Sunlit Valley",
        dayCount: 1,
        tier: 1,
        money: 500,
        residents: 20,
        housingCapacity: 30,
        vacantPlots: 4,
        facilityCounts: { market: 0 },
        availableFacilities: ["housing", "market", "park"],
      }),
    });

    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      ok: boolean;
      source: string;
      requests: Array<{ facility: string; baselineCount: number; targetCount: number; reward: number }>;
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.source, "gemini");
    assert.equal(payload.requests.length, 1);
    assert.equal(payload.requests[0].facility, "market");
    assert.equal(payload.requests[0].baselineCount, 0);
    assert.equal(payload.requests[0].targetCount, 1);
    assert.equal(payload.requests[0].reward, 38);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
