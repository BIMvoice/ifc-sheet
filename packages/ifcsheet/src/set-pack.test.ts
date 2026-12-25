/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** "Drawings per sheet: as many as fit": the groups of a new set gathered on fewer sheets, in a grid, at the scale they had; two to a sheet unless asked. */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, drawingArea, placeViewports, scaleOn, viewExtent, withViewHung, type ModelExtent } from './drawing-set.js';
import type { ElevationDirection, ProjectSheet, ProjectView, SheetTemplate } from './document.js';
import { sheetScaleReason } from './scale-reason.js';
import { DEFAULT_FRAME } from './sheet-frame.js';
import { fitsOnSheet } from './sheet-grid.js';
import { readSheet } from './set-read.js';

/** A block of flats: 22.7 m along X, 14 m along Z, 15 m tall. */
const BLOCK: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 22.7, y: 15, z: 14 } };
const plan = (n: number): ProjectView => ({ id: `p${n}`, name: `Level ${n}`, createdAt: 0, kind: 'plan', level: { name: `Level ${n}`, elevation: n * 3, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);
const elevation = (direction: ElevationDirection): ProjectView => ({ id: direction, name: direction, createdAt: 0, kind: 'elevation', direction, planeOffset: 0 } as ProjectView);
const views = [0, 1, 2, 3, 4].map(plan).concat((['south', 'north', 'east', 'west'] as const).map(elevation));
const held = (sheets: readonly ProjectSheet[]) => sheets.map((s) => [s.number, s.paper, s.columns, s.viewports!.map((vp) => vp.viewId).join(' '), [...new Set(s.viewports!.map((vp) => vp.scale))].join()]);
const anonymous = (sheets: readonly ProjectSheet[]) => sheets.map((s) => ({ ...s, id: '', viewports: s.viewports!.map((vp) => ({ ...vp, id: '' })) }));

describe('as many drawings to a sheet as fit', () => {
  const two = buildDrawingSet({ views, extent: BLOCK, now: 1 });
  const fit = buildDrawingSet({ views, extent: BLOCK, now: 1, perSheet: 'fit' });

  it('leaves the set as it is when not asked', () => {
    expect(anonymous(buildDrawingSet({ views, extent: BLOCK, now: 1, perSheet: 'two' }))).toEqual(anonymous(two));
    expect(two.map((s) => s.viewports!.length)).toEqual([2, 2, 1, 2, 2]);
    expect(two.some((s) => 'columns' in s)).toBe(false);
  });

  it('gathers four plans and the four elevations on a sheet each, on A1, at the scale they had', () => {
    expect(held(fit)).toEqual([
      ['A-101', 'A1', 2, 'p0 p1 p2 p3', '100'], ['A-102', 'A1', undefined, 'p4', '100'], ['A-201', 'A1', 2, 'south north east west', '100'],
    ]);
    expect(two[0].viewports![0].scale).toBe(100);
    expect(fit.map((s) => s.name)).toEqual(['Floor plans 1', 'Floor plans 2', 'Elevations']);
  });

  it('stands the drawings of a row, and of a column, in line and clear of each other inside the drawing area', () => {
    for (const s of fit.filter((sheet) => sheet.columns)) {
      const [a, b, c, d] = s.viewports!;
      expect([a.x - c.x, b.x - d.x, a.y - b.y, c.y - d.y].map((n) => Math.abs(n) < 1e-9), s.number).toEqual([true, true, true, true]);
      const boxes = s.viewports!.map((vp) => { const e = viewExtent(views.find((v) => v.id === vp.viewId)!, BLOCK); return { l: vp.x - e.w * 5, r: vp.x + e.w * 5, t: vp.y - e.h * 5, b: vp.y + e.h * 5 }; });
      const area = drawingArea(s);
      expect(boxes.every((o) => o.l > area.x && o.t > area.y && o.r < area.x + area.w && o.b < area.y + area.h)).toBe(true);
      expect(Math.min(boxes[1].l, boxes[3].l) - Math.max(boxes[0].r, boxes[2].r)).toBeGreaterThan(20);
      expect(Math.min(boxes[2].t, boxes[3].t) - Math.max(boxes[0].b, boxes[1].b)).toBeGreaterThan(20);
    }
  });

  it('leaves a group that would save no sheet as it was', () => {
    const pair = [plan(0), plan(1)];
    expect(anonymous(buildDrawingSet({ views: pair, extent: BLOCK, now: 1, perSheet: 'fit' }))).toEqual(anonymous(buildDrawingSet({ views: pair, extent: BLOCK, now: 1 })));
  });

  it('keeps the paper of a sheet template', () => {
    const template: SheetTemplate = { id: 't', name: 'Office A2', paper: 'A2', orientation: 'landscape', frame: DEFAULT_FRAME };
    const sheets = buildDrawingSet({ views: views.slice(0, 5), extent: BLOCK, now: 1, perSheet: 'fit', templates: { plans: template } });
    expect(sheets.every((s) => s.paper === 'A2' && s.templateId === 't')).toBe(true);
  });

  it('reads a grid back from the project file, and lays it out again the same', () => {
    const read = readSheet(JSON.parse(JSON.stringify(fit[0])), '/sheets/0');
    expect(read.columns).toBe(2);
    const members = views.slice(0, 4), sizes = members.map((v) => viewExtent(v, BLOCK));
    expect(scaleOn(sizes, read, undefined, BLOCK)).toBe(100);
    expect(placeViewports(members, sizes, 100, read, BLOCK).map(({ x, y }) => [x, y])).toEqual(fit[0].viewports!.map(({ x, y }) => [x, y]));
    expect(sheetScaleReason(read, views, BLOCK, fit)?.reason.key).toBe('wall.reason.fits');
    expect(readSheet({ ...fit[0], columns: 1.5 }, '/sheets/0').columns).toBeUndefined();
  });

  it('says four drawings fit in their grid where they do not fit in a row', () => {
    const sizes = views.slice(0, 4).map((v) => viewExtent(v, BLOCK)), area = drawingArea('A1');
    expect([fitsOnSheet(sizes, { columns: 2 }, area, 100), fitsOnSheet(sizes, {}, area, 100)]).toEqual([true, false]);
  });

  it('hangs a further plan beside the last, not into the full grid', () => {
    const hung = withViewHung(fit, [...views, plan(5)], plan(5), BLOCK, 1)!;
    expect(hung.sheets.map((s) => s.viewports!.length)).toEqual([4, 2, 4]);
  });
});
