#!/usr/bin/env bash
# Start the Flutter app the easy way.
#
#   npm run mobile            → Android emulator (boots one if none is running)
#   npm run mobile -- chrome  → in Chrome instead (no emulator needed)
#
# Needs the mock API running first: `npm run dev` (mock + web) in another terminal.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TARGET="${1:-android}"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$SDK/platform-tools/adb"
EMULATOR="$SDK/emulator/emulator"

say() { printf '\033[36m[mobile]\033[0m %s\n' "$*"; }

# Flutter: $FLUTTER_ROOT, then ~/development/flutter (3.47.x: the last release that runs
# on macOS 13; 3.50+ needs macOS 14), then whatever `flutter` is on PATH.
if [[ -n "${FLUTTER_ROOT:-}" && -x "$FLUTTER_ROOT/bin/flutter" ]]; then
  export PATH="$FLUTTER_ROOT/bin:$PATH"
elif [[ -x "$HOME/development/flutter/bin/flutter" ]]; then
  export PATH="$HOME/development/flutter/bin:$PATH"
fi
command -v flutter >/dev/null || { say "Flutter is not installed. See README → Flutter app."; exit 1; }

if ! curl -sf -o /dev/null http://localhost:4000/dev/chaos; then
  say "The mock API isn't running on :4000. In another terminal run:  npm run dev"
  exit 1
fi

cd "$ROOT/mobile"
flutter pub get >/dev/null

if [[ "$TARGET" == "chrome" ]]; then
  say "Running in Chrome (API http://localhost:4000, web tab http://localhost:3000)"
  exec flutter run -d chrome
fi

# Android: reuse a running emulator or boot the first one Android Studio created.
if ! "$ADB" devices | grep -q "^emulator-.*device$"; then
  AVD="${AVD:-$("$EMULATOR" -list-avds | head -1)}"
  [[ -n "$AVD" ]] || { say "No Android emulator found. Create one in Android Studio → Device Manager."; exit 1; }
  say "Booting emulator $AVD (first boot can take a minute)…"
  # 3 GB is plenty for this app and keeps a 16 GB Mac responsive (override: EMULATOR_MEMORY=…).
  nohup "$EMULATOR" -avd "$AVD" -memory "${EMULATOR_MEMORY:-3072}" -netdelay none -netspeed full >/tmp/mobilotto-emulator.log 2>&1 &
  "$ADB" wait-for-device
  until [[ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]]; do sleep 2; done
fi

DEVICE="$("$ADB" devices | awk '/^emulator-.*device$/ {print $1; exit}')"
say "Running on $DEVICE (the emulator reaches this Mac at 10.0.2.2)"
say "Keys: r = hot reload · R = restart · q = quit"
exec flutter run -d "$DEVICE"
