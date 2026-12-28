# Runtime API

The JavaScript side: hide, show and isVisible.

```ts
import { hide, isVisible, show } from 'react-native-splashkit';
```

## hide

```ts
function hide(options?: { fade?: boolean }): Promise<void>;
```

Hides the splash. The promise resolves once hiding has **started**, not when it has finished; with `fade: true` the fade takes about 220 ms more. expo-splash-screen's `SplashScreen.hideAsync()` resolves when the splash is gone, so don't rely on that timing after migrating.

```ts
await hide({ fade: true });
```

### Make sure hide() always runs

The splash stays up until `hide()` is called, so call it on failure too. A common trap is hiding from an image's `onLoadEnd` only: on Android, React Native sends just `onError` when the image fails to load, and the splash would stay forever. Handle both, and add a time limit if you wait for anything that can hang:

```tsx
useEffect(() => {
  const limit = setTimeout(() => hide(), 5000);
  return () => clearTimeout(limit);
}, []);

<Image source={photo} onLoad={() => hide()} onError={() => hide()} />;
```

Calling `hide()` when nothing is showing does nothing, so extra calls are safe. That includes a JavaScript-only reload (an OTA update, a language change): the splash doesn't come back by itself. Use `show()` before the reload if you want it to.

### Continue the splash in React

To carry on from the splash with your own animation, draw the same logo in the same place, then hide without a fade. The logo is `logoWidth` dp wide, centred in the whole window (not the safe area), and you can read the size from your config:

```tsx
import { Image, StyleSheet, View } from 'react-native';
import { hide } from 'react-native-splashkit';
import splash from './splashkit.config.json';

<View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: splash.background }]}>
  <Image
    source={require('./assets/logo.png')}
    style={{ width: splash.logoWidth, aspectRatio: 1 }} // your logo's width / height
    onLoad={async () => {
      await hide(); // an animated logo finishes first
      startAnimation();
    }}
    onError={() => hide()}
  />
</View>;
```

Set `logoWidth` in the config even if you use the default (100), so the import has it. For an animated logo, use its last frame as the image.

## Light and dark

The splash follows the phone's setting, because the system draws it before your app runs. If your app has its own theme switch (`Appearance.setColorScheme`), the launch still starts in the phone's theme. On Android, a splash that is still up changes to the new theme as soon as you call it, and so do the status bar icons, unless your app has already set them.

On Android 12+, native code can make the next launch start in the app's theme: `UiModeManager.setApplicationNightMode(MODE_NIGHT_YES)`. Android remembers it, and the system splash follows it.

## show

```ts
function show(): Promise<void>;
```

Covers the app with a copy of the splash again, for example before an OTA reload or a language switch. Hide it again with `hide()`. The system splash can't come back once the app is running, so this is an overlay that looks the same.

## isVisible

```ts
function isVisible(): boolean;
```

`true` while the splash or its overlay is on screen.

## Testing with Jest

The module is native, so mock it in tests. The package ships the mock: add this to your test or your Jest setup file.

```ts
jest.mock('react-native-splashkit', () => require('react-native-splashkit/jest'));
```

`hide()` and `show()` resolve, and `isVisible()` returns `false`.

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
