#!/usr/bin/env bash
# run.sh android|ios <app file>: installs the app on the running emulator or simulator and films flow.yaml.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${OUT:-$PWD/phone-out}"; mkdir -p "$out"
if [ "$1" = android ]; then
  # The emulator's own -change-locale restarts Android while the action still sets it up, so do it here.
  adb root && adb wait-for-device
  adb shell "setprop persist.sys.locale vi-VN; setprop sys.boot_completed 0; stop; sleep 2; start"
  for _ in $(seq 60); do sleep 3; [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; done
  sleep 10
  adb shell input keyevent 82
  adb install -r --no-streaming "$2" || { sleep 15; adb install -r --no-streaming "$2"; }
  adb shell pm path vn.datn.vr || exit 1
  adb reverse tcp:3107 tcp:3107
  adb shell settings put system show_touches 1
else
  xcrun simctl install booted "$2"
  xcrun simctl status_bar booted override --batteryState charged --batteryLevel 100 --cellularMode active --cellularBars 4
fi
# The demo clock runs on the day after today, Vietnam time.
tomorrow="$(TZ=Asia/Ho_Chi_Minh node -p "new Date(Date.now()+31*36e5).toISOString().slice(5,10).split('-').reverse().join('/')")"
tries=1
if [ "$1" = ios ]; then
  # A new simulator is busy for minutes after its first boot, and Maestro's driver hangs on a busy Mac.
  tries=4
  sudo mdutil -a -i off > /dev/null || true
  for _ in $(seq 40); do
    load=$(sysctl -n vm.loadavg | awk '{print int($2)}'); echo "load $load"
    [ "$load" -lt 4 ] && break; sleep 10
  done
fi
for try in $(seq $tries); do
  bash "$here/scenario.sh"
  rm -rf "$out/film"
  maestro test --test-output-dir "$out/film" -e TOMORROW="$tomorrow" "$here/flow.yaml"
  code=$?
  [ $code = 0 ] && break
  mv "$out/film" "$out/failed-$try"
  sleep 20
done
rm -f "$out"/*/*/flow/logs/device-simulator.log
if [ "$1" = android ]; then adb exec-out screencap -p > "$out/last.png"; adb logcat -d -t 400 > "$out/logcat.txt"
else xcrun simctl io booted screenshot "$out/last.png"; fi
exit $code
