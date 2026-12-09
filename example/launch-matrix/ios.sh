#!/bin/bash
# iOS launch check on a simulator. For each splash style it generates the example's splash, builds a
# Release app for the simulator (JS bundled, no Metro), installs it fresh (iOS caches launch screens) and
# records two cold launches: the first after install and a normal one. Each must reach the splash (at most
# 1.5 s of black before it: the simulator's launch zoom), then never go black, never show the bare
# background (the logo gone) for more than 0.3 s, end on the app (the example hides after 4 s) and not
# return to the splash. Animated styles: 2+ splash frames that differ.
# Needs: macOS with Xcode 26 and an iOS simulator runtime, pods installed, the built CLI, ffmpeg,
# python3 with Pillow.
# stock = React Native's own launch screen (no splashkit storyboard), a baseline: only reports whether the
# launch goes black, never fails. Shots go to $OUT.
# Usage: example/launch-matrix/ios.sh [style...]   (default: logo animated full video stock)
set -u
STYLES=${*:-logo animated full video stock}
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

# check style name: launch cold while recording the screen (screenshots take seconds each on CI), split the
# recording into frames at 10 fps and check the timeline.
check() {
  local s=$1 n=$2 rec
  rm -rf "$OUT/$n"; mkdir -p "$OUT/$n"
  xcrun simctl io "$DEV" recordVideo --codec h264 --force "$OUT/$n.mp4" 2>/dev/null & rec=$!
  sleep 3; xcrun simctl launch "$DEV" $B >/dev/null; sleep 12
  kill -INT $rec; wait $rec
  ffmpeg -loglevel error -i "$OUT/$n.mp4" -vf fps=10 "$OUT/$n/%04d.png" || { echo "  $n: no frames"; return 1; }
  shot "$OUT/$n-end.png" # the recorder only writes frames on change, so the tail can be missing
  xcrun simctl terminate "$DEV" $B 2>/dev/null; sleep 2
  python3 - "$OUT" "$s" "$n" <<'EOF'
import glob, subprocess, sys
from PIL import Image, ImageChops
out, s, n = sys.argv[1:]
shots = sorted(glob.glob(f'{out}/{n}/*.png')) + [f'{out}/{n}-end.png']
labels = [subprocess.run(['python3', 'launch-matrix/classify.py', '--one', f], capture_output=True, text=True).stdout.strip() for f in shots]
runs = []  # run-length timeline; simctl recording timestamps drift, so the seconds are rough (order is right)
for i, l in enumerate(labels[:-1]):
    if runs and runs[-1][0] == l: runs[-1][2] = i
    else: runs.append([l, i, i])
print(f'{n}: ' + ' | '.join(f'{l} {x/10:.1f}-{(y+1)/10:.1f}s' for l, x, y in runs) + f' || end: {labels[-1]}')
if s == 'stock':  # white like the app, so only black frames mean anything here
    print(f'{n}: ' + ('black during launch' if 'BLACK' in labels else 'no black frames'))
    sys.exit(0)
bad = []
# Before the splash: home screen, then the launch zoom, which the simulator draws black even for React
# Native's own launch screen (see the stock baseline). Allow up to 1.5 s of black there.
start = next((i for i, l in enumerate(labels) if l == 'splash'), None)
if start is None:
    print('  no splash'); sys.exit(1)
if labels[:start].count('BLACK') > 15: bad.append(f"{labels[:start].count('BLACK') / 10:.1f} s black before the splash")
shots, labels = shots[start:], labels[start:]
first_app = labels.index('app') if 'app' in labels else len(labels)
if 'BLACK' in labels: bad.append('black screen after the splash appeared')
if labels[:first_app].count('bg') > 3: bad.append(f"{labels[:first_app].count('bg') / 10:.1f} s background without the splash image")
if labels[-1] != 'app': bad.append(f'ends on {labels[-1]}')
if any(l != 'app' for l in labels[first_app:]): bad.append('splash came back after the app')
if s in ('animated', 'video'):
    im = [Image.open(f).convert('RGB') for f, l in zip(shots[:first_app], labels[:first_app]) if l == 'splash']
    if len(im) < 2 or all(ImageChops.difference(im[0], i).getbbox() is None for i in im[1:]):
        bad.append('no movement during the splash (needs 2+ splash frames that differ)')
if bad: print('  ' + '; '.join(bad))
sys.exit(1 if bad else 0)
EOF
}

for s in $STYLES; do
  case $s in
    logo)     gen assets/logo.svg ;;
    animated) gen assets/logo-animated.gif ;;
    full)     gen assets/intro-first-frame.png --mode full ;;
    video)    gen assets/intro-first-frame.png --mode full --video assets/intro.mp4 ;;
    stock)    gen assets/logo.svg; cp launch-matrix/stock-LaunchScreen.storyboard ios/SplashkitExample/LaunchScreen.storyboard ;;
    *) echo "unknown style $s"; exit 2 ;;
  esac
  xcodebuild -workspace ios/SplashkitExample.xcworkspace -scheme SplashkitExample -configuration Release \
    -sdk iphonesimulator -destination "generic/platform=iOS Simulator" -derivedDataPath ios/build \
    CODE_SIGNING_ALLOWED=NO -quiet build >"$OUT/$s-build.log" 2>&1 || { fail "$s build (see $s-build.log)"; continue; }
  # The simulator's recorder sometimes starts late or drops frames under load (seen on first launches), so
  # a failed launch is recorded once more; a real bug fails both times.
  # ponytail: one retry, a flaky recorder twice in a row still fails the run
  reinstall() { xcrun simctl uninstall "$DEV" $B 2>/dev/null; xcrun simctl install "$DEV" "$APP"; }
  reinstall
  check "$s" "$s-first" || { echo "  $s-first: retrying once"; reinstall; check "$s" "$s-first" || fail "$s-first (timeline above)"; }
  check "$s" "$s" || { echo "  $s: retrying once"; check "$s" "$s" || fail "$s (timeline above)"; }
done
echo "screenshots: $OUT"
[ $FAILS = 0 ]
