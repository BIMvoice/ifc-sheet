/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A file that holds no IFC data is said to be one, in one line, with no stack trace; a real model still opens. */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import { holdsStepData } from './ifc-data.js';
import { openModel } from './model.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-nodata-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

const HEADER_ONLY = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('h.ifc','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n";
/** Fixed bytes, not random ones, so a failure repeats. */
const BINARY = Uint8Array.from({ length: 4096 }, (_, i) => (i * 167 + 13) % 256);
const ZIP = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);

const CASES: [string, string | Uint8Array][] = [
  ['empty.ifc', ''],
  ['text.ifc', 'This is a shopping list, not a building.\n'],
  ['binary.ifc', BINARY],
  ['zipped.ifc', ZIP],
  ['header-only.ifc', HEADER_ONLY],
];

/** What `run` writes, and what reaches the console, where the parser logs. */
async function ran(argv: string[]): Promise<{ code: number; err: string }> {
  let err = '';
  for (const method of ['log', 'info', 'debug', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void (err += `${args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ')}\n`));
  }
  const code = await run(argv, { stdout: () => undefined, stderr: (text) => void (err += text) });
  return { code, err };
}

describe('a file with no IFC data is said in one line, with no stack trace', () => {
  for (const [name, content] of CASES) {
    for (const command of ['build', 'check', 'rooms', 'check-drawings']) {
      it(`${command} on ${name}`, async () => {
        const file = join(dir, name);
        writeFileSync(file, content);
        const { code, err } = await ran([command, file, ...(command === 'build' ? ['--out', join(dir, 'o.pdf')] : [])]);
        expect(err).not.toMatch(/^\s+at /m);
        expect(err).toBe(`ifcsheet: ${file} could not be read: it holds no IFC data.\n`);
        expect(code).toBe(EXIT.failed);
      });
    }
  }

  it.skipIf(!existsSync(FZK))('still opens the FZK house (control)', async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)), { geometry: false });
    expect(model.storeys.length).toBeGreaterThan(0);
  });

  it('finds an entity that lies past the first chunk read, behind a byte order mark', () => {
    const long = `\uFEFF\n ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${' '.repeat(200_000)}#1=IFCPROJECT($);\n`;
    expect(holdsStepData(new TextEncoder().encode(long))).toBe(true);
  });

  it('takes a STEP file whose keyword follows a comment, as ISO 10303-21 allows', () => {
    const commented = '/* exported by a modeller */\nISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=IFCPROJECT($);\nENDSEC;\nEND-ISO-10303-21;\n';
    expect(holdsStepData(new TextEncoder().encode(commented))).toBe(true);
    expect(holdsStepData(new TextEncoder().encode('/* only a comment */\nhello'))).toBe(false);
  });

  it('refuses a file of many comments and no STEP keyword at once, with no backtracking', () => {
    // A lazy comment pattern doubled its time with every comment: 26 took 375 ms. Forty must stay instant.
    const code = new TextEncoder().encode(`${'/* a */\n'.repeat(40)}body { color: red; }\n`);
    const t0 = performance.now();
    expect(holdsStepData(code)).toBe(false);
    expect(performance.now() - t0).toBeLessThan(50);
  });
});
