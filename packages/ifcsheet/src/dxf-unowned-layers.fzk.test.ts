/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The last item of CAD-ready DXF (ROADMAP, milestone 2), on AC20-FZK-Haus: `ifcsheet build --dxf --dxf-layers element` wrote the frame on
 * FRAME, the title block on TITLEBLOCK and the view titles on VIEWPORT-LABELS, pens' names beside A-WALL-EXTR. Each is now on a layer
 * named for what it is (`dxf-unowned-layers.ts`), and no entity of the set is left on a pen's layer but a line or a cut face the drawing
 * has no element for. By pen the files are as they were. The rule itself is in `dxf-unowned-layers.test.ts`.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dxfEntities, dxfLayers, dxfText } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';
import { openModel, sheetGraphics } from './headless.js';
import { generateDefaultSet } from './index.js';
import { PEN_ONLY_LAYERS, UNOWNED_LAYERS } from './dxf-unowned-layers.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

async function build(...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-unowned-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

const SOURCES = UNOWNED_LAYERS.map(([source]) => source);
const on = (dxf: string, layer: string) => dxfEntities(dxf).filter((e) => e.layer === layer);

describe.skipIf(missing !== null)('by element, what has no element in the set of AC20-FZK-Haus is on a layer named for what it is', () => {
  let pen: Map<string, string>;
  let element: Map<string, string>;
  let model: Map<string, string>;
  beforeAll(async () => {
    pen = await build();
    element = await build('--dxf-layers', 'element');
    model = await build('--dxf-layers', 'element', '--dxf-units', 'model');
  }, 600_000);

  it('no entity of any sheet is on a pen\'s layer whose kind is known: not FRAME, TITLEBLOCK, VIEWPORT-LABELS, HATCH, SYMBOLS, ...', () => {
    for (const files of [element, model]) {
      for (const [name, text] of files) expect(dxfLayers(text).filter((l) => SOURCES.includes(l) || l === 'REFERENCES' || l === '0'), name).toEqual([]);
    }
  });

  it('every layer under an entity is one of the standard\'s, or the pen of a line or cut face with no element', () => {
    for (const [name, text] of element) {
      expect(dxfLayers(text).filter((l) => !/^[ACSX]-/.test(l) && !PEN_ONLY_LAYERS.includes(l)), name).toEqual([]);
      // SHEET is what the sheet drew untagged: the default set leaves nothing there.
      expect(dxfLayers(text), name).not.toContain('SHEET');
    }
  });

  it('every sheet has its frame on A-ANNO-TTLB-BORD, one closed outline, where by pen it is on FRAME', () => {
    expect(element.size).toBeGreaterThan(3);
    expect([...element.keys()].sort()).toEqual([...pen.keys()].sort());
    for (const [name, text] of element) {
      const frame = on(text, 'A-ANNO-TTLB-BORD'), before = on(pen.get(name) ?? '', 'FRAME');
      expect(frame.map((e) => [e.type, e.closed]), name).toEqual([['LWPOLYLINE', true]]);
      expect(frame.map((e) => e.points), name).toEqual(before.map((e) => e.points));
    }
  });

  it('every sheet has its title block on A-ANNO-TTLB, lines and texts, as many as by pen on TITLEBLOCK', () => {
    for (const [name, text] of element) {
      const block = on(text, 'A-ANNO-TTLB'), before = on(pen.get(name) ?? '', 'TITLEBLOCK');
      expect(block.some((e) => e.type === 'TEXT') && block.some((e) => e.type !== 'TEXT'), name).toBe(true);
      expect(block.length, name).toBe(before.length);
    }
  });

  it('the view titles are on A-ANNO-TITL, as many as by pen on VIEWPORT-LABELS', () => {
    for (const [name, text] of element) {
      const before = on(pen.get(name) ?? '', 'VIEWPORT-LABELS');
      expect(on(text, 'A-ANNO-TITL').length, name).toBe(before.length);
    }
    expect(on(element.get('A-101.dxf') ?? '', 'A-ANNO-TITL').some((e) => e.type === 'TEXT')).toBe(true);
  });

  it('the plan\'s section and elevation marks are on A-ANNO-SYMB, as many as by pen on REFERENCES', () => {
    const marks = on(element.get('A-101.dxf') ?? '', 'A-ANNO-SYMB');
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.length).toBe(on(pen.get('A-101.dxf') ?? '', 'REFERENCES').length);
  });

  // The starting set asks for no north arrow and no scale bar, so over the built files this compared 0 with 0 (review of 2026-12-22).
  // The plans sheet is drawn again with both asked for on its viewports, as `viewport-marks.fzk.test.ts` does.
  it('a north arrow and a scale bar asked for on the plans are on A-ANNO-NRTH, as many as by pen on SITE-SYMBOLS, and there are some', async () => {
    const opened = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(opened, { now: Date.UTC(2026, 11, 22) });
    if (!set) throw new Error('no set: the model has no extent');
    const sheets = set.document.sheets.map((s, i) => (i === 0 ? { ...s, viewports: (s.viewports ?? []).map((vp) => ({ ...vp, northArrow: true, scaleBar: true })) } : s));
    const [plans] = await sheetGraphics({ ...set, document: { ...set.document, sheets } }, opened);
    const byPen = on(dxfText(plans), 'SITE-SYMBOLS'), byElement = dxfText(plans, { layers: 'element' });
    expect(byPen.length).toBeGreaterThan(0);
    expect(byPen.some((e) => e.type === 'TEXT') && byPen.some((e) => e.type !== 'TEXT'), 'the arrow\'s lines and its N').toBe(true);
    expect(on(byElement, 'A-ANNO-NRTH').length).toBe(byPen.length);
    expect(on(byElement, 'SITE-SYMBOLS')).toEqual([]);
    // The files the command line built ask for none, and have none on either layer.
    for (const [name, text] of element) expect(on(text, 'A-ANNO-NRTH').length, name).toBe(on(pen.get(name) ?? '', 'SITE-SYMBOLS').length);
  }, 300_000);

  it('by pen nothing moved: the sheet\'s own layers are the pens\', and none is the standard\'s', () => {
    for (const [name, text] of pen) {
      const layers = dxfLayers(text);
      for (const layer of ['FRAME', 'TITLEBLOCK']) expect(layers, `${name}: ${layer}`).toContain(layer);
      expect(layers.filter((l) => /^[ACSX]-/.test(l)), name).toEqual([]);
    }
  });

  it('a working file in model units still leaves the sheet out: no frame, no title block, no view title', () => {
    for (const [name, text] of model) {
      expect(dxfLayers(text).filter((l) => l.startsWith('A-ANNO-TTLB') || l === 'A-ANNO-TITL'), name).toEqual([]);
    }
  });
});
