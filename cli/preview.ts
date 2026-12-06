// `preview`: the splash as PNGs at a few screen sizes, so it can be checked without a build.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { FIT_ZOOM, render, type Inputs, type Source } from './core';
import type { Rgb } from './templates';

const PREVIEW_DIR = '.splashkit/preview';
// Screen sizes in dp/pt, portrait. ponytail: one fixed 2x scale keeps files small; the layout
// in dp is what matters, not each device's real density.
const DEVICES = {
  phone: [393, 852], // iPhone 16, most Android phones are within a few dp
  foldable: [790, 820], // Pixel 9 Pro Fold, unfolded
  tablet: [834, 1194], // iPad Pro 11"
} as const;
const SCALE = 2;

/** Cuts an overlay larger than the screen down to its middle, as the device clips it. */
async function centreCrop(img: Buffer, W: number, H: number) {
  const { width = 0, height = 0 } = await sharp(img).metadata();
  if (width <= W && height <= H) return img;
  const [w, h] = [Math.min(width, W), Math.min(height, H)];
  return sharp(img)
    .extract({
      left: Math.floor((width - w) / 2),
      top: Math.floor((height - h) / 2),
      width: w,
      height: h,
    })
    .toBuffer();
}

/**
 * One screen from the rendered image: logo centred at its dp size, or full image cropped to fill.
 * With a video, full mode fills phones and fits wider screens, as the runtime does (FIT_ZOOM).
 */
async function screen(
  full: boolean,
  image: Buffer,
  background: Rgb,
  [wDp, hDp]: readonly [number, number],
  fitZoom?: number
): Promise<Buffer> {
  const [W, H] = [wDp * SCALE, hDp * SCALE];
  let top: Buffer;
  if (full && fitZoom) {
    const { width = 1, height = 1 } = await sharp(image).metadata();
    const s = Math.min(
      Math.max(W / width, H / height),
      fitZoom * Math.min(W / width, H / height)
    );
    const sized = await sharp(image)
      .resize(Math.round(width * s), Math.round(height * s))
      .png()
      .toBuffer();
    top = await centreCrop(sized, W, H);
  } else {
    top = full
      ? await sharp(image)
          .resize(W, H, { fit: 'cover', position: 'centre' })
          .png()
          .toBuffer()
      : await centreCrop(image, W, H);
  }
  return sharp({
    create: { width: W, height: H, channels: 3, background },
  })
    .composite([{ input: top, gravity: 'center' }])
    .png()
    .toBuffer();
}

/** Writes light (and dark, when dark options are set) previews; returns their paths relative to root. */
export async function preview(root: string, inputs: Inputs): Promise<string[]> {
  const themes: [string, Source, Rgb][] = [
    ['light', inputs.logo, inputs.background],
  ];
  if (inputs.darkLogo || inputs.darkBackground) {
    themes.push([
      'dark',
      inputs.darkLogo ?? inputs.logo,
      inputs.darkBackground ?? inputs.background,
    ]);
  }
  // Render everything first, so a failure leaves the earlier previews in place.
  const out = new Map<string, Buffer>();
  for (const [theme, logo, background] of themes) {
    // Render once per theme (full mode: up to 2868 px), then cut each screen from it.
    const image = inputs.full
      ? await render(logo, inputs.w, inputs.h)
      : await render(
          logo,
          Math.round(inputs.w * SCALE),
          Math.round(inputs.h * SCALE)
        );
    for (const [device, size] of Object.entries(DEVICES)) {
      out.set(
        path.join(PREVIEW_DIR, `${device}-${theme}.png`),
        await screen(
          inputs.full,
          image,
          background,
          size,
          inputs.video ? FIT_ZOOM : undefined
        )
      );
    }
  }
  const dir = path.join(root, PREVIEW_DIR);
  fs.rmSync(dir, { recursive: true, force: true }); // no stale files from earlier options
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.gitignore'), '*\n');
  for (const [rel, png] of out) fs.writeFileSync(path.join(root, rel), png);
  return [...out.keys()];
}
