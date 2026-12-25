#!/usr/bin/env bash
# run.sh android|ios <app file>: installs the app on the running emulator or simulator and films flow.yaml.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${OUT:-$PWD/phone-out}"; mkdir -p "$out"
if [ "$1" = android ]; then
  # Changing the language restarts Android's services right after boot, which breaks an install under way.
  for try in 1 2 3 4 5 6; do
    sleep 10
    adb wait-for-device
    [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && adb install -r --no-streaming "$2" && break
  done
  adb shell pm path vn.datn.vr || exit 1
  adb reverse tcp:3107 tcp:3107
  adb shell settings put system show_touches 1
else
  xcrun simctl install booted "$2"
fi
# The demo clock runs on the day after today, Vietnam time.
tomorrow="$(TZ=Asia/Ho_Chi_Minh node -p "new Date(Date.now()+31*36e5).toISOString().slice(5,10).split('-').reverse().join('/')")"
maestro test --test-output-dir "$out" --debug-output "$out/debug" -e TOMORROW="$tomorrow" "$here/flow.yaml"
code=$?
if [ "$1" = android ]; then adb exec-out screencap -p > "$out/last.png"; adb logcat -d -t 400 > "$out/logcat.txt"
else xcrun simctl io booted screenshot "$out/last.png"; fi
exit $code
