#!/bin/bash
# Android launch matrix: records each launch path on a connected device or emulator and prints a
# timeline of what was on screen (splash / app / BLACK / other) per frame.
# bg = splash colour without the logo: expected for ~1 s on notification launches (Android 13+ SystemUI asks
# for a colour-only splash); anywhere else it is a failure.
# Needs: a release build of the example installed, adb, ffmpeg, python3 with Pillow.
# The example holds the splash 4 s, so each path has time to show it. A case fails on BLACK or bg beyond
# its allowance, an end state other than app, a logo more than 2 px off centre, or a missing button; the
# script exits 1 if any case failed. Hold times vary with emulator load; rerun a failing case once.
# Usage: example/launch-matrix/run.sh [case...]   (no args = phone cases; groups: foldable, largescreen)
set -u
P=splashkit.example; A=$P/.MainActivity
DIR=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-${TMPDIR:-/tmp}/splashkit-launch-matrix}
FAILS=0
fail() { echo "  FAIL: $*"; FAILS=$((FAILS + 1)); }

# Via a device file: on multi-display devices (foldables) screencap prints a warning into stdout.
shot() {
  rm -f "$1"; adb shell rm -f /sdcard/shot.png
  adb shell screencap -p /sdcard/shot.png 2>/dev/null; adb pull /sdcard/shot.png "$1" &>/dev/null
  [ -s "$1" ] || fail "no screenshot $1"; }
record() { # name seconds trigger [allow, see classify.py]
  local n=$1; rm -rf "$OUT/$n"; mkdir -p "$OUT/$n/f" "$OUT/$n/e"
  adb shell screenrecord --time-limit "$2" "/sdcard/$n.mp4" & local rec=$!
  sleep 0.7; bash -c "$3"; wait $rec
  adb pull "/sdcard/$n.mp4" "$OUT/$n/v.mp4" &>/dev/null
  ffmpeg -loglevel error -i "$OUT/$n/v.mp4" -vf fps=20 "$OUT/$n/f/%04d.png"
  shot "$OUT/$n/e/end.png"
  # screenrecord only writes frames on change, so a static tail can be missing: trust "end".
  local tl rc end; tl=$(python3 "$DIR/classify.py" "$OUT/$n/f" 20 "${4:-}"); rc=$?
  end=$(python3 "$DIR/classify.py" --one "$OUT/$n/e/end.png" 2>/dev/null)
  echo "$n: $tl || end: $end"
  [ $rc = 0 ] || fail "$n timeline"; [ "$end" = app ] || fail "$n ends on '$end'"
}
start="adb shell am start -n $A >/dev/null"
# node "regex": "x y" centre of the first on-screen node whose text or content-desc matches (empty if none).
node() { adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o -E "<node [^>]*>" \
  | grep -E "(text|content-desc)=\"$1\"" | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]*' | paste -sd' ' - \
  | awk '{ if (NF == 4) print int(($1+$3)/2), int(($2+$4)/2) }'; }
fresh() { adb shell am force-stop $P; adb shell input keyevent KEYCODE_HOME; sleep 2; }
running() { fresh; bash -c "$start"; sleep 7; }

cold()        { fresh; record cold 10 "$start" +splash; }
hot()         { running; adb shell input keyevent KEYCODE_HOME; sleep 1; record hot 4 "$start"; }
warm()        { running; adb shell settings put global always_finish_activities 1
                adb shell input keyevent KEYCODE_HOME; sleep 1; record warm 5 "$start"
                adb shell settings put global always_finish_activities 0; }
deeplink()    { fresh; record deeplink 10 "adb shell am start -a android.intent.action.VIEW -d splashkitexample://x >/dev/null" +splash; }
locked()      { fresh; adb shell input keyevent KEYCODE_SLEEP; sleep 2; bash -c "$start"; sleep 1.5
                adb shell input keyevent KEYCODE_WAKEUP; sleep 0.3; adb shell wm dismiss-keyguard
                record locked 8 true +splash; }
