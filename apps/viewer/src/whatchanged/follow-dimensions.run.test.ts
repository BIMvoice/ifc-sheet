/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A continuous run of aligned dimensions keeps following the model (#966): the run puts an end on the foot of the clicked corner,
 * so its anchor must say where the end is, and a move of the element across the run must not tilt the run.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { resetProject, useProjectStore } from '@/project/project-store';
import { dimAlignedCommand } from '@/drafting/commands/annotate';
import type { DraftContext } from '@/drafting/commands/types';
import { clearDraftHistory } from '@/drafting/draft-store';
import type { ElementBox } from '@/drafting/dimension-anchor';
import type { Pt } from '@/drafting/types';
import { compareStates } from './compare.js';
import { followDimensions } from './follow-dimensions.js';
import { snapshotFromElements, type SnapElement } from './snapshot.js';
import { planBand } from './visibility.js';

const plane: SectionPlaneConfig = { axis: 'y', position: 1.2, flipped: false };
const band = { ...planBand('plan', 0, 1.2), plane };
const bandOf = (id: string) => (id === 'plan' ? band : undefined);
const el = (g: string, x0: number, z0: number, x1: number, z1: number): SnapElement => ({ k: g, t: 'IfcWall', n: g, d: 'd', g: `${x0},${z0}`, a:[x0, 0, z0, x1, 2.5, z1] });
/** Two walls end to end along x, 0.2 m thick. */
const A = el('A', 0, 0, 3, 0.2), B = el('B', 3, 0, 6, 0.2);
const boxes: ElementBox[] = [A, B].map((e) => ({ guid: e.k, rect: { x0: e.a![0], y0: e.a![2], x1: e.a![3], y1: e.a![5] } }));

/** The run through the real command, points snapped to the corners of the walls: the last one on the far side of the wall, 0.2 off the line. */
function run(): ReturnType<typeof useProjectStore.getState>['drafts'] {
  const ctx = {
    viewId: 'plan', layerId: '0', settings: { textHeight: 0.25, currentTextStyle: 'Standard', currentDimStyle: 'Standard', dimContinuous: true },
    entities: () => useProjectStore.getState().drafts, say: () => {},
    elementBoxesAt: (p: Pt) => boxes.filter((b) => p.x >= b.rect.x0 - 0.01 && p.x <= b.rect.x1 + 0.01 && p.y >= b.rect.y0 - 0.01 && p.y <= b.rect.y1 + 0.01),
  } as unknown as DraftContext;
  const step = dimAlignedCommand.create(ctx);
  for (const p of [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 1.5, y: -1 }, { x: 6, y: 0.2 }]) step.onPoint?.(p);
  return useProjectStore.getState().drafts;
}
const moved = (by: { x: number; z: number }) => compareStates(snapshotFromElements([A, B], 0), snapshotFromElements([A, el('B', 3 + by.x, by.z, 6 + by.x, 0.2 + by.z)], 0));
const shape = (d: { shape: unknown }) => d.shape as { a: Pt; b: Pt };

describe('a run of aligned dimensions follows the model (#966)', () => {
  beforeEach(() => { resetProject(); clearDraftHistory(); });

  it('commits the end on the run, and the clicked corner was 0.2 off it', () => {
    const drafts = run();
    assert.equal(drafts.length, 2);
    assert.deepEqual(shape(drafts[1]).b, { x: 6, y: 0 });
  });
  it('keeps the anchor of the end that is off the click, and moves the end by the element\'s shift along the run', () => {
    const out = followDimensions(run(), moved({ x: 0.5, z: 0 }), bandOf);
    assert.equal(shape(out[1]).b.x, 6.5);
    assert.equal(shape(out[1]).b.y, 0);
    assert.ok(out[1].params.anchorB, 'still anchored');
  });
  it('does not tilt the run when the element moves across it', () => {
    const out = followDimensions(run(), moved({ x: 0.5, z: 0.3 }), bandOf);
    assert.equal(shape(out[1]).b.x, 6.5);
    assert.equal(shape(out[1]).b.y, 0, 'the end stays on the run\'s line');
    assert.equal(shape(out[1]).a.y, 0);
  });
});
