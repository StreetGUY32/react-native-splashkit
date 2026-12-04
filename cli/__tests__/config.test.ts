/**
 * @jest-environment node
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CONFIG_FILE,
  CONFIG_KEYS,
  loadConfig,
  toOptions,
  validateConfig,
} from '../config';

let root: string;
const write = (v: unknown) =>
  fs.writeFileSync(
    path.join(root, CONFIG_FILE),
    typeof v === 'string' ? v : JSON.stringify(v)
  );

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'splashkit-config-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('config', () => {
  it('names the source in errors (Expo plugin options)', () => {
    expect(() =>
      validateConfig({ image: 'a.svg', colour: 'x' }, 'plugin options')
    ).toThrow('plugin options: unknown key "colour".');
  });

  it('is optional', () => {
    expect(loadConfig(root)).toBeUndefined();
  });

  it('loads and resolves paths against the project root', () => {
    write({ mode: 'full', image: 'assets/a.png', darkImage: 'assets/b.png' });
    const opts = toOptions(root, loadConfig(root)!, 100);
    expect(opts.logo).toBe(path.join(root, 'assets/a.png'));
    expect(opts.darkLogo).toBe(path.join(root, 'assets/b.png'));
    expect(opts.mode).toBe('full');
    expect(opts.logoWidth).toBe(100);
  });

  it.each([
    ['{', /not valid JSON/],
    [[], /JSON object/],
    [{ image: 'a.png', logo: 'x' }, /unknown key "logo"/],
    [{ background: '#fff' }, /"image" is required/],
    [{ image: 'a.png', mode: 'big' }, /"mode"/],
    [{ image: 'a.png', logoWidth: '100' }, /"logoWidth" must be a number/],
    [{ image: 'a.png', platforms: ['web'] }, /"platforms"/],
    [{ image: 'a.png', platforms: [] }, /"platforms"/],
    [{ image: ' ' }, /"image" is empty/],
    [{ image: 'a.png', background: '' }, /"background" is empty/],
    [{ image: 'a.png', constructor: 1 }, /unknown key "constructor"/],
    [{ image: 'a.png', logoWidth: 1.5 }, /"logoWidth" must be a positive/],
  ])('rejects %j', (content, message) => {
    write(content);
    expect(() => loadConfig(root)).toThrow(message);
  });
});

describe('README options table', () => {
  const readme = fs.readFileSync(
    path.join(__dirname, '..', '..', 'README.md'),
    'utf8'
  );
  const table = readme.split('## Options')[1]!.split('\n## ')[0]!;
  const rows = [...table.matchAll(/^\| `(\w+)` \| `([^`]+)`/gm)];

  it('lists exactly the config keys', () => {
    expect(rows.map((r) => r[1]).sort()).toEqual([...CONFIG_KEYS].sort());
  });

  it('names flags the CLI accepts', () => {
    const cli = fs.readFileSync(path.join(__dirname, '..', 'index.ts'), 'utf8');
    for (const [, , flag] of rows) {
      if (flag!.startsWith('<')) continue; // the image argument
      expect(cli).toContain(`'${flag!.replace(/^--/, '')}': {`);
    }
  });
});
