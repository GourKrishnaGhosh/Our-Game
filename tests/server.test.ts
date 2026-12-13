import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp, createRateLimiter } from "../server.ts";
import { generateCouncilDilemma } from "../src/ai/dilemmaEngine.ts";
import { createDefaultRealmSave } from "../src/state/cityStore.ts";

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

test("Test K2: Express /api/dilemma validates payloads (400), missing key (503), and rate limit (429)", async () => {
  const app = createApp({
    maxRequestsPerMinute: 2,
    geminiClientFactory: () => null,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const save = createDefaultRealmSave({ name: "Verifier" });

    // Invalid region -> 400
    const badRegion = await fetch(`${baseUrl}/api/dilemma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ governor: save.governor, region: { bad: true } }),
    });
    assert.equal(badRegion.status, 400);

    // Invalid governor -> 400
    const badGov = await fetch(`${baseUrl}/api/dilemma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ region: save.regions.sunlit_valley }),
    });
    assert.equal(badGov.status, 400);

    // 3rd request exceeds maxRequestsPerMinute (2) -> 429 + Retry-After
    const rateLimited = await fetch(`${baseUrl}/api/dilemma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: "Water planning",
        governor: save.governor,
        region: save.regions.sunlit_valley,
      }),
    });
    assert.equal(rateLimited.status, 429);
    assert.ok(rateLimited.headers.get("retry-after"));
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }

  // Fresh app verifying 503 when key is absent
  const appNoKey = createApp({
    maxRequestsPerMinute: 10,
    geminiClientFactory: () => null,
  });
  const serverNoKey = appNoKey.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => serverNoKey.once("listening", () => resolve()));

  try {
    const port = (serverNoKey.address() as AddressInfo).port;
    const save = createDefaultRealmSave({ name: "Verifier" });
    const missingKeyRes = await fetch(`http://127.0.0.1:${port}/api/dilemma`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicPrompt: "How should we expand transit?",
        governor: save.governor,
        region: save.regions.sunlit_valley,
      }),
    });
    assert.equal(missingKeyRes.status, 503);
  } finally {
    await new Promise<void>((resolve, reject) =>
      serverNoKey.close((err) => (err ? reject(err) : resolve()))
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
