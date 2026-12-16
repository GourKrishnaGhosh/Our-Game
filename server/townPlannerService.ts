import { GoogleGenAI } from "@google/genai";
import type { Request, Response } from "express";
import {
  GeminiPlannerPayloadSchema,
  generateBuiltInPlannerAdvice,
  TOWN_PLANNER_FALLBACK_BANNER,
  TownPlannerAskBodySchema,
} from "../src/state/townPlanner.ts";
import type {
  TownPlannerAskResponse,
  TownPlannerSnapshot,
  TownPlannerStatusResponse,
} from "../src/types/city.ts";

export const GEMINI_PLANNER_MODEL = "gemini-4-hydrogen";
export const GEMINI_PLANNER_FALLBACK_MODEL = "gemini-3.5-flash-lite";
export const PLANNER_COOLDOWN_MS = 3_000;

const GEMINI_PLANNER_JSON_SCHEMA = {
  type: "object",
  properties: {
    diagnosis: {
      type: "string",
      description:
        "2-3 clear plain-English sentences diagnosing the town's economy, staffing, utilities, or growth using the real snapshot numbers.",
    },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Short actionable title, e.g. Expand Maple Homes",
          },
          action: {
            type: "string",
            description: "Concrete recommendation referencing real town numbers or buildings",
          },
          expectedBenefit: {
            type: "string",
            description: "Expected numeric benefit such as +$1.7/s net or +26 homes",
          },
          costEstimate: {
            type: "string",
            description: "Approximate dollar cost, e.g. $210",
          },
          tradeOff: {
            type: "string",
            description: "Honest downside or requirement (wages, power, water, pollution)",
          },
        },
        required: ["title", "action", "expectedBenefit", "costEstimate", "tradeOff"],
      },
    },
  },
  required: ["diagnosis", "recommendations"],
} as const;

export interface TownPlannerServiceConfig {
  geminiClientFactory?: () => GoogleGenAI | null;
  maxIpRequestsPerMinute?: number;
  cooldownMs?: number;
  providerTimeoutMs?: number;
  now?: () => number;
}

function createIpLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return function check(ip: string, now: number): { allowed: boolean; retryAfterSec: number } {
    const key = ip || "unknown";
    const cutoff = now - windowMs;
    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      buckets.set(key, recent);
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
      };
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 500) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => ts <= cutoff)) buckets.delete(k);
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

