import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createMockServer, type MockOptions, type PlayFailure } from "../src/server.ts";
import { drawMultiplier, odds } from "../src/game.ts";
import { normalizeNigerianPhone } from "../src/phone.ts";

// A controllable mock: no slowness, and the test decides each outcome.
interface Harness {
  base: string;
  server: Server;
  multiplier: number; // what the next play draws
  failNext: PlayFailure; // what goes wrong with the next play (reset after use)
}

async function start(extra: Partial<MockOptions> = {}): Promise<Harness> {
  const h = { multiplier: 5, failNext: "none" } as Harness;
  const server = createMockServer({
    slowRate: 0,
    playRateLimit: { max: 1000, windowMs: 10_000 },
    playFailure: () => {
      const f = h.failNext;
      h.failNext = "none";
      return f;
    },
    drawMultiplier: () => h.multiplier,
    log: () => {},
    ...extra,
  });
  await new Promise<void>((r) => server.listen(0, r));
  h.server = server;
  h.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return h;
}

async function call(h: Harness, method: string, path: string, opts: { token?: string; key?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.key) headers["Idempotency-Key"] = opts.key;
  const res = await fetch(h.base + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? (JSON.parse(text) as Record<string, unknown>) : undefined };
}

let phoneSeq = 0;
async function signIn(h: Harness) {
  const phone = `+23480${String(10_000_000 + phoneSeq++).slice(-8)}`;
  assert.equal((await call(h, "POST", "/auth/otp/request", { body: { phone } })).status, 204);
  const res = await call(h, "POST", "/auth/otp/verify", { body: { phone, code: "123456" } });
  assert.equal(res.status, 200);
  return res.body!.token as string;
}

