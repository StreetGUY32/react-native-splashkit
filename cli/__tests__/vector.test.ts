/**
 * @jest-environment node
 */
import { describe, expect, it } from '@jest/globals';
import { normalizePath, svgToVector } from '../vector';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`;
const xml = (body: string) => {
  const r = svgToVector(svg(body), 100, 100, 288);
  if (!('xml' in r)) throw new Error(r.unsupported);
  return r.xml;
};

describe('svgToVector', () => {
  it('centres the viewBox in the logo box on the canvas', () => {
    expect(xml('<path d="M0 0h10v10z"/>')).toContain(
      'android:translateX="94" android:translateY="94" android:scaleX="10" android:scaleY="10"'
    );
  });

  it('turns shapes into path data with inherited paint', () => {
    const out = xml(
      '<g fill="#f00" fill-opacity=".5"><rect width="4" height="2" rx="1"/><circle cx="5" cy="5" r="2" style="fill:#00f"/></g>'
    );
    expect(out).toContain(
      'android:pathData="M1,0 H3 A1,1 0 0 1 4,1 V1 A1,1 0 0 1 3,2 H1 A1,1 0 0 1 0,1 V1 A1,1 0 0 1 1,0 Z" android:fillColor="#FF0000" android:fillAlpha="0.5"'
    );
    expect(out).toContain(
      'android:fillColor="#0000FF" android:fillAlpha="0.5"'
    );
  });

  it('maps transforms to nested groups, outermost first', () => {
    const out = xml(
      '<path transform="translate(1 2) rotate(45 5 5)" d="M0 0h1"/>'
    );
    expect(
      out.indexOf('android:translateX="1" android:translateY="2"')
    ).toBeLessThan(out.indexOf('android:rotation="45"'));
  });

  it('clips to the viewport, not the viewBox, when their shapes differ', () => {
    const r = svgToVector(
      '<svg width="200" height="100" viewBox="0 0 10 10"><path d="M0 0h1"/></svg>',
      100,
      50,
      288
    );
    expect('xml' in r && r.xml).toContain('M-5,0 h20 v10 h-20 Z');
  });

  it('drops zero-width strokes', () => {
    expect(
      xml('<path d="M0 0h1" fill="none" stroke="#000" stroke-width="0"/>')
    ).not.toContain('<path ');
  });

  it('expands compact arc flags', () => {
    expect(normalizePath('M10 10a5 5 0 011 1')).toBe('M 10 10 a 5 5 0 0 1 1 1');
  });

  it.each([
    ['<text>x</text>', '<text>'],
    ['<rect width="1" height="1" fill="url(#g)"/>', 'gradients'],
    ['<g transform="matrix(1 0 0 1 0 0)"><path d="M0 0h1"/></g>', 'matrix'],
    ['<path d="M0 0h1" stroke="#000" stroke-dasharray="2"/>', 'dasharray'],
    ['<g opacity=".5"><path d="M0 0h1"/></g>', 'opacity'],
    ['<style>.a{fill:red}</style><path class="a" d="M0 0h1"/>', '<style>'],
    ['<image href="a.png"/>', '<image>'],
    ['<path d="M0 0 L1"/>', 'argument count'],
    ['<path d="L1 1"/>', 'starting with M'],
    ['<ellipse rx="2"/>', 'ellipse'],
    ['<g visibility="hidden"><path d="M0 0h1"/></g>', 'visibility'],
    ['<path d="M0 0h1"><animate/></path>', '<animate>'],
  ])('reports %s as unsupported', (body, reason) => {
    const r = svgToVector(svg(body), 100, 100, 288);
    expect('unsupported' in r && r.unsupported).toContain(reason);
  });
});
