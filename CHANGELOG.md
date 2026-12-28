# Changelog

All notable changes to this project are documented here. This project follows [Semantic Versioning](https://semver.org). Entries are generated from conventional commits at release time.

## [0.3.4](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.3.3...v0.3.4) (2026-12-28)

### Bug Fixes

* **android:** change splash and icons together on a theme switch ([#65](https://github.com/StreetGUY32/react-native-splashkit/issues/65)) ([5817b46](https://github.com/StreetGUY32/react-native-splashkit/commit/5817b46bab96e3e58c1ab1503fbebb5d83384039))

## [0.3.3](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.3.2...v0.3.3) (2026-12-27)

### Bug Fixes

* status bar icons, in-app theme and generator reports ([#64](https://github.com/StreetGUY32/react-native-splashkit/issues/64)) ([b22ed75](https://github.com/StreetGUY32/react-native-splashkit/commit/b22ed756e411e4e8f6b03f64950a94c213b23f12))

## [0.3.2](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.3.1...v0.3.2) (2026-12-16)

### Bug Fixes

* **android:** keep splash resources when the release build shrinks them ([#56](https://github.com/StreetGUY32/react-native-splashkit/issues/56)) ([b5f7434](https://github.com/StreetGUY32/react-native-splashkit/commit/b5f7434ec2cfcb59fa1fcdab2e9ee9024960a19a))
* **cli:** measure the logo's visible pixels against Android's splash circle ([#58](https://github.com/StreetGUY32/react-native-splashkit/issues/58)) ([e89d274](https://github.com/StreetGUY32/react-native-splashkit/commit/e89d274291abbaf97e1dca75029c39bf02d3e7bc))
* ship a Jest mock at react-native-splashkit/jest ([#59](https://github.com/StreetGUY32/react-native-splashkit/issues/59)) ([62e26b9](https://github.com/StreetGUY32/react-native-splashkit/commit/62e26b9840a5cd58c253520529c7c2c4599b085f))

## [0.3.1](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.3.0...v0.3.1) (2026-12-09)

### Bug Fixes

* **ios:** keep the animated logo's last frame; add an iOS simulator launch check ([#49](https://github.com/StreetGUY32/react-native-splashkit/issues/49)) ([8c59abd](https://github.com/StreetGUY32/react-native-splashkit/commit/8c59abd16f7cc91ca2fe65b7cdfd48187701471d))

# [0.3.0](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.2.0...v0.3.0) (2026-12-07)

### Features

* move the logo off the hinge on half-open foldables ([#45](https://github.com/StreetGUY32/react-native-splashkit/issues/45)) ([4b4e64a](https://github.com/StreetGUY32/react-native-splashkit/commit/4b4e64a59034180568449f080ebd7d76967695c6))

# [0.2.0](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.1.1...v0.2.0) (2026-12-06)

### Bug Fixes

* follow dark mode switches on the Android splash overlay ([#41](https://github.com/StreetGUY32/react-native-splashkit/issues/41)) ([0add603](https://github.com/StreetGUY32/react-native-splashkit/commit/0add6035f622c4082de091fd3b0cdfd9aad350df))
* show the logo when another app opens the app on Android 13+ ([fb33cfa](https://github.com/StreetGUY32/react-native-splashkit/commit/fb33cfa0d942880a66bd1b3797bb00cbcd0f399e))

### Features

* play a full-screen video on the splash ([#44](https://github.com/StreetGUY32/react-native-splashkit/issues/44)) ([3a4db9b](https://github.com/StreetGUY32/react-native-splashkit/commit/3a4db9bc23d8f57830d07d0a8da61a817abade11))
* play an animated GIF or WebP logo on the splash ([#43](https://github.com/StreetGUY32/react-native-splashkit/issues/43)) ([fe9daf2](https://github.com/StreetGUY32/react-native-splashkit/commit/fe9daf2fa8bd2e270699375529508e18b406ac3b))

## [0.1.1](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.1.0...v0.1.1) (2026-12-04)

### Performance Improvements

* use PNGs for Android when the vector logo is over 100 KB ([#40](https://github.com/StreetGUY32/react-native-splashkit/issues/40)) ([d990b6a](https://github.com/StreetGUY32/react-native-splashkit/commit/d990b6a1bf5f20798a6973bfbff2f9a9e1aedc46))

# [0.1.0](https://github.com/StreetGUY32/react-native-splashkit/compare/v0.0.2...v0.1.0) (2026-12-04)

### Bug Fixes

* hand the Android splash to the overlay once the activity starts ([#38](https://github.com/StreetGUY32/react-native-splashkit/issues/38)) ([3ea9512](https://github.com/StreetGUY32/react-native-splashkit/commit/3ea951242245bfa2bd51275b89d9171d34da3f07))

### Features

* add a doctor command that checks the splash setup ([#34](https://github.com/StreetGUY32/react-native-splashkit/issues/34)) ([921e7cb](https://github.com/StreetGUY32/react-native-splashkit/commit/921e7cbf6c92bce85e14123f9a71e77bffd8dade))
* add an Expo config plugin ([#27](https://github.com/StreetGUY32/react-native-splashkit/issues/27)) ([061ac5c](https://github.com/StreetGUY32/react-native-splashkit/commit/061ac5c71dc87032ffa2884e3e710d1cb4cd18c2))
* full-screen image splash with --mode full ([#5](https://github.com/StreetGUY32/react-native-splashkit/issues/5)) ([58e0203](https://github.com/StreetGUY32/react-native-splashkit/commit/58e0203b388353b15f1f3369614be3ab986068e8))
* generate iOS and Android splash screens from one image ([#1](https://github.com/StreetGUY32/react-native-splashkit/issues/1)) ([db3da73](https://github.com/StreetGUY32/react-native-splashkit/commit/db3da736949d4202673768d362249f2651825100))
* guided setup with init and splashkit.config.json ([#6](https://github.com/StreetGUY32/react-native-splashkit/issues/6)) ([6fb6e0a](https://github.com/StreetGUY32/react-native-splashkit/commit/6fb6e0af4148ebb6d9ba91ebf20ccbde050be852))
* hold, hide and re-show the splash at runtime ([#4](https://github.com/StreetGUY32/react-native-splashkit/issues/4)) ([74d7c39](https://github.com/StreetGUY32/react-native-splashkit/commit/74d7c399c289e81f6620acf5af334f48db660d73))
* init shows a preview and asks before writing native files ([#23](https://github.com/StreetGUY32/react-native-splashkit/issues/23)) ([6d61bf4](https://github.com/StreetGUY32/react-native-splashkit/commit/6d61bf4c0809713e41d465245c5c8938e65e0ecd))
* preview command renders the splash to PNGs without a build ([#14](https://github.com/StreetGUY32/react-native-splashkit/issues/14)) ([893e4a9](https://github.com/StreetGUY32/react-native-splashkit/commit/893e4a90b6b0b6112242a5bb719c1abb6b7ccab0))
* vector drawable Android splash icon from an SVG logo ([#12](https://github.com/StreetGUY32/react-native-splashkit/issues/12)) ([274624d](https://github.com/StreetGUY32/react-native-splashkit/commit/274624d1f87f6847ae7de67e5d7940cc33afac41))

## 0.0.2 (2026-12-03)

First version published from GitHub Actions (staged, with npm provenance). No library changes.

### CI

* stage npm releases for maintainer approval

## 0.0.1 (2026-12-03)

Placeholder release that reserves the package name. Not usable yet.

### Added

* Project scaffold: TurboModule (Kotlin + Obj-C++), example app, CI, release workflow with npm provenance.
* License, contributing guide, code of conduct, security policy, issue and PR templates.
