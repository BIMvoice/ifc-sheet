/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The section lines of a plan are derived from the sections' planes, never stored: a section that moves takes its line with it, a section
 * that is renamed or renumbered shows it, and a section whose symbol the plan already carries is not drawn twice.
 */

import { describe, expect, it } from 'vitest';
import { tableMeasure } from '../dimall/measure.js';
import type { ProjectSheet, ProjectView, SheetViewport } from '../document.js';
import type { DraftEntity } from '../draft-types.js';
import { sectionPlaneThrough } from '../section-plane.js';
import { crossReferenceMarks } from './plan.js';
import { SECTION_LINK } from './section-geometry.js';

const plan = { id: 'plan', kind: 'plan', name: 'Ground floor', createdAt: 0, scale: 100, cutHeight: 1.2, level: { name: 'EG', elevation: 0, storeyGlobalIds: [] } } as ProjectView;
const sectionAt = (name: string, x: number): ProjectView => ({
  id: 'sec', kind: 'section', name, createdAt: 0,
  // A line running north-south at world x, looking east (world z is the drawing's y).
  plane: { axis: 'front', offset: 0, flipped: false, custom: sectionPlaneThrough({ x, y: 0, z: 0 }, { x, y: 0, z: 1 }, { x: x + 1, y: 0, z: 0 })! },
} as ProjectView);
const vp = (id: string, viewId: string): SheetViewport => ({ id, viewId, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null });
const sheet = (number: string, viewports: SheetViewport[]): ProjectSheet => ({ id: `s-${number}`, number, name: number, createdAt: 0, viewports });
const sheets = [sheet('A-101', [vp('p', 'plan')]), sheet('A-301', [vp('s', 'sec')])];
const bounds = { min: { x: 0, y: 0 }, max: { x: 10, y: 8 } };

const marks = (views: ProjectView[], extra: { drafts?: DraftEntity[]; view?: ProjectView } = {}): DraftEntity[] =>
  crossReferenceMarks({ drafts: extra.drafts ?? [], view: extra.view ?? plan, views, sheets, groundPlanId: undefined, bounds, viewportScale: 100, measure: tableMeasure });
const texts = (drafts: readonly DraftEntity[]): string[] => drafts.flatMap((d) => (d.shape.type === 'text' ? [d.shape.text] : [])).sort();
const chain = (drafts: readonly DraftEntity[]) => drafts.filter((d) => d.params['o.lineType'] === 'dashdot' && d.shape.type === 'line');

describe('the section lines of a plan', () => {
  it('draws the cut line across the plan along the section plane, past the building at both ends', () => {
    const [line] = chain(marks([plan, sectionAt('Section A-A', 4)]));
    expect(line!.shape.type === 'line' && [line!.shape.a.x, line!.shape.b.x]).toEqual([4, 4]);
    const { a, b } = line!.shape as { a: { y: number }; b: { y: number } };
    expect(Math.min(a.y, b.y)).toBeLessThan(0);
    expect(Math.max(a.y, b.y)).toBeGreaterThan(8);
  });

  it('names the section by its letter and its sheet at both ends', () => {
    expect(texts(marks([plan, sectionAt('Section A-A', 4)]))).toEqual(['1 / A-301', '1 / A-301', 'A', 'A']);
  });

  it('follows the section when it is moved and when it is renamed, and is stored nowhere', () => {
    const before = chain(marks([plan, sectionAt('Section A-A', 4)]))[0]!.shape as { a: { x: number } };
    const moved = chain(marks([plan, sectionAt('Section A-A', 6)]))[0]!.shape as { a: { x: number } };
    expect(moved.a.x - before.a.x).toBeCloseTo(2, 6);
    expect(texts(marks([plan, sectionAt('Section C-C', 4)]))).toContain('C');
    expect(marks([plan, sectionAt('Section A-A', 4)]).every((d) => d.id.endsWith('~xref'))).toBe(true);
  });

  it('draws nothing for a section whose plane misses the building, and nothing on a site plan or another view', () => {
    expect(marks([plan, sectionAt('Section A-A', 40)])).toEqual([]);
    expect(marks([plan, sectionAt('Section A-A', 4)], { view: { ...plan, site: true } as ProjectView })).toEqual([]);
    expect(marks([plan, sectionAt('Section A-A', 4)], { view: sectionAt('Section A-A', 4) })).toEqual([]);
  });

  it('leaves a section whose symbol the plan already carries to that symbol', () => {
    const stored: DraftEntity[] = [
      { id: 'cut', viewId: 'plan', layerId: '0', shape: { type: 'line', a: { x: 4, y: 0 }, b: { x: 4, y: 8 } }, params: { [SECTION_LINK]: 'sec' } },
      { id: 'stem', viewId: 'plan', layerId: '0', shape: { type: 'line', a: { x: 4, y: 0 }, b: { x: 5, y: 0 } }, params: { [SECTION_LINK]: 'sec' } },
      { id: 'letter', viewId: 'plan', layerId: '0', shape: { type: 'text', p: { x: 5.1, y: -0.1 }, text: 'A', height: 0.25, rotation: 0 }, params: { [SECTION_LINK]: 'sec' } },
    ];
    const made = marks([plan, sectionAt('Section A-A', 4)], { drafts: stored });
    expect(chain(made)).toEqual([]);
    expect(texts(made)).toEqual(['1 / A-301']);
  });
});
