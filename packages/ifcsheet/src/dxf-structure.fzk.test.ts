/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The DXF round trip in CI (2026-12-21): the FZK house's and bloc P4's sets, on paper and in model units, by element, with their
 * annotation, written as `build --dxf` writes them and audited the way a CAD reader does (`dxfAudit`). ezdxf's audit was run by hand on
 * each DXF change until now; this keeps its rules on every pull request: no INSERT, DIMENSION or style naming what is not in the file.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { dxfAudit } from './__fixtures__/dxf-audit.js';
import { DxfR2000 } from './dxf-r2000.js';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = ![FZK, BLOC].every(existsSync) ? 'a committed sample IFC is missing' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

async function written(ifc: string, ...extra: string[]): Promise<Map<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-dxf-audit-'));
  dirs.push(dir);
  const code = await run(['build', ifc, '--annotate', '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element', ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  return new Map(readdirSync(join(dir, 'dxf')).map((f) => [f, readFileSync(join(dir, 'dxf', f), 'latin1')]));
}

describe.skipIf(missing !== null)('every DXF of the sample sets passes a CAD reader\'s audit', () => {
  it.each([
    ['AC20-FZK-Haus, paper', FZK, []],
    ['AC20-FZK-Haus, model units', FZK, ['--dxf-units', 'model']],
    ['bloc P4, paper', BLOC, []],
    ['bloc P4, model millimetres', BLOC, ['--dxf-units', 'model-mm']],
  ] as const)('%s', async (_, ifc, extra) => {
    const files = await written(ifc, ...extra);
    expect(files.size).toBeGreaterThan(3);
    for (const [name, dxf] of files) expect(dxfAudit(dxf), name).toEqual([]);
  }, 300_000);

  it('finds what a broken file names but does not hold', () => {
    // A sound file from the writer, then an INSERT pointed at a block it lacks and a TEXT at a style it lacks.
    const w = new DxfR2000();
    const door = w.layer('A-DOOR-SYMB', { color: '#000000' }), text = w.layer('A-ANNO-TEXT', { color: '#000000' });
    w.symbol('door', 'IfcDoor-1', { x: 10, y: 10 }, door, undefined, () => w.line({ x: 0, y: 0 }, { x: 1, y: 0 }, door));
    w.text({ x: 0, y: 0 }, 'Plan', 2.5, text);
    const sound = new TextDecoder('latin1').decode(w.bytes('audit'));
    expect(dxfAudit(sound)).toEqual([]);
    const broken = sound.replace(/(AcDbBlockReference\r?\n\s*2\r?\n)IfcDoor-1/, '$1IfcDoor-9').replace(/(\n\s*7\r?\n)Inter(\r?\n)/, '$1Arial Black$2');
    expect(dxfAudit(broken).map((p) => p.replace(/^(\w+) [0-9A-F]+:/, '$1:')).sort()).toEqual([
      'INSERT: block IfcDoor-9 does not exist',
      'TEXT: text style Arial Black is not in the STYLE table',
    ]);
  });
});
