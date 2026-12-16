import crypto from "node:crypto";
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from "@google/genai";
import type {
  AppliedSimulationChange,
  BoundedWorldSnapshot,
  CouncilAdvisorId,
  CouncilBudgetState,
  CouncilConversationTurn,
  CouncilDeliberationPackage,
  CouncilResolutionNarrative,
  CouncilTurnApiResponse,
  LivingRealmSave,
} from "../src/types/city.ts";
import {
  buildBoundedWorldSnapshot,
  CouncilBudgetStateSchema,
  CouncilDeliberationPackageSchema,
  CouncilNarrateRequestSchema,
  CouncilNarrativeProviderPayloadSchema,
  CouncilProviderPayloadSchema,
  CouncilResolutionNarrativeSchema,
  CouncilTurnProviderPayloadSchema,
  CouncilTurnRequestSchema,
  DELIBERATION_CACHE_VERSION,
  DELIBERATION_SCHEMA_VERSION,
  DeliberateRequestSchema,
  DILEMMA_CATEGORIES,
  FACILITY_TYPES,
  isCachedPackageCompatible,
  quantizeWorldContext,
  ResolveDeliberationRequestSchema,
  validateAndSanitizePlayerResponse,
  validateAndSanitizeQuestion,
  WEATHER_SHIFTS,
} from "../src/ai/deliberationSchema.ts";
import {
  buildOfflineCouncilPackage,
  buildOfflineResolutionNarrative,
  generateOfflineAdvisorTurn,
} from "../src/ai/offlineCouncilDeck.ts";
import {
  createDefaultRealmSave,
  hydrateRealmSave,
  resolveCouncilDeliberation,
} from "../src/state/cityStore.ts";
import { createStorageAdapterFromEnv, type SharedStorageAdapter } from "./kvStore.ts";
import {
  createSessionToken,
  getSessionSecretStatus,
  issueBotChallenge,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  setSignedSessionCookie,
  verifyBotSubmission,
  verifySameOriginForCookiePost,
  verifySessionToken,
} from "./security.ts";

export interface CouncilServiceConfig {
  store?: SharedStorageAdapter;
  geminiClientFactory?: () => GoogleGenAI | null;
  geminiModel?: string;
  maxIpRequestsPerMinute?: number;
  cooldownSec?: number;
  maxDailyPlayerDeliberations?: number;
  targetSessionGeminiCalls?: number;
  maxSessionGeminiCalls?: number;
  globalDailyGeminiLimit?: number;
  cacheTtlSec?: number;
  providerTimeoutMs?: number;
  powDifficultyBits?: number;
  now?: () => number;
}

const ADVISOR_LABELS: Record<CouncilAdvisorId, string> = {
  guild: "The Guild",
  commons: "The Commons",
  directorate: "The Directorate",
};

export const councilTurnGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    statement: { type: Type.STRING },
    followUpQuestion: { type: Type.STRING },
    suggestedReplies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["statement", "followUpQuestion", "suggestedReplies"],
};

export const councilNarrativeGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    recommendation: { type: Type.STRING },
    summary: { type: Type.STRING },
    nextStep: { type: Type.STRING },
  },
  required: ["recommendation", "summary", "nextStep"],
};

export const councilDeliberationGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    councilContext: { type: Type.STRING },
    situationSummary: { type: Type.STRING },
    chronicleEcho: { type: Type.STRING, nullable: true },
    advisors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING, enum: ["guild", "commons", "directorate"] },
          name: { type: Type.STRING },
          perspective: { type: Type.STRING },
          socraticQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                advisorId: { type: Type.STRING, enum: ["guild", "commons", "directorate"] },
                label: { type: Type.STRING },
                explanation: { type: Type.STRING },
                chronicleSnippet: { type: Type.STRING },
                meterDeltas: {
                  type: Type.OBJECT,
                  properties: {
                    environment: { type: Type.INTEGER },
                    publicHealth: { type: Type.INTEGER },
                    prosperity: { type: Type.INTEGER },
                    order: { type: Type.INTEGER },
                  },
                  required: ["environment", "publicHealth", "prosperity", "order"],
                },
                secondaryEffects: {
                  type: Type.OBJECT,
                  properties: {
                    constructFacility: { type: Type.STRING, enum: [...FACILITY_TYPES] },
                    weatherShift: { type: Type.STRING, enum: [...WEATHER_SHIFTS] },
                    cashProjectCost: { type: Type.INTEGER },
                  },
                },
                rewardInput: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING, enum: [...DILEMMA_CATEGORIES] },
                    difficulty: { type: Type.INTEGER },
                    estimatedCost: { type: Type.INTEGER },
                    recurringUpkeepImpact: { type: Type.INTEGER },
                  },
                  required: [
                    "category",
                    "difficulty",
                    "estimatedCost",
                    "recurringUpkeepImpact",
                  ],
                },
              },
              required: [
                "id",
                "advisorId",
                "label",
                "explanation",
                "chronicleSnippet",
                "meterDeltas",
                "rewardInput",
              ],
            },
          },
        },
        required: ["id", "name", "perspective", "socraticQuestions", "options"],
      },
    },
  },
  required: ["councilContext", "situationSummary", "advisors"],
};

function getUtcDateKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function hashKey(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 24);
}

function buildTurnSystemInstruction(advisorId: CouncilAdvisorId): string {
  const roleDesc =
    advisorId === "guild"
      ? "The Guild (engineering capacity, production, labor, treasury feasibility, upkeep)"
      : advisorId === "commons"
        ? "The Commons (household livability, public health, neighborhoods, social fairness)"
        : "The Directorate (systemic risk, civic order, contingency reserves, flood/crisis preparedness)";
  return [
    `You are ${roleDesc} in The War Room, an NPC-led Socratic city-governance council.`,
    "Respond directly to the player's original question, the city's live snapshot, prior advisor remarks, and the player's latest answer.",
    "RULES:",
    "- Strictly neutral and analytical; never preach, flatter, or declare any choice right/wrong.",
    "- Keep `statement` concise (2-3 crisp sentences, <= 360 chars) grounded in actual city numbers and prior conversation.",
    "- Ask 1 sharp, adaptive `followUpQuestion` (<= 200 chars) shaped by what the player just answered (or the city bottleneck if this is the opening turn).",
    "- Provide 2-3 short, distinct `suggestedReplies` (each <= 100 chars) representing plausible player stances.",
  ].join("\n");
}

