/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 outcome check: a plan's section lines and elevation marks (lines, ends, arrows, letters, "1 / A-301") were on DXF layer 0,
 * the drafting layer "0" they were made on, in both layer modes: 68 entities on FZK A-101. Now they stand on their own drafting layer
 * (`REFERENCE_LAYER`): REFERENCES by pen, the element standard's A-ANNO-SYMB by element. Nothing of the default set is left on layer 0.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dxfEntities } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

/** The DXFs `build --dxf` writes with these options, by file name. */
async function build(...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-xref-'));
  dirs.push(dir);
  const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

const onLayer = (dxf: string, layer: string) => dxfEntities(dxf).filter((e) => e.layer === layer);

describe.skipIf(missing !== null)('the section and elevation marks of AC20-FZK-Haus are on a layer of their own, not on layer 0', () => {
  let pen: Map<string, string>;
  let element: Map<string, string>;
  beforeAll(async () => {
    pen = await build();
    element = await build('--dxf-layers', 'element');
  }, 600_000);

  it('no entity of any sheet is on layer 0, by pen or by element', () => {
    for (const [name, text] of [...pen, ...element]) expect(onLayer(text, '0').length, name).toBe(0);
  });

  it('by pen, A-101\'s marks are on REFERENCES: lines and their labels', () => {
    const marks = onLayer(pen.get('A-101.dxf')!, 'REFERENCES');
    expect(marks.length).toBe(68);
    expect(marks.some((e) => e.type === 'TEXT') && marks.some((e) => e.type !== 'TEXT')).toBe(true);
  });

  it('by element, the same marks are on A-ANNO-SYMB, their letters too (not on A-ANNO-TEXT)', () => {
    const text = element.get('A-101.dxf')!;
    expect(onLayer(text, 'A-ANNO-SYMB').length).toBe(68);
    expect(onLayer(text, 'A-ANNO-TEXT').length).toBe(0);
  });
});
