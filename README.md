# Mobilotto · Lucky Box for players

Sign in with a Nigerian phone number, see your Naira balance, play Lucky Box, and trust what the screen says.

| Part | Folder | Stack |
|---|---|---|
| Mock API (from the contract) | [`mock/`](mock) | Node 22+ `http`, TypeScript, zero dependencies |
| Web app (Part A) | [`web/`](web) | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind 4, **TanStack Query + axios** |
| Flutter app (Part B) | [`mobile/`](mobile) | Flutter (stable), Riverpod, dio, Android (Chrome also works) |

How double plays are prevented and how the balance stays honest: **[DECISIONS.md](DECISIONS.md)**.

## Run it

Requires Node **22.18+** (the mock runs TypeScript directly with Node's type stripping).

```bash
npm run setup     # installs mock + web dependencies
npm run dev       # mock API on http://localhost:4000 + web app on http://localhost:3000
npm run demo      # same, but the web app is a production build (lighter; best with the Android emulator)
```

Open http://localhost:3000, enter any Nigerian mobile number (e.g. `0803 123 4567`) and the code **123456**.

Or run them separately: `npm run mock` and `npm run web`.

### Mock API

All amounts are whole Naira. Errors are `{ "error": "<code>" }`.

| Endpoint | Notes |
|---|---|
| `POST /auth/otp/request` `{phone}` | 204. One request per phone per 30 s (429 + `Retry-After`) |
| `POST /auth/otp/verify` `{phone, code}` | `{ token }`. Code is `123456` |
| `GET /wallet` | `{ balance, currency: "NGN" }`. New players start with ₦2,500 |
| `GET /games/lucky-box` | `{ stakes: [100,200,500], multipliers: [2,5,20] }`, plus an additive `odds` list (chance of each multiplier) shown under "Odds of winning" |
| `POST /games/lucky-box/plays` | `Idempotency-Key` header + `{ stake }` → play result |
| `GET /plays?cursor=` | `{ items, next_cursor }`, newest first, 10 per page |

Realistic behaviour (from the brief): the same key returns the original result without charging; **1 in 10 responses
is slow (2 s)**; **1 in 20 plays returns 503**, half of them *after* the play was recorded. Errors: 401
`unauthorized`, 402 `insufficient_funds`, 409 `duplicate_play`, 429 `rate_limited`, 503 `unavailable`.

Tune it with env vars: `PORT` (4000), `MOCK_SLOW_RATE` (0.1), `MOCK_SLOW_MS` (2000), `MOCK_PLAY_FAIL_RATE` (0.05),
`MOCK_OTP_CODE`, `MOCK_STARTING_BALANCE`, `MOCK_TOKEN_TTL_MINUTES`. At runtime:
`curl -X POST localhost:4000/dev/chaos -d '{"play_fail_rate":1}'` makes every play fail (handy for demos).
Restarting the mock signs everyone out (in-memory state), which shows the "signed out" flow.

Odds and simulator: `npm run simulate` (exact odds + 200,000 simulated plays, RTP 48%).

### Web app

Configure with `web/.env.local` (copy `web/.env.example`): `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`),
`NEXT_PUBLIC_DEMO_TOOLS` (the OTP hint and "Add demo funds" show **only** when this is `true`; `npm run dev`,
`npm run demo` and the Playwright runs set it, so a production build without it never shows a free-money button).

### Flutter app

Needs Flutter (stable) and an Android emulator (Android Studio → Device Manager), or just Chrome.
Built and tested with **Flutter 3.38.10 / Dart 3.10.9**. (Flutter 3.50+ needs macOS 14; 3.38 is the newest that
runs on macOS 13.) The scripts use `~/development/flutter` if it exists, otherwise `flutter` on your PATH.

```bash
npm run dev               # terminal 1: mock + web must be running
npm run mobile            # terminal 2: boots the emulator if needed, then `flutter run` (r = hot reload)
npm run mobile -- chrome  # or run it in Chrome, no emulator
```

Sign-in is skipped (the brief allows it): the app starts with the mock's demo token `tok_demo`. That is the
**same player** as signing in on the website with **0800 000 0000**, so you can play on one and watch the other update.
The emulator reaches the Mac at `10.0.2.2`; override with `--dart-define=API_URL=… --dart-define=WEB_URL=… --dart-define=API_TOKEN=…`.

**Web tab (stretch goal A):** on Android the app has a second tab that opens the web Play screen in a WebView,
passes the token in the URL fragment, and receives each play result over a JavaScript channel (`MobilottoApp`),
updating the native balance immediately.

## Tests