describe("mock API", () => {
  let h: Harness;
  before(async () => {
    h = await start();
  });
  after(() => h.server.close());

  test("sign-in: invalid phone, wrong code, then a token", async () => {
    assert.deepEqual((await call(h, "POST", "/auth/otp/request", { body: { phone: "12345" } })).body, { error: "invalid_phone" });
    await call(h, "POST", "/auth/otp/request", { body: { phone: "0909 111 2222" } });
    const wrong = await call(h, "POST", "/auth/otp/verify", { body: { phone: "+2349091112222", code: "000000" } });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body!.error, "invalid_code");
    const ok = await call(h, "POST", "/auth/otp/verify", { body: { phone: "09091112222", code: "123456" } });
    assert.equal(ok.status, 200);
    assert.match(ok.body!.token as string, /^tok_/);
  });

  test("OTP requests are rate limited per phone", async () => {
    await call(h, "POST", "/auth/otp/request", { body: { phone: "07011112222" } });
    const again = await call(h, "POST", "/auth/otp/request", { body: { phone: "07011112222" } });
    assert.equal(again.status, 429);
    assert.equal(again.body!.error, "rate_limited");
    assert.ok(Number(again.headers.get("retry-after")) > 0);
  });

  test("protected routes need a valid token", async () => {
    for (const path of ["/wallet", "/games/lucky-box", "/plays"]) {
      const res = await call(h, "GET", path, { token: "tok_nope" });
      assert.equal(res.status, 401, path);
      assert.deepEqual(res.body, { error: "unauthorized" });
    }
  });

  test("wallet and game config follow the contract", async () => {
    const token = await signIn(h);
    assert.deepEqual((await call(h, "GET", "/wallet", { token })).body, { balance: 2500, currency: "NGN" });
    assert.deepEqual((await call(h, "GET", "/games/lucky-box", { token })).body, {
      stakes: [100, 200, 500],
      multipliers: [2, 5, 20],
      odds: [
        { multiplier: 20, chance: 0.005 },
        { multiplier: 5, chance: 0.02 },
        { multiplier: 2, chance: 0.14 },
      ],
    });
  });

  test("a play charges the stake, pays stake × multiplier and returns balance_after", async () => {
    const token = await signIn(h);
    h.multiplier = 5;
    const res = await call(h, "POST", "/games/lucky-box/plays", { token, key: "k1", body: { stake: 200 } });
    assert.equal(res.status, 201);
    assert.equal(res.body!.outcome, "win");
    assert.equal(res.body!.payout, 1000);
    assert.equal(res.body!.balance_after, 2500 - 200 + 1000);
    assert.match(res.body!.play_id as string, /^pl_/);
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 3300);
  });

  test("same Idempotency-Key returns the original result without charging again", async () => {
    const token = await signIn(h);
    h.multiplier = 0;
    const first = await call(h, "POST", "/games/lucky-box/plays", { token, key: "same", body: { stake: 100 } });
    h.multiplier = 20; // a fresh play would now win big: a replay must not
    const again = await call(h, "POST", "/games/lucky-box/plays", { token, key: "same", body: { stake: 100 } });
    assert.deepEqual(again.body, first.body);
    assert.equal(again.headers.get("idempotent-replayed"), "true");
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 2400);
  });

  test("same key with a different body is 409 duplicate_play", async () => {
    const token = await signIn(h);
    await call(h, "POST", "/games/lucky-box/plays", { token, key: "k", body: { stake: 100 } });
    const res = await call(h, "POST", "/games/lucky-box/plays", { token, key: "k", body: { stake: 500 } });
    assert.equal(res.status, 409);
    assert.deepEqual(res.body, { error: "duplicate_play" });
  });

  test("keys are per player", async () => {
    const a = await signIn(h);
    const b = await signIn(h);
    h.multiplier = 0;
    await call(h, "POST", "/games/lucky-box/plays", { token: a, key: "shared", body: { stake: 100 } });
    const res = await call(h, "POST", "/games/lucky-box/plays", { token: b, key: "shared", body: { stake: 500 } });
    assert.equal(res.status, 201);
    assert.equal(res.body!.balance_after, 2000);
  });

  test("stake above balance is 402 and changes nothing", async () => {
    const token = await signIn(h);
    h.multiplier = 0;
    for (let i = 0; i < 5; i++) await call(h, "POST", "/games/lucky-box/plays", { token, key: `drain-${i}`, body: { stake: 500 } });
    const res = await call(h, "POST", "/games/lucky-box/plays", { token, key: "broke", body: { stake: 100 } });
    assert.equal(res.status, 402);
    assert.deepEqual(res.body, { error: "insufficient_funds" });
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 0);
  });

  test("bad requests: missing key, bad stake", async () => {
    const token = await signIn(h);
    assert.equal((await call(h, "POST", "/games/lucky-box/plays", { token, body: { stake: 100 } })).body!.error, "missing_idempotency_key");
    assert.equal((await call(h, "POST", "/games/lucky-box/plays", { token, key: "x", body: { stake: 150 } })).body!.error, "invalid_stake");
    assert.equal((await call(h, "POST", "/games/lucky-box/plays", { token, key: "y", body: { stake: 100.5 } })).body!.error, "invalid_stake");
  });

  test("503 before commit: nothing charged, a retry with the same key plays once", async () => {
    const token = await signIn(h);
    h.multiplier = 0;
    h.failNext = "before_commit";
    const failed = await call(h, "POST", "/games/lucky-box/plays", { token, key: "r1", body: { stake: 100 } });
    assert.equal(failed.status, 503);
    assert.deepEqual(failed.body, { error: "unavailable" });
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 2500);
    const retry = await call(h, "POST", "/games/lucky-box/plays", { token, key: "r1", body: { stake: 100 } });
    assert.equal(retry.status, 201);
    assert.equal(retry.body!.balance_after, 2400);
  });

  test("503 after commit: the retry with the same key returns the recorded play, charged once", async () => {
    const token = await signIn(h);
    h.multiplier = 0;
    h.failNext = "after_commit";
    const failed = await call(h, "POST", "/games/lucky-box/plays", { token, key: "r2", body: { stake: 100 } });
    assert.equal(failed.status, 503);
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 2400); // it DID happen
    const retry = await call(h, "POST", "/games/lucky-box/plays", { token, key: "r2", body: { stake: 100 } });
    assert.equal(retry.status, 201);
    assert.equal(retry.headers.get("idempotent-replayed"), "true");
    assert.equal(retry.body!.balance_after, 2400);
    assert.equal((await call(h, "GET", "/wallet", { token })).body!.balance, 2400); // not charged twice
  });

  test("history is newest first, paged by cursor, stable when new plays arrive", async () => {
    const token = await signIn(h);
    h.multiplier = 0;
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await call(h, "POST", "/games/lucky-box/plays", { token, key: `h${i}`, body: { stake: 100 } });
      ids.push(r.body!.play_id as string);
    }
    const p1 = await call(h, "GET", "/plays?limit=5", { token });
    const page1 = (p1.body!.items as Array<{ play_id: string }>).map((x) => x.play_id);
    assert.deepEqual(page1, ids.slice(-5).reverse());
    // A new play lands while the player is scrolling:
    await call(h, "POST", "/games/lucky-box/plays", { token, key: "late", body: { stake: 100 } });
    const p2 = await call(h, "GET", `/plays?limit=5&cursor=${p1.body!.next_cursor}`, { token });
    const page2 = (p2.body!.items as Array<{ play_id: string }>).map((x) => x.play_id);
    assert.deepEqual(page2, ids.slice(2, 7).reverse()); // no duplicates, no gaps
    const p3 = await call(h, "GET", `/plays?limit=5&cursor=${p2.body!.next_cursor}`, { token });
    assert.equal((p3.body!.items as unknown[]).length, 2);
    assert.equal(p3.body!.next_cursor, null);
    assert.equal((await call(h, "GET", "/plays?cursor=garbage", { token })).status, 400);
  });


  test("the demo token (for the Flutter app) is the same player as signing in with 0800 000 0000", async () => {
    const demo = await call(h, "GET", "/wallet", { token: "tok_demo" });
    assert.equal(demo.status, 200);
    await call(h, "POST", "/games/lucky-box/plays", { token: "tok_demo", key: "demo-shared", body: { stake: 100 } });
    await call(h, "POST", "/auth/otp/request", { body: { phone: "0800 000 0000" } });
    const web = await call(h, "POST", "/auth/otp/verify", { body: { phone: "08000000000", code: "123456" } });
    const viaWeb = await call(h, "GET", "/wallet", { token: web.body!.token as string });
    const viaDemo = await call(h, "GET", "/wallet", { token: "tok_demo" });
    assert.deepEqual(viaWeb.body, viaDemo.body);
  });

  test("CORS preflight allows the headers the web app sends", async () => {
    const res = await fetch(h.base + "/games/lucky-box/plays", { method: "OPTIONS" });
    assert.equal(res.status, 204);
    assert.match(res.headers.get("access-control-allow-headers") ?? "", /Idempotency-Key/);
  });
});

