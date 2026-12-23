/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The command line says on stderr that a model's file is cut off or damaged, still draws what it could read, and exits as it would have. */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import { drawingSetFromIfc } from './drawing-set-from-ifc.js';

const WHOLE = readFileSync(new URL('../../../apps/viewer/src/project/__fixtures__/two-storeys.ifc', import.meta.url), 'utf8');
/** Cut inside the record that puts the upper wall on its storey: the ground floor is still drawn, the upper wall is lost. */
const CUT = WHOLE.slice(0, WHOLE.indexOf('#110=') + 40);
const DAMAGED = WHOLE.replace(/^(#110=.*);$/m, '$1?');
const noWasm = !existsSync(fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url)));
if (noWasm) console.warn('[ifcsheet] skipping the drawing cases of the damaged file test: wasm bundle not built');

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-damaged-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

async function ran(command: string, name: string, content: string): Promise<{ code: number; lines: string[]; file: string }> {
  for (const method of ['log', 'info', 'debug', 'warn'] as const) vi.spyOn(console, method).mockImplementation(() => undefined);
  const file = join(dir, name);
  writeFileSync(file, content);
  let err = '';
  const code = await run([command, file, ...(command === 'build' ? ['--out', join(dir, `${name}.pdf`)] : [])], { stdout: () => undefined, stderr: (text) => void (err += text) });
  return { code, file, lines: err.split('\n').filter((l) => /cut off|damaged \(/.test(l)) };
}

const cutOff = (file: string) => `ifcsheet: ${file} looks cut off, so the drawings may be incomplete; export it again.`;

describe('a damaged file on the command line', () => {
  it('is said by materials, which reads no geometry', async () => {
    const cut = await ran('materials', 'cut.ifc', CUT);
    expect(cut.lines).toEqual([cutOff(cut.file)]);
    expect(cut.code).toBe(EXIT.ok);
    const damaged = await ran('materials', 'hurt.ifc', DAMAGED);
    expect(damaged.lines).toEqual([`ifcsheet: ${damaged.file} looks damaged (part of it could not be read), so the drawings may be incomplete; export it again.`]);
    expect((await ran('materials', 'whole.ifc', WHOLE)).lines).toEqual([]);
  });

  it.skipIf(noWasm)('is said once by build, which still writes the set and exits 0', async () => {
    const cut = await ran('build', 'cut.ifc', CUT);
    expect(cut.lines).toEqual([cutOff(cut.file)]);
    expect(cut.code).toBe(EXIT.ok);
    expect(existsSync(join(dir, 'cut.ifc.pdf'))).toBe(true);
    expect((await ran('build', 'whole.ifc', WHOLE)).lines).toEqual([]);
  });

  it.skipIf(noWasm)('is said by check, rooms and check-drawings', async () => {
    for (const command of ['check', 'rooms', 'check-drawings']) {
      const cut = await ran(command, 'cut.ifc', CUT);
      expect(cut.lines, command).toEqual([cutOff(cut.file)]);
    }
  });

  it.skipIf(noWasm)('is on the set drawingSetFromIfc returns', async () => {
    expect((await drawingSetFromIfc(new TextEncoder().encode(CUT))).damage).toBe('cut-off');
    expect((await drawingSetFromIfc(new TextEncoder().encode(WHOLE))).damage).toBeUndefined();
  });

  it('is asked by every command that opens a model', () => {
    const src = fileURLToPath(new URL('.', import.meta.url));
    const opening = [...readdirSync(src).filter((f) => /^cli-.*\.ts$/.test(f)), ...readdirSync(join(src, 'cli-commands')).map((f) => `cli-commands/${f}`)]
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => ({ f, text: readFileSync(join(src, f), 'utf8') }))
      .filter(({ text }) => text.includes('await openModel('));
    expect(opening.length).toBeGreaterThanOrEqual(8);
    expect(opening.filter(({ text }) => !/\bsayDamage\(/.test(text)).map(({ f }) => f)).toEqual([]);
  });
});
