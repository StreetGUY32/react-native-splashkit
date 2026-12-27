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
<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-animated.gif" height="300" alt="An animated logo splash recorded on an Android emulator: a purple logo spinning once, then flipping once in 3D">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-video.gif" height="300" alt="A 2-second full-screen video splash recorded on an Android phone and a landscape tablet: the logo spins in with rings rippling out and the splashkit wordmark fades in">
</p>
<p align="center"><sub>Animated logo and full-screen video, recorded on Android emulators.</sub></p>
<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-ios.gif" height="300" alt="Three splash screens recorded on an iPhone simulator, side by side: a still purple logo, the same logo pulsing once and holding, and the full-screen video with the splashkit wordmark fading in; all three then hand over to the example app">
</p>
<p align="center"><sub>Logo, animated logo and full-screen video on an iPhone 17 simulator, recorded in CI.</sub></p>

> [!WARNING]
> Pre-1.0: options and the API may change. Android is tested on Android 15 emulators, plus cold starts on a budget Android 11 phone; iOS is tested on an iPhone simulator in CI on every pull request. It has not been tested on a real iPhone yet.

You give splashkit one image and a background colour. It writes every native splash asset and setting for iOS and Android, keeps the splash on screen until your app calls `hide()`, and can bring it back with `show()`.

- **One image, every screen:** the logo is sized in dp/pt and centred, so it looks the same on phones, tablets, foldables, landscape and split-screen.
- **Small:** about 25 KB of Android code, measured before shrinking, plus your splash files ([app size](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/modes.md#app-size)).
- **Sharp on Android:** an SVG logo becomes a vector drawable instead of five PNG sizes.
- **Dark mode, free.**
- **Full-screen images and video** on both platforms, with the platform limits explained.
- **Animated logos:** a GIF or animated WebP plays once, then `hide()` takes over.
- **Foldables handled:** the logo moves off the hinge on a half-open phone.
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

3. Add the plugin to `app.json`. It takes the same [options](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/options.md) as `splashkit.config.json`, and reads that file if you give none:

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

If you load fonts or data first, call `hide()` after they're ready, and also if loading fails: the splash stays up until you do ([more](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/runtime.md#make-sure-hide-always-runs)).

In Jest tests, use the mock the package ships:

```ts
jest.mock('react-native-splashkit', () => require('react-native-splashkit/jest'));
```

## Startup cost

Median of 10 cold launches on a budget Android phone (Infinix X659B, Android 11), calling `hide()` right after the first render:

| Splash | App ready | `hide()` waited after that |
|---|---|---|
| Logo | 0.39 s | 0.05 s |
| Animated logo (1.5 s) | 0.39 s | 1.42 s |
| Video (2 s, 1080×1920) | 0.38 s | 2.08 s |

An animation doesn't slow your app's start. The only cost is that `hide()` waits for it to finish. Details and the script to measure your own device: [Startup cost](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/modes.md#startup-cost).

## Guides

| Guide | What's in it |
|---|---|
| [Splash styles](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/modes.md) | Logo, full-screen image, animated logo, full-screen video, dark mode, preview, startup cost, app size |
| [Options](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/options.md) | Every `splashkit.config.json` key, plugin option and CLI flag |
| [Commands](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/commands.md) | `init`, `generate`, `preview`, `doctor`, `undo`, and the native files they change |
| [Runtime API](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/runtime.md) | `hide()`, `show()`, `isVisible()`, mocking in Jest |
| [Check the setup in CI](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/ci.md) | `doctor` checks, JSON output, exit codes |
| [Tested launch paths](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/tested.md) | The Android launch matrix and platform limits |
| [Troubleshooting](https://github.com/StreetGUY32/react-native-splashkit/blob/main/guide/troubleshooting.md) | Common problems, migrating from expo-splash-screen, react-native-bootsplash and react-native-splash-screen |

## Articles

- [React Native Splash Screen in 2026: One Image, iOS and Android, Dark Mode and Animation](https://dev.to/streetguy32/react-native-splash-screen-in-2026-one-image-ios-and-android-dark-mode-and-animation-1bl9) on DEV ([also on Medium](https://medium.com/@asjadraja32/react-native-splash-screen-in-2026-one-image-ios-and-android-dark-mode-and-animation-2b36162e6258))

## Using with AI agents

Every command runs without prompts with `--json`, and the repo ships an [Agent Skill](https://github.com/StreetGUY32/react-native-splashkit/blob/main/skills/react-native-splashkit/SKILL.md) that teaches coding agents the setup:

```sh
npx skills add StreetGUY32/react-native-splashkit
```

## Contributing

Bug reports and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
