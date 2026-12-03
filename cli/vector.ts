// SVG -> Android VectorDrawable for the logo-mode splash icon.
// ponytail: whitelist of what maps 1:1 (shapes, paths, solid colours, translate/scale/rotate);
// anything else returns a reason and the caller falls back to PNGs. Add gradients, matrix
// transforms or <use> when users hit the fallback with real logos.

type El = { name: string; attrs: Record<string, string>; children: El[] };
export type VectorResult = { xml: string } | { unsupported: string };

class Unsupported extends Error {}
const fail = (what: string): never => {
  throw new Unsupported(what);
};

function parse(svg: string): El {
  const root: El = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re =
    /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+|</g;
  for (const m of svg.matchAll(re)) {
    const [tag, close, name, rawAttrs = '', selfClose] = m;
    if (tag === '<') fail('CDATA or malformed markup');
    if (!name) continue; // comment, prolog, doctype or text
    if (name === 'style') fail('<style>');
    const top = stack[stack.length - 1]!;
    if (close) {
      if (top.name !== name) fail('malformed markup');
      stack.pop();
      continue;
    }
    const el: El = { name, attrs: {}, children: [] };
    for (const a of rawAttrs.matchAll(
      /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    ))
      el.attrs[a[1]!] = (a[2] ?? a[3] ?? '').trim();
    // Inline style wins over attributes, as in CSS.
    for (const decl of (el.attrs.style ?? '').split(';')) {
      const i = decl.indexOf(':');
      if (i > 0) el.attrs[decl.slice(0, i).trim()] = decl.slice(i + 1).trim();
    }
    delete el.attrs.style;
    top.children.push(el);
    if (!selfClose) stack.push(el);
  }
  const svgEl = root.children.find((c) => c.name === 'svg');
  if (stack.length !== 1 || !svgEl) fail('malformed markup');
  return svgEl!;
}

const SKIP = new Set(['title', 'desc', 'metadata', 'defs']); // never drawn
const SHAPES = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
]);
const INHERITED = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
];
const GEOMETRY = new Set([
  'd',
  'x',
  'y',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
]);
const IGNORED = new Set([
  'id',
  'class',
  'version',
  'viewBox',
  'transform',
  'opacity',
  'clip-rule',
  'enable-background',
  'baseProfile',
  'role',
  'overflow',
]);
// Values that draw nothing extra, so they don't need support.
const HARMLESS: Record<string, string[]> = {
  'stroke-dasharray': ['none'],
  'display': ['inline', 'none'],
  'visibility': ['visible'],
  'preserveAspectRatio': ['xMidYMid', 'xMidYMid meet'],
};

function checkAttrs(el: El) {
  for (const [k, v] of Object.entries(el.attrs)) {
    if (k.includes(':') && k !== 'xlink:href') continue; // xmlns:*, xml:space, editor namespaces
    if (k === 'xmlns' || k.startsWith('data-') || k.startsWith('aria-'))
      continue;
    if (INHERITED.includes(k) || GEOMETRY.has(k) || IGNORED.has(k)) continue;
    if (HARMLESS[k]?.includes(v)) continue;
    if (el.name === 'svg' && ['width', 'height', 'x', 'y'].includes(k))
      continue;
    fail(`${k}="${v}"`);
  }
  if (Object.values(el.attrs).some((v) => v.includes('url(')))
    fail('gradients, patterns or clip paths');
}

const num = (v: string | undefined, def = 0): number => {
  if (v === undefined || v === '') return def;
  const n = Number(v.replace(/px$/, ''));
  return Number.isFinite(n) ? n : fail(`length "${v}"`);
};
const fmt = (n: number) => String(+n.toFixed(3));

function color(v: string): { hex: string; alpha: number } | null {
  if (v === 'none' || v === 'transparent') return null;
  const named: Record<string, string> = { black: '000000', white: 'ffffff' };
  if (named[v]) return { hex: '#' + named[v]!.toUpperCase(), alpha: 1 };
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(v);
  if (m) {
    let h = m[1]!;
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const alpha = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
    return { hex: '#' + h.slice(0, 6).toUpperCase(), alpha };
  }
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(
    v
  );
  if (m) {
    const hex = [m[1], m[2], m[3]]
      .map((c) => Math.min(255, +c!).toString(16).padStart(2, '0'))
      .join('');
    return {
      hex: '#' + hex.toUpperCase(),
      alpha: m[4] === undefined ? 1 : +m[4],
    };
  }
  return fail(`colour "${v}"`);
}

