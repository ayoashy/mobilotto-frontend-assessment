// Mock Mobilotto API, built from the contract in the brief (section 05).
//
// No dependencies: Node's http module, crypto RNG, in-memory state.
// Restarting the mock wipes every player and token (useful to demo "signed out").
//
// Realism required by the brief:
//   • same Idempotency-Key → the original result, no second charge
//   • 1 in 10 responses is slow (2 s)
//   • 1 in 20 plays fails with 503 — half BEFORE the play is recorded and half
//     AFTER (like a gateway timing out after the backend committed), so a
//     client that retries with a NEW key would charge the player twice.
// Plus: OTP and play rate limits (429), token expiry (401), cursor pagination.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { LUCKY_BOX, OUTCOMES, OUT_OF, drawMultiplier } from "./game.ts";
import { maskPhone, normalizeNigerianPhone } from "./phone.ts";

export interface Play {
  play_id: string;
  stake: number;
  outcome: "win" | "lose";
  multiplier: number;
  payout: number;
  balance_after: number;
  played_at: string;
}

/** none, or a 503 sent before / after the play is recorded. */
export type PlayFailure = "none" | "before_commit" | "after_commit";

export interface MockOptions {
  slowRate: number; // share of responses delayed by slowMs
  slowMs: number;
  playFailRate: number; // share of plays answered with 503
  otpCode: string;
  startingBalance: number;
  tokenTtlMs: number;
  otpCooldownMs: number; // one OTP request per phone per window
  // A ready-made session so the Flutter app can skip sign-in (the brief allows it).
  // Its phone is the same player you get by signing in on the web with that number.
  demoToken: string | null;
  demoPhone: string;
  playRateLimit: { max: number; windowMs: number };
  random: () => number; // chaos decisions
  // Tests can force what happens to the next play instead of rolling dice.
  playFailure?: () => PlayFailure;
  drawMultiplier: () => number; // game outcome; injectable for tests
  now: () => number;
  log: (line: string) => void;
}

export const defaultOptions = (): MockOptions => ({
  slowRate: num(process.env.MOCK_SLOW_RATE, 0.1),
  slowMs: num(process.env.MOCK_SLOW_MS, 2000),
  playFailRate: num(process.env.MOCK_PLAY_FAIL_RATE, 0.05),
  otpCode: process.env.MOCK_OTP_CODE ?? "123456",
  startingBalance: num(process.env.MOCK_STARTING_BALANCE, 2500),
  tokenTtlMs: num(process.env.MOCK_TOKEN_TTL_MINUTES, 120) * 60_000,
  otpCooldownMs: 30_000,
  demoToken: process.env.MOCK_DEMO_TOKEN === "" ? null : (process.env.MOCK_DEMO_TOKEN ?? "tok_demo"),
  demoPhone: "+2348000000000",
  playRateLimit: { max: 10, windowMs: 10_000 },
  random: Math.random,
  drawMultiplier: () => drawMultiplier(),
  now: Date.now,
  log: (line) => console.log(line),
});

