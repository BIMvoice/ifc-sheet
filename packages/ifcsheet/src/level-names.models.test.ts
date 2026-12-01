/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The storey name beside the figure of a level mark (#979), through the real annotated build (`ifcsheet build --annotate`) of
 * AC20-FZK-Haus and bloc-p4: each elevation and section prints "+2.70 Dachgeschoss" in the PDF and in the DXF, the name is read from the
 * model (a storey renamed in the IFC is renamed on the drawing), and no text of a sheet stands over another or over a neighbour drawing.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import type { SheetGraphic } from './headless.js';
import { textPaperBox, type PaperBox } from './title-clear.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(BLOC) ? 'bloc-p4.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the level names test: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'level-names-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const overlap = (a: PaperBox, b: PaperBox): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.01;
/** A level mark's text: the figure, then the storey's name when it stands at one. */
const LEVEL = /^[±+−-]\d+\.\d\d( .+)?$/;

interface Built { sheets: SheetGraphic[]; dxf: string }

/** `ifcsheet build --annotate` of `model`: the sheets as printed and a function that reads a sheet's DXF. */
async function build(model: string, name: string): Promise<Built & { dxfOf: (number: string) => string }> {
  const err: string[] = [];
  const out = join(dir, name);
  const code = await run(['build', model, '--out', join(out, 'set.pdf'), '--dxf', join(out, 'dxf'), '--annotate'], { stdout: () => undefined, stderr: (t) => void err.push(t) });
  expect(code, err.join('')).toBe(EXIT.ok);
  const dxfOf = (number: string): string => readFileSync(join(out, 'dxf', `${number}.dxf`), 'latin1');
  return { sheets: printed.sheets, dxf: '', dxfOf };
}

/** The sheets that carry level marks, and the marks' texts on each. */
const marksOf = (sheets: SheetGraphic[]) => sheets.map((s) => ({ s, marks: s.texts.filter((t) => LEVEL.test(t.text)) })).filter((x) => x.marks.length > 0);

function expectClear(s: SheetGraphic, marks: SheetGraphic['texts']): void {
  const boxes = s.texts.map((t) => ({ t, box: textPaperBox(t) }));
  for (const m of marks) {
    const box = textPaperBox(m);
    const over = boxes.filter((o) => o.t !== m && o.t.text.trim() !== '' && overlap(box, o.box));
    expect(over.map((o) => o.t.text), `${s.number}: "${m.text}" over another text`).toEqual([]);
    const drawings = s.viewports.filter((v) => overlap(box, { x0: v.box.x, y0: v.box.y, x1: v.box.x + v.box.w, y1: v.box.y + v.box.h }));
    expect(drawings.map((v) => v.viewId), `${s.number}: "${m.text}" over a drawing`).toEqual([]);
    const [frame] = s.frame;
    const [x0, x1] = [Math.min(...frame.map((p) => p.x)), Math.max(...frame.map((p) => p.x))];
    expect(box.x0 >= x0 && box.x1 <= x1, `${s.number}: "${m.text}" past the frame`).toBe(true);
  }
}

describe.skipIf(missing !== null)('level marks name their storey (#979)', () => {
  let fzk: Awaited<ReturnType<typeof build>>;
  let bloc: Awaited<ReturnType<typeof build>>;
  let renamed: Awaited<ReturnType<typeof build>>;

  beforeAll(async () => {
    fzk = await build(FZK, 'fzk');
    bloc = await build(BLOC, 'bloc');
    const source = readFileSync(FZK, 'latin1');
    // @source-text-assertion-ok mutation anchor guard, not a subject assertion
    expect(source).toContain('Erdgeschoss');
    const copy = join(dir, 'renamed.ifc');
    writeFileSync(copy, source.split('Erdgeschoss').join('Ground Floor'), 'latin1');
    renamed = await build(copy, 'renamed');
  }, 600_000);

  it('FZK: the figure of the storeys is followed by the storey name, in the PDF and the DXF, and the top of the building has none', () => {
    const found = marksOf(fzk.sheets);
    expect(found.length).toBeGreaterThan(0);
    const all = found.flatMap((x) => x.marks.map((m) => m.text));
    expect(new Set(all.filter((t) => t.startsWith('±0.00')))).toEqual(new Set(['±0.00 Erdgeschoss']));
    expect(new Set(all.filter((t) => t.startsWith('+2.70')))).toEqual(new Set(['+2.70 Dachgeschoss']));
    // The top of the building (+6.32, +4.68) stands at no storey: the figure alone.
    expect(all.filter((t) => /^\+(6\.32|4\.68)/.test(t)).every((t) => !t.includes(' '))).toBe(true);
    for (const { s, marks } of found) {
      const dxf = fzk.dxfOf(s.number);
      for (const m of marks) expect(dxf, `${m.text} in the DXF of ${s.number}`).toContain(m.text);
      expectClear(s, marks);
    }
  });

  it('bloc-p4: every storey figure carries its name, every text stands clear, the DXF holds them', () => {
    const found = marksOf(bloc.sheets);
    expect(found.length).toBeGreaterThan(0);
    const named = found.flatMap((x) => x.marks.filter((m) => m.text.includes(' ')));
    expect(named.length).toBeGreaterThan(0);
    for (const { s, marks } of found) {
      const dxf = bloc.dxfOf(s.number);
      for (const m of marks) expect(dxf, `${m.text} in the DXF of ${s.number}`).toContain(m.text);
      expectClear(s, marks);
    }
  });

  it('a storey renamed in the model is renamed on the drawing, and nothing else changes', () => {
    const before = marksOf(fzk.sheets).flatMap((x) => x.marks.map((m) => m.text)).sort();
    const after = marksOf(renamed.sheets).flatMap((x) => x.marks.map((m) => m.text)).sort();
    expect(after).toEqual(before.map((t) => t.replace('Erdgeschoss', 'Ground Floor')).sort());
    expect(after.some((t) => t === '±0.00 Ground Floor')).toBe(true);
  });
});
