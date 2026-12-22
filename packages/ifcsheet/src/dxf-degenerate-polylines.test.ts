/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * No zero-length segment in a written LWPOLYLINE. The writer prints 4 decimals, so a segment shorter than that collapsed to one point, and the
 * viewport-label bubble (two half-circles joined) repeated its joining vertex and closed on a repeat of its first. FreeCAD's C++ DXF importer
 * aborts the whole file on the first such segment: before this, every paper DXF of FZK and a second large model (6 sheets) failed to open there.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { degeneratePolylines, dxfEntities } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';
import { DxfR2000 } from './dxf-r2000.js';

const PEN = { color: '#000000' };
const written = (draw: (w: DxfR2000) => void): string => {
  const w = new DxfR2000(1);
  draw(w);
  return new TextDecoder('windows-1252').decode(w.bytes('test'));
};

describe('DxfR2000.polyline writes no zero-length segment', () => {
  it('leaves out a polyline shorter than the printed precision', () => {
    const dxf = written((w) => w.polyline([{ x: 10, y: 20 }, { x: 10.00001, y: 20.00002 }], 'SEEN', PEN));
    expect(dxfEntities(dxf).filter((e) => e.type === 'LWPOLYLINE')).toHaveLength(0);
  });

  it('drops a vertex printed as the one before it, and a closed polyline\'s last vertex printed as its first', () => {
    const ring = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1.00001, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 0, y: 0.00001 }];
    const dxf = written((w) => w.polyline(ring, 'VIEWPORT-LABELS', PEN, true));
    expect(degeneratePolylines(dxf)).toEqual([]);
    expect(dxfEntities(dxf).find((e) => e.type === 'LWPOLYLINE')?.points).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
  });

  it('keeps an ordinary polyline as it is', () => {
    const dxf = written((w) => w.polyline([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 }], 'CUT', PEN));
    expect(dxfEntities(dxf).find((e) => e.type === 'LWPOLYLINE')?.points).toHaveLength(3);
  });
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

describe.skipIf(missing !== null)('the DXFs of AC20-FZK-Haus have no degenerate polyline', () => {
  for (const options of [[], ['--dxf-layers', 'element', '--dxf-units', 'model'], ['--dxf-layers', 'element', '--dxf-units', 'model-mm']]) {
    it(`build --dxf ${options.join(' ') || '(paper, by pen)'}`, async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-degenerate-'));
      dirs.push(dir);
      const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), ...options], { stdout: () => undefined, stderr: () => undefined });
      expect(code).toBe(EXIT.ok);
      const files = readdirSync(join(dir, 'dxf'));
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) {
        const dxf = readFileSync(join(dir, 'dxf', f), 'latin1');
        expect(dxfEntities(dxf).some((e) => e.type === 'LWPOLYLINE'), f).toBe(true);
        expect(degeneratePolylines(dxf), f).toEqual([]);
      }
    }, 300_000);
  }
});
