/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A detail of a section, and an interior elevation, on AC20-FZK-Haus: the engine draws and annotates the area the view shows, as the app
 * does (`drawingInArea`). It had kept the whole drawing, so a sheet centred the middle of the section in the detail's box, another part of
 * the house than the one asked for, and tags of rooms across the house stood all over the sheet.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from './annotate/choices.js';
import { annotateSetHeadless } from './annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { ElevationProjectView, ProjectView, SectionProjectView, SheetViewport } from './document.js';
import type { DraftEntity } from './draft-types.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { roomsOfCut } from './tagall/cut-rooms.js';
import { viewportRoom } from './viewport-room.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the detail of a section test: ${missing}`);

describe.skipIf(missing !== null)('a view of a part of the house, in the engine', () => {
  let model: OpenedModel, set: DefaultSet, section: SectionProjectView;
  let crop: { min: { x: number; y: number }; max: { x: number; y: number } };
  const draw = async (view: ProjectView) => (await generateViewDrawings([view], model.buildingMeshes, set.levels, model.extent!)).get(view.id)!;
  const inside = (p: { x: number; y: number }) => p.x >= crop.min.x - 1e-6 && p.x <= crop.max.x + 1e-6 && p.y >= crop.min.y - 1e-6 && p.y <= crop.max.y + 1e-6;
  const detailOf = (): SectionProjectView => ({ ...section, id: 'detail', name: 'Detail', scale: 25, detail: { of: section.id, ...crop, number: 1 } });

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    set = generateDefaultSet(model, { now: 0 })!;
    section = set.document.views.find((v): v is SectionProjectView => v.kind === 'section')!;
    // One end of the section, 1 m either side of the upper floor: clear of its middle and of the top of the roof.
    const { bounds } = await draw(section);
    const ground = set.levels[0].floorY ?? 0, upper = set.levels.find((l) => l.elevation > 1)!;
    const floor = bounds.max.y - (model.extent!.max.y - (upper.floorY ?? ground));
    crop = { min: { x: bounds.min.x, y: floor - 1 }, max: { x: bounds.min.x + 2.2, y: floor + 1 } };
  }, 120_000);

  it('a detail of a section holds its area alone, which the sheet centres in its box', async () => {
    const view = detailOf(), drawing = await draw(view);
    expect(drawing.bounds).toEqual(crop);
    expect(drawing.lines.length).toBeGreaterThan(0);
    expect(drawing.lines.every((l) => inside(l.line.start) && inside(l.line.end))).toBe(true);
    const vp: SheetViewport = { id: 'vp', viewId: view.id, x: 200, y: 100, scale: 25, width: 0, height: 0, center: null } as SheetViewport;
    const { box, at } = viewportRoom(vp, view, drawing, model.extent, undefined);
    const [a, b] = [at!(crop.min), at!(crop.max)];
    expect(Math.min(a.x, b.x)).toBeCloseTo(box!.x, 6);
    expect(Math.max(a.x, b.x)).toBeCloseTo(box!.x + box!.w, 6);
    expect(Math.min(a.y, b.y)).toBeCloseTo(box!.y, 6);
  }, 120_000);

  it('is tagged in its area, and its one level mark is the floor: where the detail ends is not the top of the house', async () => {
    const view = detailOf();
    const run = async (v: ProjectView) => (await annotateSetHeadless({ model, set: { ...set, document: { ...set.document, views: [...set.document.views, view] } }, choices: ALL_CHOICES, viewIds: new Set([v.id]) })).all.filter((d) => d.viewId === v.id);
    const drafts = await run(view);
    const levels = drafts.flatMap((d) => (d.shape.type === 'level' ? [{ key: d.params.levelAll, value: Math.round(d.shape.value * 100) / 100, x: d.shape.p.x }] : []));
    expect(levels.map((l) => [l.key, l.value])).toEqual([['level:270', 2.7]]);
    expect(levels[0].x < crop.min.x || levels[0].x > crop.max.x).toBe(true);
    const texts = drafts.flatMap((d) => (d.shape.type === 'text' ? [d.shape.p] : []));
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((p) => !inside(p))).toEqual([]);
    // The whole section keeps the mark at the top of the roof.
    expect((await run(section)).some((d) => d.params.levelAll === 'top')).toBe(true);
  }, 240_000);

  it('a project saved with a mark at the top of a detail prints the floor alone, before and after it is annotated again', async () => {
    const view = detailOf(), drawing = await draw(view), y = crop.max.y;
    const base = { viewId: view.id, layerId: 'L', params: { levelAll: 'top' } };
    const saved = [{ ...base, id: 'old', shape: { type: 'level', p: { x: crop.max.x + 0.5, y }, value: 3.7, height: 0.06, ref: { at: { x: crop.max.x, y } }, showName: true } }] as unknown as DraftEntity[];
    const project = JSON.parse(JSON.stringify(saved)) as DraftEntity[];
    const vp = { id: 'vp', viewId: view.id, x: 200, y: 100, scale: 25, width: 0, height: 0, center: null } as SheetViewport;
    const printed = (drafts: DraftEntity[]) => viewportRoom(vp, view, drawing, model.extent, { drafts, layers: [], groups: [], book: { textStyles: [], dimStyles: [] }, locale: 'en' }).noted?.texts.map((t) => t.text) ?? [];
    expect(printed(project)).toEqual([]);
    const again = (await annotateSetHeadless({ model, set: { ...set, document: { ...set.document, views: [...set.document.views, view] } }, choices: ALL_CHOICES, existing: project, viewIds: new Set([view.id]) })).all.filter((d) => d.viewId === view.id && d.shape.type === 'level');
    expect(printed(again).filter((t) => t.includes('3.70'))).toEqual([]);
    expect(printed(again).some((t) => t.includes('2.70'))).toBe(true);
    // The same mark placed by hand prints.
    expect(printed(project.map((d) => ({ ...d, params: {} }))).some((t) => t.includes('3.70'))).toBe(true);
  }, 240_000);

  it('an interior elevation is tagged with its own room, not with the rooms the cut meets past its ends', async () => {
    const whole = await draw(section);
    const cut = roomsOfCut(whole.config.plane, whole, model.meshes, String);
    expect(cut.length).toBeGreaterThan(1);
    const xs = cut[0].ring.map((p) => p.x), ys = cut[0].ring.map((p) => p.y);
    const wall = { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } };
    const view = { id: 'room', kind: 'elevation', name: 'Room', createdAt: 0, scale: 50, direction: 'north', interior: { room: 'r', plane: section.plane, crop: wall } } as unknown as ElevationProjectView;
    const added = (await annotateSetHeadless({ model, set: { ...set, document: { ...set.document, views: [...set.document.views, view] } }, choices: ALL_CHOICES, viewIds: new Set([view.id]) })).all;
    const tags = added.flatMap((d) => (d.viewId === view.id && d.shape.type === 'text' && d.shape.text.includes('m²') ? [d.shape] : []));
    expect(tags).toHaveLength(1);
    expect(tags[0].p.x).toBeGreaterThan(wall.min.x);
    expect(tags[0].p.x).toBeLessThan(wall.max.x);
  }, 240_000);

  it('an interior elevation holds its wall and no more than a side wall past each end', async () => {
    const whole = await draw(section);
    const view = { id: 'room', kind: 'elevation', name: 'Room', createdAt: 0, direction: 'north', interior: { plane: section.plane, crop } } as unknown as ElevationProjectView;
    const drawing = await draw(view);
    expect(whole.bounds.max.x).toBeGreaterThan(crop.max.x + 2);
    expect([drawing.bounds.min.y, drawing.bounds.max.y]).toEqual([crop.min.y, crop.max.y]);
    expect(drawing.bounds.min.x).toBeGreaterThan(crop.min.x - 1.01);
    expect(drawing.bounds.max.x).toBeLessThan(crop.max.x + 1.01);
  }, 120_000);
});
