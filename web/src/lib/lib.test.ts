import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { describe, expect, it } from "vitest";
import { ApiError, errorMessage, isRetryable, toApiError } from "./api/errors";
import { adoptTokenFromUrlFragment, tokenStore } from "./auth/token-store";
import { formatNaira, formatPlayTime } from "./format";
import { formatPhone, normalizeNigerianPhone } from "./phone";
import { newIdempotencyKey } from "./play/pending-play";

describe("formatNaira", () => {
  it("shows whole Naira with thousands separators", () => {
    expect(formatNaira(2500)).toBe("₦2,500");
    expect(formatNaira(1_000_000)).toBe("₦1,000,000");
    expect(formatNaira(100)).toBe("₦100");
    expect(formatNaira(0)).toBe("₦0");
  });
  it("formats play times in Lagos time", () => {
    expect(formatPlayTime("2026-11-15T10:42:07Z")).toBe("15 Nov, 11:42");
  });
});

describe("normalizeNigerianPhone", () => {
  it.each([
    ["08012345678", "+2348012345678"],
    ["0801 234 5678", "+2348012345678"],
    ["8012345678", "+2348012345678"],
    ["+234 801 234 5678", "+2348012345678"],
    ["2349061234567", "+2349061234567"],
    ["0701-234-5678", "+2347012345678"],
  ])("accepts %s", (input, expected) => {
    expect(normalizeNigerianPhone(input)).toBe(expected);
  });
  it.each(["", "0801234567", "080123456789", "06012345678", "08212345678", "+447911123456", "phone"])(
    "rejects %s",
    (input) => {
      expect(normalizeNigerianPhone(input)).toBeNull();
    },
  );
  it("formats for display", () => {
    expect(formatPhone("+2348012345678")).toBe("+234 801 234 5678");
  });
});

function axiosError(status?: number, body?: unknown, headers: Record<string, string> = {}, code?: string) {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
  const response =
    status === undefined
      ? undefined
      : { status, statusText: "", data: body, headers, config };
  return new AxiosError("boom", code, config, {}, response);
}

describe("toApiError", () => {
  it("reads the contract's { error } body and status", () => {
    const e = toApiError(axiosError(402, { error: "insufficient_funds" }));
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ kind: "http", status: 402, code: "insufficient_funds" });
    expect(isRetryable(e)).toBe(false);
  });
  it("keeps Retry-After from a 429", () => {
    const e = toApiError(axiosError(429, { error: "rate_limited" }, { "retry-after": "7" }));
    expect(e.retryAfterSeconds).toBe(7);
    expect(errorMessage(e)).toContain("7s");
  });
  it("treats 503 as retryable even without a body", () => {
    const e = toApiError(axiosError(503, ""));
    expect(e.code).toBe("unavailable");
    expect(isRetryable(e)).toBe(true);
  });
  it("no response + offline browser = offline", () => {
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    expect(toApiError(axiosError()).code).toBe("offline");
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  });
  it("no response while online = network; timeouts are their own kind", () => {
    expect(toApiError(axiosError()).code).toBe("network");
    expect(toApiError(axiosError(undefined, undefined, {}, "ECONNABORTED")).code).toBe("timeout");
  });
  it("every contract error has a clear message", () => {
    for (const [status, code] of [
      [401, "unauthorized"],
      [402, "insufficient_funds"],
      [409, "duplicate_play"],
      [429, "rate_limited"],
      [503, "unavailable"],
    ] as const) {
      const msg = errorMessage(toApiError(axiosError(status, { error: code })), "play");
      expect(msg).not.toMatch(/something went wrong/i);
    }
  });
});

describe("newIdempotencyKey", () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  it("is a fresh UUID v4 each time", () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(UUID_V4);
    expect(newIdempotencyKey()).not.toBe(a);
  });
  it("still works without crypto.randomUUID (plain-http page in the Android WebView)", () => {
    // Hide randomUUID (it lives on Crypto.prototype) behind an own property, as in an insecure context.
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const keys = new Set(Array.from({ length: 50 }, () => newIdempotencyKey()));
      expect(keys.size).toBe(50);
      for (const k of keys) expect(k).toMatch(UUID_V4);
    } finally {
      delete (crypto as { randomUUID?: unknown }).randomUUID; // the prototype's version is visible again
    }
  });
});

describe("adoptTokenFromUrlFragment (login CSRF guard)", () => {
  const setHash = (hash: string) => window.history.replaceState(null, "", `/play${hash}`);
  const host = window as unknown as { MobilottoApp?: unknown };

  it("ignores #token= in an ordinary browser, so a crafted link cannot sign you into someone else's account", () => {
    window.localStorage.setItem("mobilotto.token", "tok_mine");
    setHash("#token=tok_attacker");
    adoptTokenFromUrlFragment();
    expect(tokenStore.get()).toBe("tok_mine");
  });

  it("adopts #token= inside the Flutter WebView (the MobilottoApp channel exists)", () => {
    host.MobilottoApp = { postMessage: () => {} };
    try {
      setHash("#token=tok_from_app");
      adoptTokenFromUrlFragment();
      expect(tokenStore.get()).toBe("tok_from_app");
    } finally {
      delete host.MobilottoApp;
      window.localStorage.clear();
      setHash("");
    }
  });
});
