/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room tag on a section keeps off the cut as on a plan (bloc-p4 A-301 had 8 of them over cut walls and slabs, FZK's
 * living room over the stair). TAGALL on a section was given no cut elements, so a tag that stood at the room's free middle
 * never knew a cut piece was there. A flight of stairs cut in the middle of the room takes the middle; the tag goes beside it.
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
  attribute: (a) => ({ Name: '0101', LongName: 'Wohnen', RoomNumber: roomNumberOf('0101', 'Wohnen'), TagName: 'Wohnen' } as Record<string, string>)[a] ?? '', className: () => 'IfcSpace', typeName: () => '', propertySets: () => [],
  quantitySets: () => [], typePropertySets: () => [], typeQuantitySets: () => [], materials: () => [], storey: () => '', lengthUnitScale: () => 1,
};
const SCALE = 0.2;
const stair = rect(1.5, 1.5, 6, 4.5);

function tagOf(withCut: boolean): { box: Rect; count: number } {
  // The stair, and the walls round the room: a lone element covering all the cut would count as a backdrop a label may lie over.
  const elements: ViewElement[] = [stair, rect(-0.3, -0.3, 0, 6.3), rect(12, -0.3, 12.3, 6.3), rect(-0.3, 6, 12.3, 6.3)].map((ring, i) => ({ renderId: 10 + i, anchor: ring[0]!, ring, cut: true }));
  const [mark, room] = TAGALL_TYPES;
  const out = tagAllDrafts({
    elements: [], ...(withCut ? { cutElements: elements } : {}), targets: [],
    rooms: [{ ring: rect(0, 0, 12, 6), at: 'cut' as const, renderId: 1, guid: 'r', floorArea: 60 }], existing: [],
    placement: { viewId: 'v', layerId: 'l', textHeight: 2.5 * SCALE, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: SCALE, locale: 'en' },
    types: { mark: mark!, room: room! }, env: { read: () => space, up: 1, styled: () => ({}), newId: () => 't1' },
    reader: { sectionLink: () => null, measure }, rectsOf: annotationRects(measure), parts: { doors: false, windows: false, rooms: true },
  });
  const tags = out.drafts.filter((d: DraftEntity) => d.params.atype === ROOM_TYPE_ID);
  const d = tags[0]!;
  if (d.shape.type !== 'text') throw new Error('not a text');
  const pts = textBoxOf(d.shape.p, d.shape.text, d.shape.height, d.shape.rotation, d.shape.frame, 1);
  return { count: tags.length, box: { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) } };
}

describe('a room tag on a section keeps off the cut', () => {
  it('stands beside the cut stair when the section tells TAGALL its cut, and over it when it does not', () => {
    const blind = tagOf(false);
    expect(rectHitsRing(blind.box, stair)).toBe(true);
    const aware = tagOf(true);
    expect(aware.count).toBe(1);
    expect(rectHitsRing(aware.box, stair)).toBe(false);
  });
});
