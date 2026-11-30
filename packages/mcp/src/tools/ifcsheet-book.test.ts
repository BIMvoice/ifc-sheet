/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A book of a project prints through `ifcsheet_export_pdf` with `book` as `ifcsheet build --project --book` prints it, on AC20-FZK-Haus:
 * the drawing register first, then the book's sheets in the book's order, "Page n/m" on each, the sheet numbers unchanged; the PDF of both
 * has the same texts page for page. An unknown book and a book of no sheet are refused with the build's words.
 */

import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from '../protocol/index.js';
import { createMCPServer } from '../index.js';
import { StdioTransport } from '../transport/stdio.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const ENGINE = new URL('../../../ifcsheet/', import.meta.url);
const CLI = fileURLToPath(new URL((JSON.parse(readFileSync(new URL('package.json', ENGINE), 'utf8')) as { bin: { ifcsheet: string } }).bin.ifcsheet, ENGINE));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : !existsSync(CLI) ? 'the engine is not built: run `pnpm --filter @bimvoice/ifcsheet build`' : null;
if (missing) console.warn(`[mcp] skipping the project set tests: ${missing}`);

type Reply = { result?: { isError?: boolean; structuredContent?: Record<string, unknown>; content?: { text: string }[] }; error?: unknown };
const cli = (...args: string[]) => promisify(execFile)(process.execPath, [CLI, ...args], { maxBuffer: 64 * 1024 * 1024 });

/** The texts of each page of a PDF, in the order they are written. */
async function pageTexts(path: string): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const require = createRequire(import.meta.url);
  const task = pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), standardFontDataUrl: `${join(dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts')}/` });
  const doc = await task.promise;
  try {
    const pages: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) pages.push((await (await doc.getPage(n)).getTextContent()).items.flatMap((i) => ('str' in i && i.str.trim() ? [i.str] : [])));
    return pages;
  } finally {
    await task.destroy();
  }
}