/** Re-serialises path data with explicit separators (Android rejects compact arc flags like "a1 1 0 011 1"). */
export function normalizePath(d: string): string {
  const out: string[] = [];
  const token =
    /\s*,?\s*([MmLlHhVvCcSsQqTtAaZz])|\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y;
  const flag = /\s*,?\s*([01])/y;
  const arity: Record<string, number> = {
    m: 2,
    l: 2,
    t: 2,
    h: 1,
    v: 1,
    c: 6,
    s: 4,
    q: 4,
    a: 7,
    z: 0,
  };
  // Each command needs whole argument groups; a bad count makes Android's parser throw at inflate.
  const checkArgs = () => {
    const n = arity[cmd.toLowerCase()]!;
    if (n ? argIndex === 0 || argIndex % n : argIndex)
      fail(`path data: wrong argument count for ${cmd}`);
  };
  let cmd = '';
  let argIndex = 0;
  let pos = 0;
  d = d.trim();
  while (pos < d.length) {
    const re =
      /[aA]/.test(cmd) && argIndex % 7 >= 3 && argIndex % 7 <= 4 ? flag : token;
    re.lastIndex = pos;
    const m = re.exec(d);
    if (!m) return fail(`path data near "${d.slice(pos, pos + 12)}"`);
    pos = re.lastIndex;
    if (re === token && m[1]) {
      if (cmd) checkArgs();
      else if (!/[mM]/.test(m[1])) fail('path data not starting with M');
      cmd = m[1];
      argIndex = 0;
      out.push(cmd);
    } else {
      if (!cmd || /[zZ]/.test(cmd)) fail('path data without a command');
      out.push((m[1] ?? m[2])!);
      argIndex++;
    }
  }
  if (cmd) checkArgs();
  return out.join(' ');
}

function shapePath(el: El): string | null {
  const a = el.attrs;
  const p = (...n: number[]) => n.map(fmt).join(',');
  switch (el.name) {
    case 'path':
      return a.d ? normalizePath(a.d) : null;
    case 'rect': {
      const [x, y, w, h] = [num(a.x), num(a.y), num(a.width), num(a.height)];
      if (w <= 0 || h <= 0) return null;
      let rx = num(a.rx, NaN);
      let ry = num(a.ry, NaN);
      rx = Math.min(Number.isNaN(rx) ? (Number.isNaN(ry) ? 0 : ry) : rx, w / 2);
      ry = Math.min(Number.isNaN(ry) ? rx : ry, h / 2);
      if (!rx || !ry)
        return `M${p(x, y)} H${fmt(x + w)} V${fmt(y + h)} H${fmt(x)} Z`;
      const arc = (ex: number, ey: number) =>
        `A${p(rx, ry)} 0 0 1 ${p(ex, ey)}`;
      return [
        `M${p(x + rx, y)}`,
        `H${fmt(x + w - rx)}`,
        arc(x + w, y + ry),
        `V${fmt(y + h - ry)}`,
        arc(x + w - rx, y + h),
        `H${fmt(x + rx)}`,
        arc(x, y + h - ry),
        `V${fmt(y + ry)}`,
        arc(x + rx, y),
        'Z',
      ].join(' ');
    }
    case 'circle':
    case 'ellipse': {
      const [cx, cy] = [num(a.cx), num(a.cy)];
      const rx = el.name === 'circle' ? num(a.r) : num(a.rx);
      const ry = el.name === 'circle' ? rx : num(a.ry);
      if (el.name === 'ellipse' && (!a.rx || !a.ry))
        fail('ellipse without both rx and ry');
      if (rx <= 0 || ry <= 0) return null;
      return `M${p(cx - rx, cy)} A${p(rx, ry)} 0 1 0 ${p(cx + rx, cy)} A${p(rx, ry)} 0 1 0 ${p(cx - rx, cy)} Z`;
    }
    case 'line':
      return `M${p(num(a.x1), num(a.y1))} L${p(num(a.x2), num(a.y2))}`;
    default: {
      const n = (a.points ?? '')
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((v) => num(v));
      if (n.length < 4 || n.length % 2) return null;
      const pts = [];
      for (let i = 0; i < n.length; i += 2) pts.push(p(n[i]!, n[i + 1]!));
      return `M${pts[0]} L${pts.slice(1).join(' ')}${el.name === 'polygon' ? ' Z' : ''}`;
    }
  }
}

