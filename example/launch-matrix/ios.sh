#!/bin/bash
# iOS launch check on a simulator. For each splash style it generates the example's splash, builds a
# Release app for the simulator (JS bundled, no Metro), installs it fresh (iOS caches launch screens) and
# launches it cold. Screenshots at about 0.4 s and 1.2 s must show the splash (not the app, not black) and
# the shot after the example's 4 s hold must show the app. Animated styles: the two splash shots must differ.
# Needs: macOS with Xcode 26 and an iOS simulator runtime, pods installed, the built CLI, python3 with Pillow.
# Shots go to $OUT. Usage: example/launch-matrix/ios.sh [style...]   (default: logo animated full video)
set -u
STYLES=${*:-logo animated full video}
B=splashkit.example
EX=$(cd "$(dirname "$0")/.." && pwd); cd "$EX"
OUT=${OUT:-${TMPDIR:-/tmp}/splashkit-ios}; rm -rf "$OUT"; mkdir -p "$OUT"
APP=ios/build/Build/Products/Release-iphonesimulator/SplashkitExample.app
FAILS=0
fail() { echo "  FAIL: $*"; FAILS=$((FAILS + 1)); }
gen() { node ../lib/cli/index.js generate "$@" --background "#101010" --dark-background "#000000" >/dev/null; }
label() { python3 launch-matrix/classify.py --one "$1"; }
trap 'gen assets/logo.svg' EXIT

# Newest iPhone on the newest iOS runtime.
DEV=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
d = json.load(sys.stdin)['devices']
ios = sorted((k for k in d if 'iOS' in k), key=lambda k: [int(x) for x in k.split('iOS-')[1].split('-')])
print([x['udid'] for x in d[ios[-1]] if x['name'].startswith('iPhone')][-1])")
xcrun simctl boot "$DEV" 2>/dev/null; xcrun simctl bootstatus "$DEV" -b >/dev/null
echo "simulator: $(xcrun simctl list devices | grep "$DEV" | sed 's/^ *//')"
shot() { xcrun simctl io "$DEV" screenshot "$1" >/dev/null 2>&1 || fail "no screenshot $1"; }

for s in $STYLES; do
  case $s in
    logo)     gen assets/logo.svg ;;
    animated) gen assets/logo-animated.gif ;;
    full)     gen assets/intro-first-frame.png --mode full ;;
    video)    gen assets/intro-first-frame.png --mode full --video assets/intro.mp4 ;;
    *) echo "unknown style $s"; exit 2 ;;
  esac
  xcodebuild -workspace ios/SplashkitExample.xcworkspace -scheme SplashkitExample -configuration Release \
    -sdk iphonesimulator -destination "generic/platform=iOS Simulator" -derivedDataPath ios/build \
    CODE_SIGNING_ALLOWED=NO -quiet build >"$OUT/$s-build.log" 2>&1 || { fail "$s build (see $s-build.log)"; continue; }
  xcrun simctl uninstall "$DEV" $B 2>/dev/null; xcrun simctl install "$DEV" "$APP"
  xcrun simctl launch "$DEV" $B >/dev/null
  sleep 0.4; shot "$OUT/$s-a.png"; sleep 0.5; shot "$OUT/$s-b.png"; sleep 7; shot "$OUT/$s-end.png"
  a=$(label "$OUT/$s-a.png"); b=$(label "$OUT/$s-b.png"); end=$(label "$OUT/$s-end.png")
  echo "$s: $a, $b, end $end"
  for l in "$a" "$b"; do case $l in app|BLACK) fail "$s shows '$l' during the splash" ;; esac; done
  case $s in logo|animated) [ "$a" = splash ] || fail "$s first shot is '$a', not the logo splash" ;; esac
  [ "$end" = app ] || fail "$s ends on '$end'"
  if [ "$s" = animated ] || [ "$s" = video ]; then
    python3 -c "from PIL import Image, ImageChops; import sys
sys.exit(ImageChops.difference(*(Image.open(f).convert('RGB') for f in sys.argv[1:])).getbbox() is None)" \
      "$OUT/$s-a.png" "$OUT/$s-b.png" || fail "$s did not move between the splash shots"
  fi
  xcrun simctl terminate "$DEV" $B 2>/dev/null
done
echo "screenshots: $OUT"
[ $FAILS = 0 ]
