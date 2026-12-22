/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build` through `run` with `SOURCE_DATE_EPOCH`: the variable read in `build.ts` reaches the file. Two builds
 * of one model, the second on another day, write the same bytes (the PDF's creation date and identifier and the date in
 * the title blocks all come from the variable), and a value that cannot be used is said on stderr.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;
if (missing) console.warn(`[ifcsheet] skipping the same-bytes test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-same-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const before = process.env.SOURCE_DATE_EPOCH;
afterEach(() => {
  vi.useRealTimers();
  if (before === undefined) delete process.env.SOURCE_DATE_EPOCH; else process.env.SOURCE_DATE_EPOCH = before;
});

/** One build with `epoch` as SOURCE_DATE_EPOCH: the PDF's bytes and what went to stderr. */
async function build(name: string, epoch: string): Promise<{ pdf: Buffer; stderr: string }> {
  process.env.SOURCE_DATE_EPOCH = epoch;
  const file = join(dir, name);
  let stderr = '';
  const code = await run(['build', FZK, '--out', file], { stdout: () => undefined, stderr: (text) => { stderr += text; } });
  expect(code).toBe(EXIT.ok);
  return { pdf: readFileSync(file), stderr };
}

describe.skipIf(missing !== null)('ifcsheet build with SOURCE_DATE_EPOCH', () => {
  it('writes the same bytes twice, the second time on another day', async () => {
    const first = await build('a.pdf', '1792454400');
    // Only the clock is moved (to 2031): the timers a build waits on stay real.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-03-05T10:20:30Z') });
    const second = await build('b.pdf', '1792454400');
    expect(first.pdf.toString('latin1')).toContain("/CreationDate (D:20261020000000+00'00')");
    expect(first.stderr).not.toContain('SOURCE_DATE_EPOCH');
    expect(second.pdf.length).toBe(first.pdf.length);
    expect(Buffer.compare(first.pdf, second.pdf)).toBe(0);
  }, 300_000);

  it('says once that milliseconds cannot be used, and states the time the file was made', async () => {
    const { pdf, stderr } = await build('c.pdf', '1792454400000');
    expect(stderr.split('\n').filter((line) => line.includes('SOURCE_DATE_EPOCH'))).toHaveLength(1);
    expect(pdf.toString('latin1')).not.toContain('/CreationDate (D:20261020');
  }, 300_000);
});