/** One VectorDrawable <group> per transform, outermost first (SVG applies the list right to left). */
function transformGroups(v: string | undefined): string[] {
  const groups: string[] = [];
  for (const m of (v ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const args = m[2]!
      .trim()
      .split(/[\s,]+/)
      .map((x) => num(x));
    const [a = 0, b, c] = args;
    if (m[1] === 'translate')
      groups.push(
        `android:translateX="${fmt(a)}" android:translateY="${fmt(b ?? 0)}"`
      );
    else if (m[1] === 'scale')
      groups.push(`android:scaleX="${fmt(a)}" android:scaleY="${fmt(b ?? a)}"`);
    else if (m[1] === 'rotate')
      groups.push(
        `android:rotation="${fmt(a)}" android:pivotX="${fmt(b ?? 0)}" android:pivotY="${fmt(c ?? 0)}"`
      );
    else fail(`transform ${m[1]}()`);
  }
  return groups;
}

function convert(
  el: El,
  inherited: Record<string, string>,
  indent: string
): string {
  if (el.name !== 'g' && !SHAPES.has(el.name)) fail(`<${el.name}>`);
  checkAttrs(el);
  if (el.attrs.display === 'none') return '';
  const style = { ...inherited };
  for (const k of INHERITED)
    if (el.attrs[k] !== undefined && el.attrs[k] !== 'inherit')
      style[k] = el.attrs[k]!;
  const opacity = num(el.attrs.opacity, 1);
  const groups = transformGroups(el.attrs.transform);
  const inner = indent + '    '.repeat(groups.length);

  let body: string;
  if (el.name === 'g') {
    // Group opacity composites the group as one layer; VectorDrawable has no such thing.
    if (opacity !== 1) fail('opacity on a group');
    body = el.children
      .filter((c) => !SKIP.has(c.name))
      .map((c) => convert(c, style, inner))
      .join('');
  } else {
    const child = el.children.find((c) => !SKIP.has(c.name));
    if (child) fail(`<${child.name}> inside <${el.name}>`);
    const d = shapePath(el);
    const fill = el.name === 'line' ? null : color(style.fill ?? 'black');
    // Zero width draws nothing in SVG but a hairline on Android.
    const stroke =
      num(style['stroke-width'], 1) > 0 ? color(style.stroke ?? 'none') : null;
    if (!d || (!fill && !stroke) || opacity <= 0) return '';
    if (fill && stroke && opacity !== 1)
      fail('opacity on a shape with both fill and stroke');
    const attrs = [`android:pathData="${d}"`];
    if (fill) {
      attrs.push(`android:fillColor="${fill.hex}"`);
      const alpha = fill.alpha * num(style['fill-opacity'], 1) * opacity;
      if (alpha !== 1) attrs.push(`android:fillAlpha="${fmt(alpha)}"`);
      if (style['fill-rule'] === 'evenodd')
        attrs.push('android:fillType="evenOdd"');
    }
    if (stroke) {
      attrs.push(
        `android:strokeColor="${stroke.hex}"`,
        `android:strokeWidth="${fmt(num(style['stroke-width'], 1))}"`
      );
      const alpha = stroke.alpha * num(style['stroke-opacity'], 1) * opacity;
      if (alpha !== 1) attrs.push(`android:strokeAlpha="${fmt(alpha)}"`);
      const cap = style['stroke-linecap'] ?? 'butt';
      if (cap !== 'butt')
        attrs.push(
          `android:strokeLineCap="${['round', 'square'].includes(cap) ? cap : fail(`stroke-linecap="${cap}"`)}"`
        );
      const join = style['stroke-linejoin'] ?? 'miter';
      if (join !== 'miter')
        attrs.push(
          `android:strokeLineJoin="${['round', 'bevel'].includes(join) ? join : fail(`stroke-linejoin="${join}"`)}"`
        );
      const limit = num(style['stroke-miterlimit'], 4);
      if (limit !== 4) attrs.push(`android:strokeMiterLimit="${fmt(limit)}"`);
    }
    body = `${inner}<path ${attrs.join(' ')}/>\n`;
  }
  if (!body) return '';
  return groups.reduceRight((acc, g, i) => {
    const pad = indent + '    '.repeat(i);
    return `${pad}<group ${g}>\n${acc}${pad}</group>\n`;
  }, body);
}

/**
 * The SVG drawn into a w×h dp box centred on a canvas×canvas dp VectorDrawable, clipped to the
 * w×h box, the SVG viewport (as the PNG render is). Returns why not when the SVG uses something outside the whitelist.
 */
export function svgToVector(
  svg: string,
  w: number,
  h: number,
  canvas: number
): VectorResult {
  try {
    const root = parse(svg);
    checkAttrs(root);
    if (root.attrs.transform || num(root.attrs.opacity, 1) !== 1)
      fail('transform or opacity on <svg>');
    const vb = (root.attrs.viewBox ?? '')
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((v) => num(v));
    const [vx, vy, vw, vh] =
      vb.length === 4
        ? vb
        : [0, 0, num(root.attrs.width), num(root.attrs.height)];
    if (!(vw! > 0 && vh! > 0)) fail('missing viewBox and size');
    const s = Math.min(w / vw!, h / vh!);
    const tx = (canvas - vw! * s) / 2 - vx! * s;
    const ty = (canvas - vh! * s) / 2 - vy! * s;
    const style = Object.fromEntries(
      INHERITED.filter((k) => root.attrs[k] !== undefined).map((k) => [
        k,
        root.attrs[k]!,
      ])
    );
    const body = root.children
      .filter((c) => !SKIP.has(c.name))
      .map((c) => convert(c, style, '        '))
      .join('');
    return {
      xml: `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by react-native-splashkit. Do not edit by hand: run \`npx react-native-splashkit generate\` again. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${canvas}dp" android:height="${canvas}dp"
    android:viewportWidth="${canvas}" android:viewportHeight="${canvas}">
    <group android:translateX="${fmt(tx)}" android:translateY="${fmt(ty)}" android:scaleX="${fmt(s)}" android:scaleY="${fmt(s)}">
        <clip-path android:pathData="M${fmt(vx! - (w / s - vw!) / 2)},${fmt(vy! - (h / s - vh!) / 2)} h${fmt(w / s)} v${fmt(h / s)} h${fmt(-w / s)} Z"/>
${body}    </group>
</vector>
`,
    };
  } catch (e) {
    if (e instanceof Unsupported) return { unsupported: e.message };
    throw e;
  }
}
