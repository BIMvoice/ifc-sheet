/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TAGALL's door and window marks on a section or an elevation (#1028), on a facade drawn by hand: a wall with a door and
 * two windows seen face-on, a window of a side wall seen edge-on, and a window the view cuts. Before, a section or an
 * elevation got no mark at all. The view tags what it shows (the faces and the cut one, not the sliver and not the wall),
 * each mark beside its element and over nothing; what is tagged already is not tagged again, and an annotation preset that
 * leaves doors out leaves them out here too.
 */

import { describe, expect, it } from 'vitest';
import { annotationRects } from '../dimall/annotation-rects.js';
import { tableMeasure } from '../dimall/measure.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { textRectOf } from '../labels/label-attach.js';
import { rectRingGap, rectsOverlap, ringBounds, type Rect } from '../labels/label-geometry.js';
import type { LabelTarget } from '../labels/label-place.js';
import type { LabelElement } from '../labels/label-resolve.js';
import type { ViewElement } from '../labels/view-elements.js';
import { seenOpenings } from './seen-marks.js';
import { planTagAll, type TagAllInputs } from './tagall.js';
import { MARK_TYPE_ID, TAGALL_TYPES, type TagParts } from './types.js';

const measure = { ...tableMeasure, frame: { up: 1 as const, right: 1 as const } };
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
/** 1:100: a drawing metre is ten paper millimetres. */
const SCALE = 0.1;

const CLASS: Record<string, string> = { wall: 'IfcWall', door: 'IfcDoor', west: 'IfcWindow', east: 'IfcWindow', edge: 'IfcWindow', cut: 'IfcWindow' };
const RING: Record<string, Pt[]> = {
  wall: rect(0, 0, 10, 6),
  door: rect(4.5, 0, 5.5, 2.1),
  west: rect(1, 1, 2.2, 2.2),
  east: rect(7.8, 1, 9, 2.2),
  // A window of the side wall, seen edge-on at the corner: a sliver.
  edge: rect(9.95, 1, 10.05, 2.2),
  // A window the view cuts, in a wall it also cuts.
  cut: rect(12, 1, 12.1, 2.2),
};
const ids = Object.keys(CLASS);
const targets: LabelTarget[] = ids.map((guid, i) => ({ guid, className: CLASS[guid]!, anchor: RING[guid]![0]!, renderId: 10 + i, ring: RING[guid]! }));
const cutElements: ViewElement[] = [{ renderId: 10 + ids.indexOf('cut'), anchor: RING.cut![0]!, ring: RING.cut!, cut: true }];

const element = (guid: string): LabelElement | null => (CLASS[guid] ? {
  attribute: (a) => (a === 'Mark' ? `M-${guid}` : ''), className: () => CLASS[guid]!, typeName: () => '', propertySets: () => [], quantitySets: () => [],
  typePropertySets: () => [], typeQuantitySets: () => [], materials: () => [], storey: () => '', lengthUnitScale: () => 1,
} : null);

/** The same elements in a model that gives none of them a mark. */
const unmarked = (guid: string): LabelElement | null => {
  const el = element(guid);
  return el ? { ...el, attribute: () => '' } : null;
};

function inputs(over: { existing?: readonly DraftEntity[]; parts?: TagParts; setDrafts?: readonly DraftEntity[]; read?: (guid: string) => LabelElement | null } = {}): TagAllInputs {
  const [mark, room] = TAGALL_TYPES;
  let n = 0;
  return {
    onPlan: false, elements: [], cutElements, targets, rooms: [], existing: over.existing ?? [],
    placement: { viewId: 'v', layerId: 'l', textHeight: 2.5 * SCALE, textStyle: 'Standard', dimStyle: 'Standard', paperUnit: SCALE, locale: 'en' },
    types: { mark: mark!, room: room! }, ...(over.setDrafts ? { setDrafts: over.setDrafts } : {}), env: { read: over.read ?? element, up: 1, styled: () => ({}), newId: () => `t${++n}` },
    reader: { sectionLink: () => null, measure }, rectsOf: annotationRects(measure), ...(over.parts ? { parts: over.parts } : {}),
  };
}

const marks = (drafts: readonly DraftEntity[]) => drafts.filter((d) => d.params.atype === MARK_TYPE_ID);
const taggedOf = (drafts: readonly DraftEntity[]) => marks(drafts).map((d) => String(d.params.labelOf)).sort();
const boxOf = (d: DraftEntity): Rect => {
  if (d.shape.type !== 'text') throw new Error('a mark is a text');
  return textRectOf(d.shape, 1);
};

