/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The same model gives the same set, sheet for sheet and as a PDF byte for byte: built twice in one process, opened
 * twice, and from its meshes in another order (in reverse, an element's own meshes included, and shuffled), as an app's
 * geometry workers deliver them in the order they finish. The PDF's creation date and file identifier are given
 * (`PdfOptions.created`, `fileId`): left to jsPDF they are the time it was made and a random number, the only bytes
 * that differ between two PDFs of one set.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { generateDefaultSet, type DefaultSet } from './index.js';
import { exportPdf, openModel, sheetGraphics, type OpenedModel, type SheetGraphic } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus same-set test: ${missing}`);

const NOW = Date.UTC(2026, 9, 21);
const STAMPS = { created: new Date(2026, 9, 21, 12, 0, 0), fileId: '00112233445566778899aabbccddeeff' };

/** `items` shuffled, the same way every run (a fixed linear congruential sequence). */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let state = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The numbers of the sheets that are not the same in `a` and `b`. Compared as text, sheet by sheet: a failure names the sheets and prints no drawing. */
function differing(a: readonly SheetGraphic[], b: readonly SheetGraphic[]): string[] {
  const out: string[] = a.length === b.length ? [] : [`${a.length} sheets against ${b.length}`];
  a.forEach((sheet, i) => { if (b[i] && JSON.stringify(sheet) !== JSON.stringify(b[i])) out.push(sheet.number); });
  return out;
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

describe.skipIf(missing !== null)('the starting set of AC20-FZK-Haus, made again', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let sheets: SheetGraphic[];
  let pdf: Uint8Array;

  const reordered = (order: (meshes: readonly MeshData[]) => MeshData[]): OpenedModel => ({ ...model, meshes: order(model.meshes), buildingMeshes: order(model.buildingMeshes) });

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: NOW });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    sheets = await sheetGraphics(set, model);
    pdf = await exportPdf(sheets, { title: set.document.name, ...STAMPS });
  }, 600_000);

  it('draws something to compare: sheets with pens, and an element of more than one mesh', () => {
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.some((s) => s.pens.some((p) => p.runs.length > 0 || p.regions.length > 0))).toBe(true);
    const perElement = new Map<number, number>();
    for (const m of model.buildingMeshes) perElement.set(m.expressId, (perElement.get(m.expressId) ?? 0) + 1);
    expect([...perElement.values()].some((n) => n > 1)).toBe(true);
  });

  it('is the same set and the same PDF, byte for byte, built a second time in the same process', async () => {
    const again = await sheetGraphics(set, model);
    expect(differing(again, sheets)).toEqual([]);
    expect(sameBytes(await exportPdf(again, { title: set.document.name, ...STAMPS }), pdf)).toBe(true);
  }, 600_000);

  it('is the same from the model opened a second time', async () => {
    const reopened = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(reopened, { now: NOW });
    if (!made) throw new Error('no set: the model has no extent');
    const again = await sheetGraphics(made, reopened);
    // A set made again has ids of its own (`freshProjectId`), and its sheets carry them (a section mark's reference, its DXF mark):
    // what its sheets draw is compared with each id named by the order it first appears in, not by its random value.
    const drawn = (list: readonly SheetGraphic[]) => list.map((g) => {
      const named = new Map<string, string>();
      const text = JSON.stringify({ ...g, sheetId: '', viewports: [] }).replace(/\b(?:view|sheet|vp|project)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, (id) => {
        if (!named.has(id)) named.set(id, `id${named.size}`);
        return named.get(id) ?? id;
      });
      return JSON.parse(text) as SheetGraphic;
    });
    expect(differing(drawn(again), drawn(sheets))).toEqual([]);
    expect(sameBytes(await exportPdf(again, { title: made.document.name, ...STAMPS }), pdf)).toBe(true);
  }, 600_000);

  it('is the same from the meshes in reverse, an element\'s own meshes included', async () => {
    const reversed = reordered((meshes) => [...meshes].reverse());
    expect(reversed.buildingMeshes[0]).not.toBe(model.buildingMeshes[0]);
    const again = await sheetGraphics(set, reversed);
    expect(differing(again, sheets)).toEqual([]);
    expect(sameBytes(await exportPdf(again, { title: set.document.name, ...STAMPS }), pdf)).toBe(true);
  }, 600_000);

  it('is the same from the meshes shuffled', async () => {
    const mixed = reordered((meshes) => shuffled(meshes, 20261222));
    expect(mixed.buildingMeshes.map((m) => m.expressId)).not.toEqual(model.buildingMeshes.map((m) => m.expressId));
    const again = await sheetGraphics(set, mixed);
    expect(differing(again, sheets)).toEqual([]);
    expect(sameBytes(await exportPdf(again, { title: set.document.name, ...STAMPS }), pdf)).toBe(true);
  }, 600_000);

  it('states the creation date and the identifier it was given, and differs by those two alone when they are left to jsPDF', async () => {
    expect(text(pdf)).toContain(`/ID [ <${STAMPS.fileId.toUpperCase()}> <${STAMPS.fileId.toUpperCase()}> ]`);
    const loose = await exportPdf(sheets, { title: set.document.name });
    const other = await exportPdf(sheets, { title: set.document.name });
    const id = (bytes: Uint8Array) => /\/ID \[ <([0-9A-F]{32})>/.exec(text(bytes))?.[1];
    expect(id(loose)).not.toBe(id(other));
    const unstamped = (bytes: Uint8Array) => text(bytes).replace(/\/ID \[ <[0-9A-F]{32}> <[0-9A-F]{32}> \]/, '/ID [ <> <> ]').replace(/\/CreationDate \(D:[^)]*\)/, '/CreationDate ()');
    expect(unstamped(loose) === unstamped(pdf)).toBe(true);
    await expect(exportPdf(sheets, { fileId: 'abc' })).rejects.toThrow(/32 hexadecimal digits/);
  }, 600_000);
});
