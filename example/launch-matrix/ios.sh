#!/bin/bash
# iOS launch check on a simulator. For each splash style it generates the example's splash, builds a
# Release app for the simulator (JS bundled, no Metro), installs it fresh (iOS caches launch screens) and
# launches it cold, taking screenshots in a loop for 9 s. The timeline must start on the splash (the logo
# splash for logo styles), never go black, end on the app (the example hides after 4 s) and not return to
# the splash. Animated styles: 2+ splash shots that differ.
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
now() { perl -MTime::HiRes=time -e 'printf "%.2f", time'; }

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
  # simctl screenshots take a while on CI, so shoot in a loop and note each shot's time since launch.
  t0=$(now); xcrun simctl launch "$DEV" $B >/dev/null
  while :; do t=$(now); dt=$(awk "BEGIN { printf \"%.2f\", $t - $t0 }"); shot "$OUT/$s-$dt.png"
    awk "BEGIN { exit !($dt > 9) }" && break; done
  python3 - "$OUT" "$s" <<'EOF' || fail "$s (timeline above)"
import glob, os, subprocess, sys
from PIL import Image, ImageChops
out, s = sys.argv[1:]
shots = sorted(glob.glob(f'{out}/{s}-[0-9]*.png'), key=lambda f: float(f.rsplit('-', 1)[1][:-4]))
labels = [subprocess.run(['python3', 'launch-matrix/classify.py', '--one', f], capture_output=True, text=True).stdout.strip() for f in shots]
print(f'{s}: ' + ', '.join(f"{l} {f.rsplit('-', 1)[1][:-4]}s" for f, l in zip(shots, labels)))
bad = []
first_app = labels.index('app') if 'app' in labels else len(labels)
splash = [f for f, l in zip(shots[:first_app], labels[:first_app])]
if not splash: bad.append('no splash before the app')
if 'BLACK' in labels: bad.append('black screen')
if s in ('logo', 'animated') and labels[0] != 'splash': bad.append(f'first shot is {labels[0]}, not the logo splash')
if labels[-1] != 'app': bad.append(f'ends on {labels[-1]}')
if 'app' in labels and any(l != 'app' for l in labels[first_app:]): bad.append('splash came back after the app')
if s in ('animated', 'video'):
    im = [Image.open(f).convert('RGB') for f in splash]
    if len(im) < 2 or all(ImageChops.difference(im[0], i).getbbox() is None for i in im[1:]):
        bad.append('no movement during the splash (needs 2+ splash shots that differ)')
if bad: print('  ' + '; '.join(bad))
sys.exit(1 if bad else 0)
EOF
  xcrun simctl terminate "$DEV" $B 2>/dev/null
done
echo "screenshots: $OUT"
[ $FAILS = 0 ]
