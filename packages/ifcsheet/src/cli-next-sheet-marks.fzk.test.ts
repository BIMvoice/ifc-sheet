/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The marks on a project's sheets after `ifcsheet build --annotate` put the drawings that did not fit on next sheets: a detail mark (its label
 * is stored in the project), a section mark and an interior elevation's mark each name the sheet their drawing is on now.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EXIT, run } from './cli.js';
import { elevationMarkPlan } from './cross-ref/elevation-marks.js';
import { generateDefaultSet } from './default-set.js';
import type { ProjectSheet, ProjectView, SectionProjectView } from './document.js';
import { placeViewports, viewExtent } from './drawing-set.js';
import { openModel, type SheetGraphic } from './headless.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';

const printed = vi.hoisted(() => ({ sheets: [] as SheetGraphic[] }));
vi.mock('./headless.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./headless.js')>();
  return { ...real, exportPdf: (sheets: SheetGraphic[], options?: Parameters<typeof real.exportPdf>[1]) => { printed.sheets = sheets; return real.exportPdf(sheets, options); } };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the test of marks on next sheets: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'next-sheet-marks-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The four walls of the room "2 Buero", as the app makes its interior elevations: the wall's direction, its plane, half its length. */
const WALLS = [
  { direction: 'north', axis: 'front', flipped: true, normal: [0, 0, -1], distance: 6.04, at: [2.05, 0, -6.04], tangent: [1, 0, 0], half: 1.75 },
  { direction: 'east', axis: 'side', flipped: false, normal: [-1, 0, 0], distance: -0.35, at: [0.35, 0, -7.845], tangent: [0, 0, -1], half: 1.855 },
  { direction: 'south', axis: 'front', flipped: true, normal: [0, 0, 1], distance: -9.65, at: [2.05, 0, -9.65], tangent: [-1, 0, 0], half: 1.75 },
  { direction: 'west', axis: 'side', flipped: false, normal: [1, 0, 0], distance: 3.75, at: [3.75, 0, -7.845], tangent: [0, 0, 1], half: 1.855 },
] as const;

describe.skipIf(missing !== null)('marks of drawings that went on a next sheet', () => {
  let views: ProjectView[], details: ProjectView[], interiors: ProjectView[], sections: SectionProjectView[];

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const extent = model.extent!;
    const { document } = generateDefaultSet(model, { now: 0 })!;
    sections = document.views.filter((v): v is SectionProjectView => v.kind === 'section');
    const source = sections[0];
    details = Array.from({ length: 6 }, (_, i) => ({ ...source, id: `detail-${i}`, name: `Detail ${i + 1}`, scale: 25, detail: { of: source.id, number: i + 1, min: { x: 0.8 + i * 0.1, y: 0.6 }, max: { x: 2.9 + i * 0.1, y: 2.7 } } }));
    interiors = WALLS.map((w) => ({
      id: `wall-${w.direction}`, kind: 'elevation', name: `Buero ${w.direction}`, createdAt: 0, direction: w.direction, viewDepth: 3.9,
      interior: {
        room: 'room', crop: { min: { x: -w.half, y: 0 }, max: { x: w.half, y: 2.5 } },
        plane: { axis: w.axis, offset: -w.distance, flipped: w.flipped, custom: { normal: w.normal, distance: w.distance, pickedAt: w.at, tangent: w.tangent, bitangent: [0, 1, 0] } },
      },
    }) as unknown as ProjectView);
    views = [...document.views, ...details, ...interiors];
    const sheetOf = (number: string, series: ProjectSheet['series'], of: ProjectView[], scale: number): ProjectSheet => ({
      id: `sheet-${number}`, number, series, name: number, createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: placeViewports(of, of.map((v) => viewExtent(v, extent)), scale, 'A2', extent),
    });
    const sheets = [...document.sheets.filter((s) => s.series !== 'sections'), sheetOf('A-301', 'sections', sections, 50), sheetOf('A-401', 'interiors', interiors, 50), sheetOf('A-501', 'details', details, 25)];
    // The labels as the app stored them, when every detail was on A-501.
    const drafts = details.map((v, i) => ({ id: `mark-${i}`, viewId: source.id, layerId: '0', shape: { type: 'text', p: { x: 0.8 + i * 0.1, y: 3 + i * 0.4 }, text: `${i + 1}/A-501`, height: 0.35, rotation: 0 }, params: { detailOf: v.id, detailPart: 8 } }));
    const file = join(dir, 'marks.ifclite-project.json');
    writeFileSync(file, JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Marks', views, viewTemplates: document.viewTemplates, titleBlock: document.titleBlock, sheets, drafts }));
    const err: string[] = [];
    expect(await run(['build', FZK, '--project', file, '--annotate', '--out', join(dir, 'marks.pdf')], { stdout: () => undefined, stderr: (t) => void err.push(t) }), err.join('')).toBe(EXIT.ok);
  }, 300_000);

  /** Where `view` is printed: its place on its sheet, in a row from left to right, and the sheet's number. */
  const placeOf = (view: ProjectView): [number, string] => {
    const sheet = printed.sheets.find((s) => s.viewports.some((v) => v.viewId === view.id))!;
    return [[...sheet.viewports].sort((a, b) => a.box.x - b.box.x).findIndex((v) => v.viewId === view.id) + 1, sheet.number];
  };
  const textsOn = (view: ProjectView): string[] => printed.sheets.find((s) => s.viewports.some((v) => v.viewId === view.id))!.texts.map((t) => t.text);

  it('a detail mark names the sheet its detail is on now', () => {
    const want = details.map((v) => placeOf(v).join('/'));
    expect(new Set(want.map((w) => w.split('/')[1])).size).toBeGreaterThan(1);
    // @source-text-assertion-ok the texts the printed sheet holds, not source text
    const marks = textsOn(sections[0]).filter((t) => /^\d+\/A-5\d\d$/.test(t));
    expect(marks.sort()).toEqual(want.sort());
  });

  it.each([['section', () => sections, 'A-3'], ['interior elevation', () => interiors, 'A-4']] as const)('the mark of each %s names the sheet its drawing is on now', (_kind, drawings, series) => {
    const want = drawings().map((v) => placeOf(v).join(' / '));
    expect(new Set(want.map((w) => w.split(' / ')[1])).size).toBeGreaterThan(1);
    const plan = elevationMarkPlan(views)!;
    // @source-text-assertion-ok the texts the printed sheet holds, not source text
    const marks = textsOn(plan).filter((t) => t.includes(` / ${series}`));
    expect([...new Set(marks)].sort()).toEqual(want.sort());
  });
});
