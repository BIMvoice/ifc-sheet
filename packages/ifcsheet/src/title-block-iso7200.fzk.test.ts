/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build` and `ifcsheet check` with the ISO 7200:2004 title block, on AC20-FZK-Haus (ISO 7200:2004, field tables 1
 * to 3 and clause 6): every mandatory field is printed on each sheet, the block is 180 mm wide, and the number of sheets,
 * the language code and the paper size are the set's. The sheets handed to `exportPdf` are read, since that is what the PDF prints.
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import type { SheetGraphic } from './headless.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';
import { iso7200CaptionsFor, iso7200TitleBlock } from './title-block-iso7200.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the ISO 7200 title block test: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-iso7200-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The long side of each ISO paper, mm, and its name: what the sheet's measured paper must print as. */
const PAPER_BY_LONG_SIDE: Record<number, string> = { 1189: 'A0', 841: 'A1', 594: 'A2', 420: 'A3', 297: 'A4' };

/** The values the model does not give the title block, as the office would type them. */
const TYPED = { date: '2026-12-08', organisation: 'Studio Alfa', drawnBy: 'Ana Popescu', approvedBy: 'Ion Ionescu', projectNumber: 'P-24' };

function project(name: string, titleBlock: Record<string, string>, language?: string): string {
  const file = join(dir, `${name}.ifclite-project.json`);
  writeFileSync(file, JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Haus', titleBlockTemplate: iso7200TitleBlock(iso7200CaptionsFor(language)), titleBlock }));
  return file;
}

async function build(name: string, projectFile: string, ...extra: string[]): Promise<{ sheets: SheetGraphic[]; out: string; pdf: string }> {
  const pdf = join(dir, `${name}.pdf`);
  const out: string[] = [];
  const code = await run(['build', FZK, '--project', projectFile, '--out', pdf, ...extra], { stdout: (t) => void out.push(t), stderr: () => undefined });
  expect(code).toBe(EXIT.ok);
  expect(printed.sheets.length).toBeGreaterThan(1);
  return { sheets: printed.sheets, out: out.join(''), pdf };
}

/** The outer rectangle of the title block: the 5-point ring of the frame that is 50 mm across. */
function titleBlockBox(s: SheetGraphic): { w: number; h: number } | undefined {
  for (const ring of s.frame) {
    if (ring.length !== 5) continue;
    const xs = ring.map((p) => p.x); const ys = ring.map((p) => p.y);
    const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    if (Math.abs(h - 50) < 1e-6 || Math.abs(w - 50) < 1e-6) return { w, h };
  }
  return undefined;
}

describe.skipIf(missing !== null)('the ISO 7200 title block of ifcsheet build, on AC20-FZK-Haus', () => {
  it('prints every mandatory field on each sheet, 180 mm wide, with the set\'s own sheet count, language and paper size', async () => {
    const { sheets } = await build('en', project('en', TYPED));
    for (const s of sheets) {
      const texts = s.texts.map((t) => t.text);
      const where = `${s.number} ${s.name}`;
      // The mandatory fields (M): owner, identification number, date of issue, sheet number, title, approval person, creator, document type.
      for (const [field, value] of [['owner', 'Studio Alfa'], ['identification number', `P-24-${s.number}`], ['sheet number', s.number], ['approval person', 'Ion Ionescu'], ['creator', 'Ana Popescu']]) {
        expect(texts, `${field} on ${where}`).toContain(value);
      }
      expect(texts.some((t) => /^\d{4}-\d{2}-\d{2}$/.test(t)), `date of issue on ${where}`).toBe(true);
      expect(texts.join(' '), `title on ${where}`).toContain(s.name.split(' ')[0]);
      expect(texts, `document type on ${where}`).toEqual(expect.arrayContaining([expect.stringMatching(/^(Floor plan|Elevation|Section|3D view|Detail|Schedule|Sheet)$/)]));
      // The block is 180 mm along its length (the standard's width) and 50 across, at every paper size.
      const box = titleBlockBox(s);
      expect(box && Math.max(box.w, box.h), `title block length on ${where}`).toBeCloseTo(180, 6);
      // The set's own: how many sheets, the language code, the paper this sheet is on.
      expect(texts, `number of sheets on ${where}`).toContain(String(sheets.length));
      expect(texts, `language on ${where}`).toContain('en');
      expect(texts, `paper size on ${where}`).toContain(PAPER_BY_LONG_SIDE[Math.round(Math.max(s.paper.w, s.paper.h))] ?? '?');
    }
    expect(new Set(sheets.map((s) => s.number)).size, 'each sheet has a number of its own').toBe(sheets.length);
  }, 120_000);

  it('is in Romanian under --locale ro: its captions, the language code, the document type', async () => {
    const { sheets } = await build('ro', project('ro', TYPED, 'ro'), '--locale', 'ro');
    const texts = sheets.flatMap((s) => s.texts.map((t) => t.text));
    for (const caption of ['Proprietar', 'Nr. de identificare', 'Index revizie', 'Data emiterii', 'Foaia', 'Nr. de foi', 'Limba', 'Titlu', 'Compartiment responsabil', 'Referent tehnic', 'Aprobat', 'Întocmit', 'Tip document', 'Stare document', 'Format']) {
      expect(texts, caption).toContain(caption);
    }
    expect(texts).toContain('ro');
    expect(texts).toContain('În pregătire');
  }, 120_000);

  it('--standard iso7200 chooses the layout without a project file, in English, Romanian under --locale ro; --standard iso7200-de in German', async () => {
    const run1 = async (name: string, ...extra: string[]) => {
      const code = await run(['build', FZK, '--out', join(dir, `${name}.pdf`), ...extra], { stdout: () => undefined, stderr: () => undefined });
      expect(code).toBe(EXIT.ok);
      return printed.sheets.flatMap((s) => s.texts.map((t) => t.text));
    };
    expect(await run1('std-en', '--standard', 'iso7200')).toEqual(expect.arrayContaining(['Legal owner', 'Identification number', 'Approved by']));
    expect(await run1('std-ro', '--standard', 'iso7200', '--locale', 'ro')).toEqual(expect.arrayContaining(['Proprietar', 'Aprobat']));
    expect(await run1('std-de', '--standard', 'iso7200-de')).toEqual(expect.arrayContaining(['Rechtlicher Eigentümer', 'Genehmigt von', 'Dokumentenstatus']));
  }, 180_000);
});

describe.skipIf(missing !== null)('ifcsheet check --project with the ISO 7200 title block, on AC20-FZK-Haus', () => {
  const sheet = (id: string, number: string, name: string) => ({ id, number, name, createdAt: 1 });
  const checked = async (titleBlock: Record<string, string>, sheets = [sheet('a', 'A-101', 'Ground floor'), sheet('b', 'A-102', 'First floor')]) => {
    const file = join(dir, `check-${Math.random().toString(36).slice(2)}.ifclite-project.json`);
    writeFileSync(file, JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Haus', titleBlockTemplate: iso7200TitleBlock(), titleBlock, sheets }));
    const out: string[] = [];
    const code = await run(['check', FZK, '--json', '--project', file], { stdout: (t) => void out.push(t), stderr: () => undefined });
    const json = JSON.parse(out.join('')) as { ready: boolean; findings: { kind: string; missing: string; severity?: string; params: Record<string, unknown> }[] };
    return { code, json, iso: json.findings.filter((f) => f.kind.startsWith('titleBlock')) };
  };

  it('a missing approval person is a finding that names the field and each sheet, and the check fails', async () => {
    const { approvedBy: _gone, ...typed } = TYPED;
    const { code, iso, json } = await checked(typed);
    expect(iso.map((f) => f.missing)).toEqual([
      'Title block: Approved by is empty on A-101 Ground floor; ISO 7200 makes it mandatory.',
      'Title block: Approved by is empty on A-102 First floor; ISO 7200 makes it mandatory.',
    ]);
    expect(iso.every((f) => f.kind === 'titleBlockMissing' && f.severity === undefined)).toBe(true);
    expect(json.ready).toBe(false);
    expect(code).toBe(EXIT.failed);
  }, 120_000);

  it('a value longer than recommended is a warning: listed and marked, and the project is still ready', async () => {
    const { code, iso, json } = await checked({ ...TYPED, approvedBy: 'Ion Ionescu-Popescu Junior' });
    expect(iso.map((f) => [f.kind, f.severity, f.params])).toEqual([
      ['titleBlockLong', 'warning', { field: 'Approved by', sheet: 'A-101 Ground floor', chars: 26, max: 20 }],
      ['titleBlockLong', 'warning', { field: 'Approved by', sheet: 'A-102 First floor', chars: 26, max: 20 }],
    ]);
    expect(iso[0].missing).toBe('Warning, title block: Approved by on A-101 Ground floor has 26 characters; ISO 7200 recommends at most 20.');
    // The model itself lacks things (FZK has no materials), so "ready" is judged against the same project without the long value: the warning changes neither.
    const baseline = await checked(TYPED);
    expect(json.ready).toBe(baseline.json.ready);
    expect(code).toBe(baseline.code);
    expect(json.findings.filter((f) => f.severity !== 'warning').map((f) => f.kind)).toEqual(baseline.json.findings.map((f) => f.kind));
  }, 120_000);

  it('a complete title block has no ISO 7200 finding', async () => {
    expect((await checked(TYPED)).iso).toEqual([]);
  }, 120_000);
});
