# Logo, full-screen, animation and dark mode

Every splash style splashkit can make, with its limits.

## Logo mode

**Logo mode** (the default) centres your logo on a background colour. It's the only splash that looks the same on every screen, because Android 12+ draws the splash itself: one colour and an icon inside a 192 dp circle. splashkit stops with an error if your logo is too big for that circle, and tells you the largest `logoWidth` that fits. Blank space around the logo doesn't count.

```sh
npx react-native-splashkit generate assets/logo.svg --background "#ffffff"
```

An SVG logo becomes an Android vector drawable, so it stays sharp at every density. If the SVG uses something a vector drawable can't draw exactly (gradients, text, masks, filters, `<use>`, matrix transforms, dashed strokes or CSS `<style>`), Android gets PNGs instead and the CLI says which feature caused it. Very detailed SVGs (over 100 KB of vector paths) also get PNGs, because Android would load that vector more slowly at every launch. For PNG logos, use at least 4× the logo width (400 px for the default 100 dp).

## Full-screen image

**Full-screen mode** fills the screen with an image, cropped to fit and never stretched:

```sh
npx react-native-splashkit generate assets/splash.jpg --mode full
```

Keep important content near the centre: landscape and foldable screens crop the most. On iOS the image is the launch screen itself. On Android the system splash can only show a colour, so users see the background colour for a moment, then the image until you call `hide()`. Use at least 2000 px on the long side, or an SVG.

## Animated logo

Pass a GIF or animated WebP as the logo (logo mode only for now):

```sh
npx react-native-splashkit generate assets/logo.gif --background "#ffffff"
```

<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-animated.gif" width="512" alt="Two splash screens recorded on an Android emulator: a purple logo spinning once, and the same logo flipping once in 3D, each ending upright">
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-ios-animated.gif" height="300" alt="The same purple logo on an iPhone simulator: it pulses once, holds its last frame, then hands over to the example app">
</p>
<p align="center"><sub>Android emulator (top) and iPhone 17 simulator.</sub></p>

The system splash shows the first frame, then the animation plays once as soon as the app starts and stays on its last frame. `hide()` waits for the animation to finish, then hides (its promise resolves when hiding starts). Make the first frame your normal logo, so the switch is invisible.

