/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build` of a model whose IfcProject has no name prints the model's file name in every title block's
 * Project field (as in a sample model: an empty Name, no LongName), and `--name` still wins.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
if (missing) console.warn(`[ifcsheet] skipping the project name test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-pn-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function build(file: string, ...extra: string[]): Promise<string[][]> {
  const code = await run(['build', file, '--out', join(dir, 'set.pdf'), ...extra], { stdout: () => undefined, stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  expect(printed.sheets.length).toBeGreaterThan(0);
  return printed.sheets.map((s) => s.texts.map((t) => t.text));
}

describe.skipIf(missing !== null)('the Project field of ifcsheet build (an IFC project with no name)', () => {
  it('prints the file name, not "Untitled project", on every sheet', async () => {
    const unnamed = join(dir, 'ISSUE_034_HouseZ.ifc');
    // The FZK model with its IfcProject's Name emptied and its LongName removed, as a sample model has them.
    writeFileSync(unnamed, readFileSync(FZK, 'latin1').replace(/(IFCPROJECT\('[^']*',#\d+,)'[^']*','[^']*'/, "$1'',$"), 'latin1');
    for (const texts of await build(unnamed)) {
      expect(texts).toContain('ISSUE 034 HouseZ');
      expect(texts).not.toContain('Untitled project');
    }
    for (const texts of await build(unnamed, '--name', 'House Alpha')) {
      expect(texts).toContain('House Alpha');
      expect(texts).not.toContain('ISSUE 034 HouseZ');
    }
  }, 240_000);
});
