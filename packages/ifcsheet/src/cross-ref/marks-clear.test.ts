/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The marks round a plan (a section's letter and its "1 / A-301", an elevation's "2 / A-201") are printed on nothing the plan carries
 * outside its walls: not on a door or window tag, not on an extension line, not on each other. They read the dimensions alone before,
 * and a reference with no free place beside its letter was printed where it stood.
 */

import { describe, expect, it } from 'vitest';
import { tableMeasure, textBoxIn } from '../dimall/measure.js';
import type { ProjectSheet, ProjectView, SheetViewport } from '../document.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { sectionPlaneThrough } from '../section-plane.js';
import { boxesOverlap, boxOfPoints, dimensionObstacleBoxes, labelObstacleBoxes, type CrossRefBox } from './boxes.js';
import { crossReferenceMarks } from './plan.js';
import { SECTION_LINK } from './section-geometry.js';

const plan = { id: 'plan', kind: 'plan', name: 'EG', createdAt: 0, scale: 100, cutHeight: 1.2, level: { name: 'EG', elevation: 0, storeyGlobalIds: [] } } as ProjectView;
const sectionAt = (x: number): ProjectView => ({
  id: 'sec', kind: 'section', name: 'Section A-A', createdAt: 0,
  plane: { axis: 'front', offset: 0, flipped: false, custom: sectionPlaneThrough({ x, y: 0, z: 0 }, { x, y: 0, z: 1 }, { x: x + 1, y: 0, z: 0 })! },
} as ProjectView);
const elevations = (['north', 'south'] as const).map((direction): ProjectView => ({ id: direction, kind: 'elevation', name: direction, direction, createdAt: 0 } as ProjectView));
const vp = (id: string, viewId: string): SheetViewport => ({ id, viewId, x: 100, y: 100, scale: 100, width: 0, height: 0, center: null });
const sheet = (number: string, viewports: SheetViewport[]): ProjectSheet => ({ id: number, number, name: number, createdAt: 0, viewports });
const sheets = [sheet('A-101', [vp('p', 'plan')]), sheet('A-201', [vp('n', 'north'), vp('s', 'south')]), sheet('A-301', [vp('c', 'sec')])];
const draft = (id: string, shape: object): DraftEntity => ({ id, viewId: 'plan', layerId: '0', shape, params: {} } as unknown as DraftEntity);
const tag = (id: string, x: number, y: number, leader?: Pt): DraftEntity => draft(id, { type: 'text', p: { x, y }, text: 'D3', height: 0.25, rotation: 0, frame: 'box', ...(leader ? { leader } : {}) });

const placed = (drafts: DraftEntity[], width: number, at: number, ground = false) => {
  const marks = crossReferenceMarks({ drafts, view: plan, views: [plan, sectionAt(at), ...elevations], sheets, groundPlanId: ground ? 'plan' : undefined, bounds: { min: { x: 0, y: 0 }, max: { x: width, y: 8 } }, viewportScale: 100, measure: tableMeasure });
  return marks.flatMap((d): { text: string; box: CrossRefBox }[] => (d.shape.type === 'text' ? [{ text: d.shape.text, box: boxOfPoints(textBoxIn(tableMeasure, d.shape.p, d.shape.text, d.shape.height, d.shape.rotation)) }] : []));
};
const hits = (texts: { text: string; box: CrossRefBox }[], taken: CrossRefBox[]): string[] => texts.filter((t) => taken.some((b) => boxesOverlap(t.box, b, 0))).map((t) => t.text);

describe('the marks round a plan', () => {
  it('stand clear of the door and window tags outside the walls, however the tags lie', () => {
    for (let slide = 0; slide < 30; slide++) {
      const tags = [tag('t1', 4.6 + slide * 0.1, -0.7), tag('t2', 4.6 + slide * 0.1, 8.8, { x: 3, y: 7.9 })];
      const texts = placed(tags, 10, 4);
      expect(texts.map((t) => t.text).sort()).toEqual(['1 / A-301', '1 / A-301', 'A', 'A']);
      expect(hits(texts, labelObstacleBoxes(tags, tableMeasure, 1)), `tags at ${slide}`).toEqual([]);
    }
  });

  it('stand clear of the extension lines beside the head: the line goes further out when its reference has no place', () => {
    // Five rows of short strings close beside the letter, as at a step in the wall: no place among their extension lines is as wide as the reference.
    const rows = [0.8, 1.6, 2.4, 3.2, 4.0].flatMap((out, r) => Array.from({ length: 14 }, (_, i) => draft(`d${r}-${i}`, {
      type: 'dimension', variant: 'aligned', a: { x: 6.2 + i * 0.3, y: 0 }, b: { x: 6.5 + i * 0.3, y: 0 }, at: { x: 6.2, y: -out }, height: 0.25,
    })));
    const texts = placed(rows, 10, 4);
    expect(hits(texts, dimensionObstacleBoxes(rows, tableMeasure, 1))).toEqual([]);
  });

  it('stand clear of each other on a building narrower than its marks', () => {
    for (const width of [1.5, 2, 3, 4]) {
      // The heads of the section stand outside three strings on each side, further out than the elevation marks used to look.
      const strings = [-1.2, -2, -2.8, 9.2, 10, 10.8].map((y, i) => draft(`d${i}`, { type: 'dimension', variant: 'aligned', a: { x: 0, y: y < 0 ? 0 : 8 }, b: { x: width, y: y < 0 ? 0 : 8 }, at: { x: 1, y }, height: 0.25 }));
      const texts = placed(strings, width, width / 3, true);
      expect(texts).toHaveLength(6);
      expect(hits(texts, dimensionObstacleBoxes(strings, tableMeasure, 1)), `${width} m wide, on the strings`).toEqual([]);
      texts.forEach((t, i) => expect(hits(texts.slice(0, i), [t.box]), `${t.text}, ${width} m wide`).toEqual([]));
    }
  });

  it('a symbol the plan carries has its reference clear of the tags too', () => {
    const stored = [
      draft('cut', { type: 'line', a: { x: 4, y: -1 }, b: { x: 4, y: 9 } }), draft('stem', { type: 'line', a: { x: 4, y: -1 }, b: { x: 5, y: -1 } }),
      draft('letter', { type: 'text', p: { x: 5.1, y: -0.9 }, text: 'A', height: 0.25, rotation: 0 }),
    ].map((d) => ({ ...d, params: { [SECTION_LINK]: 'sec' } }));
    const tags = [tag('t', 5.2, -1.3)];
    const reference = placed([...stored, ...tags], 10, 4).filter((t) => t.text === '1 / A-301');
    expect(reference).toHaveLength(1);
    expect(hits(reference, labelObstacleBoxes(tags, tableMeasure, 1))).toEqual([]);
  });
});
