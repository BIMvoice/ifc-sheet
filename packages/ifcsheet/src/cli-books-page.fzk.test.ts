/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The page of the book in the built-in title block: `ifcsheet build --book` on AC20-FZK-Haus, with a project that keeps no title block layout
 * of its own, writes "Page n/m" (Romanian "Pagina n/m") on each sheet of the book, the drawing register being page 1; the same sheets
 * printed outside a book carry none, and a layout of the project's own is left as it is. The sheets handed to `exportPdf` are read.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import { drawingSetFromIfc } from './drawing-set-from-ifc.js';
import type { SheetGraphic } from './headless.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the book page test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-books-page-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The page texts of each printed sheet: "Page 2/4" or "Pagina 2/4". */
// @source-text-assertion-ok the texts of the sheets handed to exportPdf, no source is read
const pageTexts = (): string[][] => printed.sheets.map((s) => s.texts.map((t) => t.text).filter((t) => /^(Page|Pagina) \d+\/\d+$/.test(t)));

describe.skipIf(missing !== null)('the page of the book in the built-in title block, AC20-FZK-Haus', () => {
  async function project(template?: unknown): Promise<string> {
    const doc = (await drawingSetFromIfc(new Uint8Array(readFileSync(FZK)))).document;
    const register = { id: 'sheet-register', number: 'R-001', name: 'Drawing register', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'vp-register', viewId: 'register', x: 200, y: 140, scale: 50, width: 0, height: 0, center: null }] };
    const json = {
      format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Books', ...(template ? { titleBlockTemplate: template } : {}), views: doc.views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock,
      sheets: [register, ...doc.sheets], schedules: [{ id: 'register', name: 'Drawing register', kind: 'register', createdAt: 0 }],
      books: [{ id: 'b1', name: 'Electrician', sheetIds: [doc.sheets[2].id, doc.sheets[0].id, doc.sheets[1].id] }],
    };
    const file = join(dir, `p-${Math.random().toString(36).slice(2)}.ifclite-project.json`);
    writeFileSync(file, JSON.stringify(json));
    return file;
  }
  async function build(file: string, extra: string[]): Promise<void> {
    const err: string[] = [];
    const code = await run(['build', FZK, '--project', file, ...extra, '--out', join(dir, 'out.pdf')], { stdout: () => undefined, stderr: (t) => void err.push(t) });
    expect(code, err.join('')).toBe(EXIT.ok);
  }

  it('writes "Page n/4" on each page of a book, the register being page 1', async () => {
    await build(await project(), ['--book', 'electrician']);
    expect(pageTexts()).toEqual([['Page 1/4'], ['Page 2/4'], ['Page 3/4'], ['Page 4/4']]);
  }, 300_000);

  it('writes it in the language of the run', async () => {
    await build(await project(), ['--book', 'electrician', '--locale', 'ro']);
    expect(pageTexts()[1]).toEqual(['Pagina 2/4']);
  }, 300_000);

  it('writes none on the same sheets printed outside a book', async () => {
    await build(await project(), []);
    expect(pageTexts().flat()).toEqual([]);
  }, 300_000);

  it('leaves a layout of the project\'s own as it is: no second page, none added to one without {Page}', async () => {
    const own = (text: string) => ({ items: [{ id: 'pg', kind: 'text', x: 4, y: 8, size: 3, text }] });
    await build(await project(own('Pg {Page}')), ['--book', 'electrician']);
    // @source-text-assertion-ok as above, the printed title block
    expect(printed.sheets[1].texts.filter((t) => /^Pg 2\/4$/.test(t.text))).toHaveLength(1);
    expect(pageTexts().flat()).toEqual([]);
    await build(await project(own('{SheetNumber}')), ['--book', 'electrician']);
    expect(pageTexts().flat()).toEqual([]);
  }, 300_000);
});