function buildOptionsSystemInstruction(): string {
  return [
    "You are the council synthesis engine for The War Room, a 3D city-building and Socratic strategy game.",
    "Generate ALL THREE advisors and ALL TWELVE options (4 per advisor) in this single JSON response, informed by the conversation transcript and player answers.",
    "ADVISORS:",
    "1. guild (The Guild): capability, production, resources, infrastructure, labor, execution feasibility.",
    "2. commons (The Commons): civic stability, morale, quality of life, social cohesion, public services, human cost.",
    "3. directorate (The Directorate): long-term security, risk, leverage, resilience, enforcement, contingency readiness.",
    "MANDATORY WRITING RULES:",
    "- Strictly neutral and analytical. Never preach, lecture, flatter, moralize, or label any choice as right/wrong/wise/reckless.",
    "- Frame 1-2 sharp Socratic questions per advisor reflecting what the player emphasized in the dialogue.",
    "- Provide EXACTLY 4 distinct, plausible options per advisor (12 unique option IDs total, e.g. guild_opt_1..4, commons_opt_1..4, directorate_opt_1..4).",
    "- Every option must have genuine upsides and costs (no straw-man or joke options).",
    "- Bound every meterDeltas integer strictly between -15 and +15 for environment, publicHealth, prosperity, and order.",
    "- Keep labels concise (<= 70 chars), explanations <= 220 chars, and chronicleSnippet <= 140 chars.",
    "- Keep rewardInput.difficulty in {1, 2, 3}, estimatedCost in 0..400, recurringUpkeepImpact in -20..40.",
    "- If treasuryCash is low, avoid recommending expensive secondaryEffects.cashProjectCost.",
  ].join("\n");
}

function buildNarrativeSystemInstruction(): string {
  return [
    "You are the post-resolution council chronicler for The War Room.",
    "Simulation math has ALREADY committed authoritatively. Never invent, alter, or contradict the committed simulation changes.",
    "Provide a concise JSON summary containing:",
    "- `recommendation`: A question-specific strategic takeaway referencing the original question, the player's dialogue answers, the 3 selected policies, and the actual outcomes (<= 420 chars).",
    "- `summary`: An accurate plain-English synthesis of every committed city change, treasury impact, stipend, damage, crisis, or synergy (<= 540 chars).",
    "- `nextStep`: Exactly ONE practical next action grounded in the post-resolution city state (<= 240 chars).",
  ].join("\n");
}

const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";

function isModelUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /model.*not found|not_found|\b404\b|unsupported model|unknown model|models\/.+ is not found/i.test(
    msg
  );
}

async function callGeminiWithSchema(params: {
  ai: GoogleGenAI;
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: Schema;
  timeoutMs: number;
  maxOutputTokens?: number;
}): Promise<{ ok: true; rawText: string } | { ok: false; reason: string }> {
  const {
    ai,
    model,
    systemInstruction,
    prompt,
    schema,
    timeoutMs,
    maxOutputTokens = 4096,
  } = params;

  const attemptModel = async (targetModel: string) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const providerPromise = ai.models.generateContent({
        model: targetModel,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: schema,
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("PROVIDER_TIMEOUT"));
        }, timeoutMs);
      });

      const response = await Promise.race([providerPromise, timeoutPromise]);
      const text = response.text?.trim();
      if (!text) {
        return { ok: false as const, retryableModelError: false, reason: "Provider returned an empty response." };
      }
      return { ok: true as const, rawText: text };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown provider error";
      if (message === "PROVIDER_TIMEOUT") {
        return {
          ok: false as const,
          retryableModelError: false,
          reason: "Provider timed out; switched to Offline Council Mode.",
        };
      }
      return {
        ok: false as const,
        retryableModelError: isModelUnavailableError(err),
        reason: "Provider unavailable; switched to Offline Council Mode.",
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const firstAttempt = await attemptModel(model);
  if (firstAttempt.ok) {
    return { ok: true, rawText: firstAttempt.rawText };
  }
  if (firstAttempt.retryableModelError && model !== FALLBACK_GEMINI_MODEL) {
    const fallbackAttempt = await attemptModel(FALLBACK_GEMINI_MODEL);
    if (fallbackAttempt.ok) {
      return { ok: true, rawText: fallbackAttempt.rawText };
    }
    return { ok: false, reason: fallbackAttempt.reason };
  }
  return { ok: false, reason: firstAttempt.reason };
}

interface CommittedSummaryRecord {
  deliberationId: string;
  sessionId?: string;
  question: string;
  regionName: string;
  dayCount: number;
  selectedOptions: Record<CouncilAdvisorId, string>;
  appliedChanges: AppliedSimulationChange[];
  damagedParcels: Array<{ row: number; col: number; facility: string }>;
  recoveryTurnRequired: boolean;
  synergyEligible: boolean;
  playerReward: number;
  treasuryDelta: number;
}

