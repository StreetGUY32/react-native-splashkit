// Generator core. `plan()` works out every file change without touching disk;
// `apply()` writes them and remembers the previous bytes so `undo()` can put
// them back. The CLI only parses flags and prints what these return.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { readVideo, type Video } from './mp4';
import { svgToVector } from './vector';
import * as t from './templates';

export type Platform = 'ios' | 'android';
export type Mode = 'logo' | 'full';

export type GenerateOptions = {
  projectRoot: string;
  /** The logo, or in full mode the full-screen image. */
  logo: string;
  darkLogo?: string;
  /** Full mode defaults it to the image's dominant colour. */
  background?: string;
  darkBackground?: string;
  /** Logo width in dp (Android) and pt (iOS). Ignored in full mode. */
  logoWidth: number;
  /** logo (default): logo centred on a colour. full: image fills the screen. */
  mode?: Mode;
  /** Defaults to every platform folder found in the project. */
  platforms?: Platform[];
  /** Full mode: MP4/MOV played over the image (its first frame) once the app starts. */
  video?: string;
  darkVideo?: string;
};

type Action = 'create' | 'update' | 'delete' | 'unchanged';
export type Change = { path: string; action: Action; content?: Buffer };
export type Warning = { code: string; message: string };
/** What the splash shows, after flags, config and defaults are resolved. */
export type Inputs = {
  full: boolean;
  logo: Source;
  darkLogo?: Source;
  background: t.Rgb;
  darkBackground?: t.Rgb;
  /** Logo mode: logo box in dp. Full mode: image size in px. */
  w: number;
  h: number;
  /** Full mode with a video: phones crop to fill, wider screens fit (see FIT_ZOOM). */
  video?: Video;
  darkVideo?: Video;
};
type Plan = {
  root: string;
  changes: Change[];
  warnings: Warning[];
  inputs: Inputs;
};

export class SplashkitError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly hint?: string,
    /** 1 = bad input, 2 = project not as expected, 3 = internal. */
    readonly exitCode = 1
  ) {
    super(message);
  }
}

export const DEFAULT_LOGO_WIDTH = 100;
const ANDROID_CANVAS_DP = 288; // windowSplashScreenAnimatedIcon without icon background
const ANDROID_SAFE_CIRCLE_DP = 192; // everything outside this circle is masked
const VISIBLE_ALPHA = 16; // of 255; fainter pixels (a shadow's tail) may be clipped
const ANDROID_DENSITIES = {
  mdpi: 1,
  hdpi: 1.5,
  xhdpi: 2,
  xxhdpi: 3,
  xxxhdpi: 4,
} as const;
// Longest side of a full image: the tallest iPhone screen (1320×2868 px).
const FULL_MAX_PX = 2868;
// The system splash and the overlay both load the logo at every cold start. Above about 140 KB
// a VectorDrawable loads slower than the PNGs (API 35 emulator: 141 KB ≈ PNG, 700 KB +0.8 s).
const MAX_VECTOR_BYTES = 100_000;
// Animated logo: the splash waits for the animation to finish, so keep it short.
const MAX_ANIMATION_MS = 2000;
const MAX_ANIMATION_FRAMES = 60;
const MAX_ANIMATION_INPUT_BYTES = 10_000_000;
const MAX_ANIMATION_OUTPUT_BYTES = 1_000_000;
// Android 9 (API 28) added AnimatedImageDrawable; older versions play a GIF with Movie.
const ANIMATED_IMAGE_MIN_SDK = 28;
/**
 * Full mode with a video: the image and video zoom past "fit" by at most this much. Phones
 * (about 9:19.5 against a 9:16 video) still fill; wider screens show at least 80% of each
 * side, with the background colour around it. Runtime and storyboard use the same number.
 */
export const FIT_ZOOM = 1.25;
const THEME = '@style/Theme.Splashkit';
// Same pixels, photos 25-35% smaller in the repo. The app barely shrinks: Android's build recompresses
// PNGs anyway. Not lossless WebP: it decodes 2-4x slower, at every launch.
const ANDROID_PNG = { adaptiveFiltering: true };
const STATE_FILE = '.splashkit/last-run.json';
const STATE_IGNORE = '.splashkit/.gitignore';

// ---------- input ----------

/**
 * Hex (#RGB, #RGBA, #RRGGBB, #RRGGBBAA), rgb() or rgba(). Splashes are opaque, so alpha is
 * dropped, with a warning when it isn't fully opaque.
 */
