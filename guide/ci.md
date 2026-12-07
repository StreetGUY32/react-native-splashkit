# Check the setup in CI

`doctor` checks the setup without changing anything, so it can run in CI.

`doctor` changes nothing. It checks:

| Check | What it verifies | Fix |
|---|---|---|
| `config` | `splashkit.config.json`, or the plugin options in `app.json`, is valid | Fix the reported key, or run `init` |
| `conflict` | `expo-splash-screen`, `react-native-bootsplash` and `react-native-splash-screen` aren't installed | Remove the other library |
| `runtime` | `react-native-splashkit` is installed in the project | `npm install react-native-splashkit` |
| `native-files` | The native files match the config, so a changed image or colour that was never regenerated shows up | `generate` |
| `android`, `ios` | Each native folder has an app splashkit can use; without a config, also that `generate` has run | Fix the project, or `generate` |
| `expo-plugin` | Expo apps without native folders list the plugin in `app.json` | Add the plugin |

Low-resolution images and similar issues show up as warnings, which don't fail the run.

A GitHub Actions step:

```yaml
- name: Check the splash screen
  run: npx react-native-splashkit doctor
```

With `--json`, every command prints one JSON object. For `doctor`:

```json
{
  "ok": false,
  "command": "doctor",
  "checks": [
    { "id": "config", "status": "ok", "message": "splashkit.config.json is valid." },
    {
      "id": "native-files",
      "status": "fail",
      "message": "1 native file(s) differ from splashkit.config.json: android/app/src/main/res/values/splashkit.xml.",
      "fix": "npx react-native-splashkit generate"
    }
  ]
}
```

The JSON output may still change before 1.0.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | Bad input: a missing or unreadable image, or an invalid colour, flag or config |
| 2 | The project isn't as expected: no iOS or Android app found, or a file splashkit needs to edit is missing |
| 3 | Internal error ([please report it](https://github.com/StreetGUY32/react-native-splashkit/issues)) |
| 4 | `doctor` found problems |

## Using with AI agents

Every command runs without prompts when given `--json`, so coding agents can use them:

```sh
npx react-native-splashkit generate --dry-run --json   # see what would change
npx react-native-splashkit generate --json
npx react-native-splashkit doctor --json
```

Keep the inputs in `splashkit.config.json`, so an agent doesn't need to remember flags.

Back to the [README](https://github.com/StreetGUY32/react-native-splashkit/blob/main/README.md).