export function createCouncilService(config?: CouncilServiceConfig) {
  const store = config?.store ?? createStorageAdapterFromEnv();
  const getAiClient =
    config?.geminiClientFactory ??
    (() => {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) return null;
      return new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });
    });

  const model = config?.geminiModel ?? "gemini-4-hydrogen";
  // Compatible with 5-request normal sessions (up to 10-call ceiling) without opening abuse holes
  const maxIpRequestsPerMinute = config?.maxIpRequestsPerMinute ?? 24;
  const cooldownSec = config?.cooldownSec ?? 10;
  const maxDailyPlayerDeliberations = config?.maxDailyPlayerDeliberations ?? 6;
  const targetSessionGeminiCalls = Math.min(10, Math.max(1, config?.targetSessionGeminiCalls ?? 5));
  const maxSessionGeminiCalls = Math.min(10, Math.max(targetSessionGeminiCalls, config?.maxSessionGeminiCalls ?? 10));
  const globalDailyGeminiLimit =
    config?.globalDailyGeminiLimit ??
    Math.max(10, Number(process.env.GLOBAL_DAILY_GEMINI_LIMIT || 200));
  const cacheTtlSec = config?.cacheTtlSec ?? 3600;
  const providerTimeoutMs = config?.providerTimeoutMs ?? 12_000;
  const powDifficultyBits = config?.powDifficultyBits ?? 10;
  const nowFn = config?.now ?? (() => Date.now());

  async function loadSessionBudget(sid: string, sessionId: string): Promise<CouncilBudgetState> {
    const key = `council_budget:${sid}:${sessionId}`;
    const raw = await store.get(key);
    if (raw) {
      try {
        const parsed = CouncilBudgetStateSchema.safeParse(JSON.parse(raw));
        if (parsed.success) {
          return {
            ...parsed.data,
            targetCalls: targetSessionGeminiCalls,
            maxCalls: maxSessionGeminiCalls,
            budgetExhausted: parsed.data.geminiCallsUsed >= maxSessionGeminiCalls,
          };
        }
      } catch {
        // Ignore corrupt budget entry
      }
    }
    return {
      targetCalls: targetSessionGeminiCalls,
      maxCalls: maxSessionGeminiCalls,
      geminiCallsUsed: 0,
      offlineFallbackCount: 0,
      budgetExhausted: false,
    };
  }

  async function saveSessionBudget(
    sid: string,
    sessionId: string,
    budget: CouncilBudgetState
  ): Promise<CouncilBudgetState> {
    const normalized: CouncilBudgetState = {
      targetCalls: targetSessionGeminiCalls,
      maxCalls: maxSessionGeminiCalls,
      geminiCallsUsed: Math.min(maxSessionGeminiCalls, Math.max(0, budget.geminiCallsUsed)),
      offlineFallbackCount: Math.max(0, budget.offlineFallbackCount),
      budgetExhausted: budget.geminiCallsUsed >= maxSessionGeminiCalls,
    };
    await store.set(`council_budget:${sid}:${sessionId}`, JSON.stringify(normalized), 86_400);
    return normalized;
  }

  /**
   * Enforces per-session cooldown & rolling 24h session quota ONLY when starting a new council
   * session (or standalone `/deliberate` without a pre-registered `sessionId`), so multi-turn
   * requests inside one active session are never throttled by new-session cooldowns or daily session counts.
   */
  async function checkAndRegisterCouncilSession(params: {
    sid: string;
    sessionId?: string;
    isStandaloneDeliberate: boolean;
    nowMs: number;
  }): Promise<{ ok: true; sessionId: string } | { ok: false; code: string; error: string; retryAfterSec: number }> {
    const { sid, sessionId, isStandaloneDeliberate, nowMs } = params;
    const effectiveSessionId = sessionId ?? `csess_${crypto.randomUUID()}`;
    const registeredKey = `council_sess_reg:${sid}:${effectiveSessionId}`;
    const alreadyRegistered = !isStandaloneDeliberate && (await store.get(registeredKey)) !== null;

    if (alreadyRegistered) {
      return { ok: true, sessionId: effectiveSessionId };
    }

    const cooldownKey = `council_cd:${sid}`;
    const lastSubmitStr = await store.get(cooldownKey);
    if (lastSubmitStr !== null) {
      const lastSubmitMs = Number(lastSubmitStr);
      const elapsedMs = nowMs - lastSubmitMs;
      const cooldownMs = cooldownSec * 1000;
      if (Number.isFinite(lastSubmitMs) && elapsedMs < cooldownMs) {
        const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
        return {
          ok: false,
          code: "PLAYER_COOLDOWN",
          error: `Council cooldown active. Please wait ${retryAfterSec}s before convening again.`,
          retryAfterSec,
        };
      }
    }

    const playerQuotaWindow = await store.recordAndCountSlidingWindow(
      `council_player_24h:${sid}`,
      86_400_000,
      maxDailyPlayerDeliberations,
      nowMs
    );
    if (!playerQuotaWindow.allowed) {
      return {
        ok: false,
        code: "PLAYER_DAILY_QUOTA",
        error: `Daily limit of ${maxDailyPlayerDeliberations} council sessions reached. Next slot opens in ${playerQuotaWindow.retryAfterSec}s.`,
        retryAfterSec: playerQuotaWindow.retryAfterSec,
      };
    }

    await store.set(cooldownKey, String(nowMs), Math.max(1, cooldownSec));
    if (sessionId) {
      await store.set(registeredKey, "1", 86_400);
    }
    return { ok: true, sessionId: effectiveSessionId };
  }

  return {
    store,
    getLimitsSummary() {
      const secretStatus = getSessionSecretStatus();
      return {
        maxIpRequestsPerMinute,
        cooldownSec,
        maxDailyPlayerDeliberations,
        targetSessionGeminiCalls,
        maxSessionGeminiCalls,
        globalDailyGeminiLimit,
        circuitBreakerThreshold: Math.floor(globalDailyGeminiLimit * 0.9),
        cacheTtlSec,
        cacheVersion: DELIBERATION_CACHE_VERSION,
        storageMode: store.mode,
        sharedPersistenceConfigured: store.isSharedPersistent,
        sessionSecretConfigured: secretStatus.configured,
        sessionSigningMode: secretStatus.mode,
      };
    },

    issueChallenge() {
      return issueBotChallenge(powDifficultyBits);
    },

    async initSession(req: import("express").Request, res: import("express").Response) {
      if (!verifySameOriginForCookiePost(req)) {
        res.status(403).json({ error: "Cross-origin session initialization rejected." });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const existing = verifySessionToken(cookies[SESSION_COOKIE_NAME], undefined, nowFn());
      if (existing) {
        res.json({
          ok: true,
          verifiedVia: existing.verifiedVia,
          storageMode: store.mode,
          sharedPersistenceConfigured: store.isSharedPersistent,
        });
        return;
      }

      const remoteIp = req.ip || req.socket.remoteAddress || "unknown";
      const ipCheck = await store.recordAndCountSlidingWindow(
        `ip_init:${remoteIp}`,
        60_000,
        12,
        nowFn()
      );
      if (!ipCheck.allowed) {
        res.setHeader("Retry-After", String(ipCheck.retryAfterSec));
        res.status(429).json({
          error: `Too many session attempts. Retry in ${ipCheck.retryAfterSec}s.`,
          retryAfterSec: ipCheck.retryAfterSec,
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const verified = await verifyBotSubmission({
        store,
        remoteIp,
        body,
      });

      if (!verified.ok || !verified.verifiedVia) {
        res.status(403).json({
          error: verified.error ?? "Bot verification failed.",
          code: "BOT_VERIFICATION_FAILED",
        });
        return;
      }

      const token = createSessionToken({ verifiedVia: verified.verifiedVia });
      setSignedSessionCookie(req, res, token);
      res.json({
        ok: true,
        verifiedVia: verified.verifiedVia,
        storageMode: store.mode,
        sharedPersistenceConfigured: store.isSharedPersistent,
      });
    },

    async turn(req: import("express").Request, res: import("express").Response) {
      const nowMs = nowFn();

      if (!verifySameOriginForCookiePost(req)) {
        res.status(403).json({
          ok: false,
          error: "Cross-origin council turn request rejected.",
          code: "FORBIDDEN_ORIGIN",
        });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const session = verifySessionToken(cookies[SESSION_COOKIE_NAME], undefined, nowMs);
      if (!session) {
        res.status(401).json({
          ok: false,
          error: "Active council session required. Complete verification to continue.",
          code: "SESSION_REQUIRED",
        });
        return;
      }

      const remoteIp = req.ip || req.socket.remoteAddress || "unknown";
      const ipWindow = await store.recordAndCountSlidingWindow(
        `council_ip:${remoteIp}`,
        60_000,
        maxIpRequestsPerMinute,
        nowMs
      );
      if (!ipWindow.allowed) {
        res.setHeader("Retry-After", String(ipWindow.retryAfterSec));
        res.status(429).json({
          ok: false,
          error: `IP rate limit reached (${maxIpRequestsPerMinute}/min). Retry in ${ipWindow.retryAfterSec}s.`,
          code: "IP_RATE_LIMIT",
          retryAfterSec: ipWindow.retryAfterSec,
        });
        return;
      }

      const parsedBody = CouncilTurnRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          ok: false,
          error: "Malformed council conversation turn request.",
          code: "INVALID_REQUEST",
        });
        return;
      }

      const qCheck = validateAndSanitizeQuestion(parsedBody.data.question);
      if (!qCheck.ok) {
        res.status(400).json({
          ok: false,
          error: qCheck.error ?? "Invalid question.",
          code: "INVALID_QUESTION",
        });
        return;
      }

      let cleanReply: string | undefined;
      if (parsedBody.data.playerResponse !== undefined && parsedBody.data.playerResponse.trim().length > 0) {
        const rCheck = validateAndSanitizePlayerResponse(parsedBody.data.playerResponse);
        if (!rCheck.ok) {
          res.status(400).json({
            ok: false,
            error: rCheck.error ?? "Invalid player reply.",
            code: "INVALID_REPLY",
          });
          return;
        }
        cleanReply = rCheck.response;
      }

      const sessGate = await checkAndRegisterCouncilSession({
        sid: session.sid,
        sessionId: parsedBody.data.sessionId,
        isStandaloneDeliberate: false,
        nowMs,
      });
      if (!sessGate.ok) {
        res.setHeader("Retry-After", String(sessGate.retryAfterSec));
        res.status(429).json({
          ok: false,
          error: sessGate.error,
          code: sessGate.code,
          retryAfterSec: sessGate.retryAfterSec,
        });
        return;
      }

      const sessionId = sessGate.sessionId;
      const advisorId = parsedBody.data.advisorId;
      const turns = parsedBody.data.turns as CouncilConversationTurn[];
      const snapshot = parsedBody.data.worldSnapshot as BoundedWorldSnapshot;

      let budget = await saveSessionBudget(
        session.sid,
        sessionId,
        await loadSessionBudget(session.sid, sessionId)
      );

      const respondOffline = async (reason: string) => {
        budget = await saveSessionBudget(session.sid, sessionId, {
          ...budget,
          offlineFallbackCount: budget.offlineFallbackCount + 1,
        });
        const offlineTurn = generateOfflineAdvisorTurn({
          sessionId,
          question: qCheck.question,
          advisorId,
          turns,
          playerResponse: cleanReply,
          snapshot,
          offlineReason: reason,
          budget,
        });
        res.setHeader("X-Council-Mode", "offline_fallback");
        res.json(offlineTurn);
      };

      if (budget.geminiCallsUsed >= maxSessionGeminiCalls) {
        await respondOffline(
          `Session request ceiling (${maxSessionGeminiCalls}/${maxSessionGeminiCalls}) reached — continuing in Offline Council Mode.`
        );
        return;
      }

      const globalKey = `global:gemini:${getUtcDateKey(nowMs)}`;
      const globalUsed = await store.getNumber(globalKey);
      const circuitBreakerThreshold = Math.floor(globalDailyGeminiLimit * 0.9);
      if (globalUsed >= circuitBreakerThreshold) {
        await respondOffline(
          "Global daily provider reserve threshold (90%) reached — continuing in Offline Council Mode."
        );
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        await respondOffline(
          "GEMINI_API_KEY is not configured on the server — continuing in Offline Council Mode."
        );
        return;
      }

      // Consume 1 Gemini budget call on the server before invoking provider
      budget = await saveSessionBudget(session.sid, sessionId, {
        ...budget,
        geminiCallsUsed: budget.geminiCallsUsed + 1,
      });
      await store.incrementBy(globalKey, 1, 86_400);

      const compactTranscript = turns.slice(-8).map((t) => ({
        speaker: t.speakerName,
        message: t.message,
        followUpQuestion: t.followUpQuestion,
      }));

      const prompt = JSON.stringify({
        originalQuestion: qCheck.question,
        speakingAdvisor: advisorId,
        priorConversation: compactTranscript,
        latestPlayerResponse: cleanReply ?? null,
        worldSnapshot: snapshot,
      });

      const providerResult = await callGeminiWithSchema({
        ai,
        model,
        systemInstruction: buildTurnSystemInstruction(advisorId),
        prompt,
        schema: councilTurnGeminiSchema,
        timeoutMs: providerTimeoutMs,
        maxOutputTokens: 1024,
      });

      const refundTurnAndRespondOffline = async (reason: string) => {
        budget = {
          ...budget,
          geminiCallsUsed: Math.max(0, budget.geminiCallsUsed - 1),
        };
        await respondOffline(reason);
      };

      if (!providerResult.ok) {
        await refundTurnAndRespondOffline(providerResult.reason);
        return;
      }

      let rawObj: unknown;
      try {
        rawObj = JSON.parse(providerResult.rawText);
      } catch {
        await refundTurnAndRespondOffline(
          "Provider returned invalid JSON — continuing in Offline Council Mode."
        );
        return;
      }

      const validated = CouncilTurnProviderPayloadSchema.safeParse(rawObj);
      if (!validated.success) {
        await refundTurnAndRespondOffline(
          "Provider turn output failed schema validation — continuing in Offline Council Mode."
        );
        return;
      }

      const advisorTurnsDone = new Set(
        turns
          .filter((t) => t.speaker === "guild" || t.speaker === "commons" || t.speaker === "directorate")
          .map((t) => t.speaker)
      );
      advisorTurnsDone.add(advisorId);

      const responseBody: CouncilTurnApiResponse = {
        ok: true,
        sessionId,
        advisorId,
        advisorName: ADVISOR_LABELS[advisorId],
        statement: validated.data.statement,
        followUpQuestion: validated.data.followUpQuestion,
        suggestedReplies: validated.data.suggestedReplies,
        readyForOptions: advisorTurnsDone.size >= 3 || advisorId === "directorate",
        source: "gemini",
        offlineMode: false,
        budget,
      };
      res.setHeader("X-Council-Mode", "gemini");
      res.json(responseBody);
    },

    async deliberate(req: import("express").Request, res: import("express").Response) {
      const nowMs = nowFn();

      if (!verifySameOriginForCookiePost(req)) {
        res.status(403).json({
          error: "Cross-origin deliberation request rejected.",
          code: "FORBIDDEN_ORIGIN",
        });
        return;
      }

      // 1. Verify signed HTTP-only session cookie
      const cookies = parseCookieHeader(req.headers.cookie);
      const session = verifySessionToken(cookies[SESSION_COOKIE_NAME], undefined, nowMs);
      if (!session) {
        res.status(401).json({
          error: "Active council session required. Complete verification to continue.",
          code: "SESSION_REQUIRED",
        });
        return;
      }

      // 2. Per-IP sliding-window limit
      const remoteIp = req.ip || req.socket.remoteAddress || "unknown";
      const ipWindow = await store.recordAndCountSlidingWindow(
        `council_ip:${remoteIp}`,
        60_000,
        maxIpRequestsPerMinute,
        nowMs
      );
      if (!ipWindow.allowed) {
        res.setHeader("Retry-After", String(ipWindow.retryAfterSec));
        res.status(429).json({
          error: `IP rate limit reached (${maxIpRequestsPerMinute}/min). Retry in ${ipWindow.retryAfterSec}s.`,
          code: "IP_RATE_LIMIT",
          retryAfterSec: ipWindow.retryAfterSec,
        });
        return;
      }

      // 3. Validate request body & bounded allowlisted world snapshot
      const parsedBody = DeliberateRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          error: "Malformed deliberation request or invalid world snapshot.",
          code: "INVALID_REQUEST",
        });
        return;
      }

      const qCheck = validateAndSanitizeQuestion(parsedBody.data.question);
      if (!qCheck.ok) {
        res.status(400).json({
          error: qCheck.error ?? "Invalid question.",
          code: "INVALID_QUESTION",
        });
        return;
      }

      const question = qCheck.question;
      const normalizedQuestion = qCheck.normalizedQuestion;
      const turns = (parsedBody.data.turns ?? []) as CouncilConversationTurn[];
      const snapshot = parsedBody.data.worldSnapshot as BoundedWorldSnapshot;

      const isContinuation = Boolean(parsedBody.data.sessionId && turns.length > 0);
      const sessGate = await checkAndRegisterCouncilSession({
        sid: session.sid,
        sessionId: parsedBody.data.sessionId,
        isStandaloneDeliberate: !isContinuation,
        nowMs,
      });
      if (!sessGate.ok) {
        res.setHeader("Retry-After", String(sessGate.retryAfterSec));
        res.status(429).json({
          error: sessGate.error,
          code: sessGate.code,
          retryAfterSec: sessGate.retryAfterSec,
        });
        return;
      }

      const sessionId = sessGate.sessionId;
      let budget = await loadSessionBudget(session.sid, sessionId);

      const persistIssuedPackage = async (issued: CouncilDeliberationPackage) => {
        await store.set(
          `delib_issued:${session.sid}:${issued.deliberationId}`,
          JSON.stringify(issued),
          86_400
        );
      };

      const sendWithBudgetHeaders = (
        pkg: CouncilDeliberationPackage,
        nextBudget: CouncilBudgetState,
        cacheHeader: "HIT" | "MISS",
        modeHeader: "cache" | "gemini" | "offline_fallback"
      ) => {
        res.setHeader("X-Council-Cache", cacheHeader);
        res.setHeader("X-Council-Mode", modeHeader);
        res.setHeader("X-Council-Session-Calls", String(nextBudget.geminiCallsUsed));
        res.json({
          ...pkg,
          sessionId,
          budget: nextBudget,
        });
      };

      // 6. Versioned context-aware cache lookup (zero Gemini cost on hit)
      const contextKey = quantizeWorldContext(snapshot);
      const turnsFingerprint = turns
        .map((t) => `${t.speaker}:${t.message}`)
        .join("|");
      const cacheKey = turnsFingerprint
        ? `${DELIBERATION_CACHE_VERSION}:${contextKey}:${hashKey(`${normalizedQuestion}::${turnsFingerprint}`)}`
        : `${DELIBERATION_CACHE_VERSION}:${contextKey}:${hashKey(normalizedQuestion)}`;

      const cachedRaw = await store.get(cacheKey);
      if (cachedRaw) {
        try {
          const cachedParsed = CouncilDeliberationPackageSchema.safeParse(JSON.parse(cachedRaw));
          if (cachedParsed.success && isCachedPackageCompatible(cachedParsed.data, snapshot)) {
            const hitPkg: CouncilDeliberationPackage = {
              ...cachedParsed.data,
              deliberationId: `delib_${crypto.randomUUID()}`,
              question,
              source: "cache",
              offlineMode: false,
              offlineReason: undefined,
              createdAt: nowMs,
            };
            await persistIssuedPackage(hitPkg);
            sendWithBudgetHeaders(hitPkg, budget, "HIT", "cache");
            return;
          }
        } catch {
          // Ignore corrupt cache entry and regenerate safely
        }
      }

      const serveOfflinePackage = async (reason: string) => {
        budget = await saveSessionBudget(session.sid, sessionId, {
          ...budget,
          offlineFallbackCount: budget.offlineFallbackCount + 1,
        });
        const offlinePkg = buildOfflineCouncilPackage({
          question,
          snapshot,
          turns,
          deliberationId: `delib_${crypto.randomUUID()}`,
          offlineReason: reason,
        });
        await persistIssuedPackage(offlinePkg);
        sendWithBudgetHeaders(offlinePkg, budget, "MISS", "offline_fallback");
      };

      // Enforce 10-call per-session ceiling
      if (budget.geminiCallsUsed >= maxSessionGeminiCalls) {
        await serveOfflinePackage(
          `Session request ceiling (${maxSessionGeminiCalls}/${maxSessionGeminiCalls}) reached — serving Offline Council Mode.`
        );
        return;
      }

      // 7. Global 90% daily quota circuit breaker
      const globalKey = `global:gemini:${getUtcDateKey(nowMs)}`;
      const globalUsed = await store.getNumber(globalKey);
      const circuitBreakerThreshold = Math.floor(globalDailyGeminiLimit * 0.9);
      if (globalUsed >= circuitBreakerThreshold) {
        await serveOfflinePackage(
          "Global daily provider reserve threshold (90%) reached — serving Offline Council Mode."
        );
        return;
      }

      // 8. Check server-side Gemini client
      const ai = getAiClient();
      if (!ai) {
        await serveOfflinePackage(
          "GEMINI_API_KEY is not configured on the server — serving Offline Council Mode."
        );
        return;
      }

      // Record session & global provider usage before single-shot 3x4 generation call
      budget = await saveSessionBudget(session.sid, sessionId, {
        ...budget,
        geminiCallsUsed: budget.geminiCallsUsed + 1,
      });
      await store.incrementBy(globalKey, 1, 86_400);

      const promptPayload: Record<string, unknown> = {
        playerQuestion: question,
        worldSnapshot: snapshot,
      };
      if (turns.length > 0) {
        promptPayload.conversationTranscript = turns.slice(-12).map((t) => ({
          speaker: t.speakerName,
          message: t.message,
          followUpQuestion: t.followUpQuestion,
        }));
      }

      // 9. Strictly ONE Gemini call to produce all 3 advisors x 4 options (12 total)
      const providerResult = await callGeminiWithSchema({
        ai,
        model,
        systemInstruction: buildOptionsSystemInstruction(),
        prompt: JSON.stringify(promptPayload),
        schema: councilDeliberationGeminiSchema,
        timeoutMs: providerTimeoutMs,
        maxOutputTokens: 4096,
      });

      const refundAndServeOffline = async (reason: string) => {
        budget = {
          ...budget,
          geminiCallsUsed: Math.max(0, budget.geminiCallsUsed - 1),
        };
        await serveOfflinePackage(reason);
      };

      if (!providerResult.ok) {
        await refundAndServeOffline(providerResult.reason);
        return;
      }

      // 10. Parse & strictly validate full 3x4 schema server-side
      let rawObj: unknown;
      try {
        rawObj = JSON.parse(providerResult.rawText);
      } catch {
        await refundAndServeOffline("Provider returned invalid JSON — serving Offline Council Mode.");
        return;
      }

      const validatedPayload = CouncilProviderPayloadSchema.safeParse(rawObj);
      if (!validatedPayload.success) {
        await refundAndServeOffline(
          "Provider output failed schema validation — serving Offline Council Mode."
        );
        return;
      }

      // Reorder advisors deterministically: Guild -> Commons -> Directorate
      const byId = new Map(validatedPayload.data.advisors.map((a) => [a.id, a]));
      const orderedAdvisors = [
        byId.get("guild")!,
        byId.get("commons")!,
        byId.get("directorate")!,
      ] as CouncilDeliberationPackage["advisors"];

      const pkg: CouncilDeliberationPackage = CouncilDeliberationPackageSchema.parse({
        deliberationId: `delib_${crypto.randomUUID()}`,
        schemaVersion: DELIBERATION_SCHEMA_VERSION,
        question,
        normalizedQuestion,
        contextKey,
        councilContext: validatedPayload.data.councilContext,
        situationSummary: validatedPayload.data.situationSummary,
        chronicleEcho: validatedPayload.data.chronicleEcho,
        source: "gemini",
        offlineMode: false,
        createdAt: nowMs,
        advisors: orderedAdvisors,
      });

      await store.set(cacheKey, JSON.stringify(pkg), cacheTtlSec);
      await persistIssuedPackage(pkg);

      sendWithBudgetHeaders(pkg, budget, "MISS", "gemini");
    },

    async resolve(req: import("express").Request, res: import("express").Response) {
      const nowMs = nowFn();

      if (!verifySameOriginForCookiePost(req)) {
        res.status(403).json({
          ok: false,
          error: "Cross-origin resolution request rejected.",
          code: "FORBIDDEN_ORIGIN",
        });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const session = verifySessionToken(cookies[SESSION_COOKIE_NAME], undefined, nowMs);
      if (!session) {
        res.status(401).json({
          ok: false,
          error: "Active council session required. Convene a fresh council session.",
          code: "SESSION_REQUIRED",
        });
        return;
      }

      const parsedBody = ResolveDeliberationRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          ok: false,
          error: "Invalid deliberation resolution payload (all 3 advisor selections are required).",
          code: "REJECTED_INVALID",
        });
        return;
      }

      const { deliberationId, sessionId, selections, save: rawSave, worldSnapshot } = parsedBody.data;
      const issuedKey = `delib_issued:${session.sid}:${deliberationId}`;
      const issuedRaw = await store.get(issuedKey);
      if (!issuedRaw) {
        res.status(404).json({
          ok: false,
          deliberationId,
          error: "Issued council deliberation not found for this session.",
          code: "DELIBERATION_NOT_FOUND",
        });
        return;
      }

      let storedPkg: CouncilDeliberationPackage;
      try {
        const pkgCheck = CouncilDeliberationPackageSchema.safeParse(JSON.parse(issuedRaw));
        if (!pkgCheck.success) {
          res.status(500).json({
            ok: false,
            deliberationId,
            error: "Stored deliberation record is invalid.",
            code: "CORRUPT_DELIBERATION",
          });
          return;
        }
        storedPkg = pkgCheck.data;
      } catch {
        res.status(500).json({
          ok: false,
          deliberationId,
          error: "Stored deliberation record could not be parsed.",
          code: "CORRUPT_DELIBERATION",
        });
        return;
      }

      let baseSave: LivingRealmSave;
      if (rawSave !== undefined) {
        const hydrated = hydrateRealmSave(rawSave);
        if (!hydrated) {
          res.status(400).json({
            ok: false,
            deliberationId,
            error: "Invalid realm save state supplied.",
            code: "INVALID_SAVE",
          });
          return;
        }
        baseSave = hydrated;
      } else {
        baseSave = createDefaultRealmSave();
        if (worldSnapshot) {
          const targetReg = baseSave.regions[worldSnapshot.regionId];
          baseSave = {
            ...baseSave,
            activeRegionId: worldSnapshot.regionId,
            regions: {
              ...baseSave.regions,
              [worldSnapshot.regionId]: {
                ...targetReg,
                dayCount: worldSnapshot.dayCount,
                coreMeters: worldSnapshot.coreMeters,
                metrics: {
                  ...targetReg.metrics,
                  cash: worldSnapshot.treasuryCash,
                },
                population: {
                  ...targetReg.population,
                  total: worldSnapshot.populationTotal,
                  employed: worldSnapshot.employedTotal,
                },
                environment: {
                  ...targetReg.environment,
                  pollution: worldSnapshot.pollution,
                  publicHealth: worldSnapshot.publicHealthEnv,
                  floodRisk: worldSnapshot.floodRisk,
                  weather: worldSnapshot.weather,
                },
                upgrades: worldSnapshot.upgrades,
              },
            },
          };
        }
      }

      // Deterministic server-authoritative resolution (ZERO LLM calls)
      const resolution = resolveCouncilDeliberation(baseSave, storedPkg, {
        deliberationId,
        selections: selections as Record<CouncilAdvisorId, string>,
      });

      if (!resolution.ok) {
        const isDup = resolution.reward?.reasonCode === "REJECTED_DUPLICATE";
        res.status(isDup ? 409 : 400).json({
          ok: false,
          deliberationId,
          error: resolution.error ?? "Council resolution rejected.",
          code: resolution.reward?.reasonCode ?? "REJECTED_INVALID",
        });
        return;
      }

      // Enforce one-time resolution per issued deliberation inside this session
      const resolvedKey = `delib_resolved:${session.sid}:${deliberationId}`;
      const consumed = await store.consumeOnce(resolvedKey, 86_400);
      if (!consumed) {
        res.status(409).json({
          ok: false,
          deliberationId,
          error: "This council deliberation has already been resolved.",
          code: "REJECTED_DUPLICATE",
        });
        return;
      }

      // Store authoritative committed summary so post-commit /narrate can explain exact results without re-running simulation
      const committedReg = resolution.save.regions[resolution.save.activeRegionId];
      const committedSummary: CommittedSummaryRecord = {
        deliberationId,
        sessionId,
        question: storedPkg.question,
        regionName: committedReg.name,
        dayCount: committedReg.dayCount,
        selectedOptions: {
          guild:
            resolution.chronicleRecord?.selectedOptionLabels.guild ??
            selections.guild,
          commons:
            resolution.chronicleRecord?.selectedOptionLabels.commons ??
            selections.commons,
          directorate:
            resolution.chronicleRecord?.selectedOptionLabels.directorate ??
            selections.directorate,
        },
        appliedChanges: resolution.appliedChanges ?? [],
        damagedParcels: resolution.disasters?.damagedParcels ?? [],
        recoveryTurnRequired: Boolean(resolution.disasters?.recoveryTurnRequired),
        synergyEligible: Boolean(resolution.synergy?.eligible),
        playerReward: resolution.reward?.finalReward ?? 0,
        treasuryDelta: resolution.chronicleRecord?.treasuryCashDelta ?? 0,
      };
      await store.set(
        `delib_resolved_summary:${session.sid}:${deliberationId}`,
        JSON.stringify(committedSummary),
        86_400
      );

      res.json({
        ok: true,
        deliberationId,
        validatedSelections: selections,
        resolution,
      });
    },

    async narrate(req: import("express").Request, res: import("express").Response) {
      const nowMs = nowFn();

      if (!verifySameOriginForCookiePost(req)) {
        res.status(403).json({
          ok: false,
          error: "Cross-origin narrative request rejected.",
          code: "FORBIDDEN_ORIGIN",
        });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const session = verifySessionToken(cookies[SESSION_COOKIE_NAME], undefined, nowMs);
      if (!session) {
        res.status(401).json({
          ok: false,
          error: "Active council session required.",
          code: "SESSION_REQUIRED",
        });
        return;
      }

      const parsedBody = CouncilNarrateRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({
          ok: false,
          error: "Invalid post-commit narrative request.",
          code: "INVALID_REQUEST",
        });
        return;
      }

      const { deliberationId, sessionId: reqSessionId, turns } = parsedBody.data;
      const committedRaw = await store.get(
        `delib_resolved_summary:${session.sid}:${deliberationId}`
      );
      if (!committedRaw) {
        res.status(404).json({
          ok: false,
          deliberationId,
          error: "Committed deliberation summary not found. Simulation must resolve before narrating.",
          code: "DELIBERATION_NOT_RESOLVED",
        });
        return;
      }

      let committed: CommittedSummaryRecord;
      try {
        committed = JSON.parse(committedRaw) as CommittedSummaryRecord;
      } catch {
        res.status(500).json({
          ok: false,
          deliberationId,
          error: "Committed summary record is unreadable.",
          code: "CORRUPT_SUMMARY",
        });
        return;
      }

      const sessionId = reqSessionId ?? committed.sessionId ?? `csess_narr_${deliberationId}`;
      let budget = await loadSessionBudget(session.sid, sessionId);

      // Idempotent narrative return: never re-calls Gemini or simulation if already narrated
      const cachedNarrRaw = await store.get(`delib_narrated:${session.sid}:${deliberationId}`);
      if (cachedNarrRaw) {
        try {
          const parsedNarr = CouncilResolutionNarrativeSchema.safeParse(JSON.parse(cachedNarrRaw));
          if (parsedNarr.success) {
            res.json({
              ok: true,
              deliberationId,
              narrative: parsedNarr.data,
              budget,
            });
            return;
          }
        } catch {
          // Ignore corrupt cached narrative
        }
      }

      const respondLocalNarrative = async (reason: string) => {
        budget = await saveSessionBudget(session.sid, sessionId, {
          ...budget,
          offlineFallbackCount: budget.offlineFallbackCount + 1,
        });
        const localNarrative = buildOfflineResolutionNarrative({
          question: committed.question,
          turns: turns as CouncilConversationTurn[],
          selectedOptions: committed.selectedOptions,
          appliedChanges: committed.appliedChanges,
          regionName: committed.regionName,
          offlineReason: reason,
        });
        await store.set(
          `delib_narrated:${session.sid}:${deliberationId}`,
          JSON.stringify(localNarrative),
          86_400
        );
        res.setHeader("X-Council-Mode", "offline_fallback");
        res.json({
          ok: true,
          deliberationId,
          narrative: localNarrative,
          budget,
        });
      };

      if (budget.geminiCallsUsed >= maxSessionGeminiCalls) {
        await respondLocalNarrative(
          `Session request ceiling (${maxSessionGeminiCalls}/${maxSessionGeminiCalls}) reached — generated factual summary locally from committed results.`
        );
        return;
      }

      const globalKey = `global:gemini:${getUtcDateKey(nowMs)}`;
      const globalUsed = await store.getNumber(globalKey);
      const circuitBreakerThreshold = Math.floor(globalDailyGeminiLimit * 0.9);
      if (globalUsed >= circuitBreakerThreshold) {
        await respondLocalNarrative(
          "Global daily provider reserve threshold (90%) reached — generated factual summary locally."
        );
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        await respondLocalNarrative(
          "GEMINI_API_KEY is not configured on the server — generated factual summary locally."
        );
        return;
      }

      budget = await saveSessionBudget(session.sid, sessionId, {
        ...budget,
        geminiCallsUsed: budget.geminiCallsUsed + 1,
      });
      await store.incrementBy(globalKey, 1, 86_400);

      const prompt = JSON.stringify({
        originalQuestion: committed.question,
        regionName: committed.regionName,
        dayCount: committed.dayCount,
        conversationHistory: (turns as CouncilConversationTurn[]).slice(-12).map((t) => ({
          speaker: t.speakerName,
          message: t.message,
          followUpQuestion: t.followUpQuestion,
        })),
        selectedDecisions: committed.selectedOptions,
        committedSimulationResults: {
          appliedChanges: committed.appliedChanges,
          damagedParcels: committed.damagedParcels,
          recoveryTurnRequired: committed.recoveryTurnRequired,
          synergyEligible: committed.synergyEligible,
          personalRewardEarned: committed.playerReward,
          treasuryCashDelta: committed.treasuryDelta,
        },
      });

      const providerResult = await callGeminiWithSchema({
        ai,
        model,
        systemInstruction: buildNarrativeSystemInstruction(),
        prompt,
        schema: councilNarrativeGeminiSchema,
        timeoutMs: providerTimeoutMs,
        maxOutputTokens: 1200,
      });

      const refundAndRespondLocalNarrative = async (reason: string) => {
        budget = {
          ...budget,
          geminiCallsUsed: Math.max(0, budget.geminiCallsUsed - 1),
        };
        await respondLocalNarrative(reason);
      };

      if (!providerResult.ok) {
        await refundAndRespondLocalNarrative(providerResult.reason);
        return;
      }

      let rawObj: unknown;
      try {
        rawObj = JSON.parse(providerResult.rawText);
      } catch {
        await refundAndRespondLocalNarrative(
          "Provider narrative JSON was invalid — generated factual summary locally."
        );
        return;
      }

      const validated = CouncilNarrativeProviderPayloadSchema.safeParse(rawObj);
      if (!validated.success) {
        await refundAndRespondLocalNarrative(
          "Provider narrative failed schema check — generated factual summary locally."
        );
        return;
      }

      const narrative: CouncilResolutionNarrative = CouncilResolutionNarrativeSchema.parse({
        source: "gemini",
        recommendation: validated.data.recommendation,
        summary: validated.data.summary,
        nextStep: validated.data.nextStep,
        generatedAt: nowMs,
      });

      await store.set(
        `delib_narrated:${session.sid}:${deliberationId}`,
        JSON.stringify(narrative),
        86_400
      );

      res.setHeader("X-Council-Mode", "gemini");
      res.json({
        ok: true,
        deliberationId,
        narrative,
        budget,
      });
    },
  };
}

export { buildBoundedWorldSnapshot };
