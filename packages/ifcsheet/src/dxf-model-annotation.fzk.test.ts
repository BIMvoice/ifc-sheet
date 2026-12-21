/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A working file in model units keeps its view's annotation (the DXF audit of 2026-12-18, item 1): `build --annotate --dxf-units model`
 * wrote the drawing's lines only, no room name, tag or dimension. Now each view's file holds its own annotation at the place it marks,
 * as high as it reads at the sheet's scale, and neither the sheet's title block nor the view's title.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dxfLayerExtent } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

/** The DXFs `build --annotate --dxf` writes with these options, by file name. */
async function build(...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-annotation-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--annotate', '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element', ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

interface Text { layer: string; value: string; x: number; y: number; height: number }

/** The TEXT entities of a DXF: layer, value, insertion point and height. */
function texts(dxf: string): Text[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const out: Text[] = [];
  for (let i = lines.indexOf('ENTITIES') + 1; i + 1 < lines.length; i += 2) {
    if (lines[i] !== '0' || lines[i + 1] !== 'TEXT') continue;
    const t: Text = { layer: '', value: '', x: NaN, y: NaN, height: NaN };
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) {
      const v = lines[j + 1];
      if (lines[j] === '8') t.layer = v;
      if (lines[j] === '1') t.value = v;
      if (lines[j] === '10') t.x = Number(v);
      if (lines[j] === '20') t.y = Number(v);
      if (lines[j] === '40') t.height = Number(v);
    }
    out.push(t);
  }
  return out;
}

describe.skipIf(missing !== null)('a model-units DXF keeps its view\'s annotation (DXF audit item 1)', () => {
  let paper: Map<string, string>;
  let model: Map<string, string>;
  beforeAll(async () => {
    paper = await build();
    model = await build('--dxf-units', 'model');
  }, 300_000);
  const plan = (files: Map<string, string>, name: string) => [...files].find(([f]) => f.startsWith('A-101') && f.includes(name))?.[1] ?? '';

  it('writes the room names and tags the paper file has for that view, and none of the sheet\'s own texts', () => {
    const ground = texts(plan(model, 'Erdgeschoss'));
    expect(ground.length).toBeGreaterThan(10);
    const values = new Set(ground.map((t) => t.value));
    const onPaper = texts(paper.get([...paper.keys()].find((f) => f.startsWith('A-101')) ?? '') ?? '');
    // Every annotation text of the ground floor's file is one the paper sheet prints.
    for (const v of values) expect(onPaper.some((t) => t.value === v), v).toBe(true);
    // The title block, the view's title and the sheet's notes stay on the paper.
    expect(ground.some((t) => t.layer === 'TITLEBLOCK' || t.layer === 'VIEWPORT-LABELS')).toBe(false);
    expect(values.has('Erdgeschoss  1:100')).toBe(false);
  });

  it('puts each text over its view\'s walls, at a height that reads 1:100 at the sheet\'s size', () => {
    for (const name of ['Erdgeschoss', 'Dachgeschoss']) {
      const file = plan(model, name);
      const walls = dxfLayerExtent(file, 'A-WALL-EXTR');
      expect(walls, name).toBeDefined();
      const all = texts(file);
      expect(all.length, name).toBeGreaterThan(0);
      // Within a few metres of the building: room names inside it, dimensions and tags around it.
      for (const t of all) {
        expect(t.x, `${name} ${t.value}`).toBeGreaterThan(walls!.x0 - 6);
        expect(t.x, `${name} ${t.value}`).toBeLessThan(walls!.x1 + 6);
        expect(t.y, `${name} ${t.value}`).toBeGreaterThan(walls!.y0 - 6);
        expect(t.y, `${name} ${t.value}`).toBeLessThan(walls!.y1 + 6);
      }
      // A paper text of 1.5 to 5 mm at 1:100 is 0.15 to 0.5 m in the model.
      for (const t of all) expect(t.height, `${name} ${t.value}`).toBeGreaterThan(0.1);
      for (const t of all) expect(t.height, `${name} ${t.value}`).toBeLessThan(0.6);
    }
  });

  it('writes each view\'s annotation once, in its own file: the two storeys share no room name\'s place', () => {
    const ground = texts(plan(model, 'Erdgeschoss'));
    const roof = texts(plan(model, 'Dachgeschoss'));
    const at = (t: Text) => `${t.value}@${t.x.toFixed(2)},${t.y.toFixed(2)}`;
    const both = new Set(ground.map(at));
    expect(roof.filter((t) => both.has(at(t))).filter((t) => /[A-Za-z]{4}/.test(t.value))).toEqual([]);
  });
});
