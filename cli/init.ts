// `init`: guided setup for people new to native splash screens. Asks for the
// inputs once (saved to splashkit.config.json), checks each one, generates,
// then says how to see the result.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { styleText } from 'node:util';
import {
  CONFIG_FILE,
  loadConfig,
  toOptions,
  writeConfig,
  type Config,
} from './config';
import {
  apply,
  DEFAULT_LOGO_WIDTH,
  parseColor,
  plan,
  readImage,
  SplashkitError,
} from './core';
import { readVideo } from './mp4';
import { preview } from './preview';

// ESM-only package; the CLI is CommonJS.
type Clack = typeof import('@clack/prompts');

/** Runs fn behind a spinner; the line ends as done or failed. */
async function step<T>(
  p: Clack,
  label: string,
  fn: () => T | Promise<T>,
  done: (result: T) => string = () => label
): Promise<T> {
  const s = p.spinner();
  s.start(label);
  try {
    const result = await fn();
    s.stop(done(result));
    return result;
  } catch (e) {
    s.error(label);
    throw e;
  }
}

/** Exits on Ctrl+C / Esc, so callers only see real answers. */
function answer<T>(p: Clack, value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    p.cancel('Setup cancelled. Nothing was written to the native projects.');
    process.exit(1);
  }
  return value as Exclude<T, symbol>;
}

