import { GoogleGenAI } from "@google/genai";
import type { Request, Response } from "express";
import {
  ALLOWED_FACILITIES,
  ALLOWED_OBJECTIVE_TYPES,
  BoundedTownSnapshotSchema,
  GeminiRequestsPayloadSchema,
  generateBuiltInRequests,
  REQUEST_COOLDOWN_MS,
  sanitizeAndValidateRequest,
} from "../src/state/communityRequests.ts";
import type {
  BoundedTownSnapshot,
  CommunityRequest,
  CommunityRequestsGenerateResponse,
  CommunityRequestsStatusResponse,
} from "../src/types/city.ts";

export const GEMINI_REQUESTS_MODEL = "gemini-4-hydrogen";
export const GEMINI_REQUESTS_FALLBACK_MODEL = "gemini-3.5-flash-lite";

const GEMINI_REQUESTS_JSON_SCHEMA = {
  type: "object",
  properties: {
    requests: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: {
            type: "string",
            description: "Unique short snake_case id, e.g. req_maple_bakery_1",
          },
          residentName: {
            type: "string",
            description: "Friendly town resident name, e.g. Maya Alvarez",
          },
          residentRole: {
            type: "string",
            description: "Plain neighborhood role, e.g. Bakery Owner",
          },
          title: {
            type: "string",
            description: "Short friendly request title (4-60 characters)",
          },
          story: {
            type: "string",
            description: "1-2 warm sentences explaining what the resident sees in town",
          },
          reason: {
            type: "string",
            description: "Plain-English town benefit if completed",
          },
          objectiveType: {
            type: "string",
            enum: [...ALLOWED_OBJECTIVE_TYPES],
          },
          facility: {
            type: "string",
            enum: [...ALLOWED_FACILITIES],
            description: "Required when objectiveType is build_facility",
          },
          targetValue: {
            type: "integer",
            description: "Realistic next integer milestone above current town state",
          },
          rewardCash: {
            type: "integer",
            description: "Reward money between 100 and 450",
          },
        },
        required: [
          "id",
          "residentName",
          "residentRole",
          "title",
          "story",
          "reason",
          "objectiveType",
          "targetValue",
          "rewardCash",
        ],
      },
    },
  },
  required: ["requests"],
} as const;

export interface CommunityRequestsServiceConfig {
  geminiClientFactory?: () => GoogleGenAI | null;
  maxIpRequestsPerMinute?: number;
  cooldownMs?: number;
  providerTimeoutMs?: number;
  now?: () => number;
}

interface RateBucket {
  timestamps: number[];
}

function createIpLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  return function check(ip: string, now: number): { allowed: boolean; retryAfterSec: number } {
    const key = ip || "unknown";
    const cutoff = now - windowMs;
    const prev = buckets.get(key)?.timestamps ?? [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, { timestamps: recent });
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, { timestamps: recent });
    if (buckets.size > 500) {
      for (const [k, bucket] of buckets.entries()) {
        if (bucket.timestamps.every((ts) => ts <= cutoff)) {
          buckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  };
}

function defaultGeminiClientFactory(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { "User-Agent": "aistudio-build" },
      timeout: 6_500,
    },
  });
}

