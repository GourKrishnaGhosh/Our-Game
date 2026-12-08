import { GoogleGenAI } from "@google/genai";
import type {
  AdvisorChoice,
  CityPillars,
  ClueNode,
  DisasterKind,
  DistrictStage,
  DynamicPalette,
  ScenarioBlueprint,
  WeatherKind,
} from "../types/council";

const CACHE_PREFIX = "living_city_scenario_en_v1_";
const WATERFALL_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-2.5-flash",
];

const PALETTE_POOL: DynamicPalette[] = [
  {
    baseGround: "#0B0054",
    shadowTone: "#14086E",
    balancedAccent: "#00E5B0",
    tensionAccent: "#FF2E7E",
    hazardColor: "#FF4500",
    skylineGlow: "#FBBE00",
    fogColor: "#10065E",
  },
  {
    baseGround: "#091E3A",
    shadowTone: "#10325E",
    balancedAccent: "#00F5D4",
    tensionAccent: "#FF595E",
    hazardColor: "#FF924C",
    skylineGlow: "#FFD166",
    fogColor: "#0D294D",
  },
  {
    baseGround: "#1A093E",
    shadowTone: "#2D1166",
    balancedAccent: "#38F2AF",
    tensionAccent: "#FF3366",
    hazardColor: "#FF6B1A",
    skylineGlow: "#FFC857",
    fogColor: "#220C52",
  },
  {
    baseGround: "#072227",
    shadowTone: "#0E3B42",
    balancedAccent: "#2EC4B6",
    tensionAccent: "#E71D36",
    hazardColor: "#FF9F1C",
    skylineGlow: "#FFE66D",
    fogColor: "#0B2F36",
  },
];

