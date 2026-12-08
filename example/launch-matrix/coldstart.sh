#!/bin/bash
# Cold-start cost per splash mode. For each mode it generates the example's splash, builds a release with
# no hold (hide() right after the first render), installs it and launches it cold N times, then prints
# medians in ms from the launch intent:
#   first  = first frame drawn (am start -W TotalTime, the system splash)
#   ready  = app ready (first useEffect ran: JS loaded and rendered)
#   hidden = hide() resolved (hiding starts); hidden - ready = how long hide() waited for the animation
# ready going up from the still mode = decoding the animation slowed the app's own start.
# Needs: one device or emulator, adb, ffmpeg (video720), the built CLI (yarn prepare), python3. Restores App.tsx and the
# still logo on exit. Usage: example/launch-matrix/coldstart.sh [runs] [mode...]   (default 10, all modes)
set -eu
N=${1:-10}; shift || true
MODES=${*:-still animated flip rotating video video720}
P=splashkit.example; A=$P/.MainActivity
EX=$(cd "$(dirname "$0")/.." && pwd); cd "$EX"
OUT=${OUT:-${TMPDIR:-/tmp}/splashkit-coldstart}; mkdir -p "$OUT"
gen() { node ../lib/cli/index.js generate "$@" --background "#101010" --dark-background "#000000" >/dev/null; }
cp src/App.tsx "$OUT/App.tsx"
trap 'rc=$?; cp "$OUT/App.tsx" src/App.tsx; gen assets/logo.svg; exit $rc' EXIT
perl -pi -e 's/const HOLD_MS = 4000/const HOLD_MS = 0/' src/App.tsx

launch() { # prints: first ready hidden
  adb shell am force-stop $P; adb shell input keyevent KEYCODE_HOME; sleep 2; adb logcat -c
  local first; first=$(adb shell am start -W -n $A | awk '/TotalTime/ {print $2}')
  for _ in $(seq 40); do adb logcat -d -s ReactNativeJS:I | grep -q 'splashkit-bench hidden' && break; sleep 0.5; done
  adb logcat -d -v epoch ActivityTaskManager:I ReactNativeJS:I '*:S' | awk -v f="$first" '
    /START u0/ && /splashkit.example/ && !s { s = $1 }
    /splashkit-bench ready/ { r = $1 } /splashkit-bench hidden/ { h = $1 }
    END { if (!s || !r || !h) { print "missing log lines" > "/dev/stderr"; exit 1 }
          printf "%d %d %d\n", f, (r - s) * 1000, (h - s) * 1000 }'
}

for m in $MODES; do
  case $m in
    still)    gen assets/logo.svg ;;
    animated) gen assets/logo-animated.gif ;;
    flip)     gen assets/logo-flip.gif ;;
    rotating) gen assets/logo-rotating.gif ;;
    video)    gen assets/intro-first-frame.png --mode full --video assets/intro.mp4 ;;
    video720) # same clip at 720×1280: does a smaller video decode faster?
              ffmpeg -loglevel error -y -i assets/intro.mp4 -vf scale=720:1280 -c:v libx264 -profile:v high \
                -pix_fmt yuv420p -an -movflags +faststart "$OUT/intro-720.mp4"
              gen assets/intro-first-frame.png --mode full --video "$OUT/intro-720.mp4" ;;
    *) echo "unknown mode $m"; exit 2 ;;
  esac
  (cd android && ./gradlew assembleRelease -q >/dev/null)
  apk=android/app/build/outputs/apk/release/app-release.apk # ponytail: one retry, a busy emulator drops the stream
  adb install -r $apk >/dev/null || { sleep 5; adb install -r $apk >/dev/null; }
  launch &>/dev/null || true; launch &>/dev/null || true # warm-up: dexopt after install stretches the first launches
  : > "$OUT/$m.txt"; for _ in $(seq "$N"); do launch >> "$OUT/$m.txt" || echo "$m: a launch was skipped"; done
done

python3 - "$OUT" $MODES <<'EOF'
import statistics, sys
out, modes = sys.argv[1], sys.argv[2:]
print(f"{'mode':10}{'first':>8}{'ready':>8}{'hidden':>8}{'waited':>8}   (median ms, runs)")
for m in modes:
    rows = [list(map(int, l.split())) for l in open(f"{out}/{m}.txt") if l.strip()]
    f, r, h = (statistics.median(c) for c in zip(*rows))
    w = statistics.median(row[2] - row[1] for row in rows)
    print(f"{m:10}{f:8.0f}{r:8.0f}{h:8.0f}{w:8.0f}   ({len(rows)})")
EOF
