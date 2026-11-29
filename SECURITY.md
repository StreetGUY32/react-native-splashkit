# Security Policy

react-native-splashkit ships a CLI that reads an image and writes files into your iOS and Android projects, plus native code that runs at app launch. Issues in either are taken seriously.

## Reporting a vulnerability

**Please don't open a public issue.** Report it privately through GitHub: go to the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/StreetGUY32/react-native-splashkit/security/advisories/new)).

Include what you found, the steps to reproduce it, and the impact you expect. You'll get a reply within 7 days. Once a fix is released, you'll be credited in the advisory unless you'd rather not be.

## What's in scope

- The CLI or Expo plugin writing, overwriting or deleting files outside the iOS and Android project folders it was pointed at (for example through a crafted path or symlink)
- A crafted image file causing code execution or reading files it shouldn't
- Native launch code that crashes the app or exposes data
- A compromised or tampered npm release (every release is published from GitHub Actions with npm provenance; a version without provenance is suspect)

## Supported versions

Only the latest published version gets security fixes.
