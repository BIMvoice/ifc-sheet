/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A pair of drawings too wide for the set's paper goes one to a sheet, instead of raising the paper of every sheet (#1043 follow-up). */

import { describe, expect, it } from 'vitest';
import { buildDrawingSet, choosePaper, groupsThatDoNotFit, viewExtent, type ModelExtent } from './drawing-set.js';
import type { ElevationDirection, ProjectView } from './document.js';

const elevation = (direction: ElevationDirection): ProjectView => ({ id: direction, name: direction, createdAt: 0, kind: 'elevation', direction, planeOffset: 0 } as ProjectView);
const plan = (id: string, elevationM: number): ProjectView => ({ id, name: id, createdAt: 0, kind: 'plan', level: { name: id, elevation: elevationM, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView);

describe('a pair too wide for the set paper is split', () => {
  // Long east to west (dz): east and west elevations are wide, south and north narrow. 15 m tall, so the wide pair does not fit A2 stacked either (row-fit.ts).
  const extent: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 14, y: 15, z: 28 } };
  const views = [plan('p0', 0), plan('p1', 3), ...(['south', 'north', 'east', 'west'] as const).map(elevation)];
  const paperFor = (vs: ProjectView[]) => choosePaper([vs.map((v) => viewExtent(v, extent))]).paper;

  it('premise: plans fit A2, south+north fit A3, east+west as a pair need A1 but one at a time fit A3', () => {
    expect(paperFor(views.slice(0, 2))).toBe('A2');
    expect(paperFor([elevation('south'), elevation('north')])).toBe('A3');
    expect(paperFor([elevation('east'), elevation('west')])).toBe('A1');
    expect(paperFor([elevation('east')])).toBe('A3');
    expect(paperFor([elevation('west')])).toBe('A3');
  });

  const sheets = buildDrawingSet({ views, extent });
  const holding = (id: string) => sheets.filter((s) => (s.viewports ?? []).some((vp) => vp.viewId === id));

  it('puts every sheet on A2', () => {
    expect(sheets.map((s) => s.paper)).toEqual(sheets.map(() => 'A2'));
  });

  it('gives east and west a sheet each, and keeps the other pairs as pairs', () => {
    expect(holding('east')).toHaveLength(1);
    expect(holding('east')[0].viewports ?? []).toHaveLength(1);
    expect(holding('west')[0].viewports ?? []).toHaveLength(1);
    expect(holding('east')[0].id).not.toBe(holding('west')[0].id);
    expect(holding('south')[0]).toBe(holding('north')[0]);
    expect(holding('south')[0].viewports ?? []).toHaveLength(2);
    expect(holding('p0')[0]).toBe(holding('p1')[0]);
    expect(sheets).toHaveLength(4);
  });

  it('names the split sheets for their direction and numbers every sheet differently', () => {
    expect(holding('east')[0].name).toBe('East Elevation');
    expect(holding('west')[0].name).toBe('West Elevation');
    expect(new Set(sheets.map((s) => s.number)).size).toBe(sheets.length);
  });

  it('every drawing reaches 1:100', () => {
    expect(sheets.flatMap((s) => s.viewports ?? []).every((vp) => vp.scale <= 100)).toBe(true);
    expect(groupsThatDoNotFit(views, extent)).toEqual([]);
  });

  it('keeps a pair that fits together', () => {
    const narrow: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 14, y: 6, z: 14 } };
    expect(buildDrawingSet({ views, extent: narrow })).toHaveLength(3);
  });

  it('a set whose plans need the larger paper keeps every pair on it, plans never split', () => {
    const big: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 30, y: 15, z: 30 } };
    const paperOf = (vs: ProjectView[]) => choosePaper([vs.map((v) => viewExtent(v, big))]).paper;
    expect(paperOf(views.slice(0, 2))).toBe('A1'); // the plans as a pair decide
    expect(paperOf([elevation('east'), elevation('west')])).toBe('A1'); // the pair fits there too
    const built = buildDrawingSet({ views, extent: big });
    expect(built.map((s) => s.paper)).toEqual(built.map(() => 'A1'));
    expect(built.map((s) => (s.viewports ?? []).length)).toEqual([2, 2, 2]);
  });

  it('a plan pair that does not fit is not split: the paper grows instead (plans stay paired)', () => {
    const wide: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 30, y: 6, z: 14 } };
    const built = buildDrawingSet({ views, extent: wide });
    const plans = built.filter((s) => s.series === 'plans');
    expect(plans).toHaveLength(1);
    expect(plans[0].viewports ?? []).toHaveLength(2);
  });

  it('a single view larger than A0 keeps the largest paper and says it does not fit', () => {
    const huge: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 14, y: 6, z: 20000 } };
    const built = buildDrawingSet({ views, extent: huge });
    expect(built.map((s) => s.paper)).toEqual(built.map(() => 'A0'));
    expect(built).toHaveLength(3);
    expect(groupsThatDoNotFit(views, huge)).toContain('elevations');
  });
});
