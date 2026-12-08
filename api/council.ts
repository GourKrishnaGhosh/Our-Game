import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI, Type, Schema } from "@google/genai";
import type {
  AdvisorEvaluation,
  AdvisorId,
  CouncilRequest,
  CouncilResponse,
  Language,
} from "../src/types/council.js";

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 25;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  return false;
}

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.socket?.remoteAddress ?? "unknown";
}

const councilResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    evaluations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          advisor_id: {
            type: Type.STRING,
            enum: ["farhad", "nandini", "rudra"],
          },
          title: { type: Type.STRING },
          allegiance_delta: { type: Type.NUMBER },
          current_allegiance: { type: Type.NUMBER },
          stance: {
            type: Type.STRING,
            enum: ["support", "skeptical", "opposed", "conceded"],
          },
          argument: { type: Type.STRING },
          challenge_question: { type: Type.STRING },
          concession_recognized: { type: Type.BOOLEAN },
        },
        required: [
          "advisor_id",
          "title",
          "allegiance_delta",
          "current_allegiance",
          "stance",
          "argument",
          "challenge_question",
          "concession_recognized",
        ],
      },
    },
    verdict: {
      type: Type.OBJECT,
      properties: {
        outcome: {
          type: Type.STRING,
          enum: ["THRONE_SECURED", "CONTESTED_COURT", "COUP_DETAT"],
        },
        headline: { type: Type.STRING },
        summary: { type: Type.STRING },
        amended_decree_awarded: { type: Type.BOOLEAN },
        blind_spot_audit: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: [
        "outcome",
        "headline",
        "summary",
        "amended_decree_awarded",
        "blind_spot_audit",
      ],
    },
  },
  required: ["evaluations", "verdict"],
};

function buildSystemInstruction(language: Language): string {
  const langRule =
    language === "bn"
      ? "Respond in natural, authoritative Bengali while preserving exact JSON keys and enum values."
      : "Respond in crisp, authoritative English.";

  return [
    "You are the Royal Council of The War Room, a 16th-century brass-and-parchment adversarial critical-thinking court.",
    "Never flatter the petitioner or rubber-stamp weak assumptions. Evaluate decisions rigorously across three advisors:",
    "1. Dewan Farhad (Treasurer / Pragmatist): Audits runway, unit economics, downside costs, cash flow, and resource scarcity.",
    "2. Mahamantri Nandini (Annals / Historian): Examines historical precedents, second-order institutional consequences, incentive drift, and forgotten failure modes.",
    "3. Senapati Rudra (Vanguard / Gambler): Tests decisive momentum, asymmetric upside, timing, and whether caution is masking cowardice.",
    "Intellectual Honesty Rule:",
    "- If the petitioner genuinely acknowledges a flaw, admits a blind spot, or introduces a concrete risk guardrail in their rebuttal/concession, set concession_recognized = true for relevant advisors, award positive allegiance_delta, and set verdict.amended_decree_awarded = true when meaningful accountability is shown.",
    "- If the petitioner rationalizes, dodges, or overclaims without evidence, penalize allegiance and surface unaddressed risks in verdict.blind_spot_audit.",
    "- Keep allegiance scores bounded within [0, 100]. Return evaluations for all three advisors (farhad, nandini, rudra).",
    langRule,
  ].join("\n");
}

