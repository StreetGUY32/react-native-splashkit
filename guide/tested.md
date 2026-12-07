# Tested launch paths and platform limits

Which launch paths are tested, and what the platforms allow.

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

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