const ADVISOR_SETS: Array<{
  d1: { name: string; role: string };
  d2: { name: string; role: string };
  d3: { name: string; role: string };
}> = [
  {
    d1: { name: "Tanim Rahman", role: "Neighborhood Planner" },
    d2: { name: "Mitu Sen", role: "Midtown Risk Auditor" },
    d3: { name: "Rafiq Chowdhury", role: "Skyline Strategist" },
  },
  {
    d1: { name: "Sadia Karim", role: "Civic Baseline Guide" },
    d2: { name: "Arif Mahmud", role: "Transit & Trade Arbiter" },
    d3: { name: "Nusrat Jahan", role: "Horizon Steward" },
  },
  {
    d1: { name: "Dipankar Roy", role: "Ward Scout" },
    d2: { name: "Farhana Islam", role: "Stress-Test Analyst" },
    d3: { name: "Shuvo Das", role: "Legacy Architect" },
  },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pickFromSeed<T>(list: T[], seed: number, offset = 0): T {
  return list[Math.abs(seed + offset) % list.length];
}

function buildClues(dilemma: string, stageNum: 1 | 2 | 3, seed: number): ClueNode[] {
  const shortQ = dilemma.trim().slice(0, 46) || "your decision";
  const baseZ = stageNum === 1 ? 14 : stageNum === 2 ? 0 : -14;
  const spreadX = ((seed % 5) - 2) * 2.2;

  return [
    {
      id: `s${stageNum}_c1`,
      kind: "verified",
      label:
        stageNum === 1
          ? "Time & Energy Audit"
          : stageNum === 2
            ? "Downside Cap Check"
            : "90-Day Reality Check",
      insight: `Verified signal on "${shortQ}": rushing without a clear stop rule compounds hidden strain.`,
      x: -7.5 + spreadX * 0.4,
      z: baseZ + 3.2,
    },
    {
      id: `s${stageNum}_c2`,
      kind: "hype",
      label:
        stageNum === 1
          ? "Instant Shortcut Pitch"
          : stageNum === 2
            ? "Viral Momentum Bait"
            : "Zero-Cost Miracle Claim",
      insight: "Hype warning: looks fast on paper, but skips testing real-world friction early.",
      x: 7.5 - spreadX * 0.4,
      z: baseZ - 2.4,
    },
  ];
}

function makeChoices(
  dilemma: string,
  stageNum: 1 | 2 | 3,
  seed: number
): [AdvisorChoice, AdvisorChoice] {
  const q = dilemma.trim() || "this decision";
  const weathers: WeatherKind[] = [
    "clear_zenith",
    "diagonal_rain",
    "amber_smog",
    "ember_drift",
    "ion_storm",
    "aurora_mist",
  ];
  const disasters: DisasterKind[] = [
    "none",
    "traffic_gridlock",
    "flooded_streets",
    "grid_blackout",
    "seismic_tremor",
    "surge_overload",
  ];

  const wA = pickFromSeed(weathers, seed, stageNum);
  const wB = pickFromSeed(weathers, seed, stageNum + 3);
  const dA = stageNum === 1 ? "none" : pickFromSeed(disasters, seed, stageNum * 2);
  const dB = pickFromSeed(disasters, seed, stageNum * 2 + 1);

  return [
    {
      id: "A",
      label:
        stageNum === 1
          ? "Set a concrete checkpoint & protect core limits"
          : stageNum === 2
            ? "Add a hard stop-loss before scaling further"
            : "Commit with a measurable 7-day verification test",
      stanceTag: "GUARDRAILS FIRST",
      pillarDelta: {
        momentum: 8,
        trust: 12,
        stability: 11,
        hiddenCost: -9,
      },
      weather: wA,
      disaster: dA,
      skepticPushback: `Skeptic pushes back: "Playing it cautious on ${q.slice(0, 38)} could cost you early speed if rivals move first."`,
      flashbackEcho: `Flashback: Remember why you started asking about "${q.slice(0, 42)}" - do not hide behind endless prep.`,
    },
    {
      id: "B",
      label:
        stageNum === 1
          ? "Push full throttle immediately and fix issues later"
          : stageNum === 2
            ? "Double down aggressively and ignore early friction"
            : "Go all-in on maximum speed regardless of strain",
      stanceTag: "HIGH-VELOCITY BET",
      pillarDelta: {
        momentum: 18,
        trust: -9,
        stability: -12,
        hiddenCost: 16,
      },
      weather: wB,
      disaster: dB === "none" ? "traffic_gridlock" : dB,
      skepticPushback: `Skeptic challenges: "Full speed with high hidden cost can trigger ${
        dB === "none" ? "gridlock" : dB.replace("_", " ")
      } right when you need clarity most."`,
      flashbackEcho: `Flashback: If your assumption breaks midway through "${q.slice(0, 42)}", how fast can you walk it back?`,
    },
  ];
}

export function buildLocalFallbackScenario(dilemma: string): ScenarioBlueprint {
  const cleanQ = dilemma.trim() || "Should I commit to this high-stakes move right now?";
  const seed = hashSeed(cleanQ.toLowerCase());
  const palette = pickFromSeed(PALETTE_POOL, seed, 1);
  const advisors = pickFromSeed(ADVISOR_SETS, seed, 2);

  const districts: [DistrictStage, DistrictStage, DistrictStage] = [
    {
      id: "neighborhood",
      order: 1,
      districtName: "The Neighborhood",
      advisorName: advisors.d1.name,
      advisorRole: advisors.d1.role,
      promptQuestion: `Before moving forward on "${cleanQ}", what is your primary opening posture?`,
      clues: buildClues(cleanQ, 1, seed),
      choices: makeChoices(cleanQ, 1, seed),
      position: { x: 0, z: 15 },
    },
    {
      id: "midtown",
      order: 2,
      districtName: "Busy Midtown",
      advisorName: advisors.d2.name,
      advisorRole: advisors.d2.role,
      promptQuestion: `Midtown traffic and trade-offs are live for "${cleanQ}". How do you handle friction?`,
      clues: buildClues(cleanQ, 2, seed + 17),
      choices: makeChoices(cleanQ, 2, seed + 17),
      position: { x: 0, z: 0 },
    },
    {
      id: "skyline",
      order: 3,
      districtName: "Future Skyline",
      advisorName: advisors.d3.name,
      advisorRole: advisors.d3.role,
      promptQuestion: `At the Skyline gate for "${cleanQ}", what final commitment will you defend?`,
      clues: buildClues(cleanQ, 3, seed + 31),
      choices: makeChoices(cleanQ, 3, seed + 31),
      position: { x: 0, z: -15 },
    },
  ];

  return {
    id: `scen_${seed}`,
    dilemma: cleanQ,
    palette,
    districts,
    finalSynthesis: {
      holdingConclusion: `Your path on "${cleanQ}" holds up best when momentum is paired with explicit stop conditions rather than blind optimism.`,
      hiddenTradeOff:
        "Every speed shortcut trades short-term excitement against recovery margin when unexpected friction hits.",
      nextStep:
        "Run one concrete 48-hour test with a pre-set exit/adjustment rule before committing full resources.",
    },
    source: "fallback",
  };
}

function getApiKeyFromEnv(): string | undefined {
  const env = import.meta.env as Record<string, string | undefined>;
  return env.VITE_GEMINI_API_KEY || env.GEMINI_API_KEY;
}

export async function generateScenarioBlueprint(dilemma: string): Promise<ScenarioBlueprint> {
  const normalized = dilemma.trim() || "Should I commit to this high-stakes move right now?";
  const cacheKey = `${CACHE_PREFIX}${hashSeed(normalized.toLowerCase())}`;

  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as ScenarioBlueprint;
      if (parsed?.districts?.length === 3 && parsed?.palette) {
        return { ...parsed, source: "cache" };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const apiKey = getApiKeyFromEnv();
  if (!apiKey) {
    return buildLocalFallbackScenario(normalized);
  }

  const ai = new GoogleGenAI({ apiKey });
  const base = buildLocalFallbackScenario(normalized);

  const prompt = `You are designing a 3-district Kurzgesagt-style 3D dilemma tycoon scenario in English for: "${normalized}".
Return ONLY valid JSON matching this exact shape (no markdown):
{
  "palette": {
    "baseGround": "#hex",
    "shadowTone": "#hex",
    "balancedAccent": "#hex",
    "tensionAccent": "#hex",
    "hazardColor": "#hex",
    "skylineGlow": "#hex",
    "fogColor": "#hex"
  },
  "d1Question": "sharp opening question",
  "d1A": "grounded choice A label",
  "d1B": "risky/fast choice B label",
  "d2Question": "midtown trade-off question",
  "d2A": "grounded choice A label",
  "d2B": "risky/fast choice B label",
  "d3Question": "final skyline commitment question",
  "d3A": "grounded choice A label",
  "d3B": "risky/fast choice B label",
  "holdingConclusion": "concise verdict on what holds up",
  "hiddenTradeOff": "key trade-off to watch",
  "nextStep": "concrete immediate next step"
}`;

  for (const model of WATERFALL_MODELS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);

      const res = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json" },
      });
      clearTimeout(timer);

      const raw = res.text?.trim();
      if (!raw) continue;

      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const p = (parsed.palette ?? {}) as Partial<DynamicPalette>;

      const merged: ScenarioBlueprint = {
        ...base,
        palette: {
          baseGround: typeof p.baseGround === "string" ? p.baseGround : base.palette.baseGround,
          shadowTone: typeof p.shadowTone === "string" ? p.shadowTone : base.palette.shadowTone,
          balancedAccent:
            typeof p.balancedAccent === "string" ? p.balancedAccent : base.palette.balancedAccent,
          tensionAccent:
            typeof p.tensionAccent === "string" ? p.tensionAccent : base.palette.tensionAccent,
          hazardColor: typeof p.hazardColor === "string" ? p.hazardColor : base.palette.hazardColor,
          skylineGlow: typeof p.skylineGlow === "string" ? p.skylineGlow : base.palette.skylineGlow,
          fogColor: typeof p.fogColor === "string" ? p.fogColor : base.palette.fogColor,
        },
        districts: [
          {
            ...base.districts[0],
            promptQuestion:
              typeof parsed.d1Question === "string" ? parsed.d1Question : base.districts[0].promptQuestion,
            choices: [
              {
                ...base.districts[0].choices[0],
                label: typeof parsed.d1A === "string" ? parsed.d1A : base.districts[0].choices[0].label,
              },
              {
                ...base.districts[0].choices[1],
                label: typeof parsed.d1B === "string" ? parsed.d1B : base.districts[0].choices[1].label,
              },
            ],
          },
          {
            ...base.districts[1],
            promptQuestion:
              typeof parsed.d2Question === "string" ? parsed.d2Question : base.districts[1].promptQuestion,
            choices: [
              {
                ...base.districts[1].choices[0],
                label: typeof parsed.d2A === "string" ? parsed.d2A : base.districts[1].choices[0].label,
              },
              {
                ...base.districts[1].choices[1],
                label: typeof parsed.d2B === "string" ? parsed.d2B : base.districts[1].choices[1].label,
              },
            ],
          },
          {
            ...base.districts[2],
            promptQuestion:
              typeof parsed.d3Question === "string" ? parsed.d3Question : base.districts[2].promptQuestion,
            choices: [
              {
                ...base.districts[2].choices[0],
                label: typeof parsed.d3A === "string" ? parsed.d3A : base.districts[2].choices[0].label,
              },
              {
                ...base.districts[2].choices[1],
                label: typeof parsed.d3B === "string" ? parsed.d3B : base.districts[2].choices[1].label,
              },
            ],
          },
        ],
        finalSynthesis: {
          holdingConclusion:
            typeof parsed.holdingConclusion === "string"
              ? parsed.holdingConclusion
              : base.finalSynthesis.holdingConclusion,
          hiddenTradeOff:
            typeof parsed.hiddenTradeOff === "string"
              ? parsed.hiddenTradeOff
              : base.finalSynthesis.hiddenTradeOff,
          nextStep: typeof parsed.nextStep === "string" ? parsed.nextStep : base.finalSynthesis.nextStep,
        },
        source: "gemini",
      };

      try {
        localStorage.setItem(cacheKey, JSON.stringify(merged));
      } catch {
        // Ignore storage quota errors
      }

      return merged;
    } catch {
      // Fail over seamlessly to the next free model in the waterfall
    }
  }

  return base;
}

export function applyChoiceToPillars(
  current: CityPillars,
  choice: AdvisorChoice,
  hasFloodStabilizer: boolean
): CityPillars {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const costDelta =
    (choice.pillarDelta.hiddenCost ?? 0) *
    (hasFloodStabilizer && (choice.pillarDelta.hiddenCost ?? 0) > 0 ? 0.65 : 1);

  return {
    momentum: clamp(current.momentum + (choice.pillarDelta.momentum ?? 0)),
    trust: clamp(current.trust + (choice.pillarDelta.trust ?? 0)),
    stability: clamp(current.stability + (choice.pillarDelta.stability ?? 0)),
    hiddenCost: clamp(current.hiddenCost + costDelta),
  };
}