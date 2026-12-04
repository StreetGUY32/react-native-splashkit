// `doctor`: checks that the splash setup is complete and current, without changing anything.
// For CI and agents: one result per check, and the CLI exits 4 when any check fails.
import fs from 'node:fs';
import path from 'node:path';
import {
  CONFIG_FILE,
  loadConfig,
  toOptions,
  validateConfig,
  type Config,
} from './config';
import {
  DEFAULT_LOGO_WIDTH,
  findFile,
  findIosApp,
  patchMainActivity,
  patchManifest,
  plan,
  SplashkitError,
  type Platform,
} from './core';

export type Check = {
  id: string;
  status: 'ok' | 'warn' | 'fail';
  message: string;
  fix?: string;
};

const PACKAGE = 'react-native-splashkit';
// Other libraries that drive the native splash; two at once fight over theme and storyboard.
const CONFLICTS = [
  'expo-splash-screen',
  'react-native-bootsplash',
  'react-native-splash-screen',
];
const GENERATE = `npx ${PACKAGE} generate`;
const check =
  (status: Check['status']) =>
  (id: string, message: string, fix?: string): Check => ({
    id,
    status,
    message,
    fix,
  });
const [ok, warn, fail] = [check('ok'), check('warn'), check('fail')];

/** undefined when the file doesn't exist; throws when it isn't valid JSON. */
function readJson(root: string, name: string): any {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new SplashkitError(
      'INVALID_JSON',
      `${name} is not valid JSON (${(e as Error).message}).`,
      `Fix ${name}.`
    );
  }
}

/** Resolvable from the project: a dependency, or linked through a workspace. */
function installed(root: string): boolean {
  try {
    require.resolve(`${PACKAGE}/package.json`, { paths: [root] });
    return true;
  } catch {
    return false;
  }
}

/** Without a config the inputs are unknown, so only check that generate has run. */
function generated(root: string, platform: Platform): Check {
  if (platform === 'android') {
    const main = path.join(root, 'android', 'app', 'src', 'main');
    const xml = fs.readFileSync(path.join(main, 'AndroidManifest.xml'), 'utf8');
    const activity = findFile(path.join(main, 'java'), 'MainActivity.kt');
    const src = activity && fs.readFileSync(activity, 'utf8');
    // The patchers return their input unchanged once generate has applied them.
    return patchManifest(xml).xml === xml &&
      src !== undefined &&
      patchMainActivity(src) === src
      ? ok('android', 'Splash theme and Splashkit.install are in place.')
      : fail(
          'android',
          'The launcher activity does not use Theme.Splashkit, or MainActivity lacks Splashkit.install(this).',
          GENERATE
        );
  }
  const app = findIosApp(root)!;
  return fs
    .readFileSync(path.join(root, app.dir, app.storyboard), 'utf8')
    .includes('SplashkitBackground')
    ? ok('ios', `${app.storyboard} is the generated launch screen.`)
    : fail(
        'ios',
        `${app.storyboard} (named by UILaunchStoryboardName in Info.plist) is not the generated launch screen.`,
        GENERATE
      );
}

/** With a config: the native files must match what generate would write now. */
async function current(
  root: string,
  config: Config,
  platforms: Platform[],
  source: string
): Promise<Check[]> {
  const p = await plan({
    ...toOptions(root, config, DEFAULT_LOGO_WIDTH),
    platforms,
  });
  const stale = p.changes.filter((c) => c.action !== 'unchanged');
  return [
    stale.length
      ? fail(
          'native-files',
          `${stale.length} native file(s) differ from ${source}: ${stale.map((c) => c.path).join(', ')}.`,
          GENERATE
        )
      : ok('native-files', `Native files match ${source}.`),
    ...p.warnings.map((w) => warn(w.code, w.message)),
  ];
}

