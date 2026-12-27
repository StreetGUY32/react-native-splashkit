/**
 * @jest-environment node
 */
import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  apply,
  checkAnimationSizes,
  patchMainActivity,
  patchManifest,
  plan,
  SplashkitError,
  undo,
  type GenerateOptions,
} from '../core';
import { doctor } from '../doctor';
import { preview } from '../preview';

const EXAMPLE = path.join(__dirname, '..', '..', 'example');
const VIDEOS = path.join(__dirname, 'fixtures', 'video');
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" rx="20" fill="#7c3aed"/></svg>`;

let root: string;
let opts: GenerateOptions;

// Every file under root, path -> bytes, ignoring the undo state.
function snapshot(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else
        out.set(path.relative(dir, p), fs.readFileSync(p).toString('base64'));
    }
  };
  walk(dir);
  return out;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'splashkit-'));
  // Only the files the generator reads or writes, not Pods or builds.
  for (const rel of [
    'ios/SplashkitExample',
    'android/app/src/main/AndroidManifest.xml',
    'android/app/src/main/java',
    'android/app/src/main/res',
  ]) {
    fs.cpSync(path.join(EXAMPLE, rel), path.join(root, rel), {
      recursive: true,
    });
  }
  fs.writeFileSync(path.join(root, 'logo.svg'), LOGO_SVG);
  opts = {
    projectRoot: root,
    logo: path.join(root, 'logo.svg'),
    background: '#101010',
    darkBackground: '#000',
    logoWidth: 100,
  };
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