interface Player {
  phone: string;
  balance: number;
  plays: Array<{ seq: number; play: Play }>; // oldest first
  byKey: Map<string, { stake: number; play: Play }>; // Idempotency-Key → original play
  recentPlays: number[]; // timestamps, for the rate limit
}

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Record<string, string>;
  constructor(status: number, code: string, headers: Record<string, string> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export function createMockServer(overrides: Partial<MockOptions> = {}): Server {
  const opt: MockOptions = { ...defaultOptions(), ...overrides };
  const players = new Map<string, Player>(); // by phone
  const sessions = new Map<string, { phone: string; expiresAt: number }>(); // by token
  const otps = new Map<string, { code: string; expiresAt: number; attempts: number; sentAt: number }>();
  let seq = 0;
  if (opt.demoToken) sessions.set(opt.demoToken, { phone: opt.demoPhone, expiresAt: Number.POSITIVE_INFINITY });

  const getPlayer = (phone: string): Player => {
    let p = players.get(phone);
    if (!p) {
      p = { phone, balance: opt.startingBalance, plays: [], byKey: new Map(), recentPlays: [] };
      players.set(phone, p);
    }
    return p;
  };

  const authenticate = (req: IncomingMessage): Player => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
    const session = m ? sessions.get(m[1]!) : undefined;
    if (!session || session.expiresAt <= opt.now()) {
      if (m) sessions.delete(m[1]!);
      throw new HttpError(401, "unauthorized");
    }
    return getPlayer(session.phone);
  };

  async function route(req: IncomingMessage, url: URL): Promise<{ status: number; body?: unknown; headers?: Record<string, string> }> {
    const key = `${req.method} ${url.pathname}`;
    switch (key) {
      case "POST /auth/otp/request": {
        const { phone } = await readJson<{ phone?: unknown }>(req);
        const e164 = typeof phone === "string" ? normalizeNigerianPhone(phone) : null;
        if (!e164) throw new HttpError(400, "invalid_phone");
        const prev = otps.get(e164);
        if (prev && opt.now() - prev.sentAt < opt.otpCooldownMs) {
          throw rateLimited(prev.sentAt + opt.otpCooldownMs - opt.now());
        }
        otps.set(e164, { code: opt.otpCode, expiresAt: opt.now() + 5 * 60_000, attempts: 0, sentAt: opt.now() });
        opt.log(`  ↳ OTP for ${maskPhone(e164)} is ${opt.otpCode} (mock SMS)`);
        return { status: 204 };
      }

      case "POST /auth/otp/verify": {
        const { phone, code } = await readJson<{ phone?: unknown; code?: unknown }>(req);
        const e164 = typeof phone === "string" ? normalizeNigerianPhone(phone) : null;
        if (!e164) throw new HttpError(400, "invalid_phone");
        const otp = otps.get(e164);
        if (!otp) throw new HttpError(400, "invalid_code");
        if (otp.expiresAt <= opt.now()) {
          otps.delete(e164);
          throw new HttpError(400, "code_expired");
        }
        if (otp.attempts >= 5) throw rateLimited(otp.expiresAt - opt.now());
        if (code !== otp.code) {
          otp.attempts++;
          throw new HttpError(400, "invalid_code");
        }
        otps.delete(e164);
        getPlayer(e164);
        const token = `tok_${randomBytes(24).toString("base64url")}`;
        sessions.set(token, { phone: e164, expiresAt: opt.now() + opt.tokenTtlMs });
        return { status: 200, body: { token } };
      }

      case "GET /wallet": {
        const p = authenticate(req);
        return { status: 200, body: { balance: p.balance, currency: "NGN" } };
      }

      case "GET /games/lucky-box": {
        authenticate(req);
        // The contract's { stakes, multipliers }, plus `odds` (additive, so
        // contract clients are unaffected): the chance of each multiplier, so
        // the app can show players their real odds instead of only the prizes.
        const odds = OUTCOMES.map((o) => ({ multiplier: o.multiplier, chance: o.weight / OUT_OF }));
        return { status: 200, body: { ...LUCKY_BOX, odds } };
      }

      case "POST /games/lucky-box/plays":
        return play(req);

      case "GET /plays": {
        const p = authenticate(req);
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 10) || 10, 1), 50);
        const cursor = url.searchParams.get("cursor");
        let before = Number.POSITIVE_INFINITY;
        if (cursor) {
          before = decodeCursor(cursor);
          if (!Number.isFinite(before)) throw new HttpError(400, "invalid_cursor");
        }
        // Newest first. A cursor is "plays older than #seq", so new plays that
        // arrive while the player scrolls never shift or duplicate rows.
        const older = p.plays.filter((x) => x.seq < before).reverse();
        const page = older.slice(0, limit);
        const last = page.at(-1);
        return {
          status: 200,
          body: {
            items: page.map((x) => x.play),
            next_cursor: older.length > limit && last ? encodeCursor(last.seq) : null,
          },
        };
      }

      // ---- Dev-only helpers (not in the contract) ----
      case "POST /dev/deposit": {
        const p = authenticate(req);
        const { amount } = await readJson<{ amount?: unknown }>(req);
        if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
          throw new HttpError(400, "invalid_amount");
        }
        p.balance += amount;
        return { status: 200, body: { balance: p.balance, currency: "NGN" } };
      }
      case "GET /dev/chaos":
        return { status: 200, body: chaos() };
      case "POST /dev/chaos": {
        const b = await readJson<{ slow_rate?: unknown; play_fail_rate?: unknown }>(req);
        if (typeof b.slow_rate === "number") opt.slowRate = clamp01(b.slow_rate);
        if (typeof b.play_fail_rate === "number") opt.playFailRate = clamp01(b.play_fail_rate);
        return { status: 200, body: chaos() };
      }
    }
    throw new HttpError(404, "not_found");
  }

  const rollFailure = (): PlayFailure => {
    if (opt.random() >= opt.playFailRate) return "none";
    return opt.random() < 0.5 ? "before_commit" : "after_commit";
  };

  const chaos = () => ({ slow_rate: opt.slowRate, slow_ms: opt.slowMs, play_fail_rate: opt.playFailRate });

  async function play(req: IncomingMessage) {
    const p = authenticate(req);
    const idemKey = String(req.headers["idempotency-key"] ?? "").trim();
    if (!idemKey || idemKey.length > 128) throw new HttpError(400, "missing_idempotency_key");
    const { stake } = await readJson<{ stake?: unknown }>(req);

    // 1. Same key: replay the original, or refuse if the body changed.
    const seen = p.byKey.get(idemKey);
    if (seen) {
      if (seen.stake !== stake) throw new HttpError(409, "duplicate_play");
      return { status: 201, body: seen.play, headers: { "Idempotent-Replayed": "true" } };
    }

    // 2. Rate limit (replays above don't count).
    const now = opt.now();
    p.recentPlays = p.recentPlays.filter((t) => now - t < opt.playRateLimit.windowMs);
    if (p.recentPlays.length >= opt.playRateLimit.max) {
      throw rateLimited(p.recentPlays[0]! + opt.playRateLimit.windowMs - now);
    }

    // 3. Validate.
    if (typeof stake !== "number" || !(LUCKY_BOX.stakes as readonly number[]).includes(stake)) {
      throw new HttpError(400, "invalid_stake");
    }

    // 4. Chaos: 503 before or after the play is recorded.
    const failure = opt.playFailure ? opt.playFailure() : rollFailure();
    if (failure === "before_commit") throw new HttpError(503, "unavailable");

    // 5. Funds, outcome, record.
    if (p.balance < stake) throw new HttpError(402, "insufficient_funds");
    const multiplier = opt.drawMultiplier();
    const payout = stake * multiplier;
    p.balance = p.balance - stake + payout;
    const result: Play = {
      play_id: `pl_${randomBytes(6).toString("hex")}`,
      stake,
      outcome: multiplier > 0 ? "win" : "lose",
      multiplier,
      payout,
      balance_after: p.balance,
      played_at: new Date(now).toISOString(),
    };
    p.plays.push({ seq: ++seq, play: result });
    p.byKey.set(idemKey, { stake, play: result });
    p.recentPlays.push(now);

    if (failure === "after_commit") throw new HttpError(503, "unavailable"); // recorded, but the client never hears
    return { status: 201, body: result };
  }

  return createServer(async (req, res) => {
    const started = opt.now();
    const url = new URL(req.url ?? "/", "http://mock");
    cors(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    let status = 500;
    try {
      if (opt.random() < opt.slowRate) await sleep(opt.slowMs);
      const out = await route(req, url);
      status = out.status;
      send(res, out.status, out.body, out.headers);
    } catch (err) {
      if (err instanceof HttpError) {
        status = err.status;
        send(res, err.status, { error: err.code }, err.headers);
      } else {
        status = 500;
        opt.log(`  ↳ unexpected error: ${(err as Error).message}`);
        send(res, 500, { error: "internal_error" });
      }
    }
    opt.log(`${req.method} ${url.pathname} → ${status} (${opt.now() - started} ms)`);
  });
}

