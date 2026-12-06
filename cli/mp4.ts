// Checks a splash video (MP4/MOV) by reading its boxes: no ffmpeg, the file is copied as-is.
// Only H.264 8-bit 4:2:0, ≤ 1920 px, ≤ 30 fps, ≤ 2 s plays the same on every Android 7+ and iOS 15+ device.
import fs from 'node:fs';
import path from 'node:path';
import { SplashkitError, type Warning } from './core';

export const MAX_VIDEO_MS = 2000;
const MAX_VIDEO_SIDE = 1920;
const MAX_VIDEO_AREA = 1920 * 1080;
const MAX_VIDEO_FPS = 30;
const MAX_VIDEO_BYTES = 10_000_000;
const WARN_VIDEO_BYTES = 2_000_000;
const H264_PROFILES = new Set([66, 77, 100]); // Baseline, Main, High: 8-bit 4:2:0 by definition

export type Video = {
  bytes: Buffer;
  /** mp4 or mov: kept so iOS reads it with the right type. */
  ext: 'mp4' | 'mov';
  width: number;
  height: number;
};

const reencode = (input: string, vf = '') =>
  `ffmpeg -i ${input}${vf ? ` -vf "${vf}"` : ''} -c:v libx264 -crf 18 -pix_fmt yuv420p -an splash.mp4`;

type Box = { type: string; start: number; end: number };

function* boxes(buf: Buffer, start: number, end: number): Generator<Box> {
  let p = start;
  while (p + 8 <= end) {
    let size = buf.readUInt32BE(p);
    let header = 8;
    if (size === 1) {
      size = Number(buf.readBigUInt64BE(p + 8));
      header = 16;
    } else if (size === 0) size = end - p;
    if (size < header || p + size > end) return;
    yield {
      type: buf.toString('latin1', p + 4, p + 8),
      start: p + header,
      end: p + size,
    };
    p += size;
  }
}

function find(
  buf: Buffer,
  start: number,
  end: number,
  ...types: string[]
): Box | undefined {
  for (const b of boxes(buf, start, end)) {
    if (b.type !== types[0]) continue;
    return types.length === 1
      ? b
      : find(buf, b.start, b.end, ...types.slice(1));
  }
  return undefined;
}

/** mvhd / mdhd: [timescale, duration]. */
function timing(buf: Buffer, b: Box): [number, number] {
  return buf[b.start] === 1
    ? [
        buf.readUInt32BE(b.start + 20),
        Number(buf.readBigUInt64BE(b.start + 24)),
      ]
    : [buf.readUInt32BE(b.start + 12), buf.readUInt32BE(b.start + 16)];
}