// A 200×100 logo whose box grows each frame; frame 0 is the full box.
async function writeGif(file: string, frames: number, delayMs: number) {
  const pages: Buffer[] = [];
  for (let i = 0; i < frames; i++) {
    const inset = i === 0 ? 0 : (i % 5) * 4;
    pages.push(
      await sharp({
        create: {
          width: 200,
          height: 100,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([
          {
            input: await sharp({
              create: {
                width: 200 - 2 * inset,
                height: 100 - 2 * inset,
                channels: 4,
                background: { r: 124, g: 58, b: 237, alpha: 1 },
              },
            })
              .png()
              .toBuffer(),
            left: inset,
            top: inset,
          },
        ])
        .png()
        .toBuffer()
    );
  }
  await sharp(pages, { join: { animated: true } })
    .gif({ delay: Array(frames).fill(delayMs), loop: 1 })
    .toFile(file);
}

describe('generate', () => {
  it('writes both platforms, then a second run changes nothing', async () => {
    const first = await plan(opts);
    // The example app already has a generated splash, so only some files change.
    expect(first.changes.some((c) => c.action !== 'unchanged')).toBe(true);
    apply(first);

    const files = snapshot(root);
    expect(files.has('android/app/src/main/res/values/splashkit.xml')).toBe(
      true
    );
    // Icon when another app opens this one too (Android 13+ defaults to colour only).
    expect(
      Buffer.from(
        files.get('android/app/src/main/res/values/splashkit.xml') ?? '',
        'base64'
      ).toString()
    ).toContain(
      'windowSplashScreenBehavior" tools:targetApi="33">icon_preferred'
    );
    expect(
      Buffer.from(
        files.get('android/app/src/main/res/values/splashkit.xml') ?? '',
        'base64'
      ).toString()
    ).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(
      [...files.keys()].some((f) =>
        /SplashkitLogo-[0-9a-f]{8}\.imageset\/logo@3x\.png$/.test(f)
      )
    ).toBe(true);

    // An SVG logo is one VectorDrawable on Android, no density PNGs.
    const res = 'android/app/src/main/res';
    expect(files.has(`${res}/drawable/splashkit_logo.xml`)).toBe(true);
    expect(files.has(`${res}/drawable-xxxhdpi/splashkit_logo.png`)).toBe(false);

    const second = await plan(opts);
    expect(second.changes.filter((c) => c.action !== 'unchanged')).toEqual([]);
  });

  it('writes the storyboard Info.plist names (Expo: SplashScreen), and apply can skip undo state', async () => {
    const app = path.join(root, 'ios/SplashkitExample');
    fs.renameSync(
      path.join(app, 'LaunchScreen.storyboard'),
      path.join(app, 'SplashScreen.storyboard')
    );
    const plist = path.join(app, 'Info.plist');
    fs.writeFileSync(
      plist,
      fs
        .readFileSync(plist, 'utf8')
        .replace(
          /(<key>UILaunchStoryboardName<\/key>\s*<string>)LaunchScreen/,
          '$1SplashScreen'
        )
    );
    apply(await plan({ ...opts, background: '#222222' })); // earlier CLI run, undoable
    const p = await plan(opts);
    expect(p.changes.map((c) => c.path)).toContain(
      'ios/SplashkitExample/SplashScreen.storyboard'
    );
    apply(p, { remember: false });
    // The older undo state is gone: it would put back files from before this run.
    expect(fs.existsSync(path.join(root, '.splashkit/last-run.json'))).toBe(
      false
    );
    expect(fs.existsSync(path.join(app, 'LaunchScreen.storyboard'))).toBe(
      false
    );
  });

  it('undo puts every file back', async () => {
    const before = snapshot(root);
    apply(await plan(opts));
    undo(root);
    expect(snapshot(root)).toEqual(before);
  });

  it.each([
    [
      'the SVG uses something a VectorDrawable cannot draw',
      LOGO_SVG.replace(
        '<rect',
        '<defs><linearGradient id="g"/></defs><rect fill="url(#g)"'
      ).replace(' fill="#7c3aed"', ''),
      /gradients/,
    ],
    [
      'the vector drawable would be too big to load fast',
      LOGO_SVG.replace(
        '</svg>',
        '<rect x="1" y="1" width="2" height="2" fill="#7c3aed"/>'.repeat(2000) +
          '</svg>'
      ),
      /KB vector drawable/,
    ],
  ])('falls back to PNGs when %s', async (_, svg, reason) => {
    fs.writeFileSync(opts.logo, svg);
    const p = await plan(opts);
    expect(
      p.warnings.find((w) => w.code === 'SVG_NOT_VECTOR')?.message
    ).toMatch(reason);
    apply(p);
    const res = path.join(root, 'android/app/src/main/res');
    expect(fs.existsSync(path.join(res, 'drawable/splashkit_logo.xml'))).toBe(
      false
    );
    const icon = await sharp(
      path.join(res, 'drawable-xxxhdpi/splashkit_logo.png')
    ).metadata();
    expect([icon.width, icon.height]).toEqual([1152, 1152]); // 288 dp at 4x
  });

  it('the undo file is ignored by git, and undo leaves nothing behind', async () => {
    apply(await plan(opts));
    const dir = path.join(root, '.splashkit');
    expect(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8')).toBe('*\n');
    undo(root);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('matches the status bar icons to the background, unless the app theme sets them', async () => {
    const res = path.join(root, 'android/app/src/main/res');
    const values = (dir: string) =>
      fs.readFileSync(path.join(res, dir, 'splashkit.xml'), 'utf8');
    const light = { ...opts, background: '#ffffff' };
    apply(await plan(light));
    expect(values('values')).toContain('splashkit_light_status_bar">true<');
    expect(values('values-night')).toContain(
      'splashkit_light_status_bar">false<'
    );
    expect(values('values')).toContain(
      'postSplashScreenTheme">@style/Theme.Splashkit.App<'
    );
    // A second run still finds the app's theme, not our own wrapper.
    apply(await plan({ ...light, background: '#fffffe' }));
    expect(values('values')).toContain(
      '"Theme.Splashkit.App" parent="@style/AppTheme"'
    );

    const styles = path.join(res, 'values/styles.xml');
    fs.writeFileSync(
      styles,
      fs
        .readFileSync(styles, 'utf8')
        .replace(
          '</style>',
          '<item name="android:windowLightStatusBar">false</item></style>'
        )
    );
    apply(await plan(light));
    expect(values('values')).toContain(
      'postSplashScreenTheme">@style/AppTheme<'
    );
    expect(values('values')).not.toContain('Theme.Splashkit.App');
  });

  it('a new logo replaces the old imageset', async () => {
    apply(await plan(opts));
    fs.writeFileSync(opts.logo, LOGO_SVG.replace('#7c3aed', '#ef4444'));
    const next = await plan(opts);
    const deleted = next.changes.filter((c) => c.action === 'delete');
    expect(deleted.length).toBeGreaterThan(0);
    expect(deleted.every((c) => c.path.includes('SplashkitLogo-'))).toBe(true);
    apply(next);
    const assets = path.join(root, 'ios/SplashkitExample/Images.xcassets');
    expect(
      fs.readdirSync(assets).filter((d) => d.startsWith('SplashkitLogo-'))
    ).toHaveLength(1);
  });

  it('full mode swaps the logo for a full image, and undo swaps it back', async () => {
    apply(await plan(opts));
    const image = path.join(root, 'image.svg');
    fs.writeFileSync(image, LOGO_SVG.replace(' rx="20"', '')); // opaque
    const logoMode = snapshot(root);
    logoMode.delete('.splashkit/last-run.json'); // undo only goes back one run
    logoMode.delete('.splashkit/.gitignore');
    const full = {
      ...opts,
      logo: image,
      background: undefined,
      mode: 'full' as const,
    };

    const p = await plan(full);
    expect(p.warnings.map((w) => w.code)).toContain('ANDROID_TWO_STAGE');
    apply(p);
    const res = path.join(root, 'android/app/src/main/res');
    const png = await sharp(
      path.join(res, 'drawable-nodpi/splashkit_image.png')
    ).metadata();
    expect([png.width, png.height]).toEqual([2868, 1434]); // SVG rendered at the cap
    expect(fs.existsSync(path.join(res, 'drawable-xxxhdpi'))).toBe(false);
    expect(fs.existsSync(path.join(res, 'drawable/splashkit_logo.xml'))).toBe(
      false
    );
    const values = fs.readFileSync(
      path.join(res, 'values/splashkit.xml'),
      'utf8'
    );
    expect(values).toContain('@android:color/transparent');
    expect(values).toMatch(/>#7.3.E.</); // ~#7C3AED, the image's dominant colour (binned)
    const ios = path.join(root, 'ios/SplashkitExample');
    expect(
      fs.readFileSync(path.join(ios, 'LaunchScreen.storyboard'), 'utf8')
    ).toContain('scaleAspectFill');
    expect(
      fs
        .readdirSync(path.join(ios, 'Images.xcassets'))
        .filter((d) => /^Splashkit(Logo|Image)-/.test(d))
    ).toEqual([expect.stringMatching(/^SplashkitImage-/)]);

    const again = await plan(full);
    expect(again.changes.filter((c) => c.action !== 'unchanged')).toEqual([]);
    undo(root);
    expect(snapshot(root)).toEqual(logoMode);
  });

  it('full mode needs --background for a transparent image', async () => {
    // LOGO_SVG has transparent rounded corners: no dominant colour to fall back on.
    await expect(
      plan({ ...opts, background: undefined, mode: 'full' })
    ).rejects.toMatchObject({ code: 'MISSING_BACKGROUND' });
  });

  it('an animated logo writes the animation per platform, frame 0 as the still splash', async () => {
    const gif = path.join(root, 'logo.gif');
    await writeGif(gif, 10, 100);
    const p = await plan({ ...opts, logo: gif });
    apply(p);
    const res = path.join(root, 'android/app/src/main/res');
    const webp = fs.readFileSync(
      path.join(res, 'raw/splashkit_animation.webp')
    );
    const meta = await sharp(webp).metadata();
    expect(meta.pages).toBe(10);
    expect(meta.width).toBe(288 * 4); // Android icon canvas, so frame 0 lines up
    // The timing checked on the input is the timing that plays.
    expect((meta.delay ?? []).reduce((a, b) => a + b, 0)).toBe(1000);
    // Frame 0 of the animation is the same picture as the still icon the system splash shows.
    const frame0 = await sharp(webp).raw().toBuffer();
    const still = await sharp(
      path.join(res, 'drawable-xxxhdpi/splashkit_logo.png')
    )
      .raw()
      .toBuffer();
    // Same placement; lossy WebP only shifts a few edge values.
    const off = frame0.filter(
      (v, i) => Math.abs(v - (still[i] ?? 0)) > 20
    ).length;
    expect(off / frame0.length).toBeLessThan(0.001);
    // Example has no minSdk in the copied files: Android 7-8.1 get a GIF too.
    expect(
      fs.existsSync(path.join(res, 'raw/splashkit_animation_legacy.gif'))
    ).toBe(true);
    // No dark logo: no dark animation.
    expect(fs.existsSync(path.join(res, 'raw-night'))).toBe(false);
    const assets = path.join(root, 'ios/SplashkitExample/Images.xcassets');
    expect(
      (
        await sharp(
          path.join(assets, 'SplashkitAnimation.dataset/animation.webp')
        ).metadata()
      ).pages
    ).toBe(10);
    expect(
      fs.existsSync(path.join(assets, 'SplashkitAnimationDark.dataset'))
    ).toBe(false);

    // Back to a still logo: every animation file goes.
    apply(await plan(opts));
    expect(fs.existsSync(path.join(res, 'raw'))).toBe(false);
    expect(fs.existsSync(path.join(assets, 'SplashkitAnimation.dataset'))).toBe(
      false
    );
  });

  it('a still side of an animated splash gets a one-frame animation; minSdk 28+ skips the GIF', async () => {
    const gif = path.join(root, 'logo.gif');
    await writeGif(gif, 4, 100);
    fs.writeFileSync(
      path.join(root, 'android/build.gradle'),
      'buildscript {\n  ext {\n    // minSdkVersion = 21\n    minSdkVersion = 28\n  }\n}\n'
    );
    apply(await plan({ ...opts, logo: gif, darkLogo: opts.logo }));
    const res = path.join(root, 'android/app/src/main/res');
    expect(
      (
        await sharp(
          path.join(res, 'raw-night/splashkit_animation.webp')
        ).metadata()
      ).pages ?? 1
    ).toBe(1);
    expect(
      fs.existsSync(path.join(res, 'raw/splashkit_animation_legacy.gif'))
    ).toBe(false);
    // iOS: the still dark logo is a one-frame data set, so the light animation never plays in dark mode.
    const dark = path.join(
      root,
      'ios/SplashkitExample/Images.xcassets/SplashkitAnimationDark.dataset/animation.webp'
    );
    expect((await sharp(dark).metadata()).pages ?? 1).toBe(1);
  });

  it('names every animation file over the size limit at once', () => {
    const check = (...bytes: number[]) =>
      checkAnimationSizes(
        ['Android', 'Android 7-8.1 GIF', 'iOS'].map((name, i) => ({
          name,
          bytes: bytes[i]!,
        }))
      );
    expect(() => check(1_000_000, 1, 1)).not.toThrow();
    expect(() => check(1_568_000, 5_081_000, 900_000)).toThrow(
      'Android 1568 KB, Android 7-8.1 GIF 5081 KB. The limit'
    );
  });

  it('rejects an animation that is too long, or in full mode', async () => {
    const gif = path.join(root, 'logo.gif');
    await writeGif(gif, 25, 100); // 2.5 s
    await expect(plan({ ...opts, logo: gif })).rejects.toMatchObject({
      code: 'ANIMATION_TOO_LONG',
    });
    await writeGif(gif, 5, 100);
    await expect(
      plan({ ...opts, logo: gif, mode: 'full' })
    ).rejects.toMatchObject({ code: 'ANIMATION_FULL_MODE' });
    await writeGif(gif, 61, 20);
    await expect(plan({ ...opts, logo: gif })).rejects.toMatchObject({
      code: 'ANIMATION_TOO_MANY_FRAMES',
    });
    // Players show 0 ms frames for about 100 ms: 25 of them is 2.5 s.
    await writeGif(gif, 25, 0);
    await expect(plan({ ...opts, logo: gif })).rejects.toMatchObject({
      code: 'ANIMATION_TOO_LONG',
    });
  });

  it('full mode copies a video to both platforms, and a run without it deletes it', async () => {
    const full = {
      ...opts,
      mode: 'full' as const,
      logo: path.join(VIDEOS, 'frame.png'),
      video: path.join(VIDEOS, 'ok.mp4'),
    };
    const p = await plan(full);
    const codes = p.warnings.map((w) => w.code);
    expect(codes).toContain('VIDEO_EDGE_MISMATCH'); // test pattern edges vs #101010
    expect(codes).not.toContain('VIDEO_IMAGE_MISMATCH');
    apply(p);
    const bytes = fs.readFileSync(path.join(VIDEOS, 'ok.mp4'));
    const res = path.join(root, 'android/app/src/main/res');
    expect(fs.readFileSync(path.join(res, 'raw/splashkit_video.mp4'))).toEqual(
      bytes
    );
    expect(fs.existsSync(path.join(res, 'raw-night'))).toBe(false);
    const assets = path.join(root, 'ios/SplashkitExample/Images.xcassets');
    const set = path.join(assets, 'SplashkitVideo.dataset');
    expect(fs.readFileSync(path.join(set, 'video.mp4'))).toEqual(bytes);
    expect(fs.readFileSync(path.join(set, 'Contents.json'), 'utf8')).toContain(
      'public.mpeg-4'
    );
    const storyboard = path.join(
      root,
      'ios/SplashkitExample/LaunchScreen.storyboard'
    );
    expect(fs.readFileSync(storyboard, 'utf8')).toContain('multiplier="1.25"');

    // MOV keeps its type on iOS; a dark video goes to raw-night and the dark data set.
    apply(
      await plan({
        ...full,
        video: path.join(VIDEOS, 'ok.mov'),
        darkVideo: path.join(VIDEOS, 'ok.mp4'),
      })
    );
    expect(fs.existsSync(path.join(set, 'video.mp4'))).toBe(false);
    expect(fs.readFileSync(path.join(set, 'Contents.json'), 'utf8')).toContain(
      'com.apple.quicktime-movie'
    );
    expect(fs.existsSync(path.join(res, 'raw-night/splashkit_video.mp4'))).toBe(
      true
    );
    expect(
      fs.existsSync(path.join(assets, 'SplashkitVideoDark.dataset/video.mp4'))
    ).toBe(true);

    apply(await plan({ ...full, video: undefined }));
    expect(fs.existsSync(path.join(res, 'raw'))).toBe(false);
    expect(fs.existsSync(set)).toBe(false);
    expect(fs.readFileSync(storyboard, 'utf8')).not.toContain(
      'multiplier="1.25"'
    );
  });

  it('rejects a video that would not play the same everywhere, with an ffmpeg fix', async () => {
    const full = {
      ...opts,
      mode: 'full' as const,
      logo: path.join(VIDEOS, 'frame.png'),
    };
    for (const [file, code] of [
      ['notvideo.mp4', 'VIDEO_NOT_MP4'],
      ['hevc.mp4', 'VIDEO_CODEC'],
      ['high10.mp4', 'VIDEO_PROFILE'],
      ['avc3.mp4', 'VIDEO_AVC3'],
      ['fragmented.mp4', 'VIDEO_FRAGMENTED'],
      ['rotated.mp4', 'VIDEO_ROTATED'],
      ['big.mp4', 'VIDEO_TOO_LARGE'],
      ['fps60.mp4', 'VIDEO_FPS'],
      ['long.mp4', 'VIDEO_TOO_LONG'],
    ]) {
      const err = await plan({ ...full, video: path.join(VIDEOS, file!) }).then(
        () => undefined,
        (e: SplashkitError) => e
      );
      expect([file, err?.code]).toEqual([file, code]);
      expect(err?.hint).toMatch(/^ffmpeg -i /);
    }
    const audio = await plan({
      ...full,
      video: path.join(VIDEOS, 'audio.mp4'),
    });
    expect(audio.warnings.map((w) => w.code)).toContain('VIDEO_AUDIO');
    await expect(
      plan({ ...opts, video: path.join(VIDEOS, 'ok.mp4') })
    ).rejects.toMatchObject({ code: 'VIDEO_NEEDS_FULL_MODE' });
    await expect(
      plan({ ...full, darkVideo: path.join(VIDEOS, 'ok.mp4') })
    ).rejects.toMatchObject({ code: 'DARK_VIDEO_WITHOUT_VIDEO' });
  });

  it('takes hex or rgb() colours; alpha is dropped with a warning', async () => {
    for (const background of ['#101010', '101010', '#111', 'rgb(16, 16, 16)']) {
      const p = await plan({ ...opts, background });
      expect(p.warnings.map((w) => w.code)).not.toContain(
        'COLOR_ALPHA_IGNORED'
      );
    }
    const p = await plan({ ...opts, background: 'rgba(16,16,16,0.5)' });
    expect(p.inputs.background).toEqual({ r: 16, g: 16, b: 16 });
    expect(p.warnings.map((w) => w.code)).toContain('COLOR_ALPHA_IGNORED');
    const hex = await plan({ ...opts, background: '#10101080' });
    expect(hex.inputs.background).toEqual({ r: 16, g: 16, b: 16 });
    expect(hex.warnings.map((w) => w.code)).toContain('COLOR_ALPHA_IGNORED');
    expect((await plan({ ...opts, background: '#101010ff' })).warnings).toEqual(
      []
    );
    for (const background of ['rgb(300,0,0)', 'rgba(1,2,3,2)', '#12345']) {
      await expect(plan({ ...opts, background })).rejects.toMatchObject({
        code: 'INVALID_COLOR',
      });
    }
  });

  it('dry run writes nothing', async () => {
    const before = snapshot(root);
    await plan(opts);
    expect(snapshot(root)).toEqual(before);
  });

  // Square canvas with a centred square of art covering `part` of its width.
  const padded = (part: number, opacity = 0) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#000" opacity="${opacity}"/><rect x="${50 - part * 50}" y="${50 - part * 50}" width="${part * 100}" height="${part * 100}" fill="#7c3aed"/></svg>`;
  const logoFile = (svg: string, name = 'padded.svg') => {
    fs.writeFileSync(path.join(root, name), svg);
    return path.join(root, name);
  };
  const tooLarge = { code: 'LOGO_TOO_LARGE_FOR_ANDROID' };

  it('rejects a logo too wide for the Android circle', async () => {
    // The rounded corners let this 2:1 logo reach 181 dp, not just the 171 of a sharp one.
    await expect(plan({ ...opts, logoWidth: 181 })).resolves.toBeDefined();
    await expect(plan({ ...opts, logoWidth: 182 })).rejects.toMatchObject({
      ...tooLarge,
      hint: expect.stringContaining('--logo-width 181 '),
    });
  });

  it('measures visible pixels, not the canvas, against the circle', async () => {
    const logo = logoFile(padded(0.6, 0.03)); // blank space plus an invisible wash
    await expect(
      plan({ ...opts, logo, logoWidth: 220 })
    ).resolves.toBeDefined();
    await expect(plan({ ...opts, logo, logoWidth: 230 })).rejects.toMatchObject(
      tooLarge
    );
    await expect(
      plan({ ...opts, logo: logoFile(padded(0.6, 0.5)), logoWidth: 136 })
    ).rejects.toMatchObject(tooLarge);
  });

  it('never exceeds the 288 dp icon canvas, however much is blank', async () => {
    const logo = logoFile(padded(0.1));
    await expect(
      plan({ ...opts, logo, logoWidth: 288 })
    ).resolves.toBeDefined();
    await expect(plan({ ...opts, logo, logoWidth: 289 })).rejects.toMatchObject(
      tooLarge
    );
  });

  it('checks the dark logo too', async () => {
    const logo = logoFile(padded(0.6));
    const darkLogo = logoFile(padded(1), 'dark.svg');
    await expect(
      plan({ ...opts, logo, darkLogo, logoWidth: 200 })
    ).rejects.toMatchObject(tooLarge);
  });

  it('rejects a bad colour', async () => {
    await expect(plan({ ...opts, background: 'blue' })).rejects.toBeInstanceOf(
      SplashkitError
    );
  });
});

describe('preview', () => {
  const pixel = async (file: string, x: number, y: number) => {
    const { data, info } = await sharp(path.join(root, file))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return [info.width, info.height, data[i], data[i + 1], data[i + 2]];
  };

  it('renders each screen size light and dark, and changes no project file', async () => {
    const before = snapshot(root);
    const files = await preview(root, (await plan(opts)).inputs);
    expect(files).toHaveLength(6);
    // Phone 393×852 dp at 2x: the logo centred, the background in the corner.
    expect(await pixel('.splashkit/preview/phone-light.png', 393, 852)).toEqual(
      [786, 1704, 0x7c, 0x3a, 0xed]
    );
    expect(await pixel('.splashkit/preview/phone-light.png', 0, 0)).toEqual([
      786, 1704, 0x10, 0x10, 0x10,
    ]);
    expect(await pixel('.splashkit/preview/tablet-dark.png', 0, 0)).toEqual([
      1668, 2388, 0, 0, 0,
    ]);
    // Logo 100 dp wide at 2x: 200 px centred on 786, so x 293..492.
    expect(
      (await pixel('.splashkit/preview/phone-light.png', 290, 852))[2]
    ).toBe(0x10);
    expect(
      (await pixel('.splashkit/preview/phone-light.png', 296, 852))[2]
    ).toBe(0x7c);
    const after = snapshot(root);
    for (const f of after.keys())
      if (f.startsWith('.splashkit/')) after.delete(f);
    expect(after).toEqual(before);
  });

  it('skips dark when no dark option is set, and drops stale files', async () => {
    await preview(root, (await plan(opts)).inputs);
    await preview(
      root,
      (await plan({ ...opts, darkBackground: undefined })).inputs
    );
    expect(
      fs.readdirSync(path.join(root, '.splashkit/preview')).sort()
    ).toEqual([
      '.gitignore',
      'foldable-light.png',
      'phone-light.png',
      'tablet-light.png',
    ]);
  });

  it('clips a logo larger than the screen, as the device does', async () => {
    const inputs = { ...(await plan(opts)).inputs, w: 1000, h: 500 };
    await preview(root, inputs);
    expect(await pixel('.splashkit/preview/phone-light.png', 0, 852)).toEqual([
      786, 1704, 0x7c, 0x3a, 0xed,
    ]);
  });

  it('with a video, full mode fills phones but fits wide screens on the background', async () => {
    const p = await plan({
      ...opts,
      mode: 'full',
      logo: path.join(VIDEOS, 'frame.png'),
      video: path.join(VIDEOS, 'ok.mp4'),
    });
    await preview(root, p.inputs);
    // 9:16 image: covers the phone; on the near-square foldable the sides are the background.
    const phone = await pixel('.splashkit/preview/phone-light.png', 0, 852);
    expect(phone.slice(2)).not.toEqual([0x10, 0x10, 0x10]);
    expect(
      await pixel('.splashkit/preview/foldable-light.png', 0, 820)
    ).toEqual([1580, 1640, 0x10, 0x10, 0x10]);
  });

  it('full mode crops the image to fill the screen', async () => {
    fs.writeFileSync(opts.logo, LOGO_SVG.replace(' rx="20"', ''));
    await preview(root, (await plan({ ...opts, mode: 'full' })).inputs);
    // A 2:1 image on a tall phone: cropped at the sides, no background left.
    expect(await pixel('.splashkit/preview/phone-light.png', 0, 0)).toEqual([
      786, 1704, 0x7c, 0x3a, 0xed,
    ]);
  });
});

describe('doctor', () => {
  const status = async () =>
    Object.fromEntries((await doctor(root)).map((c) => [c.id, c.status]));
  const pkg = (deps: object) =>
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ dependencies: deps })
    );

  beforeEach(() => {
    // Installed as far as require.resolve can tell.
    const lib = path.join(root, 'node_modules/react-native-splashkit');
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(lib, 'package.json'), '{}');
    pkg({ 'react-native-splashkit': '*' });
    fs.writeFileSync(
      path.join(root, 'splashkit.config.json'),
      JSON.stringify({
        image: 'logo.svg',
        background: '#101010',
        darkBackground: '#000',
      })
    );
  });

  it('passes once generate has run, and fails on a stale file', async () => {
    apply(await plan(opts));
    expect(await status()).toEqual({
      'config': 'ok',
      'runtime': 'ok',
      'native-files': 'ok',
    });
    fs.writeFileSync(
      path.join(root, 'android/app/src/main/res/values/splashkit.xml'),
      '<resources/>'
    );
    const stale = (await doctor(root)).find((c) => c.id === 'native-files');
    expect(stale?.status).toBe('fail');
    expect(stale?.message).toContain('values/splashkit.xml');
  });

  it('fails on a second splash library', async () => {
    pkg({ 'react-native-splashkit': '*', 'react-native-bootsplash': '*' });
    expect((await status()).conflict).toBe('fail');
  });

  it('without a config, checks that generate ran', async () => {
    apply(await plan(opts));
    fs.rmSync(path.join(root, 'splashkit.config.json'));
    expect(await status()).toMatchObject({
      config: 'warn',
      android: 'ok',
      ios: 'ok',
    });
    const activity = path.join(
      root,
      'android/app/src/main/java/splashkit/example/MainActivity.kt'
    );
    fs.writeFileSync(
      activity,
      fs.readFileSync(activity, 'utf8').replace(/.*Splashkit\.install.*\n/, '')
    );
    expect((await status()).android).toBe('fail');
  });

  it('reports broken files and unusable folders as checks, not crashes', async () => {
    apply(await plan(opts));
    fs.writeFileSync(path.join(root, 'app.json'), '{ "expo": ');
    fs.rmSync(path.join(root, 'ios/SplashkitExample/LaunchScreen.storyboard'));
    expect(await status()).toMatchObject({
      'app.json': 'fail',
      'ios': 'fail',
      'native-files': 'ok', // Android is still checked
    });
  });

  it('fails when there is no app here', async () => {
    fs.rmSync(path.join(root, 'ios'), { recursive: true });
    fs.rmSync(path.join(root, 'android'), { recursive: true });
    expect((await status()).project).toBe('fail');
  });

  it('Expo without native folders: checks the plugin entry', async () => {
    fs.rmSync(path.join(root, 'ios'), { recursive: true });
    fs.rmSync(path.join(root, 'android'), { recursive: true });
    fs.rmSync(path.join(root, 'splashkit.config.json'));
    pkg({ 'expo': '*', 'react-native-splashkit': '*' });
    const app = path.join(root, 'app.json');
    fs.writeFileSync(app, JSON.stringify({ expo: { plugins: [] } }));
    expect((await status())['expo-plugin']).toBe('fail');
    fs.writeFileSync(
      app,
      JSON.stringify({
        expo: {
          plugins: [
            [
              'react-native-splashkit',
              { image: 'logo.svg', background: '#101010' },
            ],
          ],
        },
      })
    );
    expect(await status()).toEqual({
      'config': 'ok',
      'runtime': 'ok',
      'expo-plugin': 'ok',
    });
  });
});

describe('native edits', () => {
  it('sets the activity theme and is idempotent', () => {
    const xml =
      '<application android:theme="@style/AppTheme">\n      <activity\n        android:name=".MainActivity"\n        android:exported="true">';
    const once = patchManifest(xml);
    expect(once.xml).toContain('android:theme="@style/Theme.Splashkit"');
    expect(once.previousTheme).toBeUndefined();
    expect(patchManifest(once.xml).xml).toBe(once.xml);
  });

  it('adds onCreate once, before super.onCreate', () => {
    const src =
      'package app\n\nimport com.facebook.react.ReactActivity\n\nclass MainActivity : ReactActivity() {\n  override fun getMainComponentName() = "App"\n}\n';
    const once = patchMainActivity(src);
    expect(once.indexOf('Splashkit.install(this)')).toBeLessThan(
      once.indexOf('super.onCreate')
    );
    expect(patchMainActivity(once)).toBe(once);
  });

  it('reuses an existing onCreate', () => {
    const src =
      'package app\n\nimport android.os.Bundle\n\nclass MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    super.onCreate(null)\n  }\n}\n';
    const out = patchMainActivity(src);
    expect(out.match(/override fun onCreate/g)).toHaveLength(1);
    expect(out.indexOf('Splashkit.install(this)')).toBeLessThan(
      out.indexOf('super.onCreate(null)')
    );
  });
});
