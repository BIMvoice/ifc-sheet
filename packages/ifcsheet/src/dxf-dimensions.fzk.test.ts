/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Dimensions as DIMENSION entities (the DXF audit of 2026-12-18, item 5): `build --annotate --dxf` wrote each dimension as loose lines and
 * text on A-ANNO-DIMS, which do not follow an edit. Now a whole linear dimension is a DIMENSION whose block draws it as the sheet does,
 * with a DIMSTYLE in the file's units. Where the style writes the sheet's figure itself, the DIMENSION leaves it measured, so CAD redraws
 * the same figure after a stretch; otherwise it carries the figure as its text.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

async function build(...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-dims-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--annotate', '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element', ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

type Record = { type: string; codes: [string, string][] };

/** Every record of a section (`0` to the next `0`), as its type and its code and value pairs. */
function records(dxf: string, section: string): Record[] {
  const l = dxf.split(/\r?\n/).map((s) => s.trim());
  let i = l.findIndex((v, k) => v === section && l[k - 1] === '2');
  const out: Record[] = [];
  for (i += 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] === '0') out.push({ type: l[i + 1], codes: [] });
    else out[out.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  return out;
}
const value = (r: Record, code: string) => r.codes.find(([c]) => c === code)?.[1];

/** Each block's name and the TEXT values it holds. */
function blockTexts(dxf: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let name = '';
  for (const r of records(dxf, 'BLOCKS')) {
    if (r.type === 'BLOCK') { name = value(r, '2') ?? ''; out.set(name, []); }
    if (r.type === 'TEXT') out.get(name)?.push(value(r, '1') ?? '');
  }
  return out;
}

/** The figure a DIMSTYLE writes for a measurement: times DIMLFAC (144), DIMDEC (271) places, DIMDSEP (278) as the sign. */
function styled(dxf: string, style: string, measured: number): string {
  const r = records(dxf, 'TABLES').find((x) => x.type === 'DIMSTYLE' && value(x, '2') === style);
  expect(r, style).toBeDefined();
  const written = (measured * Number(value(r!, '144'))).toFixed(Number(value(r!, '271')));
  return value(r!, '278') === '44' ? written.replace('.', ',') : written;
}

describe.skipIf(missing !== null)('dimensions as DIMENSION entities (DXF audit item 5)', () => {
  let files: Map<string, string>;
  beforeAll(async () => { files = await build(); }, 300_000);
  const sheet = (n: string) => [...files].find(([f]) => f.startsWith(n))?.[1] ?? '';

  it('writes the plan\'s dimensions as DIMENSION entities, each with its block and style, and no loose figure', () => {
    const dxf = sheet('A-101');
    const dims = records(dxf, 'ENTITIES').filter((r) => r.type === 'DIMENSION');
    expect(dims.length).toBeGreaterThan(10);
    const blocks = blockTexts(dxf);
    for (const d of dims) {
      expect(blocks.has(value(d, '2') ?? ''), value(d, '2')).toBe(true);
      // Its block draws its lines and its one figure.
      expect(blocks.get(value(d, '2') ?? '')).toHaveLength(1);
    }
    // The figures went into the blocks: no number stands loose on the dimensions' layer any more.
    const loose = records(dxf, 'ENTITIES').filter((r) => r.type === 'TEXT' && value(r, '8') === value(dims[0], '8') && /^\d+([.,]\d+)?$/.test(value(r, '1') ?? ''));
    expect(loose).toEqual([]);
  });

  it('prints the sheet\'s figure: measured through its style where it can, as its text where not', () => {
    const dxf = sheet('A-101');
    const blocks = blockTexts(dxf);
    let measured = 0;
    for (const d of records(dxf, 'ENTITIES').filter((r) => r.type === 'DIMENSION')) {
      const figure = blocks.get(value(d, '2') ?? '')?.[0] ?? '';
      const own = value(d, '1') ?? '';
      if (own === '') {
        measured += 1;
        expect(styled(dxf, value(d, '3') ?? '', Number(value(d, '42'))), figure).toBe(figure);
      } else expect(own).toBe(figure);
    }
    // FZK's dimensions are plain metres: CAD measures every one.
    expect(measured).toBeGreaterThan(10);
  });

  it('measures between the two points it dimensions, along its line', () => {
    for (const d of records(sheet('A-101'), 'ENTITIES').filter((r) => r.type === 'DIMENSION')) {
      const a = { x: Number(value(d, '13')), y: Number(value(d, '23')) }, b = { x: Number(value(d, '14')), y: Number(value(d, '24')) };
      expect(Number(value(d, '42'))).toBeLessThanOrEqual(Math.hypot(b.x - a.x, b.y - a.y) + 1e-3);
      expect(Number(value(d, '42'))).toBeGreaterThan(0);
    }
  });
});

describe.skipIf(missing !== null)('dimensions as DIMENSION entities in a model-units file (DXF audit item 5)', () => {
  let files: Map<string, string>;
  beforeAll(async () => { files = await build('--dxf-units', 'model'); }, 300_000);

  it('writes each storey\'s dimensions in its own file, measured in metres: CAD prints the sheet\'s figure from the true length', () => {
    for (const storey of ['Erdgeschoss', 'Dachgeschoss']) {
      const dxf = [...files].find(([f]) => f.startsWith('A-101') && f.includes(storey))?.[1] ?? '';
      const dims = records(dxf, 'ENTITIES').filter((r) => r.type === 'DIMENSION');
      expect(dims.length, storey).toBeGreaterThan(0);
      const blocks = blockTexts(dxf);
      for (const d of dims) {
        const figure = blocks.get(value(d, '2') ?? '')?.[0] ?? '';
        expect(value(d, '1') ?? '', figure).toBe('');
        expect(styled(dxf, value(d, '3') ?? '', Number(value(d, '42'))), figure).toBe(figure);
        // In metres the measurement is the figure itself, a factor of 1: the figure is the length rounded to its last digit.
        const half = 0.5 * 10 ** -(figure.split(/[.,]/)[1]?.length ?? 0);
        expect(Math.abs(Number(value(d, '42')) - Number(figure.replace(',', '.'))), figure).toBeLessThanOrEqual(half + 1e-9);
      }
    }
  });
});