/** Opens a file in the OS default app; best effort, the path is printed anyway. */
function openFile(file: string) {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [file]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', file]] // '' is start's window title
        : ['xdg-open', [file]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' })
    .on('error', () => {})
    .unref();
}

function colourError(value: string | undefined): string | undefined {
  try {
    parseColor(value ?? '', 'Colour');
    return undefined;
  } catch (e) {
    return (e as Error).message;
  }
}

async function promptConfig(p: Clack, root: string): Promise<Config> {
  const ask = <T>(value: T) => answer(p, value);
  const pick = async (message: string) =>
    ask(
      await p.path({
        message,
        root,
        validate: (v) =>
          v && fs.existsSync(v) && fs.statSync(v).isFile()
            ? undefined
            : 'Pick a file.',
      })
    );
  // Asks for a video until it passes the checks; a failure shows the ffmpeg fix.
  const video = async (message: string): Promise<string> => {
    for (;;) {
      const abs = await pick(message);
      try {
        readVideo(abs, path.basename(abs), []);
        return path.relative(root, abs);
      } catch (e) {
        const err = e as SplashkitError;
        p.log.error(err.hint ? `${err.message}\n${err.hint}` : err.message);
      }
    }
  };
  // Asks for an image path until it points at a readable image.
  const image = async (message: string): Promise<string> => {
    for (;;) {
      const abs = await pick(message);
      try {
        await readImage(abs, path.basename(abs));
        return path.relative(root, abs);
      } catch (e) {
        p.log.error((e as SplashkitError).message);
      }
    }
  };

  const mode = ask(
    await p.select({
      message: 'Which splash style?',
      options: [
        {
          value: 'logo' as const,
          label: 'Logo on a colour',
          hint: 'centred, looks the same on every screen',
        },
        {
          value: 'full' as const,
          label: 'Full-screen image',
          hint: 'cropped to fit; Android shows the colour first',
        },
      ],
    })
  );
  const full = mode === 'full';
  const config: Config = {
    mode,
    image: await image(
      full
        ? 'Pick the full-screen image (with a video: its first frame)'
        : 'Pick the logo (PNG or SVG; GIF or WebP to animate it)'
    ),
  };
  if (
    full &&
    ask(
      await p.confirm({
        message: 'Play a video over it? (MP4, H.264, up to 2 s)',
        initialValue: false,
      })
    )
  ) {
    config.video = await video('Pick the video');
  }
  const background = ask(
    await p.text({
      message: 'Background colour',
      placeholder: full ? 'Enter: the image’s main colour' : '#101010',
      validate: (v) => (!v && full ? undefined : colourError(v)),
    })
  );
  if (background) config.background = background;
  if (
    ask(
      await p.confirm({
        message: 'Different look in dark mode?',
        initialValue: false,
      })
    )
  ) {
    config.darkImage = await image(
      `Pick the dark mode ${full ? 'image' : 'logo'}`
    );
    if (
      config.video &&
      ask(
        await p.confirm({
          message: 'A different video in dark mode?',
          initialValue: true,
        })
      )
    ) {
      config.darkVideo = await video('Pick the dark mode video');
    }
    config.darkBackground = ask(
      await p.text({
        message: 'Dark mode background colour',
        placeholder: '#000000',
        validate: colourError,
      })
    );
  }
  return config;
}

export async function runInit(root: string): Promise<void> {
  const p = await import('@clack/prompts');
  p.intro('Set up your splash screen');

  // Before any question: answers are wasted outside a React Native project.
  await step(
    p,
    'Finding the React Native project',
    () => {
      const found = ['ios', 'android'].filter((d) =>
        fs.existsSync(path.join(root, d))
      );
      if (found.length === 0) {
        throw new SplashkitError(
          'PROJECT_NOT_FOUND',
          `No ios/ or android/ folder in ${root}.`,
          'Run init from your React Native project root, or pass --project-root.',
          2
        );
      }
      return found;
    },
    (found) => `Found ${found.map((d) => `${d}/`).join(' and ')}`
  );

  let config = loadConfig(root);
  if (config) {
    p.log.success(`Using ${CONFIG_FILE}`);
  } else {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new SplashkitError(
        'CONFIG_NOT_FOUND',
        `No ${CONFIG_FILE} in ${root}, and no terminal to ask in.`,
        `Create it, e.g. {"mode": "logo", "image": "assets/logo.svg", "background": "#101010"}, or run init in a terminal.`
      );
    }
    config = await promptConfig(p, root);
    writeConfig(root, config);
    p.log.success(
      `Saved ${CONFIG_FILE}. Commit it: teammates and CI generate the same splash from it.`
    );
  }

  const opts = toOptions(root, config, DEFAULT_LOGO_WIDTH);
  await step(p, `Checking ${config.image}`, () =>
    readImage(opts.logo, 'image')
  );
  if (opts.darkLogo) {
    await step(p, `Checking ${config.darkImage}`, () =>
      readImage(opts.darkLogo!, 'darkImage')
    );
  }
  const result = await step(p, 'Generating splash assets', () => plan(opts));
  for (const w of result.warnings) p.log.warn(w.message);
  // A native splash takes a rebuild to see: show it first, while saying no is free.
  if (process.stdin.isTTY && process.stdout.isTTY) {
    const files = await step(
      p,
      'Rendering a preview',
      () => preview(root, result.inputs),
      (f) => `Preview saved: ${path.dirname(f[0]!)}/ (${f.length} images)`
    );
    const confirm = async (message: string) =>
      answer(p, await p.confirm({ message, initialValue: true }));
    if (await confirm('Open the phone preview?'))
      openFile(path.join(root, files[0]!));
    if (!(await confirm('Write the splash into the native projects?'))) {
      p.outro(
        `Nothing written to the native projects. Edit ${CONFIG_FILE}, then run init or generate again.`
      );
      return;
    }
  }
  const changed = result.changes.filter((c) => c.action !== 'unchanged');
  await step(
    p,
    'Writing native files',
    () => apply(result),
    () =>
      changed.length
        ? `Wrote ${changed.length} file(s) into the native projects`
        : 'Native projects already up to date'
  );

  const android = result.changes.some((c) => c.path.startsWith('android'));
  const ios = result.changes.some((c) => c.path.startsWith('ios'));
  const heading = (text: string) => styleText('bold', text);
  const cmd = (text: string) =>
    `   ${styleText('dim', '$')} ${styleText('cyan', text)}`;
  const code = (text: string) => `   ${styleText('yellow', text)}`;
  const aside = (text: string) => `   ${styleText('dim', text)}`;
  p.note(
    [
      heading('1. Rebuild the app'),
      aside('A JavaScript reload is not enough: the splash is native.'),
      ...(android ? [cmd('npx react-native run-android')] : []),
      ...(ios
        ? [
            cmd('npx react-native run-ios'),
            aside('Delete the app first: iOS caches launch screens.'),
          ]
        : []),
      '',
      heading('2. Hide the splash when your first screen is ready'),
      code("import { hide } from 'react-native-splashkit';"),
      code('useEffect(() => { hide({ fade: true }); }, []);'),
      '',
      heading('3. Change it later'),
      aside(`Edit ${CONFIG_FILE}, then:`),
      cmd('npx react-native-splashkit generate'),
      aside('Undo the last run:'),
      cmd('npx react-native-splashkit undo'),
    ].join('\n'),
    heading('Next steps')
  );
  p.outro('Splash screen ready');
}