describe("rate limit", () => {
  test("more than N plays in the window is 429 with Retry-After; replays still work", async () => {
    const h = await start({ playRateLimit: { max: 3, windowMs: 10_000 } });
    const token = await signIn(h);
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await call(h, "POST", "/games/lucky-box/plays", { token, key: `rl${i}`, body: { stake: 100 } })).status);
    }
    assert.deepEqual(statuses, [201, 201, 201, 429]);
    const limited = await call(h, "POST", "/games/lucky-box/plays", { token, key: "rl9", body: { stake: 100 } });
    assert.deepEqual(limited.body, { error: "rate_limited" });
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
    // A replay of an earlier key is not a new play, so it is still answered:
    assert.equal((await call(h, "POST", "/games/lucky-box/plays", { token, key: "rl0", body: { stake: 100 } })).status, 201);
    h.server.close();
  });
});

describe("slow responses", () => {
  test("1 in N responses waits slowMs", async () => {
    const h = await start({ slowRate: 1, slowMs: 150, random: () => 0 });
    const t = Date.now();
    await call(h, "GET", "/wallet");
    assert.ok(Date.now() - t >= 140);
    h.server.close();
  });
});

describe("game maths", () => {
  test("RTP is below the 50% available to pay winners", () => {
    const o = odds();
    assert.ok(o.rtp < 0.5, `rtp ${o.rtp}`);
    assert.ok(Math.abs(o.rtp - 0.48) < 1e-9);
  });
  test("drawMultiplier maps rolls to tiers", () => {
    assert.equal(drawMultiplier(0), 20);
    assert.equal(drawMultiplier(4), 20);
    assert.equal(drawMultiplier(5), 5);
    assert.equal(drawMultiplier(24), 5);
    assert.equal(drawMultiplier(25), 2);
    assert.equal(drawMultiplier(164), 2);
    assert.equal(drawMultiplier(165), 0);
    assert.equal(drawMultiplier(999), 0);
  });
});

describe("phone numbers", () => {
  test("accepts Nigerian mobile formats, rejects the rest", () => {
    for (const ok of ["08012345678", "8012345678", "2348012345678", "+234 801 234 5678", "0701-234-5678", "09123456789"]) {
      assert.match(normalizeNigerianPhone(ok) ?? "", /^\+234[789][01]\d{8}$/, ok);
    }
    for (const bad of ["", "0801234567", "080123456789", "06012345678", "08212345678", "+447911123456", "abc"]) {
      assert.equal(normalizeNigerianPhone(bad), null, bad);
    }
  });
});
