#!/usr/bin/env bash
# Runs the right Flutter: $FLUTTER_ROOT, else ~/development/flutter, else `flutter` on PATH.
# (Flutter 3.47.x is the last release that runs on macOS 13; 3.50+ needs macOS 14.)
set -euo pipefail
if [[ -n "${FLUTTER_ROOT:-}" && -x "$FLUTTER_ROOT/bin/flutter" ]]; then
  exec "$FLUTTER_ROOT/bin/flutter" "$@"
elif [[ -x "$HOME/development/flutter/bin/flutter" ]]; then
  exec "$HOME/development/flutter/bin/flutter" "$@"
fi
exec flutter "$@"
