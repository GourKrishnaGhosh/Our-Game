import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import type { GoogleGenAI } from "@google/genai";
import { createApp } from "../server.ts";
import { createDefaultRealmSave } from "../src/state/cityStore.ts";
import {
  buildBoundedTownSnapshot,
  sanitizeAndValidateRequest,
} from "../src/state/communityRequests.ts";
import {
  buildTownPlannerSnapshot,
  TOWN_PLANNER_FALLBACK_BANNER,
} from "../src/state/townPlanner.ts";

function createTestSnapshot() {
  const save = createDefaultRealmSave({ name: "ServerTester" });
  return buildBoundedTownSnapshot(save.regions.sunlit_valley, save.requests);
}

function createTestPlannerSnapshot() {
  const save = createDefaultRealmSave({ name: "PlannerTester" });
  return buildTownPlannerSnapshot(save.regions.sunlit_valley);
}

test("Server Test 1: GET /api/requests/status reports unconfigured and configured states accurately", async () => {
  const unconfiguredApp = createApp({
    geminiClientFactory: () => null,
  });
  const s1 = unconfiguredApp.listen(0, "127.0.0.1");
  await new Promise<void>((r) => s1.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(s1.address() as AddressInfo).port}`;
    const res = await fetch(`${baseUrl}/api/requests/status`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      ok: boolean;
      aiConfigured: boolean;
      model: string;
      cooldownSec: number;
    };
    assert.equal(data.ok, true);
    assert.equal(data.aiConfigured, false);
    assert.equal(data.model, "gemini-4-hydrogen");
    assert.ok(data.cooldownSec >= 1);
  } finally {
    await new Promise<void>((resolve, reject) => s1.close((e) => (e ? reject(e) : resolve())));
  }

  const mockAi = {
    interactions: {
      create: async () => ({ output_text: "{}" }),
    },
  } as unknown as GoogleGenAI;

  const configuredApp = createApp({
    geminiClientFactory: () => mockAi,
  });
  const s2 = configuredApp.listen(0, "127.0.0.1");
  await new Promise<void>((r) => s2.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`;
    const res = await fetch(`${baseUrl}/api/requests/status`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { aiConfigured: boolean };
    assert.equal(data.aiConfigured, true);
  } finally {
    await new Promise<void>((resolve, reject) => s2.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Server Test 2: POST /api/requests/generate rejects malformed snapshots with 400 and falls back honestly without API key", async () => {
  const app = createApp({
    geminiClientFactory: () => null,
    requests: { cooldownMs: 0 },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Malformed snapshot -> 400
    const badRes = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot: { regionId: "invalid" } }),
    });
    assert.equal(badRes.status, 400);

    // Valid snapshot with no Gemini key -> honest built-in fallback
    const snapshot = createTestSnapshot();
    const okRes = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(okRes.status, 200);
    const payload = (await okRes.json()) as {
      ok: boolean;
      source: string;
      aiConfigured: boolean;
      fallbackReason?: string;
      requests: Array<{ id: string; source: string }>;
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.source, "built_in");
    assert.equal(payload.aiConfigured, false);
    assert.ok(payload.fallbackReason?.includes("built-in"));
    assert.ok(payload.requests.length >= 1 && payload.requests.length <= 3);
    assert.equal(payload.requests[0]?.source, "built_in");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Server Test 3: POST /api/requests/generate calls Gemini Interactions API, validates & clamps rewards, and handles failures gracefully", async () => {
  let mode: "ok" | "invalid_json" | "throw" | "slow" = "ok";
  let seenModel = "";
  let seenStore: boolean | undefined;

  const mockAi = {
    interactions: {
      create: async (params: { model?: string; store?: boolean }) => {
        seenModel = params.model ?? "";
        seenStore = params.store;
        if (mode === "throw") throw new Error("Upstream error");
        if (mode === "invalid_json") return { output_text: "{not json" };
        if (mode === "slow") {
          await new Promise((r) => setTimeout(r, 120));
        }
        return {
          output_text: JSON.stringify({
            requests: [
              {
                id: "req_gemini_clinic_1",
                residentName: "Dr. Hannah Lee",
                residentRole: "Family Doctor",
                title: "Open a Friendly Clinic",
                story: "Neighbors would love a clinic close to the town square.",
                reason: "Keeps families healthy and ready for town growth.",
                objectiveType: "build_facility",
                facility: "clinic",
                targetValue: 99, // deliberately oversized -> clamped by server!
                rewardCash: 650, // oversized for L1 -> clamped to 290!
              },
              {
                id: "req_gemini_homes_2",
                residentName: "Ben Morales",
                residentRole: "Grocer",
                title: "Build Sunny Cottages",
                story: "New families are asking for cozy cottages near the park.",
                reason: "Creates homes so new residents can move in.",
                objectiveType: "build_facility",
                facility: "housing",
                targetValue: 2,
                rewardCash: 210,
              },
            ],
          }),
        };
      },
    },
  } as unknown as GoogleGenAI;

  const app = createApp({
    geminiClientFactory: () => mockAi,
    requests: {
      cooldownMs: 0,
      providerTimeoutMs: 40,
      maxIpRequestsPerMinute: 25,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const snapshot = createTestSnapshot();

    // 1. Valid Gemini response
    const res1 = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(res1.status, 200);
    assert.equal(seenModel, "gemini-4-hydrogen");
    assert.equal(seenStore, false);
    const data1 = (await res1.json()) as {
      ok: boolean;
      source: string;
      aiConfigured: boolean;
      requests: Array<{
        id: string;
        targetValue: number;
        rewardCash: number;
        source: string;
      }>;
    };
    assert.equal(data1.ok, true);
    assert.equal(data1.source, "gemini");
    assert.equal(data1.aiConfigured, true);
    assert.equal(data1.requests.length, 2);
    // Clamped bounds check (L1 max reward = 180 + 1*110 = 290, build_facility target <= cur + 2)
    assert.equal(data1.requests[0].rewardCash, 290);
    assert.ok(data1.requests[0].targetValue <= 2);
    assert.equal(data1.requests[0].source, "gemini");

    // 2. Invalid JSON -> honest built-in fallback
    mode = "invalid_json";
    const res2 = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(res2.status, 200);
    const data2 = (await res2.json()) as { ok: boolean; source: string; aiConfigured: boolean };
    assert.equal(data2.ok, true);
    assert.equal(data2.source, "built_in");
    assert.equal(data2.aiConfigured, true);

    // 3. Provider throw -> honest built-in fallback
    mode = "throw";
    const res3 = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(res3.status, 200);
    const data3 = (await res3.json()) as { ok: boolean; source: string };
    assert.equal(data3.source, "built_in");

    // 4. Provider timeout -> honest built-in fallback
    mode = "slow";
    const res4 = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(res4.status, 200);
    const data4 = (await res4.json()) as { ok: boolean; source: string };
    assert.equal(data4.source, "built_in");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Server Test 4: cooldown and sanitizeAndValidateRequest deduplication work as expected", async () => {
  let nowMs = 5_000_000;
  const app = createApp({
    geminiClientFactory: () => null,
    requests: {
      cooldownMs: 10_000,
      now: () => nowMs,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));

  try {
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const snapshot = createTestSnapshot();

    const first = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(first.status, 200);

    // Immediate second call within 10s -> 429 cooldown
    nowMs += 2_000;
    const second = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(second.status, 429);
    const body2 = (await second.json()) as { retryAfterSec?: number };
    assert.ok((body2.retryAfterSec ?? 0) >= 7);

    // After 10s -> allowed again
    nowMs += 9_000;
    const third = await fetch(`${baseUrl}/api/requests/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot }),
    });
    assert.equal(third.status, 200);

    // sanitizeAndValidateRequest blocks duplicate titles and already-completed IDs
    const dup = sanitizeAndValidateRequest(
      {
        id: "req_already_done",
        residentName: "Sam",
        residentRole: "Baker",
        title: "Fresh Bread",
        story: "Let's bake bread for everyone in town.",
        reason: "Helps neighbors feel welcome.",
        objectiveType: "build_facility",
        facility: "market",
        targetValue: 2,
        rewardCash: 200,
      },
      snapshot,
      "gemini",
      new Set(["req_already_done"]),
      new Set()
    );
    assert.equal(dup, null);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Server Test 5: GET /api/planner/status reports unconfigured and configured Gemini states", async () => {
  const appOff = createApp({ geminiClientFactory: () => null });
  const s1 = appOff.listen(0, "127.0.0.1");
  await new Promise<void>((r) => s1.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(s1.address() as AddressInfo).port}`;
    const res = await fetch(`${baseUrl}/api/planner/status`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      ok: boolean;
      aiConfigured: boolean;
      model: string;
      cooldownSec: number;
    };
    assert.equal(data.ok, true);
    assert.equal(data.aiConfigured, false);
    assert.equal(data.model, "gemini-4-hydrogen");
    assert.ok(data.cooldownSec >= 1);
  } finally {
    await new Promise<void>((resolve, reject) => s1.close((e) => (e ? reject(e) : resolve())));
  }

  const mockAi = {
    interactions: {
      create: async () => ({ output_text: "{}" }),
    },
  } as unknown as GoogleGenAI;
  const appOn = createApp({ geminiClientFactory: () => mockAi });
  const s2 = appOn.listen(0, "127.0.0.1");
  await new Promise<void>((r) => s2.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`;
    const res = await fetch(`${baseUrl}/api/planner/status`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { aiConfigured: boolean };
    assert.equal(data.aiConfigured, true);
  } finally {
    await new Promise<void>((resolve, reject) => s2.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Server Test 6: POST /api/planner/ask validates payloads, calls gemini-4-hydrogen with live state, enforces cooldown, and falls back honestly", async () => {
  let mode: "ok" | "invalid_json" | "throw" | "slow" = "ok";
  let seenModel = "";
  let seenStore: boolean | undefined;
  let nowMs = 9_000_000;

  // 1. No API key configured -> honest built-in guidance + exact banner
  const appNoKey = createApp({
    geminiClientFactory: () => null,
    planner: { cooldownMs: 0 },
  });
  const sNoKey = appNoKey.listen(0, "127.0.0.1");
  await new Promise<void>((r) => sNoKey.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(sNoKey.address() as AddressInfo).port}`;
    const badRes = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "x", snapshot: {} }),
    });
    assert.equal(badRes.status, 400);

    const plannerSnap = createTestPlannerSnapshot();
    const res = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Why am I earning so little?", snapshot: plannerSnap }),
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      ok: boolean;
      source: string;
      aiConfigured: boolean;
      fallbackBanner?: string;
      diagnosis: string;
      recommendations: Array<{ title: string }>;
    };
    assert.equal(data.ok, true);
    assert.equal(data.source, "built_in");
    assert.equal(data.aiConfigured, false);
    assert.equal(data.fallbackBanner, TOWN_PLANNER_FALLBACK_BANNER);
    assert.ok(data.diagnosis.length > 15);
    assert.ok(data.recommendations.length >= 1 && data.recommendations.length <= 3);
  } finally {
    await new Promise<void>((resolve, reject) => sNoKey.close((e) => (e ? reject(e) : resolve())));
  }

  // 2. Configured mock Gemini -> structured grounded advice + error fallbacks + 429 cooldown
  const mockAi = {
    interactions: {
      create: async (params: { model?: string; store?: boolean }) => {
        seenModel = params.model ?? "";
        seenStore = params.store;
        if (mode === "throw") throw new Error("Provider offline");
        if (mode === "invalid_json") return { output_text: "not-json" };
        if (mode === "slow") {
          await new Promise((r) => setTimeout(r, 120));
        }
        return {
          output_text: JSON.stringify({
            diagnosis:
              "Your town earns modest net income because customer foot traffic only supports one Market right now.",
            recommendations: [
              {
                title: "Build Maple Homes",
                action: "Place one Housing block on an open parcel near the Civic Plaza.",
                expectedBenefit: "+24 homes and higher Market demand",
                costEstimate: "$160",
                tradeOff: "Uses +6 Water and +6 Power",
              },
            ],
          }),
        };
      },
    },
  } as unknown as GoogleGenAI;

  const appWithKey = createApp({
    geminiClientFactory: () => mockAi,
    planner: {
      cooldownMs: 3_000,
      providerTimeoutMs: 40,
      now: () => nowMs,
    },
  });
  const sWithKey = appWithKey.listen(0, "127.0.0.1");
  await new Promise<void>((r) => sWithKey.once("listening", () => r()));
  try {
    const baseUrl = `http://127.0.0.1:${(sWithKey.address() as AddressInfo).port}`;
    const plannerSnap = createTestPlannerSnapshot();

    const r1 = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Why am I earning so little?", snapshot: plannerSnap }),
    });
    assert.equal(r1.status, 200);
    assert.equal(seenModel, "gemini-4-hydrogen");
    assert.equal(seenStore, false);
    const d1 = (await r1.json()) as {
      source: string;
      aiConfigured: boolean;
      fallbackBanner?: string;
      recommendations: Array<{ title: string }>;
    };
    assert.equal(d1.source, "gemini");
    assert.equal(d1.aiConfigured, true);
    assert.equal(d1.fallbackBanner, undefined);
    assert.equal(d1.recommendations[0]?.title, "Build Maple Homes");

    // Immediate call within 3s -> 429 cooldown
    nowMs += 1_000;
    const rCooldown = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Which business should I build next?", snapshot: plannerSnap }),
    });
    assert.equal(rCooldown.status, 429);

    // Invalid JSON -> honest fallback banner
    nowMs += 4_000;
    mode = "invalid_json";
    const r2 = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Which business should I build next?", snapshot: plannerSnap }),
    });
    assert.equal(r2.status, 200);
    const d2 = (await r2.json()) as { source: string; fallbackBanner?: string };
    assert.equal(d2.source, "built_in");
    assert.equal(d2.fallbackBanner, TOWN_PLANNER_FALLBACK_BANNER);

    // Throw -> honest fallback banner
    nowMs += 4_000;
    mode = "throw";
    const r3 = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Should I hire more workers?", snapshot: plannerSnap }),
    });
    assert.equal(r3.status, 200);
    assert.equal(((await r3.json()) as { source: string }).source, "built_in");

    // Timeout -> honest fallback banner
    nowMs += 4_000;
    mode = "slow";
    const r4 = await fetch(`${baseUrl}/api/planner/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "How can I grow to the next Town Level?", snapshot: plannerSnap }),
    });
    assert.equal(r4.status, 200);
    assert.equal(((await r4.json()) as { source: string }).source, "built_in");
  } finally {
    await new Promise<void>((resolve, reject) => sWithKey.close((e) => (e ? reject(e) : resolve())));
  }
});
