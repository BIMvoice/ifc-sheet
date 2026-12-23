/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** `ifcsheet build --status` through `run` on AC20-FZK-Haus: the status is on every sheet, the --project's is printed without the option, and the option wins over it. */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import type { SheetGraphic } from './headless.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;
if (missing) console.warn(`[ifcsheet] skipping the --status test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-status-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const project = join(dir, 'p.ifclite-project.json');
writeFileSync(project, JSON.stringify({ format: 'ifclite-project', version: 1, name: 'House', views: [], sheets: [], drafts: [], sheetStatus: 'For approval' }));

/** On each printed sheet, which of the words are on it. */
async function build(words: readonly string[], ...extra: string[]): Promise<string[][]> {
  const errors: string[] = [];
  const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), ...extra], { stdout: () => undefined, stderr: (t) => void errors.push(t) });
  expect(errors.filter((e) => /cannot|failed/.test(e))).toEqual([]);
  expect(code).toBe(EXIT.ok);
  expect(printed.sheets.length).toBeGreaterThan(1);
  return printed.sheets.map((s) => words.filter((w) => s.texts.some((t) => t.text === w)));
}
const same = (rows: string[][], row: string[]) => expect(rows).toEqual(rows.map(() => row));

describe.skipIf(missing !== null)('ifcsheet build --status on AC20-FZK-Haus', () => {
  const words = ['For tender', 'For approval'];
  it('prints it on every sheet, and none without it', async () => {
    same(await build(words, '--status', 'For tender'), ['For tender']);
    same(await build(words), []);
  }, 240_000);

  it('prints the project\'s, which the option replaces or leaves out', async () => {
    same(await build(words, '--project', project), ['For approval']);
    same(await build(words, '--project', project, '--status', 'For tender'), ['For tender']);
    same(await build(words, '--project', project, '--status', ''), []);
  }, 360_000);
});
