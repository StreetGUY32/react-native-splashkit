// Expo config plugin: runs the same generator as the CLI at the end of `expo prebuild`.
// It uses a finalized mod, which Expo runs after every other mod has written its files,
// so Expo's own splash setup (SplashScreen.storyboard, Theme.App.SplashScreen) is
// replaced rather than fought over. ponytail: among other plugins' finalized mods, the
// plugins array order decides; list splashkit after any plugin that edits the splash.
import fs from 'node:fs';
import path from 'node:path';
import {
  CONFIG_FILE,
  loadConfig,
  toOptions,
  validateConfig,
  type Config,
} from './config';
import { apply, DEFAULT_LOGO_WIDTH, plan, SplashkitError } from './core';

// ponytail: Expo's types aren't a dependency; only the fields used here are typed.
type ExpoConfig = { [key: string]: unknown };
type ModConfig = ExpoConfig & { modRequest: { projectRoot: string } };
type FinalizedMod = (
  config: ExpoConfig,
  mod: [string, (config: ModConfig) => Promise<ModConfig>]
) => ExpoConfig;

const PROPS = 'react-native-splashkit plugin options in your app config';

function resolveConfig(root: string, props: unknown): Config {
  if (props !== undefined) return validateConfig(props, PROPS);
  const config = loadConfig(root);
  if (!config) {
    throw new SplashkitError(
      'MISSING_CONFIG',
      `No ${PROPS} and no ${CONFIG_FILE}.`,
      'Add options, e.g. ["react-native-splashkit", { "image": "./assets/logo.svg", "background": "#101010" }], or run `npx react-native-splashkit init`.'
    );
  }
  return config;
}

/** Two splash libraries fight over the same theme, storyboard and onCreate. */
function assertNoExpoSplashScreen(root: string) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8')
  ) as { dependencies?: object; devDependencies?: object };
  if ('expo-splash-screen' in { ...pkg.dependencies, ...pkg.devDependencies }) {
    throw new SplashkitError(
      'EXPO_SPLASH_SCREEN_INSTALLED',
      'expo-splash-screen is installed. It and react-native-splashkit would both drive the native splash and get in each other’s way.',
      'Remove it (npx expo uninstall expo-splash-screen) and use react-native-splashkit’s hide() instead of SplashScreen.hideAsync().'
    );
  }
}

/** The app's own expo, so monorepos, pnpm and Yarn PnP use the version the app runs. */
function configPlugins(config: ExpoConfig): { withFinalizedMod: FinalizedMod } {
  const root =
    (config._internal as { projectRoot?: string } | undefined)?.projectRoot ??
    process.cwd();
  return require(require.resolve('expo/config-plugins', { paths: [root] }));
}

function withSplashkit(config: ExpoConfig, props?: unknown): ExpoConfig {
  const { withFinalizedMod } = configPlugins(config);
  for (const platform of ['android', 'ios'] as const) {
    config = withFinalizedMod(config, [
      platform,
      async (modConfig) => {
        const root = modConfig.modRequest.projectRoot;
        try {
          assertNoExpoSplashScreen(root);
          const splash = resolveConfig(root, props);
          if (splash.platforms && !splash.platforms.includes(platform)) {
            return modConfig;
          }
          const p = await plan({
            ...toOptions(root, splash, DEFAULT_LOGO_WIDTH),
            platforms: [platform],
          });
          for (const w of p.warnings) {
            console.warn(`react-native-splashkit: ${w.message}`);
          }
          // The native folders are regenerated on every prebuild: nothing to undo.
          apply(p, { remember: false });
        } catch (e) {
          if (e instanceof SplashkitError) {
            throw new Error(
              `react-native-splashkit ${e.code}: ${e.message}${e.hint ? `\nFix: ${e.hint}` : ''}`
            );
          }
          throw e;
        }
        return modConfig;
      },
    ]);
  }
  return config;
}

export = withSplashkit;
