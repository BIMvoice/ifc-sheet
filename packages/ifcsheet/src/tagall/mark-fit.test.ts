/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A door's mark on a dense plan. Measured on the plans of a second large model (6 sheets) at 1:200: marks take their place before the rooms do and look
 * at no leader, so 4 tags lay over another and 59 times a leader ran over a tag, nearly all by marks whose place was free when
 * they took it. The mark in trouble now goes where it is clear; one in no trouble stays.
 */

import { describe, expect, it } from 'vitest';
import { tableMeasure } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { rectsOverlap, type Rect } from '../labels/label-geometry.js';
import { textRectOf } from '../labels/label-attach.js';
import type { LabelElement } from '../labels/label-resolve.js';
import { leaderStart } from '../text-leader.js';
import { tagAllDrafts } from './plan.js';
import { segmentHitsRect } from './room-outside.js';
import { MARK_TYPE_ID, ROOM_TYPE_ID, TAGALL_TYPES } from './types.js';

const measure = { ...tableMeasure, frame: { up: 1 as const, right: 1 as const } };
const element = (className: string, attrs: Record<string, string>): LabelElement => ({
  attribute: (a) => attrs[a] ?? '', className: () => className, typeName: () => '', propertySets: () => [], quantitySets: () => [],
  typePropertySets: () => [], typeQuantitySets: () => [], materials: () => [], storey: () => '', lengthUnitScale: () => 1,
});
const read: Record<string, LabelElement> = { door: element('IfcDoor', { Name: 'D', Tag: 'D6', Mark: 'D6' }), room: element('IfcSpace', { Name: 'WC', TagName: 'WC' }) };
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

/** A 1 m door along x, the room `ring` above it and the boxes `notes` already on the view; 1:100 (a paper millimetre is 0.1 m). */
function run(ring: Pt[] | null, notes: readonly Rect[] = []) {
  const door = rect(0, 0, 1, 0.1), [mark, roomType] = TAGALL_TYPES;
  const corners = [rect(-9, -9, -8.7, -8.7), rect(9, 9, 9.3, 9.3)];
  let n = 0;
  const { drafts } = tagAllDrafts({
    elements: [door, ...corners].map((r, i) => ({ renderId: i + 1, anchor: r[0]!, ring: r, ...(i > 0 ? { cut: true as const } : {}) })),
    targets: [{ guid: 'door', className: 'IfcDoor', anchor: { x: 0.5, y: 0.05 }, renderId: 1, ring: door }],
    rooms: ring ? [{ ring, at: 'cut', renderId: 9, guid: 'room' }] : [], existing: [],
    placement: { viewId: 'v', layerId: 'l', textHeight: 0.25, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: 0.1, locale: 'en' },
    types: { mark: mark!, room: roomType! }, env: { read: (g) => read[g] ?? null, up: 1, styled: () => ({}), newId: () => `t${++n}` },
    reader: { sectionLink: () => null, measure }, rectsOf: () => [...notes],
  });
  const of = (type: string) => drafts.find((d) => d.params.atype === type)!;
  return { drafts, mark: of(MARK_TYPE_ID), room: of(ROOM_TYPE_ID) };
}
const boxOf = (d: DraftEntity): Rect => {
  if (d.shape.type !== 'text') throw new Error('not a text');
  return textRectOf(d.shape, 1);
};
/** Whether the leader of `d` runs over the box of `over`. */
const leaderOver = (d: DraftEntity, over: DraftEntity): boolean => {
  const tip = d.shape.type === 'text' ? d.shape.leader : undefined;
  const from = tip && leaderStart(boxOf(d), false, tip);
  return !!tip && !!from && segmentHitsRect(boxOf(over), from, tip);
};

describe('a door mark on a dense plan', () => {
  it('its leader does not run over the tag of the room it stands past', () => {
    // The room lies between the door and its mark, which stands beyond the swing.
    const { mark, room } = run(rect(-0.2, 0.1, 1.2, 1.1));
    expect(leaderOver(mark, room)).toBe(false);
    expect(rectsOverlap(boxOf(mark), boxOf(room))).toBe(false);
  });

  it('does not stay under a room tag with nowhere else to go', () => {
    // The room holds one tag, the mark's place beyond the swing is in it, and notes close in the rest.
    const notes: Rect[] = [{ x0: -9, y0: 1.9, x1: 9, y1: 9 }, { x0: -9, y0: 0.2, x1: -0.15, y1: 9 }, { x0: 1.15, y0: 0.2, x1: 9, y1: 9 }];
    const { mark, room } = run(rect(0, 1.15, 1, 1.85), notes);
    expect(rectsOverlap(boxOf(mark), boxOf(room))).toBe(false);
    expect(leaderOver(mark, room)).toBe(false);
    expect(notes.some((r) => rectsOverlap(boxOf(mark), r))).toBe(false);
  });

  it('in no trouble it stays where it was placed, and the same run gives the same marks', () => {
    const alone = run(null).mark;
    expect(run(rect(4, 4, 8, 8)).mark.shape).toEqual(alone.shape);
    const dense = () => run(rect(-0.2, 0.1, 1.2, 1.1)).drafts;
    expect(dense()).toEqual(dense());
    expect(dense()).toHaveLength(2);
  });
});