export function parseColor(
  value: string,
  flag: string,
  warnings?: Warning[]
): t.Rgb {
  const v = value.trim();
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(v)?.[1];
  const fn =
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+%?)\s*)?\)$/i.exec(
      v
    );
  let rgb: number[] | undefined;
  let alpha = 1;
  if (hex) {
    const full =
      hex.length <= 4
        ? hex
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex;
    rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    if (full.length === 8) alpha = parseInt(full.slice(6), 16) / 255;
  } else if (fn) {
    rgb = fn.slice(1, 4).map(Number);
    const a = fn[4];
    if (a) alpha = a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
  }
  if (!rgb || rgb.some((n) => n > 255) || !(alpha >= 0 && alpha <= 1)) {
    throw new SplashkitError(
      'INVALID_COLOR',
      `${flag} "${value}" is not a colour.`,
      'Use hex (#RRGGBB) or rgb(r, g, b), for example --background "#101010".'
    );
  }
  if (alpha < 1) {
    warnings?.push({
      code: 'COLOR_ALPHA_IGNORED',
      message: `${flag} "${value}" has transparency; splash backgrounds are always opaque, so it is used as fully opaque.`,
    });
  }
  const [r, g, b] = rgb as [number, number, number];
  return { r, g, b };
}

export type Source = {
  bytes: Buffer;
  isSvg: boolean;
  width: number;
  height: number;
  /** GIF or WebP with more than one frame. Frame 0 is what every still output shows. */
  animated: boolean;
};

export async function readImage(file: string, flag: string): Promise<Source> {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new SplashkitError(
      'IMAGE_NOT_FOUND',
      `${flag} file not found: ${file}`,
      'Pass the path to a PNG, JPEG, SVG, GIF or WebP file.'
    );
  }
  const bytes = fs.readFileSync(file);
  let meta: sharp.Metadata;
  try {
    meta = await sharp(bytes).metadata();
  } catch {
    throw new SplashkitError(
      'IMAGE_UNREADABLE',
      `${flag} could not be read as an image: ${file}`,
      'Use a PNG, JPEG, SVG, GIF or WebP file.'
    );
  }
  if (
    !meta.width ||
    !meta.height ||
    !['png', 'jpeg', 'svg', 'gif', 'webp'].includes(meta.format)
  ) {
    throw new SplashkitError(
      'IMAGE_UNSUPPORTED',
      `${flag} must be a PNG, JPEG, SVG, GIF or WebP (got ${meta.format ?? 'unknown'}).`,
      'Export it as PNG (at least 400 px wide), SVG, or for an animation GIF/WebP.'
    );
  }
  const animated = (meta.pages ?? 1) > 1;
  if (animated) {
    // Players show a GIF frame with a 0-10 ms delay for about 100 ms; count it the same way.
    const delays = meta.delay ?? Array<number>(meta.pages ?? 1).fill(100);
    const ms = delays.reduce((a, d) => a + (d <= 10 ? 100 : d), 0);
    const limit = (code: string, what: string) =>
      new SplashkitError(
        code,
        `${flag} animation is ${what}.`,
        `Keep it to ${MAX_ANIMATION_MS / 1000} s, ${MAX_ANIMATION_FRAMES} frames and ${MAX_ANIMATION_INPUT_BYTES / 1_000_000} MB: the splash waits for it to finish.`
      );
    if ((meta.pages ?? 1) > MAX_ANIMATION_FRAMES) {
      throw limit('ANIMATION_TOO_MANY_FRAMES', `${meta.pages} frames`);
    }
    if (ms > MAX_ANIMATION_MS) {
      throw limit('ANIMATION_TOO_LONG', `${(ms / 1000).toFixed(2)} s long`);
    }
    if (bytes.length > MAX_ANIMATION_INPUT_BYTES) {
      throw limit(
        'ANIMATION_FILE_TOO_LARGE',
        `${(bytes.length / 1_000_000).toFixed(1)} MB`
      );
    }
  }
  return {
    bytes,
    isSvg: meta.format === 'svg',
    width: meta.width,
    // Animated: sharp reports the first frame's height as pageHeight.
    height: animated ? (meta.pageHeight ?? meta.height) : meta.height,
    animated,
  };
}

