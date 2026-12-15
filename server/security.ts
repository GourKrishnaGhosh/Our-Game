import crypto from "node:crypto";
import type { Request, Response } from "express";
import type { SharedStorageAdapter } from "./kvStore.ts";

export const SESSION_COOKIE_NAME = "council_sid";
const CHALLENGE_TTL_MS = 5 * 60_000;
const DEFAULT_POW_DIFFICULTY_BITS = 10;

export interface SessionPayload {
  sid: string;
  issuedAt: number;
  exp: number;
  verifiedVia: "pow" | "turnstile";
}

export interface BotChallenge {
  challengeId: string;
  nonce: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
  turnstileSiteKey?: string;
}

const WEAK_SECRET_PLACEHOLDERS = new Set([
  "secret",
  "changeme",
  "default",
  "dev-secret",
  "dev_secret",
  "session_secret",
  "session-secret",
  "replace_me",
  "placeholder",
  "password",
  "test",
]);

export interface SessionSecretStatus {
  configured: boolean;
  mode: "persistent_env" | "ephemeral_random";
  warning?: string;
}

function assertStrongSessionSecret(value: string): string {
  const lower = value.toLowerCase();
  if (
    value.length < 32 ||
    WEAK_SECRET_PLACEHOLDERS.has(lower) ||
    /^(.)\1+$/.test(value)
  ) {
    throw new Error(
      "Invalid SESSION_SECRET: configured value must be at least 32 characters and not a placeholder or repeated character."
    );
  }
  return value;
}

export function getSessionSecretStatus(): SessionSecretStatus {
  const raw = process.env.SESSION_SECRET;
  const configured = raw?.trim();
  if (configured && configured.length > 0) {
    assertStrongSessionSecret(configured);
    return {
      configured: true,
      mode: "persistent_env",
    };
  }
  const isProd = process.env.NODE_ENV === "production";
  return {
    configured: false,
    mode: "ephemeral_random",
    warning: isProd
      ? "SESSION_SECRET is not configured in production; using an ephemeral per-process CSPRNG key (sessions will reset on restart)."
      : "SESSION_SECRET is unset; using an ephemeral per-process CSPRNG key for local development.",
  };
}

export function resolveSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length > 0) {
    return assertStrongSessionSecret(configured);
  }
  return ephemeralDevSecret;
}

const ephemeralDevSecret = crypto.randomBytes(32).toString("hex");

function signData(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createSessionToken(
  payload: Omit<SessionPayload, "sid" | "issuedAt" | "exp">,
  ttlSec = 7 * 86_400,
  secret = resolveSessionSecret()
): string {
  const now = Date.now();
  const fullPayload: SessionPayload = {
    sid: crypto.randomUUID(),
    issuedAt: now,
    exp: now + ttlSec * 1000,
    verifiedVia: payload.verifiedVia,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = signData(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  secret = resolveSessionSecret(),
  nowMs = Date.now()
): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = signData(encoded, secret);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed || typeof parsed.sid !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim().toLowerCase() === "https") {
    return true;
  }
  return false;
}

export function setSignedSessionCookie(
  req: Request,
  res: Response,
  token: string,
  maxAgeSec = 7 * 86_400
): void {
  const encoded = encodeURIComponent(token);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function verifySameOriginForCookiePost(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost =
      typeof req.headers["x-forwarded-host"] === "string"
        ? req.headers["x-forwarded-host"].split(",")[0].trim().toLowerCase()
        : "";
    const hostHeader = typeof req.headers.host === "string" ? req.headers.host.toLowerCase() : "";
    return originHost === forwardedHost || originHost === hostHeader;
  } catch {
    return false;
  }
}

export function issueBotChallenge(
  difficulty = DEFAULT_POW_DIFFICULTY_BITS,
  secret = resolveSessionSecret()
): BotChallenge {
  const challengeId = crypto.randomUUID();
  const nonce = crypto.randomBytes(16).toString("hex");
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const body = `${challengeId}:${nonce}:${difficulty}:${expiresAt}`;
  const signature = signData(body, secret);
  const siteKey = process.env.VITE_TURNSTILE_SITE_KEY?.trim();
  return {
    challengeId,
    nonce,
    difficulty,
    expiresAt,
    signature,
    ...(siteKey ? { turnstileSiteKey: siteKey } : {}),
  };
}

export function countLeadingZeroBits(digest: Buffer): number {
  let bits = 0;
  for (const byte of digest) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    for (let bit = 7; bit >= 0; bit--) {
      if ((byte & (1 << bit)) === 0) bits++;
      else return bits;
    }
  }
  return bits;
}

