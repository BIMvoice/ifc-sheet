/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room tag keeps off the fixtures of its room where there is a place for it. Measured on the school (a second large model, 6 sheets; plan 01, 1:200):
 * the tag "01044 / hcwc / 5.25 m²" stood at the deepest point of its 2.28 m by 2.31 m WC over the pan, the basin, their fittings and
 * two grab rails, its number alone having 276 places off every line. It was "in no trouble" (over no text and no cut), so nothing
 * shorter was tried; and the ground its door may sweep, taken as a square on both sides of the wall, left no place in the search either.
 */

import { describe, expect, it } from 'vitest';
import { annotationRects } from '../dimall/annotation-rects.js';
import { tableMeasure } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { rectHitsRing, type Rect } from '../labels/label-geometry.js';
import type { LabelElement } from '../labels/label-resolve.js';
import { roomNumberOf } from '../labels/room-number.js';
import type { ViewElement } from '../labels/view-elements.js';
import { textBoxOf } from '../text-leader.js';
import { tagAllDrafts } from './plan.js';
import { ROOM_TYPE_ID, TAGALL_TYPES } from './types.js';

const measure = { ...tableMeasure, frame: { up: 1 as const, right: 1 as const } };
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const space: LabelElement = {
  attribute: (a) => ({ Name: '01044', LongName: 'hcwc', RoomNumber: roomNumberOf('01044', 'hcwc'), TagName: 'hcwc' } as Record<string, string>)[a] ?? '', className: () => 'IfcSpace', typeName: () => '', propertySets: () => [], quantitySets: () => [],
  typePropertySets: () => [], typeQuantitySets: () => [], materials: () => [], storey: () => '', lengthUnitScale: () => 1,
};

/** 1:200: a 2.5 mm text is 0.5 m, a paper millimetre 0.2 m. */
const SCALE = 0.2;
const SIDE = 2.6, T = 0.2;

/** The WC, its walls, a door in the bottom wall (its leaf drawn open, the square it may sweep 0.9 m into the room) and the fixtures given. */
function wc(fixtures: readonly Pt[][]) {
  const walls = [rect(-T, -T, 0.5, 0), rect(1.4, -T, SIDE + T, 0), rect(-T, SIDE, SIDE + T, SIDE + T), rect(-T, 0, 0, SIDE), rect(SIDE, 0, SIDE + T, SIDE)];
  // Two columns far off, so that nothing here is a backdrop.
  const cut = [...walls, rect(-12, -12, -11.7, -11.7), rect(14, 14, 14.3, 14.3)];
  const door = rect(0.5, -T, 1.4, 0);
  const elements: ViewElement[] = [
    ...cut.map((ring, i): ViewElement => ({ renderId: i + 10, anchor: ring[0]!, ring, cut: true })),
    ...fixtures.map((ring, i): ViewElement => ({ renderId: i + 100, anchor: ring[0]!, ring })),
    { renderId: 50, anchor: door[0]!, ring: door, cut: true },
  ];
  const [mark, roomType] = TAGALL_TYPES;
  let k = 0;
  const { drafts } = tagAllDrafts({
    elements, targets: [{ guid: 'door', className: 'IfcDoor', anchor: door[0]!, renderId: 50, ring: door }], rooms: [{ ring: rect(0, 0, SIDE, SIDE), at: 'cut', renderId: 1, guid: 'wc' }], existing: [],
    placement: { viewId: 'v', layerId: 'l', textHeight: 2.5 * SCALE, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: SCALE, locale: 'en' },
    types: { mark: mark!, room: roomType! }, env: { read: () => space, up: 1, styled: () => ({}), newId: () => `t${++k}` },
    reader: { sectionLink: () => null, measure }, rectsOf: annotationRects(measure), parts: { doors: false, windows: false, rooms: true },
    obstacles: [{ x0: 0.5, y0: 0, x1: 0.55, y1: 0.9 }],
  });
  return drafts.find((d) => d.params.atype === ROOM_TYPE_ID)!;
}

const textOf = (d: DraftEntity) => (d.shape.type === 'text' ? d.shape.text : '');
const boxOf = (d: DraftEntity): Rect => {
  if (d.shape.type !== 'text') throw new Error('not a text');
  const pts = textBoxOf(d.shape.p, d.shape.text, d.shape.height, d.shape.rotation, d.shape.frame, 1);
  return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
};

/** Pan, basin, two grab rails and a fitting along the top and the left, clear of the middle of the room. */
const FIXTURES = [rect(0.1, 1.5, 0.5, 2.55), rect(0.7, 1.5, 1.2, 2.55), rect(0.55, 1.5, 0.62, 2.55), rect(1.3, 1.5, 1.37, 2.55), rect(1.5, 1.5, 1.9, 2.55)];
const over = (d: DraftEntity, fixtures: readonly Pt[][]) => fixtures.filter((f) => rectHitsRing(boxOf(d), f)).length;

describe('a room tag off the fixtures of its room (second large model, WC 01044)', () => {
  it('cuts the tag down to its number when the whole tag lies over several fixtures and the number has a clear place', () => {
    const tag = wc(FIXTURES);
    expect(over(tag, FIXTURES)).toBe(0);
    expect(textOf(tag)).toMatch(/^01044/);
    expect(textOf(tag)).not.toContain('hcwc');
  });

  it('keeps the name over a fixture or two: it is only moved whole, and the WC holds it nowhere else', () => {
    const two = FIXTURES.slice(0, 2);
    expect(textOf(wc(two))).toContain('hcwc');
  });

  it('keeps its place when no size of the tag has a clear place', () => {
    const everywhere = Array.from({ length: 6 }, (_, i) => rect(0.02, 0.02 + i * 0.43, SIDE - 0.02, 0.41 + i * 0.43));
    expect(textOf(wc(everywhere))).toBe(textOf(wc([])));
    expect(textOf(wc(everywhere))).toContain('hcwc');
  });
});
