#!/bin/bash
# Android launch check on an emulator, one release build per splash style, through run.sh.
# CI (launch-android) builds first, then runs, so Gradle and the emulator don't share the memory.
# Usage: example/launch-matrix/android.sh build
#        example/launch-matrix/android.sh run [style=case,case ...]   (default: every style)
# Needs: JDK 17 and the built CLI for build; an emulator, ffmpeg and python3 with Pillow for run.
set -u
EX=$(cd "$(dirname "$0")/.." && pwd); cd "$EX"
export OUT=${OUT:-${TMPDIR:-/tmp}/splashkit-android}; mkdir -p "$OUT"
APKS=${APKS:-$OUT}
MODE=${1:-}; shift
gen() { node ../lib/cli/index.js generate "$@" --platforms android >/dev/null; }
DARK='--background #101010 --dark-background #000000'

if [ "$MODE" = build ]; then
  trap 'gen assets/logo.svg $DARK' EXIT
  for s in logo animated video light; do
    case $s in
      logo)     gen assets/logo.svg $DARK ;;
      animated) gen assets/logo-animated.gif $DARK ;;
      video)    gen assets/intro-first-frame.png --mode full --video assets/intro.mp4 $DARK ;;
      light)    gen assets/logo.svg --background '#ffffff' --dark-background '#101010' ;;
    esac || exit 1
    (cd android && ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 -q) || exit 1
    cp android/app/build/outputs/apk/release/app-release.apk "$APKS/$s.apk"
  done
  exit
fi
[ "$MODE" = run ] || { echo "usage: android.sh build | run [style=case,case ...]"; exit 2; }

exec > >(tee "$OUT/run.log") 2>&1
ALL='logo=cold,hot,warm,deeplink,notification,otherapp,locked,restore,away,rotate,recreate,darkswitch'
FAILS=0
for plan in ${*:-$ALL animated=animation video=video light=lightbar}; do
  style=${plan%%=*}
  adb install -r "$APKS/$style.apk" >/dev/null || { echo "FAIL: install $style"; exit 1; }
  # The first launch after an install is slow (dexopt): not what the cases measure.
  adb shell am start -W -n splashkit.example/.MainActivity >/dev/null; sleep 6
  for c in $(tr , ' ' <<<"${plan#*=}"); do
    echo "== $style $c"
    # Emulators drop frames under load, so a failed case runs once more; a real bug fails twice.
    OUT="$OUT/$style" launch-matrix/run.sh "$c" || { echo "  retrying once"; OUT="$OUT/$style" launch-matrix/run.sh "$c"; } \
      || { echo "FAIL: $style $c"; FAILS=$((FAILS + 1)); }
  done
done
[ $FAILS = 0 ] && echo "android: all passed" || { echo "android: $FAILS failed"; exit 1; }