describe('the doors and windows a section or an elevation shows (#1028)', () => {
  it('are the ones it cuts and the ones whose face it sees: not a window seen edge-on, not the wall', () => {
    expect(seenOpenings(targets, cutElements).map((t) => t.guid).sort()).toEqual(['cut', 'door', 'east', 'west']);
    // The cut window is as thin as the sliver: it is shown because the view cuts it.
    expect(seenOpenings(targets, []).map((t) => t.guid).sort()).toEqual(['door', 'east', 'west']);
  });
});

describe('TAGALL on a section or an elevation tags the doors and windows it shows (#1028)', () => {
  it('places one mark for each, and says how many', () => {
    const run = planTagAll(inputs());
    expect(taggedOf(run.add)).toEqual(['cut', 'door', 'east', 'west']);
    expect(run.summary.marks).toBe(4);
    expect(run.messages[0]).toEqual({ key: 'drafting.msg.tagAllDone', params: { marks: 4, rooms: 0, already: 0 } });
  });

  it('stands each mark beside its element, off it, over no other door or window and over no other mark', () => {
    const placed = marks(planTagAll(inputs()).add);
    const openings = ['door', 'west', 'east', 'edge', 'cut'];
    for (const d of placed) {
      const guid = String(d.params.labelOf);
      const box = boxOf(d);
      const gap = rectRingGap(box, RING[guid]!);
      expect(gap, `${guid}: off its element`).toBeGreaterThan(0);
      expect(gap, `${guid}: beside its element`).toBeLessThan(0.5);
      expect(openings.filter((o) => o !== guid && rectsOverlap(box, ringBounds(RING[o]!))), `${guid}: over no other door or window`).toEqual([]);
      // Beside its element it has no leader, and it keeps the element's outline, so its type's leader option goes on deciding once it is moved.
      expect(d.shape.type === 'text' && d.shape.leader, `${guid}: no leader`).toBeFalsy();
      expect(typeof d.params.labelRef, `${guid}: keeps its element's outline`).toBe('string');
    }
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      expect(rectsOverlap(boxOf(placed[i]!), boxOf(placed[j]!)), `${String(placed[i]!.params.labelOf)} / ${String(placed[j]!.params.labelOf)}`).toBe(false);
    }
  });

  it('keeps a mark off a text that is already where it would go', () => {
    const first = marks(planTagAll(inputs()).add).find((d) => d.params.labelOf === 'west')!;
    const note: DraftEntity = { ...first, id: 'note', params: {} };
    const again = marks(planTagAll(inputs({ existing: [note] })).add).find((d) => d.params.labelOf === 'west')!;
    expect(rectsOverlap(boxOf(again), boxOf(note))).toBe(false);
  });

  it('adds nothing on a second run, and counts what is there', () => {
    const first = planTagAll(inputs());
    const again = planTagAll(inputs({ existing: first.add }));
    expect(again.add).toEqual([]);
    expect(again.summary.already).toBe(4);
    expect(again.messages[0]!.key).toBe('drafting.msg.tagAllHave');
  });

  it('leaves out the kind an annotation preset leaves out', () => {
    expect(taggedOf(planTagAll(inputs({ parts: { doors: false, windows: true, rooms: true } })).add)).toEqual(['cut', 'east', 'west']);
    expect(taggedOf(planTagAll(inputs({ parts: { doors: true, windows: false, rooms: true } })).add)).toEqual(['door']);
  });

  it('gives a door or window with no mark the number its plan gave it, and one no view numbered a number no other element has', () => {
    const alone = marks(planTagAll(inputs({ read: unmarked })).add);
    expect(alone.map((d) => d.params.numbered).sort(), 'with no other view to read: numbered from 1').toEqual([1, 2, 3, 4]);

    // The plan numbered the east window 7, and a door this view does not show 9.
    const like = alone[0]!;
    const onPlan = (id: string, guid: string, numbered: number): DraftEntity => ({ ...like, id, viewId: 'plan', params: { ...like.params, labelOf: guid, numbered } });
    const placed = marks(planTagAll(inputs({ read: unmarked, setDrafts: [onPlan('p1', 'east', 7), onPlan('p2', 'elsewhere', 9)] })).add);
    const numberOf = new Map(placed.map((d) => [String(d.params.labelOf), d.params.numbered]));
    expect(numberOf.get('east'), 'the east window reads as on its plan').toBe(7);
    const east = placed.find((d) => d.params.labelOf === 'east')!;
    expect(east.shape.type === 'text' ? east.shape.text : '').toBe('7');
    expect(['cut', 'door', 'west'].map((g) => numberOf.get(g)).sort(), 'the others: past the highest number in the set').toEqual([10, 11, 12]);
  });
});
