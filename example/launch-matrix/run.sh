#!/bin/bash
# Android launch matrix: records each launch path on a connected device or emulator and prints a
# timeline of what was on screen (splash / app / BLACK / other) per frame.
# Needs: a release build of the example installed, adb, ffmpeg, python3 with Pillow.
# The example holds the splash 4 s, so each path has time to show it. Expect: no BLACK, every case
# ends on app. Hold times vary with emulator load; rerun a case that looks off once. Usage: example/launch-matrix/run.sh [case...]   (no args = all cases)
set -u
P=splashkit.example; A=$P/.MainActivity
DIR=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-${TMPDIR:-/tmp}/splashkit-launch-matrix}

record() { # name seconds trigger
  local n=$1; rm -rf "$OUT/$n"; mkdir -p "$OUT/$n/f" "$OUT/$n/e"
  adb shell screenrecord --time-limit "$2" "/sdcard/$n.mp4" & local rec=$!
  sleep 0.7; bash -c "$3"; wait $rec
  adb pull "/sdcard/$n.mp4" "$OUT/$n/v.mp4" &>/dev/null
  ffmpeg -loglevel error -i "$OUT/$n/v.mp4" -vf fps=20 "$OUT/$n/f/%04d.png"
  adb exec-out screencap -p > "$OUT/$n/e/end.png"
  # screenrecord only writes frames on change, so a static tail can be missing: trust "end".
  echo "$n: $(python3 "$DIR/classify.py" "$OUT/$n/f" 20) || end: $(python3 "$DIR/classify.py" "$OUT/$n/e" 1 | cut -d' ' -f1)"
}
start="adb shell am start -n $A >/dev/null"
fresh() { adb shell am force-stop $P; adb shell input keyevent KEYCODE_HOME; sleep 2; }
running() { fresh; bash -c "$start"; sleep 7; }

cold()        { fresh; record cold 10 "$start"; }
hot()         { running; adb shell input keyevent KEYCODE_HOME; sleep 1; record hot 4 "$start"; }
warm()        { running; adb shell settings put global always_finish_activities 1
                adb shell input keyevent KEYCODE_HOME; sleep 1; record warm 5 "$start"
                adb shell settings put global always_finish_activities 0; }
deeplink()    { fresh; record deeplink 10 "adb shell am start -a android.intent.action.VIEW -d splashkitexample://x >/dev/null"; }
locked()      { fresh; adb shell input keyevent KEYCODE_SLEEP; sleep 2; bash -c "$start"; sleep 1.5
                adb shell input keyevent KEYCODE_WAKEUP; sleep 0.3; adb shell wm dismiss-keyguard
                record locked 8 true; }
restore()     { running; adb shell input keyevent KEYCODE_HOME; sleep 1; adb shell am kill $P; sleep 1
                record restore 10 "adb shell input keyevent KEYCODE_APP_SWITCH; sleep 1.2; adb shell input tap 540 1200"; }
away()        { fresh; record away 12 "$start; sleep 2; adb shell input keyevent KEYCODE_HOME; sleep 2; $start"; }
rotate()      { fresh; adb shell settings put system accelerometer_rotation 0
                record rotate 10 "$start; sleep 2.5; adb shell settings put system user_rotation 1"
                adb shell settings put system user_rotation 0; }
recreate()    { fresh; record recreate 10 "$start; sleep 2.5; adb shell settings put system font_scale 1.3"
                adb shell settings put system font_scale 1.0; }
darkswitch()  { fresh; bash -c "$start"; sleep 1.5; adb exec-out screencap -p > "$OUT/light.png"
                adb shell cmd uimode night yes >/dev/null; sleep 1; adb exec-out screencap -p > "$OUT/dark.png"
                adb shell cmd uimode night no >/dev/null
                python3 -c "from PIL import Image
for f in ('light', 'dark'):
    im = Image.open('$OUT/' + f + '.png').convert('RGB'); print('darkswitch', f, 'background', im.getpixel((im.width // 20, im.height // 2)))"; }

mkdir -p "$OUT"
for c in "${@:-cold hot warm deeplink locked restore away rotate recreate darkswitch}"; do
  for one in $c; do $one; done
done
echo "frames and videos: $OUT"
