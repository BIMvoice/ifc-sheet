/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rest of CAD-ready DXF (ROADMAP, milestone 2), in the files `ifcsheet build --dxf --dxf-layers element` writes from
 * `__fixtures__/proxy-layers.ifc`: a wall, seven IfcBuildingElementProxy boxes 0.5 m square and one IfcFurniture, a metre apart. Each
 * kind of proxy is on its own X-ELEM sublayer, drawn where that proxy stands, and nothing is on layer 0. The naming rule and the cap
 * are in `dxf-element-sublayers.test.ts`, which needs no geometry.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dxfEntities, dxfLayers } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/proxy-layers.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

/** The DXFs `build --dxf` writes from the fixture with these options, by file name. */
async function build(...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-proxy-'));
  dirs.push(dir);
  const err: string[] = [];
  const code = await run(['build', FIXTURE, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), ...extra], { stdout: () => undefined, stderr: (t) => void err.push(t) });
  expect(code, err.join('')).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).sort().map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

/** The names in a DXF's LAYER table that the writer put there: not the two every file has (0 and Defpoints). */
function tableLayers(dxf: string): string[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const out: string[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (lines[i] !== '0' || lines[i + 1] !== 'LAYER') continue;
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) if (lines[j] === '2') out.push(lines[j + 1]);
  }
  return out.filter((l) => l !== '0' && l.toLowerCase() !== 'defpoints');
}

/** The width and height, the smaller first, of the lines and polylines on `layer`; null when it has none. A solid fill's HATCH is left out. */
function sizeOn(dxf: string, layer: string): [number, number] | null {
  const pts = dxfEntities(dxf).filter((e) => e.layer === layer && (e.type === 'LINE' || e.type === 'LWPOLYLINE')).flatMap((e) => e.points);
  if (pts.length === 0) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const size = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].sort((a, b) => a - b);
  return [size[0], size[1]];
}

/** The sublayers the fixture's proxies have, and the plain layer of the one that says nothing. */
const SUBLAYERS = ['X-ELEM-CHAIR', 'X-ELEM-DESK', 'X-ELEM-LAMP', 'X-ELEM-PLANTER', 'X-ELEM-SHELF_A_B_60_40_OAK'];

describe.skipIf(missing !== null)('ifcsheet build --dxf-layers element, on a model of proxies', () => {
  let pen: Map<string, string>;
  let element: Map<string, string>;
  let model: Map<string, string>;
  beforeAll(async () => {
    pen = await build();
    element = await build('--dxf-layers', 'element');
    model = await build('--dxf-layers', 'element', '--dxf-units', 'model');
  }, 600_000);

  const used = (files: Map<string, string>) => new Set([...files.values()].flatMap((t) => dxfLayers(t)));

  it('each kind of proxy is on its own sublayer of X-ELEM, the one with no name on X-ELEM', () => {
    for (const files of [element, model]) {
      const proxies = [...used(files)].filter((l) => l.startsWith('X-ELEM'));
      for (const name of [...SUBLAYERS, 'X-ELEM']) expect(proxies, name).toContain(name);
      // Nothing else: a sublayer, the plain layer, or the -HIDD twin of one of them.
      const allowed = new Set([...SUBLAYERS, 'X-ELEM'].flatMap((l) => [l, `${l}-HIDD`]));
      expect(proxies.filter((l) => !allowed.has(l))).toEqual([]);
    }
  });

  it('no layer name holds a character CAD refuses, and every layer in a file\'s table carries something', () => {
    for (const files of [element, model]) {
      for (const [name, text] of files) {
        const table = tableLayers(text);
        expect(table.filter((l) => /[<>/\\":;?*|=`]/.test(l)), name).toEqual([]);
        expect(table.filter((l) => !dxfLayers(text).includes(l)), name).toEqual([]);
      }
    }
  });

  it('no entity of any file is on layer 0, by pen or by element', () => {
    for (const [name, text] of [...pen, ...element, ...model]) expect(dxfEntities(text).filter((e) => e.layer === '0').length, name).toBe(0);
  });

  it('by pen there is no proxy layer: the print file is as it was', () => {
    expect([...used(pen)].filter((l) => l.startsWith('X-ELEM'))).toEqual([]);
    expect(used(pen).has('CUT')).toBe(true);
  });

  it('in model units a plan draws each sublayer where its proxies stand: two chairs 1.5 m by 0.5 m, a desk 0.5 m square', () => {
    // A plan is at the IFC's own x and y; an elevation shows the boxes 2 m high, so only the files that draw them in plan are measured.
    const plans = [...model].filter(([, text]) => {
      const desk = sizeOn(text, 'X-ELEM-DESK');
      return desk !== null && Math.abs(desk[1] - 0.5) < 0.01;
    });
    expect(plans.length).toBeGreaterThan(0);
    for (const [name, text] of plans) {
      const chairs = sizeOn(text, 'X-ELEM-CHAIR'), desk = sizeOn(text, 'X-ELEM-DESK'), plain = sizeOn(text, 'X-ELEM');
      expect(chairs, name).not.toBeNull();
      expect(chairs![0], name).toBeCloseTo(0.5, 2);
      expect(chairs![1], name).toBeCloseTo(1.5, 2);
      expect(desk![0], name).toBeCloseTo(0.5, 2);
      expect(plain![0], name).toBeCloseTo(0.5, 2);
      expect(plain![1], name).toBeCloseTo(0.5, 2);
    }
  });
});
