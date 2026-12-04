// The play we sent but never got a clear answer for.
//
// A deliberate tap on "Play" makes a NEW Idempotency-Key. If that request then
// fails in transit (offline, timeout, 503), we may not know whether the server
// recorded it. We keep { key, stake } here so the next tap RETRIES the same
// request with the same key: if the server already played it, it returns the
// original result instead of charging again.
//
// Kept in sessionStorage so it also survives a page reload (a cheap phone
// killing the tab mid-play) but not a new browser session.

export interface PendingPlay {
  idempotencyKey: string;
  stake: number;
  createdAt: number;
}

const KEY = "mobilotto.pending-play";

/**
 * A random UUID v4. crypto.randomUUID() only exists in "secure contexts"
 * (https or localhost), so a page served over plain http from another host
 * (e.g. http://10.0.2.2:3000 inside the Android emulator's WebView) or an old
 * WebView doesn't have it. crypto.getRandomValues() is available everywhere,
 * so fall back to building the UUID from 16 random bytes.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function loadPendingPlay(): PendingPlay | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (
      typeof v === "object" &&
      v !== null &&
      typeof (v as PendingPlay).idempotencyKey === "string" &&
      typeof (v as PendingPlay).stake === "number" &&
      typeof (v as PendingPlay).createdAt === "number"
    ) {
      return v as PendingPlay;
    }
  } catch {
    /* corrupted or blocked storage: treat as none */
  }
  return null;
}

export function savePendingPlay(p: PendingPlay | null) {
  try {
    if (p) window.sessionStorage.setItem(KEY, JSON.stringify(p));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
