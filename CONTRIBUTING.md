# Contributing to react-native-splashkit

Thanks for helping. Bug reports, device-specific fixes, generator improvements and docs fixes are all welcome.

## Before you start

- **Bugs and small fixes:** open a PR directly, or an issue first if you're not sure it's a bug.
- **New features or generator options:** start a [discussion](https://github.com/StreetGUY32/react-native-splashkit/discussions/new?category=ideas) or issue first so we can agree on the approach before you spend time on it.
- **Security issues:** don't open a public issue. See [SECURITY.md](SECURITY.md).

By contributing you agree that your work is released under the [MIT License](LICENSE), and you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

Requirements: Node 24 (see `.nvmrc`), Yarn 4 (via Corepack), Xcode 26+ with CocoaPods for iOS, Android Studio with JDK 17 for Android.

```sh
git clone https://github.com/StreetGUY32/react-native-splashkit.git
cd react-native-splashkit
corepack enable
yarn
```

This is a Yarn workspaces monorepo: the library at the root, and an example app in `example/` that uses the library source directly. Changes to JS/TS show up in the example app without a rebuild; native changes in `ios/` or `android/` need the example app rebuilt.

Useful commands:

| Command | What it does |
| --- | --- |
| `yarn example start` | Start Metro for the example app |
| `yarn example ios` | Build and run the example app on iOS |
| `yarn example android` | Build and run the example app on Android |
| `yarn typecheck` | TypeScript check |
| `yarn lint` | ESLint (`yarn lint --fix` to fix formatting) |
| `yarn test` | Jest tests |
| `yarn prepare` | Build the package into `lib/` |

To edit native code, open `example/ios/SplashkitExample.xcworkspace` in Xcode (library code is under `Pods > Development Pods > react-native-splashkit`) or `example/android` in Android Studio (library code is under `react-native-splashkit`).

## How the code is organized

- **JS API and TurboModule spec** live in `src/`. The spec (`NativeSplashkit.ts`) is the only contract with native code; codegen builds the bindings from it.
- **Native runtime:** `ios/` (Obj-C++) and `android/` (Kotlin). It only shows, holds and hides the splash. It never generates assets.
- **The generator** (CLI and Expo plugin) shares one core that returns plain results; the CLI and the plugin only print or apply them. The same input must always produce the same files.
- Prefer the standard library and what's already installed. New dependencies need a reason in the PR.

### Project layout

```
src/          JS API and TurboModule spec (NativeSplashkit.ts)
cli/          generator: CLI commands, Expo plugin, doctor, preview
ios/          iOS runtime (Obj-C++)
android/      Android runtime (Kotlin)
example/      example app used for every device test
.github/      CI, release workflow, issue and PR templates
```

### Roadmap

1. Generator: one image to every iOS and Android asset, with dark mode, `--dry-run`, `--json` and `undo`.
2. Native runtime: hold until `hide()`, fade, `show()`, fold/unfold handling.
3. Launch-path test matrix across cold, warm, notification, deep link, locked device, OTA reload and foldables.
4. Expo config plugin and a `doctor` command.
5. Full-screen image mode (with its platform limits), migration from other splash packages, and v1.0.

## Rules for code that writes into people's projects

The generator edits other people's iOS and Android projects. A bug here breaks their build, so these rules are strict:

- **Only touch files inside the project root it was pointed at.** Resolve every path and reject anything outside it, including through symlinks.
- **Re-running is a no-op.** Edits are tagged so a second run with the same input changes nothing and reports "unchanged".
- **Never rewrite what you don't own.** Insert or replace only the tagged blocks; leave the rest of an XML, plist or storyboard file byte-for-byte as it was.
- **Every change is reversible.** `--dry-run` must show exactly what `generate` would write, and `undo` must restore it.
- **No prompts without a TTY, no network calls.** Coding agents and CI run the CLI too.
- **Tests use fixture projects in temp folders**, never a real app.

## Screenshots

For anything visible on a device, add before/after screenshots or a short recording, with the device model and OS version (and folded/unfolded for foldables). Use the example app, not a client's app.

## Commits

Short, imperative messages in [Conventional Commits](https://www.conventionalcommits.org) style. A pre-commit hook (lefthook + commitlint) checks them:

```
feat: generate vector drawables from SVG input
fix: keep the splash up after a notification cold start
perf: resize density buckets in parallel
docs: explain the Android 12 icon circle
```

Keep each commit focused on one change. Describe what changes for the user, not how you got there.

## Pull requests

1. Fork the repo and create a branch from `main` (`feat/svg-vector`, `fix/notification-launch`).
2. Make your change, with a test for anything with logic in it (image fitting, a native-file edit, a path check).
3. Run `yarn lint`, `yarn typecheck` and `yarn test` and make sure they pass.
4. For native changes, run the launch matrix (below) and check iOS by hand.
5. Update `README.md` or the matching page in `guide/` if you changed what users do or see.
6. Open the PR and fill in the template.

A maintainer will review it, usually within a few days. Expect questions on anything that writes into user projects; that's normal, not a sign of a problem with your PR.

## Launch matrix

`example/launch-matrix/run.sh` checks the Android splash on each way an app can start: cold, hot, warm (activity recreated, process alive), deep link, notification, opened by another app, locked device, restore after process death, leaving during the splash, rotation, activity recreate and a dark mode switch while the splash is up. It records the screen and prints what was showing frame by frame.

1. Start an emulator, then `cd example/android && ./gradlew assembleRelease && adb install -r app/build/outputs/apk/release/app-release.apk`.
2. `example/launch-matrix/run.sh` (or name cases: `run.sh cold deeplink`). Needs ffmpeg and Python with Pillow.
3. Pass: no `BLACK`, every case ends on `app`, and `darkswitch` shows the background change colour. `bg` (colour without the logo) is expected only on `notification`, for about 1 s.
4. Foldable and tablet: create AVDs from the API 35 image (`avdmanager create avd -n Pixel_Fold -d pixel_fold ...`, same with `pixel_tablet`), then run `run.sh foldable` or `run.sh largescreen`. Logo centre offsets should be within 2 px; half-open (`halfopen`, `posture`) expects the logo a quarter of the screen width left of centre (the middle of the left pane), within 8 px. Run `posture` with the still logo. A short `BLACK` during fold/unfold is the system switching displays (the home screen does the same).

5. Animated logo: from `example/`, run `node ../lib/cli/index.js generate assets/logo-animated.gif --background "#101010" --dark-background "#000000"` (a pulse; `logo-rotating.gif` spins flat, `logo-flip.gif` flips in 3D), rebuild and install, then `run.sh animation`: the logo must move during the splash and the splash must end on the app. Regenerate with `assets/logo.svg` afterwards (the example ships the still logo).
5b. Real phone: connect it with USB or wireless debugging and set `ANDROID_SERIAL` if more than one device shows in `adb devices`. Everything runs the same, with two exceptions: `locked` needs a phone without a lock code (adb can't get past one), and `notification` fails on phones whose notification filter hides the test notification. The matrix changes rotation, font size and dark mode while it runs and sets them back to Android's defaults, so note your own values first.
6. Full-screen video: from `example/`, run `node ../lib/cli/index.js generate assets/intro-first-frame.png --mode full --video assets/intro.mp4 --background "#101010"`, rebuild and install, then `run.sh video` on a phone, `run.sh foldable` and `run.sh largescreen`: the image shows, the video plays over it with no black frame (Android shows the background colour alone until the app process starts), and it ends on the app. On the foldable and tablet the video sits on the background colour. Regenerate with `assets/logo.svg` afterwards.

### In CI

The `launch-android` job runs `example/launch-matrix/android.sh` on every pull request: the phone cases above on Android 17, plus the animated logo, the video and the status bar icons, then a short set on Android 7. The recordings are in the `android-launch` artifact. Foldables, tablets and real phones are still checked by hand.

### iOS

`example/launch-matrix/ios.sh` runs in CI on every pull request (the `launch-ios` job) and uploads the screen recordings as the `ios-launch` artifact. To run it locally you need Xcode 26 with an iOS simulator, CocoaPods installed in `example/ios`, ffmpeg and Python with Pillow; then `yarn prepare` and `example/launch-matrix/ios.sh` (or name styles: `ios.sh animated video`). It prints a timeline per launch, for example `logo: ... | splash 3.2-7.0s | app 7.1-15.0s || end: app`. The seconds are rough (the simulator's recording timestamps drift); the order is what's checked.

Not covered yet: OTA reload, Expo Router, split screen.

## Releases

Maintainers only. Versions follow [Semantic Versioning](https://semver.org). [release-it](https://github.com/release-it/release-it) bumps the version from the conventional commits, updates `CHANGELOG.md`, commits, tags and pushes:

```sh
yarn release                      # stable, e.g. 0.3.0
yarn release --preRelease=beta    # pre-release, e.g. 0.3.0-beta.0
```

Pushing the `v*` tag runs `.github/workflows/release.yml`, which tests, builds and **stages** the version on npm with provenance (trusted publishing, no token), then creates the GitHub release. The maintainer then approves the staged version with 2FA on npmjs.com or with `npm stage approve <id>`; only then is it live. Pre-releases go to the `next` dist-tag. Apart from the very first version (which creates the package on npm), nobody publishes from a laptop.
