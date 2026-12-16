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
