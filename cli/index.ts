#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { banner, shouldShowBanner } from './banner';
import { CONFIG_FILE, loadConfig, toOptions } from './config';
import {
  apply,
  DEFAULT_LOGO_WIDTH,
  plan,
  SplashkitError,
  undo,
  type Change,
  type Mode,
  type Platform,
  type Warning,
} from './core';
import { doctor, type Check } from './doctor';
import { runInit } from './init';
import { preview } from './preview';

const HELP = `react-native-splashkit: native splash screens from one image

Usage:
  npx react-native-splashkit init                 Guided setup: asks, saves ${CONFIG_FILE}, generates
  npx react-native-splashkit generate             Generate from ${CONFIG_FILE}
  npx react-native-splashkit generate <logo.png|logo.svg> [options]
  npx react-native-splashkit generate <logo.gif|logo.webp> [options]
                                                  Animated logo (up to 2 s, plays once)
  npx react-native-splashkit generate <image.png|jpg|svg> --mode full [options]
  npx react-native-splashkit generate <first-frame.png> --mode full --video <intro.mp4>
                                                  Full-screen video (H.264, up to 2 s, plays once)
  npx react-native-splashkit preview [<image>] [options]
                                                  Render the splash to PNGs, no build
  npx react-native-splashkit doctor [--json]       Check the setup is complete and current (for CI)
  npx react-native-splashkit undo [--project-root <dir>]

Generate options (override ${CONFIG_FILE}):
  --mode <logo|full>        logo (default): logo centred on a colour.
                            full: image fills the screen (cropped to fit; Android
                            shows the background colour first, then the image)
  --background <colour>     Background colour: hex "#101010" or "rgb(16,16,16)"
                            (required in logo mode; full mode defaults to the
                            image's main colour)
  --dark-background <colour> Background in dark mode
  --dark-logo <file>        Logo (or full image) to use in dark mode
  --video <file>            Full mode: MP4/MOV played once over the image (its
                            first frame); H.264, up to 2 s, 1080×1920, 30 fps
  --dark-video <file>       Video to play in dark mode
  --logo-width <n>          Logo width in dp/pt (default ${DEFAULT_LOGO_WIDTH})
  --platforms <list>        ios,android (default: whichever folders exist)
  --project-root <dir>      React Native project root (default: current folder)
  --dry-run                 Show what would change, write nothing
  --json                    Machine-readable output on stdout

Examples:
  npx react-native-splashkit generate assets/logo.svg --background "#ffffff" --dark-background "#000000"
  npx react-native-splashkit generate logo.png --background "#101010" --dry-run --json
  npx react-native-splashkit generate splash.jpg --mode full
  npx react-native-splashkit generate first-frame.png --mode full --video intro.mp4
  npx react-native-splashkit preview --json

Preview takes the same image, options and ${CONFIG_FILE} as generate, changes no
project files and writes PNGs to .splashkit/preview/ (phone, foldable, tablet;
light, plus dark when dark options are set).

Exit codes: 0 ok, 1 bad input, 2 project not as expected, 3 internal error,
4 doctor found problems.
Undo reverts the last generate run that changed files.`;

type Output = {
  ok: boolean;
  command?: string;
  dryRun?: boolean;
  changes?: { path: string; action: string }[];
  files?: string[];
  checks?: Check[];
  warnings?: Warning[];
  error?: { code: string; message: string; hint?: string };
};

function print(out: Output, json: boolean) {
  if (json) {
    process.stdout.write(JSON.stringify(out, null, 2) + '\n');
    return;
  }
  if (out.error) {
    process.stderr.write(`error ${out.error.code}: ${out.error.message}\n`);
    if (out.error.hint) process.stderr.write(`  fix: ${out.error.hint}\n`);
    return;
  }
  for (const w of out.warnings ?? []) {
    process.stderr.write(`warning ${w.code}: ${w.message}\n`);
  }
  if (out.checks) {
    const mark = { ok: '✓', warn: '!', fail: '✗' };
    for (const c of out.checks) {
      process.stdout.write(`${mark[c.status]} ${c.id}: ${c.message}\n`);
      if (c.fix && c.status !== 'ok')
        process.stdout.write(`    fix: ${c.fix}\n`);
    }
    const failed = out.checks.filter((c) => c.status === 'fail').length;
    process.stdout.write(
      failed ? `${failed} problem(s) found.\n` : 'No problems found.\n'
    );
    return;
  }
  if (out.files) {
    for (const f of out.files) process.stdout.write(`  ${f}\n`);
    process.stdout.write(`${out.files.length} preview image(s) written.\n`);
    return;
  }
  const changes = out.changes ?? [];
  const changed = changes.filter((c) => c.action !== 'unchanged');
  for (const c of changed)
    process.stdout.write(`  ${c.action.padEnd(9)} ${c.path}\n`);
  const verb = out.dryRun ? 'would change' : 'changed';
  process.stdout.write(
    changed.length === 0
      ? 'Nothing to change: the splash is already up to date.\n'
      : `${changed.length} file(s) ${verb}${changes.length > changed.length ? `, ${changes.length - changed.length} unchanged` : ''}.\n`
  );
}

