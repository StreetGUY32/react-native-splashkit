// splashkit.config.json: the generate inputs, kept in the project so every
// run (and every teammate) generates the same splash. Paths are relative to
// the project root.

import fs from 'node:fs';
import path from 'node:path';
import { SplashkitError, type GenerateOptions, type Platform } from './core';

export const CONFIG_FILE = 'splashkit.config.json';

export type Config = {
  mode?: 'logo' | 'full';
  image: string;
  background?: string;
  darkImage?: string;
  darkBackground?: string;
  logoWidth?: number;
  platforms?: Platform[];
  video?: string;
  darkVideo?: string;
};

const TYPES: Record<keyof Config, string> = {
  mode: 'string',
  image: 'string',
  background: 'string',
  darkImage: 'string',
  darkBackground: 'string',
  logoWidth: 'number',
  platforms: 'object',
  video: 'string',
  darkVideo: 'string',
};

/** Every key splashkit.config.json and the Expo plugin accept (the README's options table lists the same). */
export const CONFIG_KEYS = Object.keys(TYPES);

function invalid(source: string, message: string): SplashkitError {
  return new SplashkitError(
    'INVALID_CONFIG',
    `${source}: ${message}`,
    source === CONFIG_FILE
      ? `Fix ${CONFIG_FILE}, or delete it and run \`npx react-native-splashkit init\`.`
      : `Fix ${source}. It takes the same keys as ${CONFIG_FILE}.`
  );
}

/** The project's config, or undefined if it has none. Throws INVALID_CONFIG on bad content. */
export function loadConfig(root: string): Config | undefined {
  const file = path.join(root, CONFIG_FILE);
  if (!fs.existsSync(file)) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw invalid(CONFIG_FILE, `not valid JSON (${(e as Error).message}).`);
  }
  return validateConfig(raw, CONFIG_FILE);
}

/** Checks config-shaped input (the file, or the Expo plugin's options); source names it in errors. */
export function validateConfig(raw: unknown, source: string): Config {
  const bad = (message: string) => invalid(source, message);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw bad('must be a JSON object.');
  }
  for (const [key, value] of Object.entries(raw)) {
    const type = Object.hasOwn(TYPES, key)
      ? TYPES[key as keyof Config]
      : undefined;
    if (!type) {
      throw bad(
        `unknown key "${key}". Allowed: ${Object.keys(TYPES).join(', ')}.`
      );
    }
    if (typeof value !== type || value === null) {
      throw bad(`"${key}" must be a ${type === 'object' ? 'list' : type}.`);
    }
    if (typeof value === 'string' && !value.trim()) {
      throw bad(`"${key}" is empty; remove it or give a value.`);
    }
  }
  const config = raw as Config;
  if (!config.image) throw bad('"image" is required.');
  if (
    config.logoWidth !== undefined &&
    (!Number.isInteger(config.logoWidth) || config.logoWidth < 1)
  ) {
    throw bad('"logoWidth" must be a positive whole number.');
  }
  if (config.mode && config.mode !== 'logo' && config.mode !== 'full') {
    throw bad('"mode" must be "logo" or "full".');
  }
  if (
    config.platforms &&
    (!Array.isArray(config.platforms) ||
      config.platforms.length === 0 ||
      config.platforms.some((p) => p !== 'ios' && p !== 'android'))
  ) {
    throw bad('"platforms" must be a list of "ios" and/or "android".');
  }
  return config;
}

export function writeConfig(root: string, config: Config): void {
  fs.writeFileSync(
    path.join(root, CONFIG_FILE),
    JSON.stringify(config, null, 2) + '\n'
  );
}

export function toOptions(
  root: string,
  config: Config,
  defaultLogoWidth: number
): GenerateOptions {
  return {
    projectRoot: root,
    logo: path.resolve(root, config.image),
    darkLogo: config.darkImage && path.resolve(root, config.darkImage),
    background: config.background,
    darkBackground: config.darkBackground,
    logoWidth: config.logoWidth ?? defaultLogoWidth,
    mode: config.mode,
    platforms: config.platforms,
    video: config.video && path.resolve(root, config.video),
    darkVideo: config.darkVideo && path.resolve(root, config.darkVideo),
  };
}
