/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #973: clouds that touch or lie closer than 3 mm on paper are one outline, a change that stands alone keeps its own.
 * A moved wall with its door and its room is one cloud; an element far from them is another.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cloudOutlineOf } from '@/drafting/cloud-outline';
import { resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import type { ProjectLevel } from '@/project/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { useWhatChanged } from './baseline.js';
import { mergeNearBoxes } from './cloud.js';
import { REVISION_STAMP, runWhatChanged } from './run.js';
import { snapshotFromElements, type ModelSnapshot, type SnapElement } from './snapshot.js';

describe('boxes that lie together', () => {
  const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

  it('are one outline when they touch, overlap or lie closer than the gap, and the same outline every time', () => {
    const boxes = [box(0, 0, 4, 1), box(4, 0, 5, 1), box(5.2, 0.5, 6, 3)];
    const out = mergeNearBoxes(boxes, 0.3);
    assert.equal(out.length, 1);
    assert.ok(Array.isArray(out[0]), 'an outline, not a box');
    assert.deepEqual(mergeNearBoxes(boxes, 0.3), out);
  });

  it('keep their own when the gap between them is the gap or more', () => {
    const out = mergeNearBoxes([box(0, 0, 1, 1), box(1.3, 0, 2, 1), box(10, 10, 11, 11)], 0.3);
    assert.equal(out.length, 3, 'a gap of exactly the distance is not closer than it');
    assert.deepEqual(out[2], box(10, 10, 11, 11), 'a lone change stays the box it was');
  });
});

describe('a run with a wall, its door and its room that changed together', () => {
  const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
  const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  const el = (k: string, t: string, a: number[], over: Partial<SnapElement> = {}): SnapElement => ({ k, t, n: k, d: `d-${k}`, g: `g-${k}`, a, ...over });
  const state = (...e: SnapElement[]): ModelSnapshot => snapshotFromElements(e, 1);
  // Plan coordinates are x and z; y is height. The wall runs along the front, the room lies behind it, the door is in the wall.
  const v1 = state(el('W1', 'IfcWall', [0, 0, 0, 4, 2.5, 0.3]), el('D1', 'IfcDoor', [1, 0, 0, 2, 2.1, 0.3]), el('R1', 'IfcSpace', [0, 0, 0.3, 4, 2.5, 3]), el('F1', 'IfcColumn', [8, 0, 4, 8.4, 2.5, 4.4]));
  const v2 = state(el('W1', 'IfcWall', [0.5, 0, 0, 4.5, 2.5, 0.3], { g: 'g-W1b' }), el('D1', 'IfcDoor', [1.5, 0, 0, 2.5, 2.1, 0.3], { g: 'g-D1b' }), el('R1', 'IfcSpace', [0, 0, 0.3, 4, 2.5, 3], { d: 'd-R1b' }), el('F1', 'IfcColumn', [8, 0, 4, 8.4, 2.5, 4.4], { d: 'd-F1b' }));

  beforeEach(async () => {
    resetProject();
    useWhatChanged.setState({ result: null, running: false, message: null });
    useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
    startDrawingSet(null, HOUSE);
    useProjectStore.setState({ modelState: v1 });
    await runWhatChanged('compare', () => {}, async () => v2);
  });

  it('draws one cloud round the wall, its door and its room, and one for the column far away', () => {
    const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
    const clouds = useProjectStore.getState().drafts.filter((d) => d.params.revision === REVISION_STAMP && d.viewId === plan.id);
    assert.equal(clouds.length, 2, 'four changes, two places');
    const corners = clouds.map((c) => cloudOutlineOf(c.params)?.outline.length).sort();
    // The three that lie together make an L (the wall and its new place, with the room behind); the column stands alone, a box.
    assert.deepEqual(corners, [4, 6]);
    const together = clouds.find((c) => cloudOutlineOf(c.params)!.outline.length === 6)!;
    const outline = cloudOutlineOf(together.params)!.outline;
    const unit = paperUnitOf(plan.id);
    for (const p of [{ x: 0.1, y: 0.1 }, { x: 4.4, y: 0.1 }, { x: 0.1, y: 2.9 }, { x: 3.9, y: 2.9 }, { x: 1.7, y: 0.15 }]) {
      assert.ok(insidePolygon(p, outline), `${JSON.stringify(p)} is inside the cloud (paper unit ${unit})`);
    }
    assert.ok(!insidePolygon({ x: 8.2, y: 4.2 }, outline), 'the column is not');
  });

  it('is the same drawing when run again', async () => {
    const shape = () => useProjectStore.getState().drafts.filter((d) => d.params.revision === REVISION_STAMP).map((d) => JSON.stringify(d.shape)).sort();
    const first = shape();
    await runWhatChanged('compare', () => {}, async () => v2);
    assert.deepEqual(shape(), first);
  });
});

/** Whether `p` lies inside the closed polygon (even-odd). */
function insidePolygon(p: { x: number; y: number }, poly: readonly { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
