#!/usr/bin/env bash
# Release build with R8 + resource shrinking must keep the resources splashkit looks up by name.
# Rewrites the example's splash in full-screen video mode; restores it on exit.
set -euo pipefail
cd "$(dirname "$0")"

res=android/app/src/main/res
[ -z "$(git status --porcelain -- $res)" ] || { echo "commit or stash $res first" >&2; exit 1; }
trap 'git checkout -q -- $res && git clean -qfd -- $res' EXIT

(cd .. && yarn tsc -p cli)
node ../lib/cli/index.js generate assets/intro-first-frame.png --mode full \
  --video assets/intro.mp4 --background '#101010' --platforms android
(cd android && ./gradlew :app:assembleRelease -Pshrink=true "$@")

aapt2=$(ls "${ANDROID_HOME:?}"/build-tools/*/aapt2 | sort -V | tail -1)
table=$("$aapt2" dump resources android/app/build/outputs/apk/release/app-release.apk)
for name in drawable/splashkit_image raw/splashkit_video color/splashkit_background; do
  grep -q "$name\$" <<<"$table" || { echo "FAIL: $name was stripped" >&2; exit 1; }
done
echo "OK: splash resources survive shrinking"