/** Reads and checks the video; errors carry a one-line ffmpeg fix as the hint. */
export function readVideo(
  file: string,
  label: string,
  warnings: Warning[]
): Video {
  // Quoted: the fix commands must work for names with spaces.
  const input = JSON.stringify(path.basename(file));
  const fail = (code: string, message: string, fix: string): never => {
    throw new SplashkitError(code, `${label} ${message}`, fix);
  };
  const size = fs.statSync(file).size;
  if (size > MAX_VIDEO_BYTES) {
    fail(
      'VIDEO_FILE_TOO_LARGE',
      `is ${(size / 1e6).toFixed(1)} MB; the limit is 10 MB. Re-encode smaller:`,
      reencode(input).replace('-crf 18', '-crf 26')
    );
  }
  const buf = fs.readFileSync(file);
  const top = [...boxes(buf, 0, buf.length)];
  const ftyp = top[0]?.type === 'ftyp' ? top[0] : undefined;
  const moov = top.find((b) => b.type === 'moov');
  if (!ftyp || !moov) {
    fail(
      'VIDEO_NOT_MP4',
      'is not an MP4 or MOV file. Convert it:',
      reencode(input)
    );
  }
  const ext =
    buf.toString('latin1', ftyp!.start, ftyp!.start + 4) === 'qt  '
      ? 'mov'
      : 'mp4';
  if (
    top.some((b) => b.type === 'moof') ||
    find(buf, moov!.start, moov!.end, 'mvex')
  ) {
    fail(
      'VIDEO_FRAGMENTED',
      'is a fragmented MP4. Remux it (no quality loss):',
      `ffmpeg -i ${input} -c copy splash.mp4`
    );
  }

  let video: Box | undefined;
  let audio = false;
  for (const trak of boxes(buf, moov!.start, moov!.end)) {
    if (trak.type !== 'trak') continue;
    const hdlr = find(buf, trak.start, trak.end, 'mdia', 'hdlr');
    const handler =
      hdlr && buf.toString('latin1', hdlr.start + 8, hdlr.start + 12);
    if (handler === 'soun') audio = true;
    if (handler === 'vide' && !video) video = trak;
  }
  if (!video)
    fail('VIDEO_NO_VIDEO_TRACK', 'has no video track.', reencode(input));
  const trak = video!;

  const stsd = find(buf, trak.start, trak.end, 'mdia', 'minf', 'stbl', 'stsd');
  const entry = stsd && boxes(buf, stsd.start + 8, stsd.end).next().value;
  if (!entry)
    fail('VIDEO_NOT_MP4', 'has no readable video track.', reencode(input));
  const fourcc = entry!.type;
  if (fourcc === 'avc3') {
    fail(
      'VIDEO_AVC3',
      'uses the avc3 H.264 tag. Retag it (no quality loss):',
      `ffmpeg -i ${input} -c copy -tag:v avc1 splash.mp4`
    );
  }
  if (fourcc !== 'avc1') {
    const name =
      fourcc === 'hvc1' || fourcc === 'hev1' ? 'HEVC (H.265)' : fourcc;
    fail(
      'VIDEO_CODEC',
      `uses ${name}; splash videos must be H.264. Re-encode:`,
      reencode(input)
    );
  }
  const avcC = find(buf, entry!.start + 78, entry!.end, 'avcC');
  const profile = avcC ? buf[avcC.start + 1]! : 0;
  const level = avcC ? buf[avcC.start + 3]! : 0;
  if (!H264_PROFILES.has(profile)) {
    fail(
      'VIDEO_PROFILE',
      'is not 8-bit 4:2:0 H.264 (10-bit/HDR or 4:2:2/4:4:4). Re-encode:',
      reencode(input)
    );
  }

  const tkhd = find(buf, trak.start, trak.end, 'tkhd')!;
  const m = tkhd.start + (buf[tkhd.start] === 1 ? 52 : 40);
  const [a, b, c, d] = [0, 4, 12, 16].map(
    (o) => buf.readInt32BE(m + o) / 65536
  );
  if (a !== 1 || b !== 0 || c !== 0 || d !== 1) {
    fail(
      'VIDEO_ROTATED',
      'has a rotation flag (phone footage); it must be stored upright. Re-encode:',
      reencode(input)
    );
  }

  const width = buf.readUInt16BE(entry!.start + 24);
  const height = buf.readUInt16BE(entry!.start + 26);
  if (
    Math.max(width, height) > MAX_VIDEO_SIDE ||
    width * height > MAX_VIDEO_AREA
  ) {
    // Into a 1080×1920 box (1920×1080 for landscape), keeping the shape: fixes both limits.
    const box = width > height ? '1920:1080' : '1080:1920';
    const vf = `scale=${box}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
    fail(
      'VIDEO_TOO_LARGE',
      `is ${width}×${height}; the limit is 1080×1920 (1920 px on the long side, 1920×1080 pixels in all). Scale it down:`,
      reencode(input, vf)
    );
  }

  const stbl = find(buf, trak.start, trak.end, 'mdia', 'minf', 'stbl')!;
  const [timescale, duration] = timing(
    buf,
    find(buf, trak.start, trak.end, 'mdia', 'mdhd')!
  );
  const stts = find(buf, stbl.start, stbl.end, 'stts');
  let frames = 0;
  // fps from the most common frame duration: one odd short frame (variable frame rate) isn't 60 fps.
  let mainDelta = 0;
  let mainCount = 0;
  if (stts) {
    const n = buf.readUInt32BE(stts.start + 4);
    for (let i = 0; i < n; i++) {
      const count = buf.readUInt32BE(stts.start + 8 + i * 8);
      const delta = buf.readUInt32BE(stts.start + 12 + i * 8);
      frames += count;
      if (delta && count > mainCount) [mainDelta, mainCount] = [delta, count];
    }
  }
  const fps = mainDelta ? timescale / mainDelta : 0;
  if (fps > MAX_VIDEO_FPS + 0.5) {
    fail(
      'VIDEO_FPS',
      `runs at ${Math.round(fps)} fps; the limit is 30. Re-encode:`,
      reencode(input, 'fps=30')
    );
  }
  const ms = (duration / timescale) * 1000;
  const frameMs = frames ? ms / frames : 0;
  if (ms > MAX_VIDEO_MS + frameMs + 1) {
    fail(
      'VIDEO_TOO_LONG',
      `is ${(ms / 1000).toFixed(2)} s; the limit is 2 s. Trim it:`,
      `ffmpeg -i ${input} -t 2 -c:v libx264 -crf 18 -pix_fmt yuv420p -an splash.mp4`
    );
  }
  const stss = find(buf, stbl.start, stbl.end, 'stss');
  if (
    stss &&
    buf.readUInt32BE(stss.start + 4) > 0 &&
    buf.readUInt32BE(stss.start + 8) !== 1
  ) {
    fail(
      'VIDEO_NO_KEYFRAME',
      'does not start on a keyframe. Re-encode:',
      reencode(input)
    );
  }

  if (audio) {
    warnings.push({
      code: 'VIDEO_AUDIO',
      message: `${label} has an audio track; it never plays. To drop it: ffmpeg -i ${input} -c copy -an splash.mp4`,
    });
  }
  if (level > 42) {
    warnings.push({
      code: 'VIDEO_LEVEL',
      message: `${label} is H.264 level ${level / 10}; above 4.2 may stutter on older Android phones.`,
    });
  }
  const elst = find(buf, trak.start, trak.end, 'edts', 'elst');
  if (elst && buf.readUInt32BE(elst.start + 4) > 1) {
    warnings.push({
      code: 'VIDEO_EDIT_LIST',
      message: `${label} has an edit list (trimmed in an editor); its first frame shown may differ from the still image. Re-encode to flatten it: ${reencode(input)}`,
    });
  }
  if (size > WARN_VIDEO_BYTES) {
    warnings.push({
      code: 'VIDEO_LARGE',
      message: `${label} is ${(size / 1e6).toFixed(1)} MB and adds that much to each app download; about 1 MB is plenty for 2 s. Smaller: ${reencode(input).replace('-crf 18', '-crf 23')}`,
    });
  }
  return { bytes: buf, ext, width, height };
}
