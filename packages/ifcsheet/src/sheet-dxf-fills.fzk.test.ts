/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 outcome check (#557): a paper DXF had none of the grey cut faces (poché) its PDF page fills: FZK A-101's PDF fills 63 cut faces,
 * its DXF none, because the paper writer wrote only stroked pens (the model-units writer and the app's DXF did write them). And every DXF
 * declared LEGEND and SITE-SYMBOLS with nothing on them. Now each cut face is a loop of a solid HATCH on the fill pen's layer (FILL by pen, the
 * element's own layer by element, as its outline), in the CLI's DXF and the app's alike, and a layer is declared only when something is written on it.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dxfLayers } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

/** The PDF and the DXFs `build --dxf` writes with these options. */
async function build(...extra: string[]): Promise<{ pdf: Buffer; dxf: Map<string, string> }> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-fills-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return { pdf: readFileSync(join(dir, 'set.pdf')), dxf: new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')])) };
}

/** The filled paths (`f*`) of the PDF's first page content stream. */
function pdfFirstPageFills(pdf: Buffer): number {
  const text = pdf.toString('latin1');
  const at = text.indexOf('stream', text.indexOf('/Contents'));
  const body = text.slice(at).match(/^stream\r?\n([\s\S]*?)\r?\nendstream/);
  if (!body) throw new Error('no content stream');
  const content = inflateSync(Buffer.from(body[1], 'latin1')).toString('latin1');
  return content.split('\n').filter((l) => l.trim() === 'f*').length;
}

/** The HATCH entities of a DXF text: their layer and how many boundary loops each has (group code 91). */
function hatches(dxf: string): { layer: string; loops: number }[] {
  const lines = dxf.split(/\r?\n/);
  const out: { layer: string; loops: number }[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0' || lines[i + 1].trim() !== 'HATCH') continue;
    const h = { layer: '', loops: 0 };
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) {
      if (lines[j].trim() === '8') h.layer = lines[j + 1];
      if (lines[j].trim() === '91') h.loops = Number(lines[j + 1]);
    }
    out.push(h);
  }
  return out;
}

/** The layers in the LAYER table of a DXF text, but the two every DXF has (0, Defpoints). */
function declaredLayers(dxf: string): string[] {
  const lines = dxf.split(/\r?\n/);
  const out: string[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i].trim() !== '0' || lines[i + 1].trim() !== 'LAYER') continue;
    for (let j = i + 2; j + 1 < lines.length && lines[j].trim() !== '0'; j += 2) if (lines[j].trim() === '2') out.push(lines[j + 1]);
  }
  return out.filter((l) => l !== '0' && l.toLowerCase() !== 'defpoints');
}

describe.skipIf(missing !== null)('a paper DXF of AC20-FZK-Haus fills its cut faces as its PDF does, and declares no empty layer (#557)', () => {
  let pen: { pdf: Buffer; dxf: Map<string, string> };
  let element: { pdf: Buffer; dxf: Map<string, string> };
  beforeAll(async () => {
    pen = await build();
    element = await build('--dxf-layers', 'element');
  }, 600_000);

  it('A-101 has one hatch loop per cut face the PDF fills (63), on FILL', () => {
    const fills = pdfFirstPageFills(pen.pdf);
    expect(fills, 'the plans fill their cut faces').toBe(63);
    const found = hatches(pen.dxf.get('A-101.dxf')!);
    expect(found.reduce((n, h) => n + h.loops, 0)).toBe(fills);
    expect([...new Set(found.map((h) => h.layer))]).toEqual(['FILL']);
  });

  it('by element, as many loops, each on the layer of the element it fills, as that element\'s outline is', () => {
    const found = hatches(element.dxf.get('A-101.dxf')!);
    expect(found.reduce((n, h) => n + h.loops, 0)).toBe(63);
    expect(found.every((h) => h.layer.startsWith('A-')), found.map((h) => h.layer).join(', ')).toBe(true);
    expect(new Set(found.map((h) => h.layer)).has('A-WALL-EXTR')).toBe(true);
  });

  it('every layer declared in every sheet carries something, in both modes', () => {
    for (const [name, text] of [...pen.dxf, ...element.dxf]) expect(declaredLayers(text).filter((l) => !dxfLayers(text).includes(l)), name).toEqual([]);
  });
});
