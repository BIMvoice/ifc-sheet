/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #973 and #974: the outline under a revision cloud. The union of boxes as an orthogonal polygon, and what dragging a
 * corner or a whole edge of it does to the cloud, through the session (`applyGripMove`, one undo step).
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, useProjectStore } from '@/project/project-store';
import { cloudDraft } from '@/whatchanged/cloud';
import { CLOUD_OUTLINE_PARAM, cloudOutlineOf, moveOutlineGrip, scallopRing, unionOutline } from './cloud-outline';
import { clearDraftHistory, commitDrafts, undoDrafts } from './draft-store';
import { applyGripMove } from './grip-edit';
import { gripsOf } from './grips';
import type { DraftEntity, Pt } from './types';

const area = (pts: readonly Pt[]) => pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + (p.x * q.y - q.x * p.y); }, 0) / 2;
const bounds = (pts: readonly Pt[]) => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });

describe('the outline of boxes that lie together (#973)', () => {
  it('is one corner-to-corner rectangle for two boxes that make a rectangle', () => {
    const out = unionOutline([{ x0: 0, y0: 0, x1: 2, y1: 1 }, { x0: 2, y0: 0, x1: 4, y1: 1 }]);
    assert.equal(out.length, 4);
    assert.equal(area(out), 4);
  });

  it('is an L of six corners, counter-clockwise, for a wall with its room below', () => {
    const out = unionOutline([{ x0: 0, y0: 0, x1: 4, y1: 1 }, { x0: 0, y0: 1, x1: 1.5, y1: 3 }]);
    assert.equal(out.length, 6);
    assert.equal(area(out), 4 + 3);
  });

  it('goes round a hole instead of following it', () => {
    const ring = [{ x0: 0, y0: 0, x1: 3, y1: 1 }, { x0: 0, y0: 2, x1: 3, y1: 3 }, { x0: 0, y0: 0, x1: 1, y1: 3 }, { x0: 2, y0: 0, x1: 3, y1: 3 }];
    const out = unionOutline(ring);
    assert.equal(out.length, 4);
    assert.equal(area(out), 9);
  });

  it('is the same outline for the same boxes in any order', () => {
    const boxes = [{ x0: 0, y0: 0, x1: 4, y1: 1 }, { x0: 0, y0: 1, x1: 1.5, y1: 3 }, { x0: 1, y0: 0.5, x1: 2, y1: 2 }];
    assert.deepEqual(scallopRing(unionOutline(boxes), 0.2), scallopRing(unionOutline([...boxes].reverse()), 0.2));
  });
});

describe('moving a corner or an edge of the outline (#974)', () => {
  const rect = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];

  it('moves both corners of an edge across the edge, the neighbouring edges keeping their direction', () => {
    // Edge 0 is the lower edge (corner 0 to corner 1): dragged to y = -1, and sideways too, which it ignores.
    assert.deepEqual(moveOutlineGrip(rect, 'e0', { x: 3, y: -1 }), [{ x: 0, y: -1 }, { x: 4, y: -1 }, { x: 4, y: 2 }, { x: 0, y: 2 }]);
    assert.deepEqual(moveOutlineGrip(rect, 'e1', { x: 6, y: 1 }), [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 2 }, { x: 0, y: 2 }]);
  });

  it('resizes a rectangle when one of its corners moves, and moves a corner of a slanted outline alone', () => {
    assert.deepEqual(moveOutlineGrip(rect, 'o2', { x: 5, y: 3 }), [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 3 }, { x: 0, y: 3 }]);
    const slanted = [{ x: 0, y: 0 }, { x: 4, y: 1 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
    assert.deepEqual(moveOutlineGrip(slanted, 'o1', { x: 5, y: 1 }), [{ x: 0, y: 0 }, { x: 5, y: 1 }, { x: 4, y: 2 }, { x: 0, y: 2 }]);
  });

  it('gives the outline back for a key that is not a grip', () => {
    assert.deepEqual(moveOutlineGrip(rect, 'pt3', { x: 9, y: 9 }), rect);
    assert.deepEqual(moveOutlineGrip(rect, 'e9', { x: 9, y: 9 }), rect);
  });
});

describe('a revision cloud in the session (#974)', () => {
  const find = (id: string): DraftEntity => useProjectStore.getState().drafts.find((d) => d.id === id)!;
  let cloud: DraftEntity;

  beforeEach(() => {
    resetProject();
    clearDraftHistory();
    cloud = cloudDraft('v1', { x0: 0, y0: 0, x1: 4, y1: 2 }, 0.1, { revision: 'whatchanged' });
    commitDrafts([cloud]);
    clearDraftHistory();
  });

  it('has a grip on each corner and on the middle of each edge, not on every scallop point', () => {
    const grips = gripsOf(cloud.id, cloud.shape, cloud.params);
    assert.deepEqual(grips.map((g) => g.key), ['o0', 'o1', 'o2', 'o3', 'e0', 'e1', 'e2', 'e3']);
    assert.deepEqual(grips.find((g) => g.key === 'e0')?.at, { x: 2, y: 0 });
    assert.ok(cloud.shape.type === 'polyline' && cloud.shape.pts.length > 40, 'the scallops are many points');
  });

  it('drags the lower edge down: the outline moves, the arcs are drawn again from it, in one undo step', () => {
    const before = find(cloud.id);
    applyGripMove(before, 'e0', { x: 2, y: -1.5 });
    const after = find(cloud.id);
    assert.deepEqual(cloudOutlineOf(after.params)?.outline, [{ x: 0, y: -1.5 }, { x: 4, y: -1.5 }, { x: 4, y: 2 }, { x: 0, y: 2 }]);
    assert.ok(after.shape.type === 'polyline' && before.shape.type === 'polyline');
    const grown = bounds(after.shape.pts), was = bounds(before.shape.pts);
    // The top stays where it was and the sides stay on their lines (their scallops are fitted to their new length); the bottom went down by the drag.
    assert.ok(Math.abs(grown.y1 - was.y1) < 1e-9 && Math.abs(grown.x0 - was.x0) < 0.02 && Math.abs(grown.x1 - was.x1) < 0.02);
    assert.ok(Math.abs(was.y0 - grown.y0 - 1.5) < 1e-9, `${was.y0} -> ${grown.y0}`);
    assert.deepEqual(after.shape.pts, scallopRing(cloudOutlineOf(after.params)!.outline, 0.2));
    assert.ok(undoDrafts(), 'one undo');
    assert.deepEqual(find(cloud.id), before, 'shape and outline are back together');
    assert.equal(undoDrafts(), false, 'and it was the only step');
  });

  it('keeps a cloud made before the outline was kept as it was: a grip on each point, moved one at a time', () => {
    const { [CLOUD_OUTLINE_PARAM]: _outline, cloudRadius: _radius, ...old } = cloud.params;
    const plain: DraftEntity = { ...cloud, id: 'old', params: old };
    commitDrafts([cloud, plain]);
    assert.ok(plain.shape.type === 'polyline');
    const grips = gripsOf(plain.id, plain.shape, plain.params);
    assert.equal(grips.length, plain.shape.pts.length);
    assert.ok(grips.every((g) => /^pt\d+$/.test(g.key)));
    applyGripMove(find('old'), 'pt0', { x: -1, y: -1 });
    assert.deepEqual((find('old').shape as { pts: Pt[] }).pts[0], { x: -1, y: -1 });
    assert.equal(cloudOutlineOf(find('old').params), null);
  });
});