// ---------- helpers ----------

function cors(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
  res.setHeader("Access-Control-Expose-Headers", "Retry-After, Idempotent-Replayed");
  res.setHeader("Access-Control-Max-Age", "600");
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  if (body === undefined) {
    res.writeHead(status, headers).end();
    return;
  }
  res.writeHead(status, { "Content-Type": "application/json", ...headers }).end(JSON.stringify(body));
}

function rateLimited(waitMs: number) {
  return new HttpError(429, "rate_limited", { "Retry-After": String(Math.max(1, Math.ceil(waitMs / 1000))) });
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new HttpError(413, "invalid_request");
  }
  if (!raw) return {} as T;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("not an object");
    return v as T;
  } catch {
    throw new HttpError(400, "invalid_request");
  }
}

const encodeCursor = (seq: number) => Buffer.from(`before:${seq}`).toString("base64url");
function decodeCursor(cursor: string): number {
  const m = /^before:(\d+)$/.exec(Buffer.from(cursor, "base64url").toString());
  return m ? Number(m[1]) : Number.NaN;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);
function num(v: string | undefined, fallback: number) {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : fallback;
}

// ---------- run directly: `node src/server.ts` ----------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = num(process.env.PORT, 4000);
  const server = createMockServer();
  server.listen(port, () => {
    const o = defaultOptions();
    console.log(`Mock Mobilotto API on http://localhost:${port}`);
    console.log(`  OTP code: ${o.otpCode} · slow: ${o.slowRate * 100}% (${o.slowMs} ms) · play 503s: ${o.playFailRate * 100}%`);
    if (o.demoToken) console.log(`  Demo token for the Flutter app: ${o.demoToken} (same wallet as signing in with 0800 000 0000)`);
  });
}
