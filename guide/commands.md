# Commands

Every CLI command, and the files they change.

| Command | What it does | Writes project files? |
|---|---|---|
| `init` | Guided setup: asks, saves `splashkit.config.json`, previews, then generates after you confirm | Yes, after you confirm |
| `generate [image]` | Writes the splash from the image and flags, or from `splashkit.config.json` | Yes (with `--dry-run`: no) |
| `preview [image]` | Renders the splash to PNGs in `.splashkit/preview/` | No |
| `doctor` | Checks the setup is complete and matches the config | No |
| `undo` | Reverts the last `generate` that changed files | Yes |

All commands take `--project-root <dir>` (default: the current folder) and `--json` for machine-readable output. `npx react-native-splashkit --help` lists every option.

## init

```sh
npx react-native-splashkit init
```

With `--json` or `--dry-run`, `init` doesn't ask anything and behaves like `generate`. Without a terminal (in CI or a script), it needs an existing `splashkit.config.json`.

## generate

```sh
npx react-native-splashkit generate                          # from splashkit.config.json
npx react-native-splashkit generate assets/logo.svg --background "#101010"
npx react-native-splashkit generate assets/logo.png --background "#101010" --dry-run --json
npx react-native-splashkit generate assets/logo.gif --background "#101010"                     # animated logo
npx react-native-splashkit generate assets/first-frame.png --mode full --video assets/intro.mp4 # full-screen video
```

## preview

```sh
npx react-native-splashkit preview
```

Takes the same image, options and config as `generate`. Writes `phone`, `foldable` and `tablet` screens, plus dark versions when dark options are set.

## doctor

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

See [Check the setup in CI](ci.md) for every check.

## undo

```sh
npx react-native-splashkit undo
```

## What splashkit changes

Every file below is either generated (splashkit owns it) or edited in one place. `--dry-run` lists the exact changes before anything is written.

| Platform | File | Change |
|---|---|---|
| Android | `res/drawable/splashkit_logo.xml`, or `res/drawable-{mdpi…xxxhdpi}/splashkit_logo.png` | Generated: the logo (vector from SVG, PNGs otherwise) |
| Android | `res/drawable-night*/splashkit_logo.*` | Generated, with a dark logo |
| Android | `res/drawable-nodpi/splashkit_image.png` (and `drawable-night-nodpi`) | Generated, in full-screen mode |
| Android | `res/values/splashkit.xml`, `res/values-night/splashkit.xml` | Generated: colours, the `Theme.Splashkit` splash theme, and `Theme.Splashkit.App` (your app theme plus matching status bar icons) |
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

Running `generate` again with the same input changes nothing. `undo` puts back every file the last run changed, from a copy saved in `.splashkit/last-run.json` (that folder ignores itself in git). It only goes back one run, so commit before generating, as with any tool that edits native code. The Expo plugin doesn't keep an undo copy, because prebuild regenerates the native folders anyway.

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