const list = (changes: Change[]) =>
  changes.map(({ path: p, action }) => ({ path: p, action }));

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'mode': { type: 'string' },
      'background': { type: 'string' },
      'dark-background': { type: 'string' },
      'dark-logo': { type: 'string' },
      'video': { type: 'string' },
      'dark-video': { type: 'string' },
      'logo-width': { type: 'string' },
      'platforms': { type: 'string' },
      'project-root': { type: 'string' },
      'dry-run': { type: 'boolean' },
      'json': { type: 'boolean' },
      'help': { type: 'boolean', short: 'h' },
      'version': { type: 'boolean', short: 'v' },
    },
  });
  const json = Boolean(values.json);
  const [command, logo] = positionals;
  const projectRoot = path.resolve(values['project-root'] ?? process.cwd());

  const version: string = require('../../package.json').version;
  if (values.version) {
    process.stdout.write(version + '\n');
    return 0;
  }
  if (shouldShowBanner(json)) process.stdout.write(banner(version) + '\n');
  if (values.help || !command) {
    process.stdout.write(HELP + '\n');
    return command || values.help ? 0 : 1;
  }

  if (command === 'doctor') {
    const checks = await doctor(projectRoot);
    const ok = !checks.some((c) => c.status === 'fail');
    print({ ok, command, checks }, json);
    return ok ? 0 : 4;
  }
  if (command === 'undo') {
    print({ ok: true, command, changes: list(undo(projectRoot)) }, json);
    return 0;
  }
  // --json / --dry-run: no prompts or spinners, same as generate from the config.
  if (command === 'init' && !json && !values['dry-run']) {
    await runInit(projectRoot);
    return 0;
  }
  if (!['generate', 'init', 'preview'].includes(command)) {
    throw new SplashkitError(
      'UNKNOWN_COMMAND',
      `Unknown command "${command}".`,
      'Use init, generate, preview, doctor or undo. See --help.'
    );
  }
  // An image on the command line means a one-off run: the config is not read at all.
  const config = logo ? undefined : loadConfig(projectRoot);
  const base = config && toOptions(projectRoot, config, DEFAULT_LOGO_WIDTH);
  if (!logo && !base) {
    throw new SplashkitError(
      'MISSING_LOGO',
      `No logo file given and no ${CONFIG_FILE}.`,
      'Run `npx react-native-splashkit init`, or: npx react-native-splashkit generate <logo.png|logo.svg> --background "#101010"'
    );
  }
  let platforms: Platform[] | undefined;
  if (values.platforms) {
    platforms = values.platforms.split(',').map((p) => p.trim()) as Platform[];
    const bad = platforms.filter((p) => p !== 'ios' && p !== 'android');
    if (bad.length) {
      throw new SplashkitError(
        'INVALID_PLATFORM',
        `Unknown platform: ${bad.join(', ')}.`,
        'Use --platforms ios, --platforms android or --platforms ios,android.'
      );
    }
  }

  // Flags win over the config file, field by field.
  const p = await plan({
    projectRoot,
    logo: logo ? path.resolve(logo) : base!.logo,
    darkLogo: values['dark-logo']
      ? path.resolve(values['dark-logo'])
      : base?.darkLogo,
    background: values.background ?? base?.background,
    mode: (values.mode as Mode | undefined) ?? base?.mode,
    darkBackground: values['dark-background'] ?? base?.darkBackground,
    logoWidth: values['logo-width']
      ? Number(values['logo-width'])
      : (base?.logoWidth ?? DEFAULT_LOGO_WIDTH),
    platforms: platforms ?? base?.platforms,
    video: values.video ? path.resolve(values.video) : base?.video,
    darkVideo: values['dark-video']
      ? path.resolve(values['dark-video'])
      : base?.darkVideo,
  });
  if (command === 'preview') {
    if (values['dry-run']) {
      throw new SplashkitError(
        'INVALID_ARGS',
        '--dry-run does not apply to preview.',
        'preview never changes project files; it only writes .splashkit/preview/.'
      );
    }
    const files = await preview(projectRoot, p.inputs);
    print({ ok: true, command, files, warnings: p.warnings }, json);
    return 0;
  }
  const dryRun = Boolean(values['dry-run']);
  if (!dryRun) apply(p);
  print(
    {
      ok: true,
      command,
      dryRun,
      changes: list(p.changes),
      warnings: p.warnings,
    },
    json
  );
  return 0;
}

const argv = process.argv.slice(2);
main(argv).then(
  (code) => process.exit(code),
  (e: unknown) => {
    const json = argv.includes('--json');
    if (e instanceof SplashkitError) {
      print(
        {
          ok: false,
          error: { code: e.code, message: e.message, hint: e.hint },
        },
        json
      );
      process.exit(e.exitCode);
    }
    // parseArgs throws TypeError with code ERR_PARSE_ARGS_* for bad flags.
    const code = (e as { code?: string }).code;
    if (code?.startsWith('ERR_PARSE_ARGS')) {
      print(
        {
          ok: false,
          error: {
            code: 'INVALID_ARGS',
            message: (e as Error).message,
            hint: 'See --help.',
          },
        },
        json
      );
      process.exit(1);
    }
    print(
      {
        ok: false,
        error: { code: 'INTERNAL', message: String((e as Error)?.stack ?? e) },
      },
      json
    );
    process.exit(3);
  }
);