describe.skipIf(missing !== null)('ifcsheet_export_pdf with a book prints it as ifcsheet build --book does', () => {
  let tmp: string;
  let stdin: PassThrough;
  let transport: StdioTransport;
  let nextId = 1;
  let modelId: string;
  const waiting = new Map<number, (r: Reply) => void>();
  const call = (method: string, params?: unknown): Promise<Reply> => {
    const id = nextId++;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  };
  const ok = async (name: string, args: Record<string, unknown>) => {
    const r = (await call('tools/call', { name, arguments: args })).result!;
    expect(r.isError, `${name}: ${JSON.stringify(r.content)}`).toBeFalsy();
    return r.structuredContent as Record<string, unknown>;
  };

  beforeAll(async () => {
    tmp = await realpath(await mkdtemp(join(tmpdir(), 'ifcsheet-mcp-project-set-')));
    stdin = new PassThrough();
    const stdout = new PassThrough();
    let buffer = '';
    stdout.setEncoding('utf8');
    stdout.on('data', (chunk: string) => {
      buffer += chunk;
      for (let nl = buffer.indexOf('\n'); nl !== -1; nl = buffer.indexOf('\n')) {
        const msg = JSON.parse(buffer.slice(0, nl)) as Reply & { id: number };
        buffer = buffer.slice(nl + 1);
        waiting.get(msg.id)?.(msg);
        waiting.delete(msg.id);
      }
    });
    transport = new StdioTransport({ stdin, stdout, stderr: new PassThrough() });
    await transport.connect(createMCPServer({ version: '0.0.0-test', config: { allowedPaths: [dirname(FZK), tmp] } }));
    await call('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'ifcsheet-project-set-test', version: '0' } });
    modelId = (await ok('ifcsheet_open_model', { file_path: FZK })).model_id as string;
  }, 120_000);

  afterAll(async () => {
    transport?.close();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  const mcpError = async (name: string, args: Record<string, unknown>): Promise<string> => {
    const r = (await call('tools/call', { name, arguments: args })).result!;
    expect(r.isError).toBe(true);
    return (r.content ?? []).map((c) => c.text).join('\n');
  };
  const pageOf = (p: string[]) => p.filter((t) => /^Page \d+\/\d+$/.test(t));

  it('prints the register, then the book\'s two sheets in its order, "Page 1/3" to "Page 3/3", the numbers unchanged, page for page as the build prints it', async () => {
    const document_id = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
    const saved = join(tmp, 'saved.ifclite-project.json');
    await ok('ifcsheet_save_project', { document_id, file_path: saved });
    const doc = JSON.parse(await readFile(saved, 'utf8'));
    doc.sheets.unshift({ id: 'sheet-register', number: 'R-001', name: 'Drawing register', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'vp-register', viewId: 'register', x: 200, y: 140, scale: 50, width: 0, height: 0, center: null }] });
    doc.schedules = [{ id: 'register', name: 'Drawing register', kind: 'register', createdAt: 0 }];
    delete doc.titleBlockTemplate;
    const [first, second] = [doc.sheets[2], doc.sheets[1]];
    doc.books = [{ id: 'b1', name: 'Electrician', sheetIds: [first.id, second.id] }, { id: 'b2', name: 'Gone', sheetIds: ['no-such-sheet'] }];
    const project = join(tmp, 'p.ifclite-project.json');
    await writeFile(project, JSON.stringify(doc));

    await cli('build', FZK, '--project', project, '--book', 'electrician', '--out', join(tmp, 'cli.pdf'));
    const loaded = await ok('ifcsheet_load_project', { model_id: modelId, project_path: project });
    const exported = await ok('ifcsheet_export_pdf', { document_id: loaded.document_id, book: 'electrician', file_path: join(tmp, 'mcp.pdf') });
    expect(exported.sheets).toEqual(['R-001', first.number, second.number]);
    const [fromCli, fromMcp] = [await pageTexts(join(tmp, 'cli.pdf')), await pageTexts(join(tmp, 'mcp.pdf'))];
    expect(fromMcp).toHaveLength(3);
    expect(fromMcp.map(pageOf)).toEqual([['Page 1/3'], ['Page 2/3'], ['Page 3/3']]);
    expect(fromMcp[1]).toContain(first.number);
    expect(fromMcp[2]).toContain(second.number);
    expect(fromMcp).toEqual(fromCli);

    // Without a book the whole set prints, with no page of a book.
    const whole = await ok('ifcsheet_export_pdf', { document_id: loaded.document_id, file_path: join(tmp, 'whole.pdf') });
    expect(whole.pages).toBe(doc.sheets.length);
    expect((await pageTexts(join(tmp, 'whole.pdf'))).flatMap(pageOf)).toEqual([]);

    // The refusals are the build's.
    const unknown = 'no book "Plumber"; the project\'s books are: "Electrician", "Gone".';
    expect(await mcpError('ifcsheet_export_pdf', { document_id: loaded.document_id, book: 'Plumber' })).toContain(unknown);
    const refused = await cli('build', FZK, '--project', project, '--book', 'Plumber', '--out', join(tmp, 'x.pdf')).then(() => '', (e: { stderr: string }) => e.stderr);
    expect(refused).toContain(unknown);
  }, 300_000);

  it('ifcsheet_export_dxf and ifcsheet_issue_set with a book write the book\'s sheets only, as the build does with --book --dxf and --handover', async () => {
    const document_id = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
    const saved = join(tmp, 'saved-dxf.ifclite-project.json');
    await ok('ifcsheet_save_project', { document_id, file_path: saved });
    const doc = JSON.parse(await readFile(saved, 'utf8'));
    doc.sheets.unshift({ id: 'sheet-register', number: 'R-001', name: 'Drawing register', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'vp-register', viewId: 'register', x: 200, y: 140, scale: 50, width: 0, height: 0, center: null }] });
    doc.schedules = [{ id: 'register', name: 'Drawing register', kind: 'register', createdAt: 0 }];
    delete doc.titleBlockTemplate;
    const [first, second] = [doc.sheets[2], doc.sheets[1]];
    doc.books = [{ id: 'b1', name: 'Electrician', sheetIds: [first.id, second.id] }, { id: 'b2', name: 'Gone', sheetIds: ['no-such-sheet'] }];
    const project = join(tmp, 'pd.ifclite-project.json');
    await writeFile(project, JSON.stringify(doc));

    const cliDxf = join(tmp, 'cli-dxf');
    await cli('build', FZK, '--project', project, '--book', 'electrician', '--dxf', cliDxf, '--handover', join(tmp, 'cli.zip'), '--out', join(tmp, 'cli-book.pdf'));
    const want = (await readdir(cliDxf)).sort();
    expect(want).toHaveLength(3);

    const loaded = await ok('ifcsheet_load_project', { model_id: modelId, project_path: project });
    const dxf = await ok('ifcsheet_export_dxf', { document_id: loaded.document_id, book: 'electrician', directory: join(tmp, 'mcp-dxf') });
    expect((await readdir(join(tmp, 'mcp-dxf'))).sort()).toEqual(want);
    for (const f of want) expect(await readFile(join(tmp, 'mcp-dxf', f), 'utf8'), f).toEqual(await readFile(join(cliDxf, f), 'utf8'));
    expect((dxf.files as { sheet: string }[]).map((f) => f.sheet)).toEqual(['R-001', first.number, second.number]);

    // One sheet of the book; a sheet outside it is refused.
    await ok('ifcsheet_export_dxf', { document_id: loaded.document_id, book: 'electrician', sheet: first.number, directory: join(tmp, 'mcp-dxf-one') });
    expect(await readdir(join(tmp, 'mcp-dxf-one'))).toHaveLength(1);
    expect(await mcpError('ifcsheet_export_dxf', { document_id: loaded.document_id, book: 'electrician', sheet: doc.sheets[3].number, directory: join(tmp, 'mcp-dxf-out') })).toBeTruthy();

    // The issue: the book's PDF page for page as the build's, its DXFs, a register of the book's sheets, the handover with the same.
    const issued = await ok('ifcsheet_issue_set', { document_id: loaded.document_id, book: 'electrician', directory: join(tmp, 'issue'), handover: true });
    expect(issued.sheets).toEqual(['R-001', first.number, second.number]);
    expect((await readdir(join(tmp, 'issue', 'dxf'))).sort()).toEqual(want);
    for (const f of want) expect(await readFile(join(tmp, 'issue', 'dxf', f), 'utf8'), f).toEqual(await readFile(join(cliDxf, f), 'utf8'));
    const pdfFile = (issued.files as { kind: string; file: string }[]).find((f) => f.kind === 'pdf')!.file;
    expect(await pageTexts(pdfFile)).toEqual(await pageTexts(join(tmp, 'cli-book.pdf')));
    const register = (await readFile(join(tmp, 'issue', 'register.csv'), 'utf8')).trim().split('\r\n');
    expect(register.map((r) => r.split(',')[0])).toEqual(['Number', 'R-001', first.number, second.number]);
    expect((issued.handover as { files: string[] }).files.filter((n) => n.endsWith('.dxf') || n.endsWith('.pdf'))).toHaveLength(4);

    // The stored set is untouched: without a book the whole set is written.
    expect((await ok('ifcsheet_issue_set', { document_id: loaded.document_id, directory: join(tmp, 'issue-whole') })).pages).toBe(doc.sheets.length);

    // Both refuse as the build does.
    const unknown = 'no book "Plumber"; the project\'s books are: "Electrician", "Gone".';
    expect(await mcpError('ifcsheet_export_dxf', { document_id: loaded.document_id, book: 'Plumber', directory: join(tmp, 'n1') })).toContain(unknown);
    expect(await mcpError('ifcsheet_issue_set', { document_id: loaded.document_id, book: 'Plumber', directory: join(tmp, 'n2') })).toContain(unknown);
  }, 600_000);

  it('a book that holds no sheet of a project with no register is refused as the build refuses it', async () => {
    const document_id = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
    const saved = join(tmp, 'saved-gone.ifclite-project.json');
    await ok('ifcsheet_save_project', { document_id, file_path: saved });
    const doc = JSON.parse(await readFile(saved, 'utf8'));
    doc.books = [{ id: 'b2', name: 'Gone', sheetIds: ['no-such-sheet'] }];
    await writeFile(saved, JSON.stringify(doc));
    const loaded = await ok('ifcsheet_load_project', { model_id: modelId, project_path: saved });
    const empty = 'the book "Gone" holds no sheet of the project.';
    expect(await mcpError('ifcsheet_export_pdf', { document_id: loaded.document_id, book: 'Gone' })).toContain(empty);
    expect(await mcpError('ifcsheet_export_dxf', { document_id: loaded.document_id, book: 'Gone', directory: join(tmp, 'n3') })).toContain(empty);
    expect(await mcpError('ifcsheet_issue_set', { document_id: loaded.document_id, book: 'Gone', directory: join(tmp, 'n4') })).toContain(empty);
    const refused = await cli('build', FZK, '--project', saved, '--book', 'Gone', '--out', join(tmp, 'y.pdf')).then(() => '', (e: { stderr: string }) => e.stderr);
    expect(refused).toContain(empty);
  }, 300_000);

  it('a set that holds no book refuses a book', async () => {
    const document_id = (await ok('ifcsheet_generate_set', { model_id: modelId })).document_id as string;
    expect(await mcpError('ifcsheet_export_pdf', { document_id, book: 'Electrician' })).toContain('no book "Electrician": the project has no book.');
  }, 300_000);
});
