<div align="center">

# react-native-splashkit

**One image in, native splash screens out, on every iOS and Android screen.**

A CLI that turns a single logo into every splash asset and native setting, plus a small TurboModule that hides the splash reliably. Open source.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Status](https://img.shields.io/badge/status-early%20development-orange.svg)](#roadmap)
[![New Architecture](https://img.shields.io/badge/New%20Architecture-only-8b5cf6.svg)](https://reactnative.dev/architecture/landing-page)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-22c55e.svg)](CONTRIBUTING.md)

</div>

> **Status: early development.** Not usable yet. Watch the repo or its [releases](https://github.com/StreetGUY32/react-native-splashkit/releases) for the first version.

## The problem

Setting up a React Native splash screen means editing a storyboard, an asset catalog, Info.plist, Android themes, drawables in five densities and two activity files, then doing it again for dark mode. Then the bugs start: a white flash before the first screen, a logo cropped by Android 12's circle, a blurry icon, a splash that never hides after opening the app from a notification, or one that comes back stale after an update.

Existing packages solve parts of this. Most only handle a logo, dark mode is often behind a paywall, and none of them test every way an app can be opened.

## How splashkit solves it

You give it one image and a background colour. It works out what each platform allows and writes everything, and its small runtime keeps the splash up until your app is ready and hides it reliably.

```sh
npx react-native-splashkit generate logo.svg --background "#101010"   # planned
```

New to native splash screens? Run the guided setup. It asks for your image and colours, saves them to `splashkit.config.json`, checks each one, shows you a preview, and only after you say yes writes the native files and tells you how to see the result:

```sh
npx react-native-splashkit init
```

Commit `splashkit.config.json`. After changing it, run `npx react-native-splashkit generate` (no arguments) to regenerate. Flags still work and override the file.

Want a full-screen picture instead of a logo? Use `--mode full`:

```sh
npx react-native-splashkit generate splash.jpg --mode full
```

The image fills the screen and is cropped, never stretched, so keep important content near the centre: landscape and foldable screens crop the most. On iOS it is the launch screen itself. On Android the system splash can only show a colour, so you see the background colour (by default the image's main colour) for a moment, then the image until you call `hide()`.

To see the result without building the app, render it to PNGs:

```sh
npx react-native-splashkit preview
```

It takes the same image, options and `splashkit.config.json` as `generate`, changes no project files and writes a phone, a foldable and a tablet screen to `.splashkit/preview/` (light, plus dark if you set dark options). That folder ignores itself in git.

## Features

Planned for the first versions:

- **One command, both platforms:** Android 12+ splash theme and drawables (an SVG logo becomes a vector drawable, so the icon is sharp; PNGs if the SVG uses gradients, text, masks or other features a vector drawable can't draw), iOS launch storyboard, asset catalog and Info.plist entries.
- **Every screen size:** the logo is centred and sized in dp/pt, so it looks the same on phones, tablets, foldables (inner and outer screens), landscape and split-screen.
- **Dark mode, free.**
- **Reliable hide:** tested on cold start, warm start, notification and deep-link launches, locked device, OTA reloads and fold/unfold. `show()` brings the splash back for OTA restarts.
- **Bare React Native and Expo** (config plugin).
- **Works with coding agents:** non-interactive runs, `--json` output and an Agent Skill.

## How it stays safe

The generator edits your native projects, so it is built to be predictable:

- It only writes inside the project you point it at, and never makes network calls.
- Re-running with the same input changes nothing.
- It only replaces its own tagged blocks and leaves the rest of each file as it was.
- `--dry-run` shows every change first, and `undo` reverts the last run.

## What platforms don't allow

- **Android 12+ draws the splash itself:** one solid background colour and an icon inside a circle (192 dp). A full-screen image can't be the system splash; it can only follow it as a second stage.
- **iOS caches the launch screen.** splashkit renames assets on every generate so a reinstall picks up the new one, but an already-installed app can keep the old one until it's deleted.

## Install

Not published yet.

## Usage

The splash stays up until you hide it.

```ts
import { hide, isVisible, show } from 'react-native-splashkit';

await hide({ fade: true }); // when your first screen is ready
await show(); // cover the app again, e.g. before an OTA reload
isVisible(); // true while the splash is up
```

`hide()` resolves once hiding has started; the fade takes about 220 ms. iOS needs no native edits. Android needs one line in `MainActivity.onCreate`, which `generate` adds for you.

### Check the setup

```sh
npx react-native-splashkit doctor          # add --json for scripts and agents
```

It checks the config (`splashkit.config.json`, or the Expo plugin options), that no other splash library is installed, that `react-native-splashkit` is installed, and that the native files match the config, so a changed image or colour that was never regenerated shows up. It changes nothing and exits with 4 when something needs fixing, so it can run in CI.

### Expo

Add the plugin to your app config. It takes the same options as `splashkit.config.json`, and reads that file if you give none:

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

Then run `npx expo prebuild` (or let EAS Build do it). The plugin runs the same generator as the CLI after Expo's own steps, so it replaces Expo's default splash. List it after any other plugin that changes the splash. Remove `expo-splash-screen` first: two splash libraries would get in each other's way, and the plugin stops with an error if it's installed. Use `hide()` instead of `SplashScreen.hideAsync()`.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and commands.

### Project layout

```
src/          JS API and TurboModule spec (NativeSplashkit.ts)
ios/          iOS runtime (Obj-C++)
android/      Android runtime (Kotlin)
example/      example app used for every device test
.github/      CI, release workflow, issue and PR templates
```

## Roadmap

1. Generator: one image to every iOS and Android asset, with dark mode, `--dry-run`, `--json` and `undo`.
2. Native runtime: hold until `hide()`, fade, `show()`, fold/unfold handling.
3. Launch-path test matrix across cold, warm, notification, deep link, locked device, OTA reload and foldables.
4. Expo config plugin and a `doctor` command.
5. Full-screen image mode (with its platform limits), migration from other splash packages, and v1.0.

## Contributing

Bug reports and PRs are welcome. Read the [contributing guide](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