/** Renders the source to exactly w×h pixels, keeping its aspect ratio. */
export async function render(
  src: Source,
  w: number,
  h: number,
  png = {}
): Promise<Buffer> {
  const img = src.isSvg
    ? // SVG metadata is at 72 dpi: render at the density that hits the target size.
      sharp(src.bytes, {
        density: Math.min(Math.max((72 * w) / src.width, 72), 2400),
      })
    : sharp(src.bytes);
  return img
    .resize(w, h, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png(png)
    .toBuffer();
}

/** Widest logo box (dp) whose visible pixels stay in Android's circle and its box on the canvas. */
async function maxLogoWidth(src: Source): Promise<number> {
  const scale = 1000 / Math.max(src.width, src.height);
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const alpha = await sharp(await render(src, w, h))
    .ensureAlpha()
    .extractChannel(3)
    .raw()
    .toBuffer();
  let radius = 0;
  alpha.forEach((a, i) => {
    if (a <= VISIBLE_ALPHA) return;
    // The pixel's far corner, so a sharp-cornered logo gets exactly the geometric limit.
    const dx = Math.abs((i % w) + 0.5 - w / 2) + 0.5;
    const dy = Math.abs(Math.floor(i / w) + 0.5 - h / 2) + 0.5;
    radius = Math.max(radius, Math.hypot(dx, dy));
  });
  return Math.floor(
    Math.min(
      (ANDROID_SAFE_CIRCLE_DP / 2) * (w / radius),
      ANDROID_CANVAS_DP * Math.min(1, w / h)
    )
  );
}

/** The logo centred on Android's 288 dp transparent icon canvas. */
async function androidIcon(
  src: Source,
  w: number,
  h: number,
  scale: number
): Promise<Buffer> {
  const canvas = Math.round(ANDROID_CANVAS_DP * scale);
  const logo = await render(src, Math.round(w * scale), Math.round(h * scale));
  return sharp({
    create: {
      width: canvas,
      height: canvas,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: logo, gravity: 'center' }])
    .png(ANDROID_PNG)
    .toBuffer();
}

/**
 * Every frame scaled to w×h (aspect kept), centred on a square canvas when given (Android's icon
 * canvas, so frame 0 lines up with the system splash icon), as an animated WebP that plays once,
 * or as a GIF flattened onto the background (GIF has only on/off transparency).
 */
// ponytail: sharp holds every frame at full size: 60 frames on the 1152 px canvas peak near 320 MB in the
// CLI; render frame by frame if that ever matters.
async function animation(
  src: Source,
  w: number,
  h: number,
  canvas: number | undefined,
  gifBackground?: t.Rgb
): Promise<Buffer> {
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  let img = (
    src.isSvg
      ? sharp(src.bytes, {
          density: Math.min(Math.max((72 * w) / src.width, 72), 2400),
        })
      : sharp(src.bytes, { pages: -1 })
  ).resize(w, h, { fit: 'contain', background: clear });
  if (canvas) {
    const x = Math.floor((canvas - w) / 2);
    const y = Math.floor((canvas - h) / 2);
    img = img.extend({
      left: x,
      right: canvas - w - x,
      top: y,
      bottom: canvas - h - y,
      background: clear,
    });
  }
  return gifBackground
    ? img.flatten({ background: gifBackground }).gif({ loop: 1 }).toBuffer()
    : img.webp({ quality: 80, loop: 1 }).toBuffer();
}

/** Mean colour of the image's outer ring (16×16 grid), to compare with the background. */
async function edgeColour(src: Source): Promise<t.Rgb> {
  const n = 16;
  const px = await sharp(src.bytes)
    .resize(n, n, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const sum = { r: 0, g: 0, b: 0 };
  let count = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (x > 0 && y > 0 && x < n - 1 && y < n - 1) continue;
      const i = (y * n + x) * 3;
      sum.r += px[i]!;
      sum.g += px[i + 1]!;
      sum.b += px[i + 2]!;
      count++;
    }
  }
  return {
    r: Math.round(sum.r / count),
    g: Math.round(sum.g / count),
    b: Math.round(sum.b / count),
  };
}

/** All files at once: fixing one only to hit the next costs a full run each. */
export function checkAnimationSizes(files: { name: string; bytes: number }[]) {
  const big = files.filter((f) => f.bytes > MAX_ANIMATION_OUTPUT_BYTES);
  if (big.length === 0) return;
  throw new SplashkitError(
    'ANIMATION_TOO_LARGE',
    `Too large after conversion: ${big.map((f) => `${f.name} ${Math.round(f.bytes / 1000)} KB`).join(', ')}. The limit is ${MAX_ANIMATION_OUTPUT_BYTES / 1000} KB per file, so the app stays small and starts fast.`,
    'Use fewer frames, a smaller --logo-width, or art where less of the picture moves.'
  );
}

/** True when the app's own resources choose the status bar icon colour: then we don't. */
function setsStatusBarIcons(res: string): boolean {
  if (!fs.existsSync(res)) return false;
  return fs
    .readdirSync(res, { recursive: true, encoding: 'utf8' })
    .filter((f) => /^values[^/\\]*[/\\](?!splashkit\.xml$).*\.xml$/.test(f))
    .some((f) =>
      fs
        .readFileSync(path.join(res, f), 'utf8')
        .includes('windowLightStatusBar')
    );
}

/**
 * minSdk from the usual Gradle files, the app module first (it wins over the root ext value);
 * undefined when not found, which is treated as below 28.
 */
function androidMinSdk(root: string): number | undefined {
  for (const f of [
    'android/app/build.gradle',
    'android/build.gradle',
    'android/gradle.properties',
  ]) {
    const abs = path.join(root, f);
    if (!fs.existsSync(abs)) continue;
    for (const line of fs.readFileSync(abs, 'utf8').split('\n')) {
      const m = /^\s*(?:ext\.)?minSdk(?:Version)?\s*[=:]?\s*(\d+)/.exec(line);
      if (m?.[1]) return Number(m[1]);
    }
  }
  return undefined;
}

// ---------- project discovery ----------

function inside(root: string, rel: string): string {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    throw new SplashkitError(
      'PATH_OUTSIDE_PROJECT',
      `Refusing to touch ${abs}: it is outside the project root.`,
      undefined,
      3
    );
  }
  return abs;
}

