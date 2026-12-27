# Troubleshooting and migrating

Common problems, and how to move from another splash library.

## Troubleshooting

Run `npx react-native-splashkit doctor` first: most setup problems show up there with a fix.

### iOS still shows the old splash

iOS caches launch screens per install. Delete the app from the device or simulator, then build and install it again.

### Nothing changed after editing splashkit.config.json

Run `npx react-native-splashkit generate`, then rebuild the app. A JavaScript reload doesn't update a native splash. In Expo, run `npx expo prebuild --clean`.

### Prebuild stops: expo-splash-screen is installed

Run `npm uninstall expo-splash-screen`, delete its entry from `expo.plugins`, and replace `SplashScreen.hideAsync()` with `hide()`.

### The release build crashes with "Splash resources not found"

In 0.3.1 and earlier, Android resource shrinking (`shrinkResources true`) removed the full-screen image and video, and the animation files of an animated logo, because they are looked up by name. Update the package and rebuild. You don't need to run `generate` again. If you added your own keep file as a workaround, you can delete it.

### The logo doesn't fit Android's splash circle

Android 12+ masks the splash icon to a 192 dp circle. Only the visible pixels count, so blank space around the logo doesn't matter (pixels under about 6% opacity are ignored, and the logo's box can't exceed 288 dp). The error gives the largest `logoWidth` that fits; set it in the config or pass `--logo-width`.

### The Android logo is blurry

Use an SVG logo, which becomes a vector drawable. If the CLI warns `SVG_NOT_VECTOR`, the SVG uses a feature a vector drawable can't draw, or is too detailed to load fast: simplify it (for example, flatten gradients or reduce the path count), or use a PNG at least 4× the logo width.

### Android status bar icons have the wrong colour

splashkit matches the icons to the splash background: dark icons on a light one, white on a dark one. That setting stays after the splash, until your app sets its own, so an app with dark screens behind a light splash should say so. That means an app that is always dark, or one that turns dark at night without a `darkBackground`. Set `darkBackground`, use `<StatusBar barStyle="light-content" />` on dark screens, or, if the app is always dark, add this to your app theme in `android/app/src/main/res/values/styles.xml` and run `generate` again:

```xml
<item name="android:windowLightStatusBar">false</item>
```

If your app has its own theme switch, call `Appearance.setColorScheme` before you set a `StatusBar` style. When the theme changes while the splash is up, the icons change with it, and a style set just before the switch can be replaced.

If any of your own styles sets `windowLightStatusBar`, splashkit keeps your value from the moment the app starts; only the system splash before that follows the splash background. In 0.3.2 and earlier they were white on every background unless the app theme said otherwise: update, run `generate` and rebuild.

### The splash never goes away

Call `hide()` once your first screen has rendered (see [Hide the splash](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md#hide-the-splash)), and also when loading fails ([Make sure hide() always runs](runtime.md#make-sure-hide-always-runs)). If the package isn't installed in the app, `doctor` says so.

## Migrating from other libraries

### From expo-splash-screen

1. Run `npm uninstall expo-splash-screen` and remove `expo-splash-screen` from `expo.plugins`.
2. Move its settings into the [plugin options](options.md): `backgroundColor` becomes `background`, `image` stays `image`, `imageWidth` becomes `logoWidth`, and the dark background becomes `darkBackground`.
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

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
