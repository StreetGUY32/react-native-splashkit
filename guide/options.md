# Options

The same options work as `splashkit.config.json` keys, Expo plugin options and CLI flags. An image on the command line means a one-off run: the config file is then not read at all. Otherwise flags override the config, field by field.

| Config key / plugin option | CLI flag | Default | Description |
|---|---|---|---|
| `image` | `<image>` (argument) | Required | Logo, or the full-screen image in full mode. PNG, JPEG or SVG; a GIF or animated WebP logo [animates](modes.md#animated-logo). With a video, its first frame. |
| `mode` | `--mode` | `logo` | `logo`: logo centred on a colour. `full`: image fills the screen. |
| `background` | `--background` | Required in logo mode; in full mode, the image's main colour if it has no transparent pixels | Background colour: hex (`#RGB`, `#RRGGBB`) or `rgb(r, g, b)`. Splashes are opaque, so alpha (`#RRGGBBAA`, `rgba()`) is ignored with a warning. |
| `darkBackground` | `--dark-background` | Same as `background` | Background colour in dark mode. |
| `darkImage` | `--dark-logo` | Same as `image` | Logo (or full-screen image) in dark mode. |
| `logoWidth` | `--logo-width` | `100` | Logo width in dp/pt (logo mode). |
| `video` | `--video` | None | Full mode: MP4/MOV played once over the image. H.264, up to 2 s, 1080×1920, 30 fps. |
| `darkVideo` | `--dark-video` | Same as `video` | Video in dark mode (needs `video`). |
| `platforms` | `--platforms` | Whichever of `ios/` and `android/` exist | `ios` and/or `android`. In the config: `["ios", "android"]`; as a flag: `ios,android`. |

Example `splashkit.config.json`:

```json
{
  "image": "assets/logo.svg",
  "background": "#ffffff",
  "darkBackground": "#101010"
}
```

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
