/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Door and window symbols as blocks (the DXF audit of 2026-12-18, item 7): `build --dxf` wrote every symbol's lines loose on its layer,
 * and joining a pen's runs could run one door's swing into the next window's frame. Now each element's symbol is a named BLOCK with one
 * INSERT on its layer, its lines joined only with each other, so a CAD user selects, moves or swaps a door as one thing.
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
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-blocks-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element', ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

type Rec = { type: string; codes: [string, string][] };

function records(dxf: string, section: string): Rec[] {
  const l = dxf.split(/\r?\n/).map((s) => s.trim());
  let i = l.findIndex((v, k) => v === section && l[k - 1] === '2');
  const out: Rec[] = [];
  for (i += 1; i + 1 < l.length && !(l[i] === '0' && l[i + 1] === 'ENDSEC'); i += 2) {
    if (l[i] === '0') out.push({ type: l[i + 1], codes: [] });
    else out[out.length - 1]?.codes.push([l[i], l[i + 1]]);
  }
  return out;
}
const value = (r: Rec, code: string) => r.codes.find(([c]) => c === code)?.[1];
const SYMBOL_LAYERS = new Set(['A-DOOR-SYMB', 'A-GLAZ-SYMB']);
const LINES = new Set(['LINE', 'LWPOLYLINE', 'ARC']);

/** The named blocks (not a dimension's `*D`) and the line entities each holds. */
function namedBlocks(dxf: string): Map<string, Rec[]> {
  const out = new Map<string, Rec[]>();
  let name: string | null = null;
  for (const r of records(dxf, 'BLOCKS')) {
    if (r.type === 'BLOCK') { const n = value(r, '2') ?? ''; name = n.startsWith('*') ? null : n; if (name) out.set(name, []); }
    else if (name && LINES.has(r.type)) out.get(name)?.push(r);
  }
  return out;
}

function expectSymbolsAsBlocks(dxf: string, label: string) {
  const entities = records(dxf, 'ENTITIES');
  const inserts = entities.filter((r) => r.type === 'INSERT' && SYMBOL_LAYERS.has(value(r, '8') ?? ''));
  const blocks = namedBlocks(dxf);
  expect(inserts.length, label).toBeGreaterThan(0);
  // No symbol line is left loose on its layer: every one is in a block.
  expect(entities.filter((r) => LINES.has(r.type) && SYMBOL_LAYERS.has(value(r, '8') ?? '')).length, label).toBe(0);
  // One INSERT per block, each naming a block that holds lines; a door's on the door layer, a window's on the window layer.
  const names = inserts.map((r) => value(r, '2') ?? '');
  expect(new Set(names).size, label).toBe(names.length);
  // Named by the element's GlobalId, so a re-export after a model update keeps each block's name.
  expect(names.filter((n) => !/^Ifc(Door|Window)-[0-9A-Za-z_$]{22}$/.test(n)), label).toEqual([]);
  // Each door and window of these plans is in one view, so it is one block: its thin, heavy and dashed lines together, not one block per pen.
  expect(names.filter((n) => /_\d+$/.test(n)), label).toEqual([]);
  for (const r of inserts) {
    const name = value(r, '2') ?? '';
    expect(blocks.get(name)?.length ?? 0, name).toBeGreaterThan(0);
    expect(value(r, '8'), name).toBe(name.startsWith('IfcDoor-') ? 'A-DOOR-SYMB' : 'A-GLAZ-SYMB');
  }
  return { inserts: inserts.length, doors: names.filter((n) => n.startsWith('IfcDoor-')).length };
}

describe.skipIf(missing !== null)('door and window symbols as blocks (DXF audit item 7)', () => {
  let paper: Map<string, string>;
  let model: Map<string, string>;
  beforeAll(async () => {
    paper = await build();
    model = await build('--dxf-units', 'model');
  }, 300_000);

  it('writes each door\'s and window\'s symbol on the plan sheet as a block with one INSERT, none of its lines loose', () => {
    const plan = paper.get('A-101.dxf') ?? '';
    const { inserts, doors } = expectSymbolsAsBlocks(plan, 'A-101');
    expect(doors).toBeGreaterThan(0);
    expect(inserts - doors).toBeGreaterThan(0);
  });

  it('does the same in each storey\'s model-units file', () => {
    for (const storey of ['Erdgeschoss', 'Dachgeschoss']) {
      const [, dxf] = [...model].find(([f]) => f.startsWith('A-101') && f.includes(storey)) ?? ['', ''];
      expectSymbolsAsBlocks(dxf, storey);
    }
  });
});