- Up to 2 s and 60 frames, and 1 MB per file once splashkit has converted it. About 30 frames per second is plenty. Emulators can play it up to twice as slow; judge the timing on a phone.
- **Photos: keep most of the picture still.** Each frame stores the area that changed, so what moves decides the size. The same 192 dp photo with 27 frames came to 1.6 MB when the whole photo scaled, 1.2 MB with a ring drawn around it, and 0.1 MB with only a small corner moving. Fewer frames and a smaller `logoWidth` help too.
- Android 9+ and iOS play the WebP. Android 7–8.1 play a GIF copy that splashkit adds only when your `minSdkVersion` is below 28.
- When the device has animations turned off (Reduce Motion or Low Power Mode on iPhone, "Remove animations" or Battery Saver on Android), the first frame shows instead and `hide()` doesn't wait.
- `--dark-logo` can be animated too; a still logo on the other side is shown as is.
- For a full-screen animation, use a [video](#full-screen-video): a full-screen GIF would be several MB and slow to decode.
- Tested on Android emulators (Android 7–8.1 path included), cold starts on a budget Android 11 phone, and an iPhone simulator; not yet on a real iPhone. If iOS can't play the file, the first frame shows.

## Full-screen video

In full mode, add `--video` with a short MP4 and pass its first frame as the image:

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
<p align="center">
  <img src="https://raw.githubusercontent.com/StreetGUY32/react-native-splashkit/main/.github/assets/splash-ios-video.gif" height="300" alt="The same splashkit intro on an iPhone simulator: the logo spins in and the splashkit wordmark fades in, then the example app appears">
</p>
<p align="center"><sub>Android phone and tablet emulators (top) and iPhone 17 simulator.</sub></p>

The launch screen shows the image, then the video plays once over it as soon as the app starts and stays on its last frame. `hide()` waits for the end, like the animated logo. The video is always silent and never pauses music the user is playing.

- **The file is copied as-is**, no conversion and no ffmpeg needed. It must be H.264 (8-bit), up to 2 s, 1080×1920 (1920 px on the long side) and 30 fps. MP4 and MOV both work. Most editor exports (After Effects, Premiere, DaVinci, CapCut) pass; iPhone camera clips and screen recordings are usually HEVC, 60 fps or too large. When a file doesn't pass, the error includes a one-line ffmpeg command that fixes it, for example:

  ```sh
  ffmpeg -i intro.mov -vf fps=30 -c:v libx264 -crf 18 -pix_fmt yuv420p -an splash.mp4
  ```

- **Every screen shape from one video:** it fills phones (at most 20% is cropped). Tablets, unfolded foldables and landscape show the whole video (minus at most 20% per side) on the background colour. Give the video a plain background in the same colour as `background` and it looks full-screen everywhere; splashkit warns when the image's edges don't match. Keep text and logos in the middle.
- **About 1 MB is plenty** for 2 s at 1080×1920; splashkit warns above 2 MB. The video is added to the app as is.
- **The image stays instead** when animations are off (Reduce Motion, Low Power Mode or video autoplay off on iPhone; "Remove animations" or Battery Saver on Android), on low-memory Android devices, or if the video can't start within 2 s.
- **Dark mode:** `--dark-video` (`darkVideo`) plays in dark mode, with `--dark-logo` as its first frame.
- Tested on Android emulators, cold starts on a budget Android 11 phone, and an iPhone simulator; not yet on a real iPhone. If it can't play, the image shows.

## Startup cost

Measured on an Infinix X659B, a budget Android phone (Android 11), with the example app as a release build. Each number is the median of 10 cold launches. The example calls `hide()` as soon as it renders, so this is the worst case for waiting.

| Splash | App ready | `hide()` waited after that |
|---|---|---|
| Logo | 0.39 s | 0.05 s |
| Animated logo, pulse (1.5 s) | 0.39 s | 1.42 s |
| Animated logo, flip (1.44 s) | 0.38 s | 1.39 s |
| Animated logo, spin (1.44 s) | 0.39 s | 1.38 s |
| Video (2 s, 1080×1920) | 0.38 s | 2.08 s |
| Video (2 s, 720×1280) | 0.39 s | 2.07 s |

- **Decoding doesn't slow your app's start.** "App ready" (JS loaded, first render done) is the same in every mode, because the animation plays alongside JS loading.
- **The cost is the wait.** `hide()` waits for the animation to finish, so it adds the clip's length (plus under 0.1 s for the video decoder to start). An app that takes longer to load overlaps more of it and waits less. Keep clips short.
- **A smaller video doesn't help.** 720×1280 waited as long as 1080×1920: the wait is the clip's length, not decoding.
- **Judge animations on a phone, not an emulator.** On an emulator set up like a budget phone (2 cores, 2 GB RAM, Android 15), the app was ready in about 0.8 s and animated logos sometimes played up to twice as slow, because the emulator decodes them in software and Android never skips frames. The same files played on time on the phone.
- To measure on your own device, run [`example/launch-matrix/coldstart.sh`](../example/launch-matrix/coldstart.sh).

## App size

What splashkit adds to your app, measured with the example app's files.

The runtime is small on both platforms. On Android it's about 13 KB of code plus about 10 KB for androidx `core-splashscreen`, measured before R8 shrinking. The foldable hinge support uses androidx `window`, which React Native apps already include. On iOS it's one small Obj-C++ file. The JS part is about 1 KB.

The splash files depend on the style:

| Splash | Android | iOS |
|---|---|---|
| Logo, SVG | 1 KB (vector drawable) | 6 KB |
| Logo, PNG | 35 KB (five densities) | 11 KB |
| Animated logo (1.5 s) | 156 KB | 71 KB |
| Full-screen image | 20 KB | 52 KB |
| Full-screen video (2 s, 1080×1920) | 256 KB | 282 KB |

- **Your files set the size.** splashkit resizes images for each screen density, but your logo, image or video decides most of it. Videos are added exactly as they are; splashkit warns above 2 MB.
- **Dark mode** adds a second set of files only if you give a dark logo, image or video. A dark background colour costs nothing.
- **An animated logo on Android** includes a GIF copy for Android 7–8.1. With `minSdkVersion` 28 or higher, that copy is left out.
- **Nothing from the CLI reaches your app.** `sharp`, which `generate` uses to convert images, adds about 21 MB to `node_modules` on your computer, but it isn't bundled into your app.

## Dark mode

Add `--dark-background`, and `--dark-logo` if the logo itself changes:

```sh
npx react-native-splashkit generate assets/logo.svg --background "#ffffff" --dark-background "#101010" --dark-logo assets/logo-dark.svg
```

## Preview

To see any of these without building the app, run `npx react-native-splashkit preview`. It writes phone, foldable and tablet screens to `.splashkit/preview/`, a folder that ignores itself in git.

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