/** The launch storyboard Info.plist names, e.g. LaunchScreen (bare RN) or SplashScreen (Expo). */
function launchStoryboard(appDir: string): string | undefined {
  const plist = path.join(appDir, 'Info.plist');
  if (!fs.existsSync(plist)) return undefined;
  const name =
    /<key>UILaunchStoryboardName<\/key>\s*<string>([^<]+)<\/string>/.exec(
      fs.readFileSync(plist, 'utf8')
    )?.[1];
  return name && fs.existsSync(path.join(appDir, `${name}.storyboard`))
    ? `${name}.storyboard`
    : undefined;
}

/** The iOS app folder (relative to root) and its launch storyboard file name. */
export function findIosApp(
  root: string
): { dir: string; storyboard: string } | undefined {
  const ios = path.join(root, 'ios');
  if (!fs.existsSync(ios)) return undefined;
  const apps = fs
    .readdirSync(ios, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() &&
        !['Pods', 'build'].includes(d.name) &&
        !d.name.endsWith('.xcodeproj') &&
        !d.name.endsWith('.xcworkspace')
    )
    .flatMap((d) => {
      const storyboard = launchStoryboard(path.join(ios, d.name));
      return storyboard ? [{ dir: path.join('ios', d.name), storyboard }] : [];
    });
  if (apps.length > 1) {
    throw new SplashkitError(
      'IOS_MULTIPLE_APPS',
      `Found more than one iOS app folder with a launch storyboard: ${apps.map((a) => a.dir).join(', ')}.`,
      'Run the generator from a project with a single iOS app target.',
      2
    );
  }
  return apps[0];
}

export function findFile(dir: string, name: string): string | undefined {
  if (!fs.existsSync(dir)) return undefined;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(p, name);
      if (found) return found;
    } else if (entry.name === name) {
      return p;
    }
  }
  return undefined;
}

// ---------- native file edits ----------

const ACTIVITY_TAG =
  /<activity\b[^>]*android:name="[\w.]*\.?MainActivity"[^>]*>/s;

export function patchManifest(xml: string): {
  xml: string;
  previousTheme?: string;
} {
  const tag = ACTIVITY_TAG.exec(xml)?.[0];
  if (!tag) {
    throw new SplashkitError(
      'ANDROID_MAIN_ACTIVITY_NOT_FOUND',
      'No <activity android:name=".MainActivity"> in AndroidManifest.xml.',
      'Set android:theme="@style/Theme.Splashkit" on your launcher activity by hand.',
      2
    );
  }
  const current = /android:theme="([^"]*)"/.exec(tag)?.[1];
  if (current === THEME) return { xml };
  const patched = current
    ? tag.replace(/android:theme="[^"]*"/, `android:theme="${THEME}"`)
    : tag.replace(
        /(\s*)(android:name="[^"]*")/,
        `$1$2$1android:theme="${THEME}"`
      );
  return { xml: xml.replace(tag, patched), previousTheme: current };
}

const INSTALL_CALL = 'Splashkit.install(this)';
const MARK = '// added by react-native-splashkit';

