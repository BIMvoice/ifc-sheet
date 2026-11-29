/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build --book` on AC20-FZK-Haus: a book of three of the project's sheets, in the order the book names, is one PDF with those
 * sheets only, the drawing register first and listing only them; the sheets keep their numbers and the pages follow the book. A
 * sheet deleted from the project leaves its book without breaking the file; an unknown book is a usage error naming the books there are.
 * The sheets handed to `exportPdf` are read, since that is what the PDF prints.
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
if (missing) console.warn(`[ifcsheet] skipping the --book test of the CLI: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'cli-books-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** How many pages the PDF holds. */
// @source-text-assertion-ok counts the pages of the PDF the command wrote, no source is read
const pagesIn = (pdf: Uint8Array): number => (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;

describe.skipIf(missing !== null)('ifcsheet build --book on AC20-FZK-Haus', () => {
  async function project(): Promise<{ file: string; numbers: string[]; ids: string[]; json: Record<string, unknown> }> {
    const set = await drawingSetFromIfc(new Uint8Array(readFileSync(FZK)));
    const doc = set.document;
    expect(doc.sheets.length).toBeGreaterThanOrEqual(4);
    const register = { id: 'sheet-register', number: 'R-001', name: 'Drawing register', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'vp-register', viewId: 'register', x: 200, y: 140, scale: 50, width: 0, height: 0, center: null }] };
    const ids = doc.sheets.map((s) => s.id);
    const json = {
      format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Books', titleBlockTemplate: { items: [{ id: 'pg', kind: 'text', x: 4, y: 8, size: 3, text: 'Page {Page}' }] }, views: doc.views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock,
      sheets: [register, ...doc.sheets], schedules: [{ id: 'register', name: 'Drawing register', kind: 'register', createdAt: 0 }],
      // The electrician's book names three sheets, last one first; the finishes book shares one of them; the third book names a sheet that is gone.
      books: [
        { id: 'b1', name: 'Electrician', sheetIds: [ids[2], ids[0], ids[1]] },
        { id: 'b2', name: 'Finishes', sheetIds: [ids[1], ids[3]] },
        { id: 'b3', name: 'Stale', sheetIds: ['gone', ids[0]] },
      ],
    };
    const file = join(dir, 'books.ifclite-project.json');
    writeFileSync(file, JSON.stringify(json));
    return { file, numbers: doc.sheets.map((s) => s.number), ids, json };
  }

  async function build(file: string, book: string, out: string): Promise<{ code: number; err: string; pdf: Uint8Array | null }> {
    const err: string[] = [];
    const code = await run(['build', FZK, '--project', file, '--book', book, '--out', out], { stdout: () => undefined, stderr: (t) => void err.push(t) });
    return { code, err: err.join(''), pdf: existsSync(out) ? new Uint8Array(readFileSync(out)) : null };
  }

  it('prints three chosen sheets in the book\'s order, the register first and listing only them, the numbers unchanged and the pages following the book', async () => {
    const { file, numbers } = await project();
    const { code, err, pdf } = await build(file, 'electrician', join(dir, 'electrician.pdf'));
    expect(code, err).toBe(EXIT.ok);
    // The register, then the three sheets: four pages.
    expect(pagesIn(pdf as Uint8Array)).toBe(4);
    expect(printed.sheets.map((s) => s.number)).toEqual(['R-001', numbers[2], numbers[0], numbers[1]]);
    const register = printed.sheets[0].texts.map((t) => t.text);
    // @source-text-assertion-ok the text of the sheets handed to exportPdf, no source is read
    for (const n of [numbers[0], numbers[1], numbers[2]]) expect(register).toContain(n);
    // @source-text-assertion-ok as above, the printed register
    expect(register).not.toContain(numbers[3]);
    // The title block says "page n of m" of the book (the register is page 1 of 4).
    // @source-text-assertion-ok as above, the printed title blocks
    expect(printed.sheets.map((s) => s.texts.some((t) => t.text === `Page ${printed.sheets.indexOf(s) + 1}/4`))).toEqual([true, true, true, true]);
  }, 300_000);

  it('another book may hold the same sheet, which keeps its number; a book is also found by its id', async () => {
    const { file, numbers } = await project();
    const { code, err } = await build(file, 'b2', join(dir, 'finishes.pdf'));
    expect(code, err).toBe(EXIT.ok);
    expect(printed.sheets.map((s) => s.number)).toEqual(['R-001', numbers[1], numbers[3]]);
    // @source-text-assertion-ok as above, the printed register
    expect(printed.sheets[0].texts.map((t) => t.text)).not.toContain(numbers[0]);
  }, 300_000);

  it('leaves a book whose sheet was deleted with the sheets it still has', async () => {
    const { file, numbers } = await project();
    const { code, err } = await build(file, 'Stale', join(dir, 'stale.pdf'));
    expect(code, err).toBe(EXIT.ok);
    expect(printed.sheets.map((s) => s.number)).toEqual(['R-001', numbers[0]]);
  }, 300_000);

  it('refuses a book the project does not have, naming the ones it has', async () => {
    const { file } = await project();
    const { code, err } = await build(file, 'Plumber', join(dir, 'none.pdf'));
    expect(code).toBe(EXIT.usage);
    // @source-text-assertion-ok what the command wrote to stderr
    expect(err).toContain('no book "Plumber"');
    // @source-text-assertion-ok what the command wrote to stderr
    expect(err).toContain('"Electrician", "Finishes", "Stale"');
  }, 300_000);
});