export async function doctor(root: string): Promise<Check[]> {
  const checks: Check[] = [];
  // Each step stands alone: an error becomes a failed check, not the end of the run.
  const step = async (id: string, fn: () => Check[] | Promise<Check[]>) => {
    try {
      checks.push(...(await fn()));
    } catch (e) {
      if (!(e instanceof SplashkitError)) throw e;
      checks.push(fail(id, e.message, e.hint));
    }
  };

  let deps: Record<string, unknown> = {};
  let entry: unknown;
  await step('package.json', () => {
    const pkg = readJson(root, 'package.json');
    deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
    return [];
  });
  await step('app.json', () => {
    const plugins = readJson(root, 'app.json')?.expo?.plugins;
    entry = Array.isArray(plugins)
      ? plugins.find(
          (p: unknown) =>
            p === PACKAGE || (Array.isArray(p) && p[0] === PACKAGE)
        )
      : undefined;
    return [];
  });

  // Expo apps may keep the options in the plugin entry instead of the config file.
  const options = Array.isArray(entry) ? entry[1] : undefined;
  const source =
    options === undefined ? CONFIG_FILE : `the ${PACKAGE} options in app.json`;
  let config: Config | undefined;
  await step('config', () => {
    config =
      options === undefined
        ? loadConfig(root)
        : validateConfig(options, source);
    return [
      config
        ? ok(
            'config',
            `${source} ${options === undefined ? 'is' : 'are'} valid.`
          )
        : warn(
            'config',
            `No ${CONFIG_FILE}, so doctor can't tell whether the splash matches your image and colours.`,
            `npx ${PACKAGE} init`
          ),
    ];
  });

  for (const name of CONFLICTS.filter((n) => n in deps)) {
    checks.push(
      fail(
        'conflict',
        `${name} is installed; it and ${PACKAGE} would both drive the native splash.`,
        `Remove ${name} and use ${PACKAGE}'s hide().`
      )
    );
  }
  checks.push(
    installed(root)
      ? ok('runtime', `${PACKAGE} is installed.`)
      : fail(
          'runtime',
          `${PACKAGE} isn't installed in this project, so the app can't call hide() and the splash never goes away.`,
          `npm install ${PACKAGE}`
        )
  );

  const folders = (['android', 'ios'] as const).filter((d) =>
    fs.existsSync(path.join(root, d))
  );
  if (folders.length === 0) {
    if (!('expo' in deps)) {
      checks.push(
        fail(
          'project',
          `No ios/ or android/ folder in ${root}.`,
          'Run doctor from your app folder, or pass --project-root.'
        )
      );
    } else if (entry !== undefined) {
      checks.push(ok('expo-plugin', `app.json lists the ${PACKAGE} plugin.`));
    } else if (
      ['app.config.js', 'app.config.ts'].some((f) =>
        fs.existsSync(path.join(root, f))
      )
    ) {
      checks.push(
        warn(
          'expo-plugin',
          `Can't read app.config.js/ts; make sure its plugins include "${PACKAGE}".`
        )
      );
    } else {
      // Expo generates ios/ and android/ on prebuild from the plugin list.
      checks.push(
        fail(
          'expo-plugin',
          `app.json doesn't list the ${PACKAGE} plugin, so prebuild keeps Expo's default splash.`,
          `Add "${PACKAGE}" to expo.plugins in app.json.`
        )
      );
    }
    return checks;
  }

  // A platform folder the generator can't use would otherwise be skipped silently.
  const platforms: Platform[] = [];
  for (const platform of folders) {
    if (config?.platforms && !config.platforms.includes(platform)) continue;
    await step(platform, () => {
      const found =
        platform === 'ios'
          ? findIosApp(root) !== undefined
          : fs.existsSync(
              path.join(root, 'android/app/src/main/AndroidManifest.xml')
            );
      if (found) {
        platforms.push(platform);
        return [];
      }
      return [
        fail(
          platform,
          platform === 'ios'
            ? 'ios/ has no app folder whose Info.plist names an existing launch storyboard (UILaunchStoryboardName).'
            : 'android/app/src/main/AndroidManifest.xml not found.',
          `Fix the ${platform} project, or set "platforms" in ${CONFIG_FILE} to skip it.`
        ),
      ];
    });
  }
  if (config && platforms.length) {
    await step('native-files', () => current(root, config!, platforms, source));
  } else if (!config) {
    for (const platform of platforms)
      await step(platform, () => [generated(root, platform)]);
  }
  return checks;
}
