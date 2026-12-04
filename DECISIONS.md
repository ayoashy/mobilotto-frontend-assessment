# Decisions

## How double plays are prevented ("one tap is one play")

- **New key per deliberate play.** Tapping Play creates a fresh `Idempotency-Key` (`crypto.randomUUID()`, with a
  `getRandomValues` fallback: `randomUUID` is missing on plain-http pages such as the emulator's WebView, found on-device).
  It is saved as the *pending play* (sessionStorage) **before** the request is sent.
- **No second request while one is in flight.** A ref guard plus a disabled button: even two taps in the
  same frame produce one request (component test + Playwright `dblclick` test).
- **Retries reuse the key.** Network errors, timeouts and 503s are retried automatically (twice, with
  backoff) with the *same* variables, so the same key. If that still fails, the play stays "unconfirmed":
  the button becomes **Retry ₦200 play**, the stake is locked (a different body with the same key would be
  `409`), and the retry sends the same key. If the server had already recorded it (the mock returns half its
  503s *after* recording, like a gateway timeout), the player gets the original result and is not charged again.
- **Survives a reload.** The pending play is in sessionStorage, so a cheap phone killing the tab mid-play
  still retries with the same key.
- **Final answers clear it.** 402, 409, 400 and 401 are not retried; the next tap is a new play with a new key.
- **Offline fails fast.** The play mutation uses `networkMode: "always"` and Play is disabled offline: a bet is
  never queued to fire minutes later when the signal returns.

## How the balance stays honest

- The balance is **only ever a server number**: `GET /wallet`, or `balance_after` from a play response.
  The browser never computes `balance − stake + payout` (a test checks the screen shows the server's
  value even when it differs from that arithmetic).
- After a play: cancel any in-flight wallet fetch (so an older answer cannot land later), set
  `balance_after`, then **invalidate** `["wallet"]` and `["plays"]` so React Query refetches the truth.
- After a *failed* play the same keys are invalidated, because the play may have happened.
- Wallet polling (30 s) **pauses while a play is in flight**, and the wallet refetches on window focus and on reconnect.
- If a refresh fails, the last server balance stays on screen **with a note that it couldn't refresh**.

## State management: TanStack Query + axios

Almost all state here is *server* state (balance, config, history), so it lives in React Query keyed by
`["wallet"]`, `["games","lucky-box"]` and `["plays"]`. Mutations invalidate keys and every screen using
them refreshes. That gives caching, retries, focus/reconnect refetch and infinite pagination without
hand-written stores. axios is one instance with an auth interceptor and an error interceptor that turns
every failure into a typed `ApiError` (`http | offline | network | timeout`). A global `QueryCache`/`MutationCache`
handler signs the player out on any 401. Local UI state (selected stake, countdowns) is plain `useState`.

## Flutter app

- **Layers:** `lib/api` (dio client, typed models, `ApiError`), `lib/state` (Riverpod notifiers), `lib/ui` (widgets).
  Widgets never call dio; state never builds widgets. Tests swap the API for a fake via `ProviderScope(overrides:)`.
- **Riverpod** because the state is a few independent pieces (wallet, play, game config, connectivity) that
  several widgets read, and overrides make every piece testable without mocking frameworks.
- **Same guard as the web:** new UUID key per deliberate tap, saved with `shared_preferences` *before* sending
  (survives Android killing the app), synchronous in-flight flag, automatic retries reuse the key, final errors clear it.
- **Same honesty rule:** the wallet only holds server answers. Each fetch carries a generation number, so a
  fetch that started before a play's `balance_after` arrived is ignored when it lands. Polling pauses during a play;
  the balance refreshes on pull-to-refresh and when the app returns to the foreground.
- **Sign-in skipped** (allowed by the brief): the mock creates a demo session `tok_demo`, the same player as
  signing in on the web with **0800 000 0000**, so both apps can be shown side by side on one wallet.

## Web ↔ app integration (stretch goal A)

The app's **Web** tab (created only when first opened, to keep the first load light) opens the web Play screen in a WebView at `/play#token=…`. The web adopts the token before
rendering (a fragment never reaches a server) and strips it from the address bar. It adopts it **only when the
`MobilottoApp` channel exists**, i.e. inside the app. In an ordinary browser a crafted `/play#token=ATTACKER` link
would otherwise silently sign the victim into the attacker's account (login CSRF), and their deposits would fund
the attacker's wallet. A web page cannot create that channel in someone else's browser.
After each confirmed play the web posts `{type:"play", play}` to the channel. The app treats it as a **hint**: it
re-reads `GET /wallet` and the last play, and never displays a balance that came over the bridge, because any script
in the WebView can post to the channel. The WebView may only navigate within the web app's own origin. The web derives the API host from
the page's host, so the same build works on the Mac (`localhost`) and in the emulator (`10.0.2.2`).

## Security and honesty (from a review pass)

- **Demo tools are opt-in** (`NEXT_PUBLIC_DEMO_TOOLS=true`), set by the local runners only. A production build that
  forgets the variable must not show "Add demo funds" or the OTP code.
- **No framing:** `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so the one-tap Play button cannot be
  clickjacked from another site, plus `nosniff`, a referrer policy and a permissions policy. A full script/connect CSP
  would need the API host pinned per environment (it is derived at runtime for the emulator).
- **In flight is global:** the double-play guard also reads the shared mutation cache (`useIsMutating`). Leaving the
  Play screen mid-play and coming back shows "Playing…", never a "Retry" for a play that has not finished.
- **Replays are explained:** when the server answers `Idempotent-Replayed: true`, the result says it is the same play
  and nobody was charged again. While a play is unconfirmed, the stake lock is explained and the result card is
  labelled "Previous confirmed play".
- **Odds and age:** the Play screen shows the odds of each multiplier (from the mock's additive `odds` field) and an
  18+ / play-responsibly line. Sign-in says players must be 18+.

## Assumptions

- **Contract wins.** The play body is only `{ stake }`, so the server picks the boxes and the outcome; the UI
  shows three boxes opening as the reveal. Break DaVault has no endpoints in the contract, so it is out of scope.
- **Fixed odds** (the contract's multipliers 2×/5×/20×): ×2 14%, ×5 2%, ×20 0.5%, RTP 48%, below the 50% of
  wagers available to winners (`npm run simulate`).
- New players start with **₦2,500** (the contract's example). `POST /dev/deposit` and the "Add demo funds"
  button exist only for the demo (`NEXT_PUBLIC_DEMO_TOOLS=false` hides them).
- Mock OTP code is **123456**; one OTP per phone per 30 s; 10 plays per 10 s per player (both return 429 + `Retry-After`).
- Validation errors the contract doesn't list use `400 { "error": "invalid_phone" | "invalid_code" | "code_expired" |
  "invalid_stake" | "missing_idempotency_key" }`.
- History uses an opaque cursor meaning "plays older than X", so a new play while scrolling never duplicates rows.
- The token is in localStorage (simple for a mock). Production would use an httpOnly cookie set by a BFF.

## With another day

- Flutter: real sign-in (OTP) instead of the demo token; secure token storage; iOS build; a widget test per error state.
- Server-side session (httpOnly cookie) so the Play page can render on the server.
- Break DaVault screens once the contract has them; Playwright tests for 503/offline flows; visual regression on the screenshots.
- Let the player actually pick boxes. The contract's play body is only `{ stake }`, so today the three boxes are a reveal
  animation, not a choice. A `boxes` field (pick 3 of 35, as in the brief) would make them real; my Go backend for
  the backend brief already accepts it.
- Flutter parity for the review additions: odds sheet, replay notice and 18+ line.
- Responsible-gaming controls that need a server: daily loss limits, session reminders, self-exclusion.