```bash
npm test          # mock (node:test, 20) + web (Vitest + Testing Library, 32) + Flutter (unit + widget, 13)
npm run e2e       # Playwright (3): sign in + one play (double tap = one request), 401 → sign-in,
                  #   and the WebView bridge (token in, play result out to the host app)
npm run test:mobile   # Flutter tests only
```

Playwright uses the installed Google Chrome. Without Chrome: `npx playwright install chromium` and run with `PW_CHANNEL=""`.

What the web tests prove: the balance shown is the server's `balance_after` (not browser maths); a double tap sends one
request; a retry after a network error reuses the key and the next deliberate play gets a new one; a reload mid-play
retries the same key; 402/429/503/offline each show a clear message; the key works even where
`crypto.randomUUID` is missing (plain-http WebView).

What the Flutter tests prove: the balance is the server's `balance_after`; a double tap is one request; a retry after a
network error reuses the key and the next play gets a new one; automatic 503 retries keep the key; 402 is final; a key
saved before the app was killed is retried; Play screen widget tests for the result, retry, 402 and offline states.
Breaking the key reuse on purpose makes 2 web tests and 3 Flutter tests fail.

## Screenshots (360 px wide)

Regenerate with `npm --prefix web run screenshots`.

| Sign-in validation | Play | Result | Dark |
|---|---|---|---|
| ![](docs/screenshots/01-sign-in-validation.png) | ![](docs/screenshots/02-play-light.png) | ![](docs/screenshots/03-play-result-light.png) | ![](docs/screenshots/04-play-dark.png) |

| 503 → safe retry | Not enough balance | Offline | History |
|---|---|---|---|
| ![](docs/screenshots/05-error-503-unconfirmed-dark.png) | ![](docs/screenshots/06-error-insufficient-funds.png) | ![](docs/screenshots/07-offline.png) | ![](docs/screenshots/08-history.png) |

### Flutter app (Android emulator)

| Play | Result (server balance) | Web tab: same player, signed in by token | Playing inside the WebView |
|---|---|---|---|
| ![](docs/screenshots/mobile/01-play.png) | ![](docs/screenshots/mobile/02-play-result.png) | ![](docs/screenshots/mobile/03-web-tab.png) | ![](docs/screenshots/mobile/04-web-playing.png) |

| JS bridge updates the native balance | Native tab agrees | 503 → automatic retry, same key | Offline (error state) |
|---|---|---|---|
| ![](docs/screenshots/mobile/05-web-bridge-result.png) | ![](docs/screenshots/mobile/06-native-after-web-play.png) | ![](docs/screenshots/mobile/07-auto-retry-same-key.png) | ![](docs/screenshots/mobile/08-error-offline.png) |

## Project layout

```
mock/src/server.ts        the mock API (routes, idempotency, chaos, rate limits, pagination)
mock/src/game.ts          Lucky Box odds (fixed odds, RTP 48%)
web/src/lib/api/          axios client, typed endpoints, ApiError + messages
web/src/lib/query/        QueryClient (global 401 handling) and the query keys
web/src/hooks/use-play.ts the double-play guard (Idempotency-Key lifecycle)
web/src/hooks/use-queries wallet / game / history queries
web/src/components/       Play, History, Sign-in UI
web/e2e/                  Playwright tests + screenshot script
mobile/lib/api/           dio client, typed models, ApiError (same codes and messages as the web)
mobile/lib/state/         Riverpod: wallet (generation-guarded), play controller (double-play guard)
mobile/lib/ui/            Play screen, result animation, Web tab (WebView + JS bridge)
scripts/                  dev.mjs (mock + web), mobile.sh (start the Flutter app), flutter.sh
```

## AI and library note

- **Libraries:** TanStack Query (server state, caching, retries, infinite history), axios (HTTP + interceptors),
  Tailwind CSS, Vitest + Testing Library, Playwright. Flutter: flutter_riverpod, dio, intl, uuid, shared_preferences,
  connectivity_plus, webview_flutter. The mock has no runtime dependencies.
- **AI:** I used Claude (Anthropic) as a pair programmer to scaffold the projects, draft tests and docs, and review
  edge cases (idempotency races, stale balance after a slow poll). I reviewed every line and can explain and change it.
  A later Claude review pass found gaps that I then fixed: a `#token=` link could sign a normal browser into
  another account (login CSRF), the Flutter bridge trusted the balance in WebView messages, demo tools were on by
  default, the in-flight guard was lost when leaving the Play screen mid-play, and the page could be framed
  (clickjacking). It also added the odds sheet, the replay notice and the 18+ notice.

## Time spent

- Web app (Part A): 4 days
- Flutter app (Part B): 5 days