function buildFallbackResponse(body: CouncilRequest): CouncilResponse {
  const base: Record<AdvisorId, number> = {
    farhad: body.prior_allegiance?.farhad ?? 45,
    nandini: body.prior_allegiance?.nandini ?? 45,
    rudra: body.prior_allegiance?.rudra ?? 45,
  };

  const hasConcession = Boolean(body.user_concession_or_rebuttal?.trim());
  const delta = hasConcession ? 10 : -8;
  const clamp = (n: number) => Math.max(0, Math.min(100, n));

  const evaluations: AdvisorEvaluation[] = [
    {
      advisor_id: "farhad",
      title: "Dewan Farhad · Treasurer",
      allegiance_delta: delta,
      current_allegiance: clamp(base.farhad + delta),
      stance: hasConcession ? "conceded" : "skeptical",
      argument: "Without explicit runway, burn rate, and downside limits, bold ambitions strain reserves faster than expected.",
      challenge_question: "At what exact week or cash threshold will you halt or pivot if early traction misses expectations?",
      concession_recognized: hasConcession,
    },
    {
      advisor_id: "nandini",
      title: "Mahamantri Nandini · Keeper of Annals",
      allegiance_delta: delta,
      current_allegiance: clamp(base.nandini + delta),
      stance: hasConcession ? "conceded" : "skeptical",
      argument: "Similar ventures falter when short-term enthusiasm obscures recurring operational friction and second-order incentives.",
      challenge_question: "What is the most common failure mode of this exact move, and what early signal would warn you first?",
      concession_recognized: hasConcession,
    },
    {
      advisor_id: "rudra",
      title: "Senapati Rudra · Vanguard",
      allegiance_delta: hasConcession ? 6 : -5,
      current_allegiance: clamp(base.rudra + (hasConcession ? 6 : -5)),
      stance: hasConcession ? "support" : "opposed",
      argument: "Prudence protects the court, yet hesitation wastes leverage unless you define a decisive first strike.",
      challenge_question: "Even before every variable is settled, what concrete test will you execute within the next 72 hours?",
      concession_recognized: false,
    },
  ];

  const avg =
    (evaluations[0].current_allegiance +
      evaluations[1].current_allegiance +
      evaluations[2].current_allegiance) /
    3;

  const outcome = avg >= 65 ? "THRONE_SECURED" : avg >= 40 ? "CONTESTED_COURT" : "COUP_DETAT";

  return {
    turn_number: body.turn_number || 1,
    language: body.language || "en",
    evaluations,
    verdict: {
      outcome,
      headline: hasConcession ? "Amended Decree Granted" : "Council Remains Contested",
      summary: "Your petition has been stress-tested across treasury, precedent, and execution risk.",
      amended_decree_awarded: hasConcession,
      blind_spot_audit: [
        "Have worst-case timeline and resource constraints been explicitly bounded?",
        "What observable trigger forces a course correction before sunk costs compound?",
      ],
    },
    source: "fallback",
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: "Too many requests. Please wait a few minutes." });
  }

  const body = (req.body ?? {}) as CouncilRequest;
  if (!body.dilemma || typeof body.dilemma !== "string" || !body.dilemma.trim()) {
    return res.status(400).json({ error: "A dilemma is required." });
  }

  const language: Language = body.language === "bn" ? "bn" : "en";
  const turnNumber = typeof body.turn_number === "number" && body.turn_number > 0 ? body.turn_number : 1;
  const normalizedRequest: CouncilRequest = {
    dilemma: body.dilemma.trim(),
    language,
    turn_number: turnNumber,
    user_concession_or_rebuttal: body.user_concession_or_rebuttal?.trim(),
    prior_allegiance: body.prior_allegiance,
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json(buildFallbackResponse(normalizedRequest));
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const userPrompt = JSON.stringify({
      turn_number: normalizedRequest.turn_number,
      language: normalizedRequest.language,
      dilemma: normalizedRequest.dilemma,
      user_concession_or_rebuttal: normalizedRequest.user_concession_or_rebuttal ?? null,
      prior_allegiance: normalizedRequest.prior_allegiance ?? {
        farhad: 45,
        nandini: 45,
        rudra: 45,
      },
    });

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: userPrompt,
      config: {
        systemInstruction: buildSystemInstruction(language),
        responseMimeType: "application/json",
        responseSchema: councilResponseSchema,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return res.status(200).json(buildFallbackResponse(normalizedRequest));
    }

    const parsed = JSON.parse(rawText) as {
      evaluations: AdvisorEvaluation[];
      verdict: CouncilResponse["verdict"];
    };

    const result: CouncilResponse = {
      turn_number: turnNumber,
      language,
      evaluations: parsed.evaluations,
      verdict: parsed.verdict,
      source: "gemini",
    };

    return res.status(200).json(result);
  } catch {
    return res.status(200).json(buildFallbackResponse(normalizedRequest));
  }
}