restore()     { running; adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am kill $P; sleep 1
                [ -z "$(adb shell pidof $P)" ] || { fail "restore: am kill left the process running"; return; }
                # Tap the app's card in recents: under its title where the launcher shows one (phones),
                # else the middle of the screen (Pixel emulator).
                record restore 10 "adb shell input keyevent KEYCODE_APP_SWITCH; sleep 1.2
                  xy=\$(adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -o -E '<node [^>]*text=\"SplashkitExample\"[^>]*>' | head -1 \\
                    | grep -o 'bounds=\"[^\"]*\"' | grep -o '[0-9]*' | paste -sd' ' - | awk '{ if (NF == 4) print int((\$1+\$3)/2), \$4 + 300 }')
                  adb shell input tap \${xy:-540 1200}" +splash; }
# going home shrinks the window; a frame of that animation can read as bg
away()        { fresh; record away 12 "$start; sleep 2; adb shell input keyevent KEYCODE_HOME; sleep 2; $start" bg=0.2,+splash; }
rotate()      { fresh; adb shell settings put system accelerometer_rotation 0
                # the system's rotation crossfade can read as bg for a few frames
                record rotate 10 "$start; sleep 2.5; adb shell settings put system user_rotation 1" bg=0.5,+splash
                adb shell settings put system user_rotation 0; }
recreate()    { fresh; record recreate 10 "$start; sleep 2.5; adb shell settings put system font_scale 1.3" +splash
                adb shell settings put system font_scale 1.0; }
# am kill (not force-stop) keeps the app's notification; tap it by its text in the shade.
notification(){ running; adb shell pm grant $P android.permission.POST_NOTIFICATIONS
                adb shell am broadcast -n $P/.PostNotification >/dev/null
                adb shell input keyevent KEYCODE_HOME; sleep 1; adb shell am kill $P; sleep 1
                adb shell cmd statusbar expand-notifications; sleep 1
                # Some launchers give the title as text, others only as the row's content-desc: tap that
                # row in the middle of the screen.
                local xy w; xy=$(node "[^\"]*Splashkit launch matrix[^\"]*")
                [ -n "$xy" ] || { fail "notification: not found in the shade"; return; }
                w=$(adb shell wm size | grep -o '[0-9]*x' | tr -d x | tail -1); xy="$((w / 2)) ${xy#* }"
                record notification 10 "adb shell input tap $xy" bg=1.5,+splash; }
# Opened by another app (Settings > App info > Open): splash must show the logo, not only the colour.
otherapp()    { fresh; adb shell am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:$P >/dev/null; sleep 2.5
                local xy; xy=$(node "Open") # content-desc on Pixel, text on some other phones
                [ -n "$xy" ] || { fail "otherapp: Open button not found (phone layout only)"; return; }
                record otherapp 9 "adb shell input tap $xy" +splash; }
darkswitch()  { fresh; bash -c "$start"; sleep 1.5; shot "$OUT/light.png"
                adb shell cmd uimode night yes >/dev/null; sleep 1; shot "$OUT/dark.png"
                adb shell cmd uimode night no >/dev/null
                python3 -c "from PIL import Image
px = [Image.open('$OUT/' + f + '.png').convert('RGB') for f in ('light', 'dark')]
px = [im.getpixel((im.width // 20, im.height // 2)) for im in px]
print('darkswitch background light', px[0], 'dark', px[1]); exit(px[0] == px[1])" || fail "darkswitch colour did not change"; }

# Full-screen image or video: Android's own splash shows only the colour until the app process starts, which
# takes up to 2 s on a CI emulator.
video()       { fresh; record video 10 "$start" bg=3,+splash; }

# Status bar icons are dark on a light splash, and turn white when dark mode comes on during it. Build
# the example after `generate assets/logo.svg --background "#ffffff" --dark-background "#101010"`.
# Android 11+ (older dumpsys has no apr=).
barflags()    { adb shell dumpsys window windows | grep -A40 "Window{.*$P/" | grep -o 'apr=[A-Z_ ]*' | head -1; }
lightbar()    { fresh; bash -c "$start"; local i light= dark
                for i in $(seq 20); do light=$(barflags); [ -n "$light" ] && break; sleep 0.2; done
                adb shell cmd uimode night yes >/dev/null; sleep 1; dark=$(barflags)
                adb shell cmd uimode night no >/dev/null
                echo "lightbar: light '$light' dark '$dark'"
                [[ $light == *LIGHT_STATUS_BARS* ]] || fail "lightbar: icons are white on a light splash"
                [[ $dark != *LIGHT_STATUS_BARS* ]] || fail "lightbar: icons stay dark on a dark splash"; }

# Foldable emulator only (Pixel Fold AVD). Fold state takes a few seconds to settle.
centred() { # name image [start]: logo centre offset from the screen centre in px (letterbox cropped);
  # start: expect it in the middle of the start (left) pane of a vertical hinge, a quarter width left
  python3 -c "from PIL import Image
im = Image.open('$2').convert('RGB'); box = im.point(lambda v: 255 if v > 8 else 0).getbbox(); im = im.crop(box); w, h = im.size
pur = lambda p: p[2] > 180 and p[0] < 170 and p[1] < 110
xs = [x for x in range(w) if pur(im.getpixel((x, h // 2)))]
ys = [y for y in range(h) if pur(im.getpixel((min(xs) + 4 if xs else w // 2, y)))]
dx = (min(xs) + max(xs)) // 2 - w // 2 if xs else None; dy = (min(ys) + max(ys)) // 2 - h // 2 if ys else None
ex = -(w // 4) if '${3:-}' == 'start' else 0; tol = 8 if ex else 2
print('$1', 'screen', w, 'x', h, 'logo centre offset', dx, dy, 'expected', ex, 0); exit(dx is None or dy is None or abs(dx - ex) > tol or abs(dy) > 2)" \
  || fail "$1 logo not where expected"; }
centrelast() { local f; f=$(lastsplash "$1"); if [ -n "$f" ]; then centred "$1-centre" "$f"; else fail "$1: no splash frame"; fi; }
lastsplash() { # name: newest frame of a recording labelled splash
  for f in $(ls -r "$OUT/$1/f"); do
    [ "$(python3 "$DIR/classify.py" --one "$OUT/$1/f/$f")" = splash ] && { echo "$OUT/$1/f/$f"; return; }
  done; }
folded()      { adb emu fold >/dev/null; sleep 6; }
unfolded()    { adb emu unfold >/dev/null; sleep 6; }
coldfolded()  { folded; fresh; record coldfolded 10 "$start" +splash; }
coldopen()    { unfolded; fresh; record coldopen 10 "$start" +splash; }
# The system blacks the screen while it switches displays (home screen too) and dims around it.
foldduring()  { unfolded; fresh; record foldduring 12 "$start; sleep 1.5; adb emu fold >/dev/null" BLACK=1.5,bg=1.5,+splash; }
unfoldduring(){ folded; fresh; record unfoldduring 12 "$start; sleep 1.5; adb emu unfold >/dev/null" BLACK=1.5,bg=1.5,+splash; }
foldcentre()  { centrelast foldduring; centrelast unfoldduring; }
# Half open (book posture, vertical hinge): the overlay keeps the logo off the hinge, in the start pane.
halfopen()    { unfolded; adb emu posture 2 >/dev/null; sleep 4; fresh; bash -c "$start"; sleep 2; shot "$OUT/halfopen.png"; centred halfopen "$OUT/halfopen.png" start; adb emu posture 3 >/dev/null; }
# Opening flat while the splash is up: the logo goes from the start pane back to the centre.
# (Run with the still logo: a flip animation can be edge-on in a shot.)
posture()     { unfolded; adb emu posture 2 >/dev/null; sleep 4; fresh; bash -c "$start"; sleep 1.2
  shot "$OUT/posture-half.png"; adb emu posture 3 >/dev/null; sleep 0.6; shot "$OUT/posture-flat.png"
  centred posture-half "$OUT/posture-half.png" start; centred posture-flat "$OUT/posture-flat.png"; }
foldable()    { coldfolded; coldopen; foldduring; unfoldduring; foldcentre; halfopen; posture; unfolded; }

# Animated logo: build the example after `generate assets/logo-animated.gif` (or logo-rotating.gif,
# logo-flip.gif; see CONTRIBUTING). The logo's width must change by over 20 % while it plays, and the
# splash must still end on the app. A 3D flip turns edge-on (too thin to see), which reads as bg.
animation()   { fresh; record animation 10 "$start" bg=0.6,+splash
                python3 -c "from PIL import Image
import os
d = '$OUT/animation/f'; pur = lambda p: p[2] > 180 and p[0] < 170 and p[1] < 110; ws = []
for f in sorted(os.listdir(d)):
    im = Image.open(os.path.join(d, f)).convert('RGB'); w, h = im.size
    xs = [x for x in range(0, w, 2) if pur(im.getpixel((x, h // 2)))]
    if xs: ws.append(max(xs) - min(xs))
print('animation logo width px: max', max(ws, default=0), 'min', min(ws, default=0)); exit(not ws or min(ws) > 0.8 * max(ws))" \
                  || fail "animation did not play"; }

# Large screen (Pixel Tablet AVD, natural landscape).
coldportrait(){ adb shell settings put system accelerometer_rotation 0; adb shell settings put system user_rotation 1; sleep 2
                fresh; record coldportrait 10 "$start" +splash; adb shell settings put system user_rotation 0; }
largescreen() { cold; coldportrait; rotate
                centrelast cold; centrelast coldportrait; centrelast rotate; }

mkdir -p "$OUT"
for c in "${@:-cold hot warm deeplink notification otherapp locked restore away rotate recreate darkswitch}"; do
  for one in $c; do $one; done
done
echo "frames and videos: $OUT"
[ $FAILS = 0 ] && echo "all passed" || { echo "$FAILS failed"; exit 1; }