export function patchMainActivity(src: string): string {
  if (src.includes(INSTALL_CALL)) return src;
  let out = src;
  const imports = ['import android.os.Bundle', 'import com.splashkit.Splashkit']
    .filter((line) => !out.includes(line))
    .join('\n');
  if (imports) {
    out = out.replace(/^(package [^\n]+\n)/m, `$1\n${imports}\n`);
  }
  const onCreate =
    /override fun onCreate\(\s*savedInstanceState:\s*Bundle\?\s*\)\s*\{/;
  if (onCreate.test(out)) {
    return out.replace(onCreate, (m) => `${m}\n    ${INSTALL_CALL} ${MARK}`);
  }
  const classOpen = /class MainActivity\b[^{]*\{/;
  if (!classOpen.test(out)) {
    throw new SplashkitError(
      'ANDROID_MAIN_ACTIVITY_UNRECOGNISED',
      'Could not find `class MainActivity` in MainActivity.kt.',
      `Add \`${INSTALL_CALL}\` as the first line of MainActivity.onCreate, before super.onCreate.`,
      2
    );
  }
  return out.replace(
    classOpen,
    (m) =>
      `${m}\n\n  override fun onCreate(savedInstanceState: Bundle?) {\n    ${INSTALL_CALL} ${MARK}\n    super.onCreate(savedInstanceState)\n  }`
  );
}

// ---------- plan ----------

export async function plan(opts: GenerateOptions): Promise<Plan> {
  const root = path.resolve(opts.projectRoot);
  const warnings: Warning[] = [];
  const files = new Map<string, Buffer | null>(); // null = delete

  if (opts.mode && opts.mode !== 'logo' && opts.mode !== 'full') {
    throw new SplashkitError(
      'INVALID_MODE',
      `Unknown mode "${opts.mode}".`,
      'Use --mode logo or --mode full.'
    );
  }
  const full = opts.mode === 'full';
  const logo = await readImage(opts.logo, full ? 'image' : 'logo');
  const darkLogo = opts.darkLogo
    ? await readImage(opts.darkLogo, '--dark-logo')
    : undefined;
  const animated = Boolean(logo.animated || darkLogo?.animated);
  if (full && animated) {
    throw new SplashkitError(
      'ANIMATION_FULL_MODE',
      'A full-screen animation takes a video, not a GIF or WebP (too large and slow at full screen).',
      'Pass the first frame as the image and the animation as --video intro.mp4, or drop --mode full for an animated logo.'
    );
  }
  if ((opts.video || opts.darkVideo) && !full) {
    throw new SplashkitError(
      'VIDEO_NEEDS_FULL_MODE',
      'A splash video plays full screen, so it needs --mode full.',
      'Add --mode full ("mode": "full" in splashkit.config.json), with the video\'s first frame as the image.'
    );
  }
  if (opts.darkVideo && !opts.video) {
    throw new SplashkitError(
      'DARK_VIDEO_WITHOUT_VIDEO',
      '--dark-video needs --video for light mode too.',
      'Pass both, or neither.'
    );
  }
  const video = opts.video
    ? readVideo(opts.video, 'video', warnings)
    : undefined;
  const darkVideo = opts.darkVideo
    ? readVideo(opts.darkVideo, 'dark video', warnings)
    : undefined;
  if (video && opts.darkLogo && !darkVideo) {
    warnings.push({
      code: 'VIDEO_NO_DARK',
      message:
        'Dark mode has its own image but no --dark-video, so the light video plays over it in dark mode.',
    });
  }
  // ponytail: dominant colour of the light image only; pass --dark-background for dark mode.
  const stats = full && !opts.background && (await sharp(logo.bytes).stats());
  if (!opts.background && !(stats && stats.isOpaque)) {
    throw new SplashkitError(
      'MISSING_BACKGROUND',
      full
        ? '--background is required when the image has transparent pixels.'
        : '--background is required.',
      'Pass a hex colour, for example --background "#101010".'
    );
  }
  const background = opts.background
    ? parseColor(opts.background, '--background', warnings)
    : (stats as sharp.Stats).dominant;
  const darkBackground = opts.darkBackground
    ? parseColor(opts.darkBackground, '--dark-background', warnings)
    : undefined;

  for (const [v, src, bg, label] of [
    [video, logo, background, 'video'],
    [darkVideo, darkLogo ?? logo, darkBackground ?? background, 'dark video'],
  ] as const) {
    if (!v) continue;
    if (Math.abs(v.width / v.height - src.width / src.height) > 0.01) {
      warnings.push({
        code: 'VIDEO_IMAGE_MISMATCH',
        message: `The ${label} is ${v.width}×${v.height} but its image is ${src.width}×${src.height}; use the video's first frame as the image, or the splash jumps when the video starts.`,
      });
    }
    const edge = await edgeColour(src);
    if (
      Math.max(
        ...(['r', 'g', 'b'] as const).map((k) => Math.abs(edge[k] - bg[k]))
      ) > 24
    ) {
      warnings.push({
        code: 'VIDEO_EDGE_MISMATCH',
        message: `The ${label}'s edges don't match the background colour; tablets and unfolded foldables show the background around the video, so give the video a plain background in the same colour.`,
      });
    }
  }

  if (!full && (!Number.isInteger(opts.logoWidth) || opts.logoWidth < 1)) {
    throw new SplashkitError(
      'INVALID_LOGO_WIDTH',
      `--logo-width must be a positive whole number (got ${opts.logoWidth}).`,
      `The default is ${DEFAULT_LOGO_WIDTH}.`
    );
  }
  // Full mode: w×h is the image in pixels (SVG rendered at the cap, bitmaps never enlarged).
  const fullScale = Math.min(
    logo.isSvg ? Infinity : 1,
    FULL_MAX_PX / Math.max(logo.width, logo.height)
  );
  const w = full ? Math.round(logo.width * fullScale) : opts.logoWidth;
  const h = Math.round((w * logo.height) / logo.width);

  // Only look for an iOS app when iOS may be generated (an Android-only run ignores ios/).
  const iosApp =
    !opts.platforms || opts.platforms.includes('ios')
      ? findIosApp(root)
      : undefined;
  const iosDir = iosApp?.dir;
  const androidMain = path.join('android', 'app', 'src', 'main');
  const hasAndroid = fs.existsSync(
    path.join(root, androidMain, 'AndroidManifest.xml')
  );
  const platforms =
    opts.platforms ??
    ([iosDir && 'ios', hasAndroid && 'android'].filter(Boolean) as Platform[]);
  if (platforms.length === 0) {
    throw new SplashkitError(
      'PROJECT_NOT_FOUND',
      `No ios/ or android/ app found in ${root}.`,
      'Run the command from your React Native project root, or pass --project-root.',
      2
    );
  }

  for (const [src, flag] of [
    [logo, full ? 'image' : 'logo'],
    [darkLogo, '--dark-logo'],
  ] as const) {
    // With a video the image is its first frame, as large as the video (≤ 1920 px) on purpose.
    if (
      full &&
      !video &&
      src &&
      !src.isSvg &&
      Math.max(src.width, src.height) < 2000
    ) {
      warnings.push({
        code: 'IMAGE_LOW_RESOLUTION',
        message: `${flag} is ${src.width}×${src.height} px; at least 2000 px on the long side (or an SVG) keeps it sharp on large phones and tablets.`,
      });
    } else if (!full && src && !src.isSvg && src.width < w * 4) {
      warnings.push({
        code: 'LOGO_LOW_RESOLUTION',
        message: `${flag} is ${src.width} px wide; ${w * 4} px or an SVG keeps it sharp on the densest screens.`,
      });
    }
  }

  const animations: { name: string; bytes: number }[] = [];
  if (platforms.includes('android')) {
    if (!hasAndroid) {
      throw new SplashkitError(
        'ANDROID_PROJECT_NOT_FOUND',
        `${androidMain}/AndroidManifest.xml not found.`,
        'Pass --platforms ios to skip Android.',
        2
      );
    }
    if (!full) {
      // Both logos share one box, so the tighter one sets the limit. Frame 0 is what gets masked.
      const maxW = Math.min(
        await maxLogoWidth(logo),
        darkLogo ? await maxLogoWidth(darkLogo) : Infinity
      );
      if (w > maxW) {
        throw new SplashkitError(
          'LOGO_TOO_LARGE_FOR_ANDROID',
          `A ${w}×${h} dp logo does not fit Android's 192 dp splash circle; visible parts would be cut off.`,
          `Use --logo-width ${maxW} or less for this logo ("logoWidth" in splashkit.config.json).`
        );
      }
    }

    const res = path.join(androidMain, 'res');
    // An SVG logo becomes one VectorDrawable; PNGs only when the converter can't draw it.
    const vector = (src: Source | undefined, flag: string) => {
      if (full || !src?.isSvg) return null;
      const r = svgToVector(
        src.bytes.toString('utf8'),
        w,
        h,
        ANDROID_CANVAS_DP
      );
      if ('xml' in r && r.xml.length <= MAX_VECTOR_BYTES) {
        return Buffer.from(r.xml);
      }
      warnings.push({
        code: 'SVG_NOT_VECTOR',
        message:
          'xml' in r
            ? `${flag} makes a ${Math.round(r.xml.length / 1000)} KB vector drawable, which would load slower at launch than PNGs; Android gets PNGs instead.`
            : `${flag} uses ${r.unsupported}, which the Android vector conversion doesn't support; Android gets PNGs instead.`,
      });
      return null;
    };
    const lightVector = vector(logo, 'logo');
    const darkVector = vector(darkLogo, '--dark-logo');
    files.set(path.join(res, 'drawable', 'splashkit_logo.xml'), lightVector);
    files.set(
      path.join(res, 'drawable-night', 'splashkit_logo.xml'),
      darkVector
    );
    // Each mode deletes the other mode's files: the runtime picks the mode by which drawable exists.
    for (const [q, scale] of Object.entries(ANDROID_DENSITIES)) {
      files.set(
        path.join(res, `drawable-${q}`, 'splashkit_logo.png'),
        full || lightVector ? null : await androidIcon(logo, w, h, scale)
      );
      files.set(
        path.join(res, `drawable-night-${q}`, 'splashkit_logo.png'),
        darkLogo && !full && !darkVector
          ? await androidIcon(darkLogo, w, h, scale)
          : null
      );
    }
    // Animated logo: the overlay plays these once the app starts; the system splash shows frame 0.
    // A still side gets a one-frame file, so light and dark take the same path at runtime.
    const legacy =
      animated && (androidMinSdk(root) ?? 0) < ANIMATED_IMAGE_MIN_SDK;
    for (const [dir, src, bg] of [
      ['raw', logo, background],
      ['raw-night', darkLogo, darkBackground ?? background],
    ] as const) {
      const dark = dir === 'raw-night' ? ' (dark)' : '';
      const webp =
        animated && src
          ? await animation(src, w * 4, h * 4, ANDROID_CANVAS_DP * 4)
          : null;
      animations.push({ name: `Android${dark}`, bytes: webp?.length ?? 0 });
      files.set(path.join(res, dir, 'splashkit_animation.webp'), webp);
      const gif =
        legacy && src
          ? await animation(src, w * 3, h * 3, ANDROID_CANVAS_DP * 3, bg)
          : null;
      animations.push({
        name: `Android 7-8.1 GIF${dark}`,
        bytes: gif?.length ?? 0,
      });
      files.set(path.join(res, dir, 'splashkit_animation_legacy.gif'), gif);
    }
    files.set(
      path.join(res, 'drawable-nodpi', 'splashkit_image.png'),
      full ? await render(logo, w, h, ANDROID_PNG) : null
    );
    files.set(
      path.join(res, 'drawable-night-nodpi', 'splashkit_image.png'),
      darkLogo && full ? await render(darkLogo, w, h, ANDROID_PNG) : null
    );
    // Video: the overlay plays it over the image; MediaPlayer reads content, not the extension.
    files.set(
      path.join(res, 'raw', 'splashkit_video.mp4'),
      video?.bytes ?? null
    );
    files.set(
      path.join(res, 'raw-night', 'splashkit_video.mp4'),
      darkVideo?.bytes ?? null
    );
    if (full) {
      warnings.push({
        code: 'ANDROID_TWO_STAGE',
        message:
          'Android draws its own splash first (background colour only), then the full image once the app starts. It cannot show a full image natively.',
      });
    }

    const manifestPath = path.join(androidMain, 'AndroidManifest.xml');
    const manifest = fs.readFileSync(path.join(root, manifestPath), 'utf8');
    const { xml, previousTheme } = patchManifest(manifest);
    files.set(manifestPath, Buffer.from(xml));

    // Theme to switch to once the splash is gone: the activity's own theme,
    // else what an earlier run recorded, else the application theme.
    const valuesPath = path.join(res, 'values', 'splashkit.xml');
    const earlierXml = fs.existsSync(path.join(root, valuesPath))
      ? fs.readFileSync(path.join(root, valuesPath), 'utf8')
      : '';
    const earlier = (/"Theme\.Splashkit\.App" parent="([^"]+)"/.exec(
      earlierXml
    ) ?? /postSplashScreenTheme">([^<]+)</.exec(earlierXml))?.[1];
    const appTheme = /<application\b[^>]*android:theme="([^"]+)"/s.exec(
      manifest
    )?.[1];
    const postSplashTheme =
      previousTheme ?? earlier ?? appTheme ?? '@style/AppTheme';

    files.set(
      valuesPath,
      Buffer.from(
        t.androidValues({
          background,
          postSplashTheme,
          full,
          statusBar: !setsStatusBarIcons(path.join(root, res)),
        })
      )
    );
    files.set(
      path.join(res, 'values-night', 'splashkit.xml'),
      darkBackground ? Buffer.from(t.androidNightValues(darkBackground)) : null
    );

    const activity = findFile(
      path.join(root, androidMain, 'java'),
      'MainActivity.kt'
    );
    if (!activity) {
      throw new SplashkitError(
        'ANDROID_MAIN_ACTIVITY_NOT_FOUND',
        'MainActivity.kt not found under android/app/src/main/java.',
        `Java activities aren't edited automatically: call \`Splashkit.install(this)\` before super.onCreate.`,
        2
      );
    }
    files.set(
      path.relative(root, activity),
      Buffer.from(patchMainActivity(fs.readFileSync(activity, 'utf8')))
    );
  }

  if (platforms.includes('ios')) {
    if (!iosDir) {
      throw new SplashkitError(
        'IOS_PROJECT_NOT_FOUND',
        'No ios/<App>/ folder whose Info.plist names an existing launch storyboard (UILaunchStoryboardName).',
        'Pass --platforms android to skip iOS.',
        2
      );
    }
    const assets = path.join(iosDir, 'Images.xcassets');
    if (!fs.existsSync(path.join(root, assets))) {
      throw new SplashkitError(
        'IOS_ASSETS_NOT_FOUND',
        `${assets} not found.`,
        'Add an asset catalog named Images.xcassets to the app target.',
        2
      );
    }

    const pngs: [string, Buffer][] = [];
    if (full) {
      pngs.push(['image.png', await render(logo, w, h)]);
      if (darkLogo) pngs.push(['image-dark.png', await render(darkLogo, w, h)]);
    }
    for (const scale of full ? [] : [1, 2, 3]) {
      pngs.push([
        `logo@${scale}x.png`,
        await render(logo, w * scale, h * scale),
      ]);
      if (darkLogo) {
        pngs.push([
          `logo-dark@${scale}x.png`,
          await render(darkLogo, w * scale, h * scale),
        ]);
      }
    }
    // iOS caches launch screens: a new image name per new image makes a
    // reinstall show the new one.
    const hash = createHash('sha256');
    for (const [, png] of pngs) hash.update(png);
    if (video) hash.update('fit'); // layout change: a new name makes iOS drop the cached launch screen
    const imageName = `Splashkit${full ? 'Image' : 'Logo'}-${hash.digest('hex').slice(0, 8)}`;
    const imageset = path.join(assets, `${imageName}.imageset`);

    for (const old of fs.readdirSync(path.join(root, assets))) {
      if (
        /^Splashkit(Logo|Image)-.*\.imageset$/.test(old) &&
        old !== `${imageName}.imageset`
      ) {
        for (const f of fs.readdirSync(path.join(root, assets, old))) {
          files.set(path.join(assets, old, f), null);
        }
      }
    }
    for (const [name, png] of pngs) files.set(path.join(imageset, name), png);
    files.set(
      path.join(imageset, 'Contents.json'),
      Buffer.from(
        full
          ? t.iosFullImageset(Boolean(darkLogo))
          : t.iosImageset(Boolean(darkLogo))
      )
    );
    for (const [name, src] of [
      ['SplashkitAnimation', logo],
      ['SplashkitAnimationDark', darkLogo],
    ] as const) {
      const set = path.join(assets, `${name}.dataset`);
      const on = animated && src;
      const webp = on ? await animation(src, w * 3, h * 3, undefined) : null;
      animations.push({
        name: name.endsWith('Dark') ? 'iOS (dark)' : 'iOS',
        bytes: webp?.length ?? 0,
      });
      files.set(path.join(set, 'animation.webp'), webp);
      files.set(
        path.join(set, 'Contents.json'),
        on ? Buffer.from(t.iosDataset()) : null
      );
    }
    for (const [name, v] of [
      ['SplashkitVideo', video],
      ['SplashkitVideoDark', darkVideo],
    ] as const) {
      const set = path.join(assets, `${name}.dataset`);
      for (const ext of ['mp4', 'mov']) {
        files.set(
          path.join(set, `video.${ext}`),
          v?.ext === ext ? v.bytes : null
        );
      }
      files.set(
        path.join(set, 'Contents.json'),
        v
          ? Buffer.from(
              t.iosDataset(
                `video.${v.ext}`,
                v.ext === 'mov' ? 'com.apple.quicktime-movie' : 'public.mpeg-4'
              )
            )
          : null
      );
    }
    files.set(
      path.join(assets, 'SplashkitBackground.colorset', 'Contents.json'),
      Buffer.from(t.iosColorset(background, darkBackground))
    );
    files.set(
      path.join(iosDir, iosApp!.storyboard),
      Buffer.from(
        t.iosStoryboard({
          imageName,
          width: w,
          height: h,
          background,
          full,
          fitZoom: video ? FIT_ZOOM : undefined,
        })
      )
    );
  }

  checkAnimationSizes(animations);

  const changes: Change[] = [];
  for (const [rel, content] of [...files].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const abs = inside(root, rel);
    const exists = fs.existsSync(abs);
    if (content === null) {
      if (exists) changes.push({ path: rel, action: 'delete' });
      continue;
    }
    const action: Action = !exists
      ? 'create'
      : fs.readFileSync(abs).equals(content)
        ? 'unchanged'
        : 'update';
    changes.push({ path: rel, action, content });
  }
  return {
    root,
    changes,
    warnings,
    inputs: {
      full,
      logo,
      darkLogo,
      background,
      darkBackground,
      w,
      h,
      video,
      darkVideo,
    },
  };
}