export function solveProofOfWorkForTest(nonce: string, difficulty: number): string {
  for (let counter = 0; counter < 1_000_000; counter++) {
    const candidate = String(counter);
    const digest = crypto.createHash("sha256").update(`${nonce}:${candidate}`).digest();
    if (countLeadingZeroBits(digest) >= difficulty) {
      return candidate;
    }
  }
  throw new Error("Failed to solve PoW challenge within bound");
}

export async function verifyBotSubmission(params: {
  store: SharedStorageAdapter;
  remoteIp: string;
  body: Record<string, unknown>;
  secret?: string;
}): Promise<{ ok: boolean; verifiedVia?: "pow" | "turnstile"; error?: string }> {
  const { store, remoteIp, body, secret = resolveSessionSecret() } = params;
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const turnstileToken =
    typeof body.turnstileToken === "string" ? body.turnstileToken.trim() : "";

  if (turnstileSecret && turnstileToken) {
    try {
      const form = new URLSearchParams();
      form.set("secret", turnstileSecret);
      form.set("response", turnstileToken);
      form.set("remoteip", remoteIp);
      const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
      if (!verifyRes.ok) {
        return { ok: false, error: "Bot verification service unavailable." };
      }
      const data = (await verifyRes.json()) as { success?: boolean };
      if (!data.success) {
        return { ok: false, error: "Turnstile verification failed." };
      }
      return { ok: true, verifiedVia: "turnstile" };
    } catch {
      return { ok: false, error: "Turnstile verification failed." };
    }
  }

  const challengeId = typeof body.challengeId === "string" ? body.challengeId : "";
  const nonce = typeof body.nonce === "string" ? body.nonce : "";
  const difficulty = typeof body.difficulty === "number" ? body.difficulty : -1;
  const expiresAt = typeof body.expiresAt === "number" ? body.expiresAt : -1;
  const signature = typeof body.signature === "string" ? body.signature : "";
  const solution = typeof body.solution === "string" ? body.solution : "";

  if (!challengeId || !nonce || difficulty < 8 || difficulty > 24 || !signature || !solution) {
    return { ok: false, error: "Missing or malformed bot verification challenge proof." };
  }
  if (expiresAt <= Date.now()) {
    return { ok: false, error: "Bot verification challenge expired. Please retry." };
  }

  const expectedSig = signData(`${challengeId}:${nonce}:${difficulty}:${expiresAt}`, secret);
  if (!timingSafeEqualStr(signature, expectedSig)) {
    return { ok: false, error: "Invalid bot verification challenge signature." };
  }

  const digest = crypto.createHash("sha256").update(`${nonce}:${solution}`).digest();
  if (countLeadingZeroBits(digest) < difficulty) {
    return { ok: false, error: "Proof-of-work verification failed." };
  }

  const ttlSec = Math.max(30, Math.ceil((expiresAt - Date.now()) / 1000) + 10);
  const fresh = await store.consumeOnce(`pow_used:${challengeId}`, ttlSec);
  if (!fresh) {
    return { ok: false, error: "Challenge already used. Please request a fresh challenge." };
  }

  return { ok: true, verifiedVia: "pow" };
}
