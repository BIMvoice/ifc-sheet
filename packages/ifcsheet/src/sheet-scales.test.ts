/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A section or an elevation is annotated at the scale its sheet draws it at: on a 1:200 sheet its strings stood at half their distance. */

import { describe, expect, it } from 'vitest';
import type { ProjectSheet, ProjectView } from './document.js';
import { generateDefaultSet, type SetModel } from './default-set.js';
import { sheetScales } from './sheet-scales.js';

/** A made-up building `long` metres long, two storeys, with one hall the sections pass through. */
const building = (long: number): SetModel => ({
  storeys: [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 4 }],
  extent: { min: { x: 0, y: 0, z: 0 }, max: { x: long, y: 8, z: 40 } },
  proposalInput: () => ({ building: { min: { x: 0, z: 0 }, max: { x: long, z: 40 } }, rooms: [], stairs: [] }),
});

describe('the scale of a set\'s sections and elevations', () => {
  it.each([[12, 100], [150, 200]])('a building %i m long: every one carries the scale of its sheet, 1:%i', (long, scale) => {
    const { views, sheets } = generateDefaultSet(building(long), { now: 0 })!.document;
    const drawn = sheets.flatMap((s) => s.viewports ?? []).map((vp) => ({ view: views.find((v) => v.id === vp.viewId)!, scale: vp.scale }));
    const upright = drawn.filter((d) => d.view.kind !== 'plan');
    expect(upright.length).toBeGreaterThanOrEqual(4);
    expect(new Set(upright.map((d) => d.scale))).toEqual(new Set([scale]));
    expect(drawn.map((d) => d.view.scale)).toEqual(drawn.map((d) => d.scale));
  });

  it('a view with a scale of its own, a detail and a view on no sheet are left alone', () => {
    const view = (id: string, more: object): ProjectView => ({ id, name: id, createdAt: 0, kind: 'section', ...more }) as ProjectView;
    const views = [view('own', { scale: 50 }), view('detail', { detail: { of: 'x' } }), view('loose', {}), view('bare', {}), view('plan', { kind: 'plan' })];
    const sheet = { viewports: ['own', 'detail', 'bare', 'plan'].map((viewId) => ({ viewId, scale: 200 })) } as unknown as ProjectSheet;
    expect([...sheetScales(views, [sheet])]).toEqual([['bare', 200]]);
  });
});
