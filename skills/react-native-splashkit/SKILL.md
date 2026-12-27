---
name: react-native-splashkit
description: Sets up, changes and checks native splash screens in React Native and Expo apps with react-native-splashkit. Use when adding or replacing a splash screen or launch screen, changing its logo, colours, dark mode, full-screen image, animated logo or splash video, migrating from expo-splash-screen, react-native-bootsplash or react-native-splash-screen, hiding the splash after the first screen renders, or fixing a splash that is stale, blurry, cropped or never goes away.
license: MIT
compatibility: React Native 0.88+ (New Architecture), Expo SDK 58+ with prebuild or EAS Build, Node.js 22+.
---

# react-native-splashkit

One image becomes every native splash file for iOS and Android. A CLI writes them for bare React Native; an Expo config plugin writes them during prebuild. The app calls `hide()` when its first screen is ready.

## 1. Pick the path

- `ios/` and `android/` are committed (bare React Native, or Expo without prebuild): use the **CLI**, steps 2–4.
- Expo with prebuild or EAS Build (native folders not committed): use the **plugin**, step 5.

Never hand-edit the generated storyboard, drawables, `Theme.Splashkit` or the `Splashkit.install(this)` line. Change the options and generate again.

## 2. Install

```sh
npm install react-native-splashkit
```

## 3. Write the config, preview, generate

Create `splashkit.config.json` in the project root (don't run `init`: it is interactive):

```json
{ "image": "assets/logo.svg", "background": "#ffffff", "darkBackground": "#101010" }
```

Keys: `image` (required; PNG, JPEG or SVG; a GIF/WebP logo animates), `mode` (`logo` default, or `full`), `background` (required in logo mode; hex or `rgb()`), `darkBackground`, `darkImage`, `logoWidth` (dp, default 100), `platforms` (`["ios", "android"]`), `video` and `darkVideo` (full mode only: H.264 MP4/MOV, up to 2 s, 1080×1920, 30 fps; `image` is its first frame).

```sh
npx react-native-splashkit preview --json          # PNGs in .splashkit/preview/; open phone-light.png to check
npx react-native-splashkit generate --dry-run --json
npx react-native-splashkit generate --json
```

Every command prints one JSON object with `--json`. On failure it has `error.code`, `error.message` and `error.hint`; follow the hint. Warnings (`warnings[]`) don't stop the run.

## 4. Rebuild

A JavaScript reload doesn't update a native splash:

```sh
cd ios && pod install && cd ..
npx react-native run-android   # or run-ios
```

Then go to step 6.

## 5. Expo plugin

```sh
npm uninstall expo-splash-screen          # if present; the plugin refuses to run with it
npx expo install react-native-splashkit
```

Add to `expo.plugins` in `app.json` (same keys as the config file), after any other plugin that changes the splash:

```json
["react-native-splashkit", { "image": "./assets/logo.svg", "background": "#ffffff", "darkBackground": "#101010" }]
```

```sh
npx expo prebuild --clean
```

Replace `SplashScreen.hideAsync()` with `hide()` and delete `SplashScreen.preventAutoHideAsync()`.

## 6. Hide the splash

The splash stays up until `hide()` runs. Call it once the first screen has rendered, after fonts or data it waits for, and also when loading fails (on Android a failed `Image` sends only `onError`, not `onLoadEnd`):

```tsx
import { hide } from 'react-native-splashkit';

<NavigationContainer onReady={() => hide({ fade: true })}>
```

With Expo Router, call `hide({ fade: true })` in a `useEffect` in `app/_layout.tsx`. `hide()` resolves when hiding starts; the fade ends about 220 ms later. `show()` brings back a copy of the splash (e.g. before an OTA reload); `isVisible()` returns whether it is up.

## 7. Verify

```sh
npx react-native-splashkit doctor --json
```

Exit code 0: fine. Exit code 4: read `checks[]` and apply each failed check's `fix`. Other codes: 1 bad input, 2 project not as expected, 3 internal error.

## Gotchas

- Android 12+ masks the icon to a 192 dp circle. If generate fails with `LOGO_TOO_LARGE_FOR_ANDROID`, set `logoWidth` to the value in the hint.
- `SVG_NOT_VECTOR` warning: Android got PNGs because the SVG uses gradients, text, masks or similar, or is so detailed (over 100 KB as a vector drawable) that PNGs load faster. That is fine; simplify the SVG only if the user wants a vector.
- Full mode (`"mode": "full"`): Android shows the background colour first, then the image. Expect the `ANDROID_TWO_STAGE` warning.
- Video errors (`VIDEO_*`) carry a one-line ffmpeg fix in the hint: run it if ffmpeg is installed, or show it to the user. Never re-encode a video the user didn't ask to change.
- iOS caches launch screens: delete the app and reinstall to see a new splash.
- Not available in Expo Go; use a development or release build.
- Android status bar icons follow the splash background until the app sets its own `StatusBar` style. An always-dark app with a light splash needs `barStyle="light-content"` or `android:windowLightStatusBar` `false` in its theme.
- `undo` reverts only the last `generate`. Prefer committing before generating.

## Migrating from another splash library

Remove the old library's native lines and package first: `RNBootSplash.init(...)` in `MainActivity` and `RNBootSplash.initWithStoryboard(...)` in `AppDelegate`/`SceneDelegate` (react-native-bootsplash), or `SplashScreen.show(this)` and `[RNSplashScreen show]` (react-native-splash-screen). Then follow steps 2–4 and replace its `hide` call with `hide()` from `react-native-splashkit`.
