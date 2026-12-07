# react-native-splashkit

**One image in, native splash screens out. CLI + TurboModule for iOS and Android, free dark mode.**

[![npm](https://img.shields.io/npm/v/react-native-splashkit)](https://www.npmjs.com/package/react-native-splashkit)
[![CI](https://github.com/StreetGUY32/react-native-splashkit/actions/workflows/ci.yml/badge.svg)](https://github.com/StreetGUY32/react-native-splashkit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platforms: iOS | Android](https://img.shields.io/badge/platforms-iOS%20%7C%20Android-lightgrey.svg)

<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-modes.png" width="640" alt="Three phone screens made by splashkit: a purple logo centred on white, the same logo on a dark background for dark mode, and a full-screen purple-to-pink image">
</p>
<p align="center"><sub>Logo mode, dark mode and full-screen mode, rendered by <code>npx react-native-splashkit preview</code>.</sub></p>

> [!WARNING]
> Pre-1.0: options and the API may change. Android is tested on an Android 15 emulator; iOS is built in CI but not yet run on a device or simulator.

You give splashkit one image and a background colour. It writes every native splash asset and setting for iOS and Android, keeps the splash on screen until your app calls `hide()`, and can bring it back with `show()`.

- **One image, every screen:** the logo is sized in dp/pt and centred, so it looks the same on phones, tablets, foldables, landscape and split-screen.
- **Sharp on Android:** an SVG logo becomes a vector drawable instead of five PNG sizes.
- **Dark mode, free.**
- **Full-screen images** on both platforms, with the platform limits explained.
- **Safe edits:** `--dry-run` shows every change, re-running changes nothing, `undo` reverts the last run, and `doctor` checks the setup in CI.
- **Bare React Native and Expo** (config plugin), sharing one generator.

| | splashkit | [react-native-bootsplash](https://github.com/zoontek/react-native-bootsplash) | [expo-splash-screen](https://docs.expo.dev/versions/latest/sdk/splash-screen/) |
|---|---|---|---|
| Image formats | PNG, JPEG, SVG | PNG, SVG | PNG |
| Dark mode | Free | Needs a paid licence key | Yes |
| Full-screen image | iOS and Android (Android: colour first, then the image) | No | iOS only (`enableFullScreenImage_legacy`, marked for removal) |

<sub>From each project's README and docs, December 2026.</sub>

## Requirements

| splashkit | React Native | Expo SDK | iOS | Android | Architecture |
|---|---|---|---|---|---|
| 0.x | 0.88 or newer | 58 or newer, with prebuild or EAS Build | 15.1 or newer | minSdk 24 or newer | New Architecture only |

The CLI needs Node.js 22 or newer. splashkit is a native module, so it doesn't run in Expo Go: use a development, preview or release build.

## Choose your setup

| Your project | Use | Why |
|---|---|---|
| Bare React Native, or Expo with `ios/` and `android/` committed | [The CLI](#quick-start-bare-react-native) | It edits the native projects you commit. |
| Expo with prebuild or EAS Build (no committed native folders) | [The config plugin](#quick-start-expo) | Prebuild regenerates `ios/` and `android/`, so the plugin applies the splash every time. |

Both run the same generator and produce the same files.

## Quick start: bare React Native

1. Install the package:

   ```sh
   npm install react-native-splashkit
   ```

2. Run the guided setup from your project root. It asks for your image and colours (and, for a full-screen splash, an optional video), saves them to `splashkit.config.json`, renders a preview, and asks before writing any native file:

   ```sh
   npx react-native-splashkit init
   ```

   <details>
   <summary>What init asks</summary>

   ```text
   ┌  Set up your splash screen
   ◇  Found ios/ and android/
   ◇  Which splash style?
   │  Logo on a colour
   ◇  Pick the logo (PNG or SVG)
   │  assets/logo.svg
   ◇  Background colour
   │  #101010
   ◇  Different look in dark mode?
   │  No
   ◆  Saved splashkit.config.json. Commit it: teammates and CI generate the same splash from it.
   ◇  Preview saved: .splashkit/preview/ (3 images)
   ◇  Open the phone preview?
   │  Yes
   ◇  Write the splash into the native projects?
   │  Yes
   ◇  Wrote 10 file(s) into the native projects
   └  Splash screen ready
   ```

   </details>

3. Install the iOS pods and rebuild the app. A JavaScript reload isn't enough, because the splash is native:

   ```sh
   cd ios && pod install && cd ..
   npx react-native run-android
   npx react-native run-ios
   ```

4. [Hide the splash](#hide-the-splash) when your first screen is ready.

Commit `splashkit.config.json`, so teammates and CI generate the same splash. After changing it, run `npx react-native-splashkit generate` to apply it.

## Quick start: Expo

1. Remove `expo-splash-screen` if your project has it. Two splash libraries would both drive the native splash, so the plugin stops with an error while it's installed:

   ```sh
   npm uninstall expo-splash-screen
   ```

2. Install the package:

   ```sh
   npx expo install react-native-splashkit
   ```

3. Add the plugin to `app.json`. It takes the same [options](#options) as `splashkit.config.json`, and reads that file if you give none:

   ```json
   {
     "expo": {
       "plugins": [
         [
           "react-native-splashkit",
           { "image": "./assets/logo.svg", "background": "#101010", "darkBackground": "#000000" }
         ]
       ]
     }
   }
   ```

   <details>
   <summary>app.config.ts</summary>

   ```ts
   import type { ExpoConfig } from 'expo/config';

   const config: ExpoConfig = {
     name: 'my-app',
     slug: 'my-app',
     plugins: [
       [
         'react-native-splashkit',
         { image: './assets/logo.svg', background: '#101010', darkBackground: '#000000' },
       ],
     ],
   };

   export default config;
   ```

   </details>

   List it after any other plugin that changes the splash.

4. Regenerate the native projects and build:

   ```sh
   npx expo prebuild --clean
   npx expo run:android
   npx expo run:ios
   ```

   EAS Build runs prebuild for you.

5. [Hide the splash](#hide-the-splash) with `hide()` where you used to call `SplashScreen.hideAsync()`.

`init` and `preview` need the `ios/` and `android/` folders, so run them after `npx expo prebuild` if you want them. `doctor` works before prebuild too.

## Hide the splash

The splash stays up until you call `hide()`. Call it once your first screen has rendered.

With React Navigation:

```tsx
import { NavigationContainer } from '@react-navigation/native';
import { hide } from 'react-native-splashkit';

export default function App() {
  return (
    <NavigationContainer onReady={() => hide({ fade: true })}>
      {/* your navigators */}
    </NavigationContainer>
  );
}
```

With Expo Router, in `app/_layout.tsx`:

```tsx
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { hide } from 'react-native-splashkit';

export default function RootLayout() {
  useEffect(() => {
    hide({ fade: true });
  }, []);
  return <Stack />;
}
```

If you load fonts or data first, call `hide()` after they're ready.

## Logo, full-screen and dark mode

**Logo mode** (the default) centres your logo on a background colour. It's the only splash that looks the same on every screen, because Android 12+ draws the splash itself: one colour and an icon inside a 192 dp circle. splashkit stops with an error if your logo is too big for that circle, and tells you the largest `logoWidth` that fits its shape.

```sh
npx react-native-splashkit generate assets/logo.svg --background "#ffffff"
```

An SVG logo becomes an Android vector drawable, so it stays sharp at every density. If the SVG uses something a vector drawable can't draw exactly (gradients, text, masks, filters, `<use>`, matrix transforms, dashed strokes or CSS `<style>`), Android gets PNGs instead and the CLI says which feature caused it. Very detailed SVGs (over 100 KB of vector paths) also get PNGs, because Android would load that vector more slowly at every launch. For PNG logos, use at least 4× the logo width (400 px for the default 100 dp).

**Full-screen mode** fills the screen with an image, cropped to fit and never stretched:

```sh
npx react-native-splashkit generate assets/splash.jpg --mode full
```

Keep important content near the centre: landscape and foldable screens crop the most. On iOS the image is the launch screen itself. On Android the system splash can only show a colour, so users see the background colour for a moment, then the image until you call `hide()`. Use at least 2000 px on the long side, or an SVG.

**Animated logo:** pass a GIF or animated WebP as the logo (logo mode only for now):

```sh
npx react-native-splashkit generate assets/logo.gif --background "#ffffff"
```

<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-animated.gif" width="512" alt="Two splash screens recorded on an Android emulator: a purple logo spinning once, and the same logo flipping once in 3D, each ending upright">
</p>

The system splash shows the first frame, then the animation plays once as soon as the app starts and stays on its last frame. `hide()` waits for the animation to finish, then hides (its promise resolves when hiding starts). Make the first frame your normal logo, so the switch is invisible.

- Up to 2 s and 60 frames, and 1 MB once splashkit has converted it to an animated WebP.
- Android 9+ and iOS play the WebP. Android 7–8.1 play a GIF copy that splashkit adds only when your `minSdkVersion` is below 28.
- When the device has animations turned off (Reduce Motion or Low Power Mode on iPhone, "Remove animations" or Battery Saver on Android), the first frame shows instead and `hide()` doesn't wait.
- `--dark-logo` can be animated too; a still logo on the other side is shown as is.
- For a full-screen animation, use a video (next section): a full-screen GIF would be several MB and slow to decode.
- Tested on Android emulators (Android 7–8.1 path included). iOS playback is written but not yet checked on a device; if iOS can't play the file, the first frame shows.

**Full-screen video:** in full mode, add `--video` with a short MP4 and pass its first frame as the image:

```sh
npx react-native-splashkit generate assets/intro-first-frame.png --mode full --video assets/intro.mp4 --background "#101010"
```

```json
{
  "mode": "full",
  "image": "assets/intro-first-frame.png",
  "video": "assets/intro.mp4",
  "background": "#101010"
}
```

<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-video.gif" width="640" alt="The same 2-second splashkit intro recorded on an Android phone emulator and a landscape tablet emulator: the logo spins in with rings rippling out and the splashkit wordmark fades in. The phone is filled edge to edge; on the tablet the video sits on the matching dark background">
</p>

The launch screen shows the image, then the video plays once over it as soon as the app starts and stays on its last frame. `hide()` waits for the end, like the animated logo. The video is always silent and never pauses music the user is playing.

- **The file is copied as-is**, no conversion and no ffmpeg needed. It must be H.264 (8-bit), up to 2 s, 1080×1920 (1920 px on the long side) and 30 fps. MP4 and MOV both work. Most editor exports (After Effects, Premiere, DaVinci, CapCut) pass; iPhone camera clips and screen recordings are usually HEVC, 60 fps or too large. When a file doesn't pass, the error includes a one-line ffmpeg command that fixes it, for example:

  ```sh
  ffmpeg -i intro.mov -vf fps=30 -c:v libx264 -crf 18 -pix_fmt yuv420p -an splash.mp4
  ```

- **Every screen shape from one video:** it fills phones (at most 20% is cropped). Tablets, unfolded foldables and landscape show the whole video (minus at most 20% per side) on the background colour. Give the video a plain background in the same colour as `background` and it looks full-screen everywhere; splashkit warns when the image's edges don't match. Keep text and logos in the middle.
- **About 1 MB is plenty** for 2 s at 1080×1920; splashkit warns above 2 MB. The video is added to the app as is.
- **The image stays instead** when animations are off (Reduce Motion, Low Power Mode or video autoplay off on iPhone; "Remove animations" or Battery Saver on Android), on low-memory Android devices, or if the video can't start within 2 s.
- **Dark mode:** `--dark-video` (`darkVideo`) plays in dark mode, with `--dark-logo` as its first frame.
- Tested on Android emulators. iOS playback is written but not yet checked on a device; if it can't play, the image shows.

**Dark mode:** add `--dark-background`, and `--dark-logo` if the logo itself changes:

```sh
npx react-native-splashkit generate assets/logo.svg --background "#ffffff" --dark-background "#101010" --dark-logo assets/logo-dark.svg
```

To see any of these without building the app, run `npx react-native-splashkit preview`. It writes phone, foldable and tablet screens to `.splashkit/preview/`, a folder that ignores itself in git.

## What splashkit changes

Every file below is either generated (splashkit owns it) or edited in one place. `--dry-run` lists the exact changes before anything is written.

| Platform | File | Change |
|---|---|---|
| Android | `res/drawable/splashkit_logo.xml`, or `res/drawable-{mdpi…xxxhdpi}/splashkit_logo.png` | Generated: the logo (vector from SVG, PNGs otherwise) |
| Android | `res/drawable-night*/splashkit_logo.*` | Generated, with a dark logo |
| Android | `res/drawable-nodpi/splashkit_image.png` (and `drawable-night-nodpi`) | Generated, in full-screen mode |
| Android | `res/values/splashkit.xml`, `res/values-night/splashkit.xml` | Generated: colours and the `Theme.Splashkit` splash theme |
| Android | `AndroidManifest.xml` | Edited: the launcher activity uses `Theme.Splashkit` |
| Android | `MainActivity.kt` | Edited: one line in `onCreate` (below) |
| iOS | `Images.xcassets/SplashkitLogo-<hash>.imageset` (full-screen mode: `SplashkitImage-<hash>`) | Generated. The name changes with the image, so iOS can't show a cached one |
| iOS | `Images.xcassets/SplashkitBackground.colorset` | Generated: background colours |
| iOS | The launch storyboard named in `Info.plist` (`LaunchScreen.storyboard`, or `SplashScreen.storyboard` in Expo) | Generated |

iOS needs no code changes. On Android, `generate` adds this line, because Android needs the splash installed before `super.onCreate`:

```diff
 override fun onCreate(savedInstanceState: Bundle?) {
+    Splashkit.install(this) // added by react-native-splashkit
     super.onCreate(savedInstanceState)
 }
```

Running `generate` again with the same input changes nothing. `undo` puts back every file the last run changed, from a copy saved in `.splashkit/last-run.json`. It only goes back one run, so commit before generating, as with any tool that edits native code. The Expo plugin doesn't keep an undo copy, because prebuild regenerates the native folders anyway.

## Commands

| Command | What it does | Writes project files? |
|---|---|---|
| `init` | Guided setup: asks, saves `splashkit.config.json`, previews, then generates after you confirm | Yes, after you confirm |
| `generate [image]` | Writes the splash from the image and flags, or from `splashkit.config.json` | Yes (with `--dry-run`: no) |
| `preview [image]` | Renders the splash to PNGs in `.splashkit/preview/` | No |
| `doctor` | Checks the setup is complete and matches the config | No |
| `undo` | Reverts the last `generate` that changed files | Yes |

All commands take `--project-root <dir>` (default: the current folder) and `--json` for machine-readable output. `npx react-native-splashkit --help` lists every option.

### init

```sh
npx react-native-splashkit init
```

With `--json` or `--dry-run`, `init` doesn't ask anything and behaves like `generate`. Without a terminal (in CI or a script), it needs an existing `splashkit.config.json`.

### generate

```sh
npx react-native-splashkit generate                          # from splashkit.config.json
npx react-native-splashkit generate assets/logo.svg --background "#101010"
npx react-native-splashkit generate assets/logo.png --background "#101010" --dry-run --json
npx react-native-splashkit generate assets/logo.gif --background "#101010"                     # animated logo
npx react-native-splashkit generate assets/first-frame.png --mode full --video assets/intro.mp4 # full-screen video
```

### preview

```sh
npx react-native-splashkit preview
```

Takes the same image, options and config as `generate`. Writes `phone`, `foldable` and `tablet` screens, plus dark versions when dark options are set.

### doctor

```sh
npx react-native-splashkit doctor
```

```text
✓ config: splashkit.config.json is valid.
✓ runtime: react-native-splashkit is installed.
✗ native-files: 1 native file(s) differ from splashkit.config.json: android/app/src/main/res/values/splashkit.xml.
    fix: npx react-native-splashkit generate
1 problem(s) found.
```

After upgrading react-native-splashkit, run `generate` once: a new version can change the generated files, and `doctor` reports them as differing until you do.

See [Check the setup in CI](#check-the-setup-in-ci) for every check.

### undo

```sh
npx react-native-splashkit undo
```

## Options

The same options work as `splashkit.config.json` keys, Expo plugin options and CLI flags. An image on the command line means a one-off run: the config file is then not read at all. Otherwise flags override the config, field by field.

| Config key / plugin option | CLI flag | Default | Description |
|---|---|---|---|
| `image` | `<image>` (argument) | Required | Logo, or the full-screen image in full mode. PNG, JPEG or SVG; a GIF or animated WebP logo [animates](#logo-full-screen-and-dark-mode). With a video, its first frame. |
| `mode` | `--mode` | `logo` | `logo`: logo centred on a colour. `full`: image fills the screen. |
| `background` | `--background` | Required in logo mode; in full mode, the image's main colour if it has no transparent pixels | Background colour: hex (`#RGB`, `#RRGGBB`) or `rgb(r, g, b)`. Splashes are opaque, so alpha (`#RRGGBBAA`, `rgba()`) is ignored with a warning. |
| `darkBackground` | `--dark-background` | Same as `background` | Background colour in dark mode. |
| `darkImage` | `--dark-logo` | Same as `image` | Logo (or full-screen image) in dark mode. |
| `logoWidth` | `--logo-width` | `100` | Logo width in dp/pt (logo mode). |
| `video` | `--video` | None | Full mode: MP4/MOV played once over the image. H.264, up to 2 s, 1080×1920, 30 fps. |
| `darkVideo` | `--dark-video` | Same as `video` | Video in dark mode (needs `video`). |
| `platforms` | `--platforms` | Whichever of `ios/` and `android/` exist | `ios` and/or `android`. In the config: `["ios", "android"]`; as a flag: `ios,android`. |

Example `splashkit.config.json`:

```json
{
  "image": "assets/logo.svg",
  "background": "#ffffff",
  "darkBackground": "#101010"
}
```

## Runtime API

```ts
import { hide, isVisible, show } from 'react-native-splashkit';
```

### hide

```ts
function hide(options?: { fade?: boolean }): Promise<void>;
```

Hides the splash. The promise resolves once hiding has **started**, not when it has finished; with `fade: true` the fade takes about 220 ms more. expo-splash-screen's `SplashScreen.hideAsync()` resolves when the splash is gone, so don't rely on that timing after migrating.

```ts
await hide({ fade: true });
```

### show

```ts
function show(): Promise<void>;
```

Covers the app with a copy of the splash again, for example before an OTA reload or a language switch. Hide it again with `hide()`. The system splash can't come back once the app is running, so this is an overlay that looks the same.

### isVisible

```ts
function isVisible(): boolean;
```

`true` while the splash or its overlay is on screen.

### Testing with Jest

The module is native, so mock it in tests:

```ts
jest.mock('react-native-splashkit', () => ({
  hide: jest.fn(() => Promise.resolve()),
  show: jest.fn(() => Promise.resolve()),
  isVisible: jest.fn(() => false),
}));
```

## Check the setup in CI

`doctor` changes nothing. It checks:

| Check | What it verifies | Fix |
|---|---|---|
| `config` | `splashkit.config.json`, or the plugin options in `app.json`, is valid | Fix the reported key, or run `init` |
| `conflict` | `expo-splash-screen`, `react-native-bootsplash` and `react-native-splash-screen` aren't installed | Remove the other library |
| `runtime` | `react-native-splashkit` is installed in the project | `npm install react-native-splashkit` |
| `native-files` | The native files match the config, so a changed image or colour that was never regenerated shows up | `generate` |
| `android`, `ios` | Each native folder has an app splashkit can use; without a config, also that `generate` has run | Fix the project, or `generate` |
| `expo-plugin` | Expo apps without native folders list the plugin in `app.json` | Add the plugin |

Low-resolution images and similar issues show up as warnings, which don't fail the run.

A GitHub Actions step:

```yaml
- name: Check the splash screen
  run: npx react-native-splashkit doctor
```

With `--json`, every command prints one JSON object. For `doctor`:

```json
{
  "ok": false,
  "command": "doctor",
  "checks": [
    { "id": "config", "status": "ok", "message": "splashkit.config.json is valid." },
    {
      "id": "native-files",
      "status": "fail",
      "message": "1 native file(s) differ from splashkit.config.json: android/app/src/main/res/values/splashkit.xml.",
      "fix": "npx react-native-splashkit generate"
    }
  ]
}
```

The JSON output may still change before 1.0.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | Bad input: a missing or unreadable image, or an invalid colour, flag or config |
| 2 | The project isn't as expected: no iOS or Android app found, or a file splashkit needs to edit is missing |
| 3 | Internal error ([please report it](https://github.com/StreetGUY32/react-native-splashkit/issues)) |
| 4 | `doctor` found problems |

## Tested launch paths

The Android launch matrix (`example/launch-matrix/run.sh`) is run by hand before each release on Android 15 emulators (release build): Pixel 7a, Pixel Fold and Pixel Tablet. Pass means the splash shows without black frames, the logo stays centred, and the splash hands over to the app.

| Launch path | Android |
|---|---|
| Cold start | pass |
| Hot start (app in the background) | pass, no splash (Android shows none) |
| Warm start (activity recreated, process alive) | pass, no splash flash |
| Deep link, cold | pass |
| Opened from a notification | pass; Android 13+ shows only the background colour for about 1 s first (the system asks for that style) |
| Opened by another app (e.g. Settings) | pass, logo from the start |
| Cold start while the device is locked | pass |
| Restore after process death (from recents) | pass |
| Leave and come back during the splash | pass |
| Rotate during the splash | pass |
| Activity recreated during the splash | pass, splash stays up |
| Dark mode switched during the splash | pass, colours follow |
| Foldable: cold start folded and unfolded | pass |
| Foldable: fold or unfold during the splash | pass; the screen goes black for under a second while the phone switches displays, as for every app |
| Foldable: half-open (book posture) | pass, the logo moves to the middle of one side, off the hinge |
| Foldable: opened flat during the splash | pass, the logo moves back to the centre |
| Tablet: cold start landscape and portrait, rotate | pass |

iOS hasn't been run on a device or simulator yet. OTA reload, Expo Router and split screen are not in the matrix yet.

## Platform limits

- **Android 12+ draws the splash itself:** one solid colour and an icon masked to a 192 dp circle. A full-screen image can't be the system splash, only a second stage after it.
- **iOS caches the launch screen.** splashkit renames its assets on every change so a fresh install shows the new splash, but an installed app can keep showing the old one until it's deleted and reinstalled.
- **Test on a release build.** Debug builds load JavaScript slowly, so the splash timing isn't what users see.
- **Foldables:** on a half-open foldable (or a dual-screen phone), splashkit moves the logo to the middle of one side, so the hinge doesn't cut through it: the top half for a horizontal hinge, the left half (right in right-to-left languages) for a vertical one. The system splash before it is drawn by the OS and stays centred, so the logo moves once the app starts. A full-screen image or video stays full screen.

## Troubleshooting

Run `npx react-native-splashkit doctor` first: most setup problems show up there with a fix.

### iOS still shows the old splash

iOS caches launch screens per install. Delete the app from the device or simulator, then build and install it again.

### Nothing changed after editing splashkit.config.json

Run `npx react-native-splashkit generate`, then rebuild the app. A JavaScript reload doesn't update a native splash. In Expo, run `npx expo prebuild --clean`.

### Prebuild stops: expo-splash-screen is installed

Run `npm uninstall expo-splash-screen`, delete its entry from `expo.plugins`, and replace `SplashScreen.hideAsync()` with `hide()`.

### The logo doesn't fit Android's splash circle

Android 12+ masks the splash icon to a 192 dp circle. The error gives the largest `logoWidth` that fits your logo's shape; set it in the config or pass `--logo-width`.

### The Android logo is blurry

Use an SVG logo, which becomes a vector drawable. If the CLI warns `SVG_NOT_VECTOR`, the SVG uses a feature a vector drawable can't draw, or is too detailed to load fast: simplify it (for example, flatten gradients or reduce the path count), or use a PNG at least 4× the logo width.

### The splash never goes away

Call `hide()` once your first screen has rendered (see [Hide the splash](#hide-the-splash)). If the package isn't installed in the app, `doctor` says so.

## Migrating from other libraries

### From expo-splash-screen

1. Run `npm uninstall expo-splash-screen` and remove `expo-splash-screen` from `expo.plugins`.
2. Move its settings into the [plugin options](#options): `backgroundColor` becomes `background`, `image` stays `image`, `imageWidth` becomes `logoWidth`, and the dark background becomes `darkBackground`.
3. Replace `SplashScreen.hideAsync()` with `hide()`, and remove `SplashScreen.preventAutoHideAsync()`: the splash stays up until `hide()` anyway.
4. Run `npx expo prebuild --clean`.

### From react-native-bootsplash

1. Remove `RNBootSplash.init(this, R.style.BootTheme)` from `MainActivity` and `RNBootSplash.initWithStoryboard(…)` from `AppDelegate` or `SceneDelegate`, then run `npm uninstall react-native-bootsplash`. Delete its generated assets (by default in `assets/bootsplash`) once you no longer need them.
2. Run `npx react-native-splashkit init` with the same logo file.
3. Replace `BootSplash.hide({ fade: true })` with `hide({ fade: true })`, and `BootSplash.isVisible()` with `isVisible()`.

### From react-native-splash-screen

1. Remove `SplashScreen.show(this)` from `MainActivity` and `[RNSplashScreen show]` from `AppDelegate`, then run `npm uninstall react-native-splash-screen`.
2. Run `npx react-native-splashkit init`.
3. Replace `SplashScreen.hide()` with `hide()`.

## Using with AI agents

Every command runs without prompts when given `--json`, so coding agents can use them:

```sh
npx react-native-splashkit generate --dry-run --json   # see what would change
npx react-native-splashkit generate --json
npx react-native-splashkit doctor --json
```

Keep the inputs in `splashkit.config.json`, so an agent doesn't need to remember flags.

The repo ships an [Agent Skill](skills/react-native-splashkit/SKILL.md) that teaches coding agents the setup, the commands and the common problems. Install it with:

```sh
npx skills add StreetGUY32/react-native-splashkit
```

## Contributing

Bug reports and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