function buildPlannerPrompt(snapshot: TownPlannerSnapshot, question: string): string {
  const counts = Object.entries(snapshot.facilityCounts)
    .map(([k, v]) => `${k}:${v}`)
    .join(", ");

  return [
    `Mayor Question: "${question}"`,
    "",
    `Live Town Snapshot (${snapshot.regionName}, Town Level ${snapshot.townLevel}, Day ${snapshot.dayCount}):`,
    `- Money: $${snapshot.money}`,
    `- Income/sec: $${snapshot.incomePerSec.toFixed(1)}/sec | Expenses/sec: $${snapshot.expensesPerSec.toFixed(1)}/sec (Wages: $${snapshot.wagesPerSec.toFixed(1)}/sec) | Net/sec: ${snapshot.netPerSec >= 0 ? "+" : "-"}$${Math.abs(snapshot.netPerSec).toFixed(1)}/sec`,
    `- Residents: ${snapshot.residents}/${snapshot.housingCapacity} homes | Jobs filled: ${snapshot.employed}/${snapshot.jobsAvailable}`,
    `- Workforce: ${snapshot.workerEfficiency}% efficiency | Skilled: ${snapshot.skilledWorkers}/${snapshot.requiredSkilledWorkers} needed | Hired workers: ${snapshot.hiredWorkers}`,
    `- Utilities: Water surplus ${snapshot.waterSurplus}, Power surplus ${snapshot.powerSurplus}`,
    `- Environment: Greenery ${snapshot.greenery}%, Pollution ${snapshot.pollution}%, Health ${snapshot.publicHealth}%, School coverage ${snapshot.educationCoverage}%, Weather ${snapshot.weather}`,
    `- District Upgrades: Utilities L${snapshot.infrastructureLevel}, Schools L${snapshot.schoolsLevel}, Transit L${snapshot.transitLevel}, Training L${snapshot.workersLevel}`,
    `- Damaged buildings: ${snapshot.damagedCount} | Built facilities: ${counts || "none"}`,
    "",
    "Give an accurate, grounded diagnosis answering the mayor's question and 1 to 3 practical recommendations with real costs, expected benefits, and honest trade-offs (such as ongoing worker wages, utility needs, or pollution). Advisory only — never invent fake buildings or hidden cheats.",
  ].join("\n");
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Gemini planner request timed out")), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createTownPlannerService(config?: TownPlannerServiceConfig) {
  const geminiClientFactory = config?.geminiClientFactory ?? defaultGeminiClientFactory;
  const maxIpRequestsPerMinute = config?.maxIpRequestsPerMinute ?? 25;
  const cooldownMs = config?.cooldownMs ?? PLANNER_COOLDOWN_MS;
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

  function getStatus(): TownPlannerStatusResponse {
    return {
      ok: true,
      aiConfigured: hasAiConfigured(),
      model: GEMINI_PLANNER_MODEL,
      cooldownSec: Math.max(0, Math.round(cooldownMs / 1000)),
    };
  }

  async function askPlanner(
    req: Request,
    res: Response<TownPlannerAskResponse>
  ): Promise<void> {
    const now = nowFn();
    const clientIp = req.ip || "unknown";
    const configured = hasAiConfigured();

    const parsedBody = TownPlannerAskBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        ok: false,
        source: "built_in",
        aiConfigured: configured,
        diagnosis: "",
        recommendations: [],
        error: "Please enter a valid town question and snapshot.",
      });
      return;
    }

    const rate = checkIpLimit(clientIp, now);
    if (!rate.allowed) {
      res.status(429).json({
        ok: false,
        source: "built_in",
        aiConfigured: configured,
        diagnosis: "",
        recommendations: [],
        retryAfterSec: rate.retryAfterSec,
        error: "Too many planner questions right now. Please wait a moment.",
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
          diagnosis: "",
          recommendations: [],
          retryAfterSec,
          error: "Please wait a couple seconds before asking another question.",
        });
        return;
      }
    }
    lastCallByIp.set(clientIp, now);

    const { question, snapshot } = parsedBody.data;
    const client = geminiClientFactory();
    if (!client) {
      const builtIn = generateBuiltInPlannerAdvice(snapshot, question);
      res.status(200).json({
        ok: true,
        source: "built_in",
        aiConfigured: false,
        fallbackBanner: TOWN_PLANNER_FALLBACK_BANNER,
        diagnosis: builtIn.diagnosis,
        recommendations: builtIn.recommendations,
      });
      return;
    }

    try {
      const requestForModel = (model: string) =>
        client.interactions.create({
          model,
          store: false,
          system_instruction:
            "You are the Newleaf Town Planner, a smart, helpful urban & tycoon advisor for the 3D town-building game Newleaf. Always base advice strictly on the real town snapshot provided, explain trade-offs clearly in plain English, and return valid JSON matching the schema.",
          input: buildPlannerPrompt(snapshot, question),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: GEMINI_PLANNER_JSON_SCHEMA,
          },
        });

      const runWithFailover = async () => {
        const primaryBudgetMs =
          providerTimeoutMs > 500
            ? Math.min(5_500, Math.floor(providerTimeoutMs * 0.55))
            : providerTimeoutMs;
        try {
          return await withTimeout(requestForModel(GEMINI_PLANNER_MODEL), primaryBudgetMs);
        } catch {
          return await requestForModel(GEMINI_PLANNER_FALLBACK_MODEL);
        }
      };

      const interaction = await withTimeout(runWithFailover(), providerTimeoutMs);

      const rawText = interaction.output_text?.trim() ?? "";
      const parsedJson = JSON.parse(rawText) as unknown;
      const validated = GeminiPlannerPayloadSchema.safeParse(parsedJson);

      if (!validated.success) {
        const builtIn = generateBuiltInPlannerAdvice(snapshot, question);
        res.status(200).json({
          ok: true,
          source: "built_in",
          aiConfigured: true,
          fallbackBanner: TOWN_PLANNER_FALLBACK_BANNER,
          diagnosis: builtIn.diagnosis,
          recommendations: builtIn.recommendations,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        source: "gemini",
        aiConfigured: true,
        diagnosis: validated.data.diagnosis,
        recommendations: validated.data.recommendations.slice(0, 3),
      });
    } catch {
      const builtIn = generateBuiltInPlannerAdvice(snapshot, question);
      res.status(200).json({
        ok: true,
        source: "built_in",
        aiConfigured: true,
        fallbackBanner: TOWN_PLANNER_FALLBACK_BANNER,
        diagnosis: builtIn.diagnosis,
        recommendations: builtIn.recommendations,
      });
    }
  }

  return {
    getStatus,
    askPlanner,
  };
}
