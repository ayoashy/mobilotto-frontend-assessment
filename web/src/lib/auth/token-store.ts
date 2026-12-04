// Where the session token lives, plus a tiny subscribe API so React
// (useSyncExternalStore) re-renders when it changes — in this tab, or in
// another tab (the browser fires a "storage" event there).
//
// Trade-off: localStorage is readable by any script on the page (XSS risk).
// A production app would keep the token in an httpOnly cookie set by a
// backend-for-frontend. For a mock-backed assessment this keeps things simple.

const KEY = "mobilotto.token";
const listeners = new Set<() => void>();

function safeGet(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null; // private mode / blocked storage
  }
}

export const tokenStore = {
  get(): string | null {
    return typeof window === "undefined" ? null : safeGet();
  },
  set(token: string) {
    try {
      window.localStorage.setItem(KEY, token);
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  },
  clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};

/**
 * Embedded in the Flutter app (stretch goal A): the app opens
 * /play#token=<token>. We adopt that token BEFORE anything renders (so the
 * sign-in gate already sees it). A fragment is never sent to a server.
 * stripTokenFromAddressBar() removes it after hydration (doing it earlier is
 * undone when the Next.js router initialises its own URL state).
 *
 * ONLY inside the app: the token is adopted only when the Flutter WebView's
 * "MobilottoApp" JavaScript channel exists. In an ordinary browser, a link
 * such as /play#token=ATTACKER would otherwise silently sign the victim into
 * the attacker's account (login CSRF), and money they then deposit would land
 * in the attacker's wallet. A web page cannot create that channel in someone
 * else's browser, so its presence is a reliable "we are inside the app" check.
 */
const FRAGMENT_TOKEN = /(?:^#|&)token=([^&]+)/;
export function isEmbeddedInApp(): boolean {
  return typeof window !== "undefined" && "MobilottoApp" in window;
}
export function adoptTokenFromUrlFragment() {
  try {
    if (!isEmbeddedInApp()) return;
    const m = FRAGMENT_TOKEN.exec(window.location.hash);
    if (m) window.localStorage.setItem(KEY, decodeURIComponent(m[1]));
  } catch {
    /* ignore */
  }
}
if (typeof window !== "undefined") adoptTokenFromUrlFragment();

export function stripTokenFromAddressBar() {
  if (FRAGMENT_TOKEN.test(window.location.hash)) {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }
}

/** Why the player last left the app, shown once on the sign-in screen. */
const REASON_KEY = "mobilotto.signout-reason";
export type SignOutReason = "expired" | "signed_out";

export function setSignOutReason(reason: SignOutReason) {
  try {
    window.sessionStorage.setItem(REASON_KEY, reason);
  } catch {
    /* ignore */
  }
}

/** Read (without removing) why the player was signed out. Safe to call twice. */
export function peekSignOutReason(): SignOutReason | null {
  try {
    const r = window.sessionStorage.getItem(REASON_KEY);
    return r === "expired" || r === "signed_out" ? r : null;
  } catch {
    return null;
  }
}

export function clearSignOutReason() {
  try {
    window.sessionStorage.removeItem(REASON_KEY);
  } catch {
    /* ignore */
  }
}