// ---------- apply / undo ----------

type State = { version: 1; files: { path: string; before: string | null }[] };

function removeEmptyDirs(root: string, rel: string) {
  let dir = path.dirname(inside(root, rel));
  while (dir.startsWith(root + path.sep) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

/** remember: false skips the undo state (Expo prebuild regenerates the native projects anyway). */
export function apply(p: Plan, { remember = true } = {}): void {
  const touched = p.changes.filter((c) => c.action !== 'unchanged');
  if (touched.length === 0) return; // keep the earlier run undoable
  const state: State = {
    version: 1,
    files: touched.map((c) => {
      const abs = inside(p.root, c.path);
      return {
        path: c.path,
        before: fs.existsSync(abs)
          ? fs.readFileSync(abs).toString('base64')
          : null,
      };
    }),
  };
  for (const c of touched) {
    const abs = inside(p.root, c.path);
    if (c.action === 'delete') {
      fs.rmSync(abs);
      removeEmptyDirs(p.root, c.path);
    } else {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, c.content!);
    }
  }
  const statePath = inside(p.root, STATE_FILE);
  // An older run's undo state would put back files from before this run.
  if (!remember) return fs.rmSync(statePath, { force: true });
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state) + '\n');
  fs.writeFileSync(inside(p.root, STATE_IGNORE), '*\n');
}

export function undo(projectRoot: string): Change[] {
  const root = path.resolve(projectRoot);
  const statePath = inside(root, STATE_FILE);
  if (!fs.existsSync(statePath)) {
    throw new SplashkitError(
      'NOTHING_TO_UNDO',
      'No earlier generate run to undo in this project.',
      `Undo uses ${STATE_FILE}, written by the last generate that changed files.`
    );
  }
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as State;
  const changes: Change[] = [];
  for (const f of state.files) {
    const abs = inside(root, f.path);
    if (f.before === null) {
      if (fs.existsSync(abs)) {
        fs.rmSync(abs);
        removeEmptyDirs(root, f.path);
      }
      changes.push({ path: f.path, action: 'delete' });
    } else {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, Buffer.from(f.before, 'base64'));
      changes.push({ path: f.path, action: 'update' });
    }
  }
  fs.rmSync(statePath);
  // Keep the ignore file while preview images are still there.
  const ignore = inside(root, STATE_IGNORE);
  if (fs.readdirSync(path.dirname(ignore)).join() === '.gitignore') {
    fs.rmSync(ignore);
  }
  removeEmptyDirs(root, STATE_FILE);
  return changes;
}