function buildResidentPrompt(snapshot: BoundedTownSnapshot): string {
  const countsText = Object.entries(snapshot.facilityCounts)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");

  return [
    `Town Snapshot for ${snapshot.regionName} (Town Level ${snapshot.townLevel}, Day ${snapshot.dayCount}):`,
    `- Money: $${snapshot.money}, Daily income: ${snapshot.dailyIncome >= 0 ? `+$${snapshot.dailyIncome}` : `-$${Math.abs(snapshot.dailyIncome)}`}/day`,
    `- Residents: ${snapshot.residents} / ${snapshot.housingCapacity} homes (${snapshot.homesAvailable} open homes)`,
    `- Water balance: ${snapshot.waterSurplus >= 0 ? `+${snapshot.waterSurplus}` : snapshot.waterSurplus}, Power balance: ${snapshot.powerSurplus >= 0 ? `+${snapshot.powerSurplus}` : snapshot.powerSurplus}`,
    `- Greenery: ${snapshot.greenery}%, Pollution: ${snapshot.pollution}%, Health: ${snapshot.publicHealth}%, School coverage: ${snapshot.educationCoverage}%`,
    `- Infrastructure upgrade level: ${snapshot.infrastructureLevel}, Schools upgrade level: ${snapshot.schoolsLevel}, Upgraded buildings: ${snapshot.upgradedBuildingsCount}`,
    `- Current buildings: ${countsText || "none"}`,
    snapshot.activeRequestTitles.length > 0
      ? `- Already active request titles (do NOT repeat): ${snapshot.activeRequestTitles.join("; ")}`
      : "- No currently active requests.",
    "",
    "Generate 3 warm, plain-English Community Requests from different town residents tailored to what this town needs next.",
    "Rules:",
    "1. Use friendly everyday town words (money, homes, water, power, residents, clinic, school, park, market, workshop, solar_array, water_plant, recycling, transit_hub).",
    "2. Never mention war, councils, factions, AI, JSON, or technical game internals.",
    "3. If waterSurplus < 0 or powerSurplus < 0, prioritize resolving utility shortage or building solar_array / water_plant.",
    "4. For build_facility, always specify facility and set targetValue to current count + 1.",
    "5. Keep targetValue achievable within 1-3 game days and rewardCash between 120 and 450.",
  ].join("\n");
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Gemini request timed out")), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createCommunityRequestsService(config?: CommunityRequestsServiceConfig) {
  const geminiClientFactory = config?.geminiClientFactory ?? defaultGeminiClientFactory;
  const maxIpRequestsPerMinute = config?.maxIpRequestsPerMinute ?? 20;
  const cooldownMs = config?.cooldownMs ?? REQUEST_COOLDOWN_MS;
  const providerTimeoutMs = config?.providerTimeoutMs ?? 12_000;
  const nowFn = config?.now ?? (() => Date.now());

  const checkIpLimit = createIpLimiter(maxIpRequestsPerMinute, 60_000);
  const lastCallByIp = new Map<string, number>();

  function hasAiConfigured(): boolean {
    try {
      return geminiClientFactory() !== null;
    } catch {
      return false;
    }
  }

  function getStatus(): CommunityRequestsStatusResponse {
    return {
      ok: true,
      aiConfigured: hasAiConfigured(),
      model: GEMINI_REQUESTS_MODEL,
      cooldownSec: Math.max(0, Math.round(cooldownMs / 1000)),
    };
  }

  async function generateRequests(
    req: Request,
    res: Response<CommunityRequestsGenerateResponse>
  ): Promise<void> {
    const now = nowFn();
    const clientIp = req.ip || "unknown";
    const configured = hasAiConfigured();

    const parsedSnapshot = BoundedTownSnapshotSchema.safeParse(req.body?.snapshot);
    if (!parsedSnapshot.success) {
      res.status(400).json({
        ok: false,
        source: "built_in",
        aiConfigured: configured,
        requests: [],
        error: "Invalid town snapshot.",
      });
      return;
    }

    const rate = checkIpLimit(clientIp, now);
    if (!rate.allowed) {
      res.status(429).json({
        ok: false,
        source: "built_in",
        aiConfigured: configured,
        requests: [],
        retryAfterSec: rate.retryAfterSec,
        error: "Too many requests right now. Please wait a moment.",
      });
      return;
    }

    const prevTs = lastCallByIp.get(clientIp);
    if (cooldownMs > 0 && prevTs !== undefined) {
      const elapsed = now - prevTs;
      if (elapsed < cooldownMs) {
        const retryAfterSec = Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000));
        res.status(429).json({
          ok: false,
          source: "built_in",
          aiConfigured: configured,
          requests: [],
          retryAfterSec,
          error: "Residents just shared requests a moment ago.",
        });
        return;
      }
    }
    lastCallByIp.set(clientIp, now);

    const snapshot = parsedSnapshot.data;
    const client = geminiClientFactory();
    if (!client) {
      const builtIn = generateBuiltInRequests(snapshot, 3);
      res.status(200).json({
        ok: true,
        source: "built_in",
        aiConfigured: false,
        fallbackReason:
          "Using built-in requests because GEMINI_API_KEY is not configured.",
        requests: builtIn,
      });
      return;
    }

    try {
      const requestForModel = (model: string) =>
        client.interactions.create({
          model,
          store: false,
          system_instruction:
            "You write cozy, clear resident requests for Newleaf, a welcoming 3D town-building game. Return only valid JSON matching the schema.",
          input: buildResidentPrompt(snapshot),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: GEMINI_REQUESTS_JSON_SCHEMA,
          },
        });

      const runWithFailover = async () => {
        const primaryBudgetMs =
          providerTimeoutMs > 500
            ? Math.min(5_500, Math.floor(providerTimeoutMs * 0.55))
            : providerTimeoutMs;
        try {
          return await withTimeout(requestForModel(GEMINI_REQUESTS_MODEL), primaryBudgetMs);
        } catch {
          return await requestForModel(GEMINI_REQUESTS_FALLBACK_MODEL);
        }
      };

      const interaction = await withTimeout(runWithFailover(), providerTimeoutMs);

      const rawText = interaction.output_text?.trim() ?? "";
      const parsedJson = JSON.parse(rawText) as unknown;
      const validated = GeminiRequestsPayloadSchema.safeParse(parsedJson);

      if (!validated.success) {
        const builtIn = generateBuiltInRequests(snapshot, 3);
        res.status(200).json({
          ok: true,
          source: "built_in",
          aiConfigured: true,
          fallbackReason:
            "Using built-in requests because the AI response could not be verified.",
          requests: builtIn,
        });
        return;
      }

      const existingIds = new Set(snapshot.completedRequestIds);
      const existingTitles = new Set(
        snapshot.activeRequestTitles.map((t) => t.toLowerCase())
      );

      const sanitized: CommunityRequest[] = [];
      for (const item of validated.data.requests) {
        const clean = sanitizeAndValidateRequest(
          item,
          snapshot,
          "gemini",
          existingIds,
          existingTitles
        );
        if (clean) {
          existingIds.add(clean.id);
          existingTitles.add(clean.title.toLowerCase());
          sanitized.push(clean);
        }
      }

      if (sanitized.length === 0) {
        const builtIn = generateBuiltInRequests(snapshot, 3);
        res.status(200).json({
          ok: true,
          source: "built_in",
          aiConfigured: true,
          fallbackReason:
            "Using built-in requests because none of the generated requests matched current town goals.",
          requests: builtIn,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        source: "gemini",
        aiConfigured: true,
        requests: sanitized.slice(0, 3),
      });
    } catch {
      const builtIn = generateBuiltInRequests(snapshot, 3);
      res.status(200).json({
        ok: true,
        source: "built_in",
        aiConfigured: true,
        fallbackReason:
          "Using built-in requests because live resident notes were temporarily unavailable.",
        requests: builtIn,
      });
    }
  }

  return {
    getStatus,
    generateRequests,
  };
}
