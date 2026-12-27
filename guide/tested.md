# Tested launch paths and platform limits

Which launch paths are tested, and what the platforms allow.

The Android launch matrix (`example/launch-matrix/run.sh`) is run by hand before each release on Android 15 emulators (release build): Pixel 7a, Pixel Fold and Pixel Tablet. It has also been run on a real budget phone, an Infinix X659B on Android 11, which uses Android's older splash path (before Android 12). Pass means the splash shows without black frames, the logo stays centred, and the splash hands over to the app.

Every pull request also runs in CI on two emulators: the phone launch paths below, the animated logo, the video and the status bar icons on Android 17, and cold, hot and deep link starts, the animated logo and the video on Android 7.

| Launch path | Android 15 emulators | Android 11 phone |
|---|---|---|
| Cold start | pass | pass |
| Hot start (app in the background) | pass, no splash (Android shows none) | pass, no splash |
| Warm start (activity recreated, process alive) | pass, no splash flash | pass, no splash flash |
| Deep link, cold | pass | pass |
| Opened from a notification | pass; Android 13+ shows only the background colour for about 1 s first (the system asks for that style) | not tested (the phone's notification filter hides the test notification) |
| Opened by another app (e.g. Settings) | pass, logo from the start | pass, logo from the start |
| Cold start while the device is locked | pass | not tested (adb can't get past a lock code) |
| Restore after process death (from recents) | pass | pass |
| Leave and come back during the splash | pass | pass |
| Rotate during the splash | pass | pass |
| Activity recreated during the splash | pass, splash stays up | pass, splash stays up |
| Dark mode switched during the splash | pass, colours follow | pass, colours follow |
| Foldable: cold start folded and unfolded | pass | — |
| Foldable: fold or unfold during the splash | pass; the screen goes black for under a second while the phone switches displays, as for every app | — |
| Foldable: half-open (book posture) | pass, the logo moves to the middle of one side, off the hinge | — |
| Foldable: opened flat during the splash | pass, the logo moves back to the centre | — |
| Tablet: cold start landscape and portrait, rotate | pass | — |
| Animated logo (pulse, flip, spin): plays once, holds, ends on the app | pass | pass |
| Full-screen image and video: cold, deep link, opened by another app | pass | pass; the background colour shows for about 0.5 s first, then the image or video (Android draws its own splash first) |

## iOS

<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-ios.gif" height="300" alt="Three cold launches recorded by the iOS check on an iPhone simulator, side by side: a still purple logo, the same logo pulsing once and holding, and the full-screen video with the splashkit wordmark fading in; all three hand over to the example app">
</p>
<p align="center"><sub>Logo, animated logo and full-screen video, recorded by the check in CI.</sub></p>

`example/launch-matrix/ios.sh` runs in CI on every pull request, on an iPhone 17 simulator (release build). For each splash style (logo, animated logo, full-screen image, full-screen video) it records two cold launches, the first after install and a normal one. Pass means the splash shows without black frames, the logo never disappears, and the splash hands over to the app. For the animated logo and the video, the splash must also move.

| Launch | Logo | Animated logo | Full-screen image | Full-screen video |
|---|---|---|---|---|
| First launch after install | pass | pass | pass | pass |
| Cold start | pass | pass | pass | pass |

The simulator draws the launch zoom (the window growing from the app icon) in black, even for React Native's own launch screen, so that part is not checked. It has not been tested on a real iPhone yet.

OTA reload, Expo Router and split screen are not tested yet on either platform.

## Platform limits

- **Android 12+ draws the splash itself:** one solid colour and an icon masked to a 192 dp circle. A full-screen image can't be the system splash, only a second stage after it.
- **iOS caches the launch screen.** splashkit renames its assets on every change so a fresh install shows the new splash, but an installed app can keep showing the old one until it's deleted and reinstalled.
- **Test on a release build.** Debug builds load JavaScript slowly, so the splash timing isn't what users see.
- **Foldables:** on a half-open foldable (or a dual-screen phone), splashkit moves the logo to the middle of one side, so the hinge doesn't cut through it: the top half for a horizontal hinge, the left half (right in right-to-left languages) for a vertical one. The system splash before it is drawn by the OS and stays centred, so the logo moves once the app starts. A full-screen image or video stays full screen.

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
