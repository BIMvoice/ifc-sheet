/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TRIM and EXTEND show what a click would do before it is made (docs/contributing/ux-principles.md, "Instant feedback";
 * the Wall audit of 2026-12-17): under the cursor, dashed, the piece a click takes away, or the line as a click
 * lengthens it. The preview is checked against what the click then does, so the two cannot drift.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { newDraft } from '../draft-store';
import { useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import type { DraftEntity, DraftShape, Pt } from '../types';
import { extendCommand, trimCommand } from './edit';
import type { DraftContext } from './types';

const line = (a: Pt, b: Pt): DraftShape => ({ type: 'line', a, b });

function setup(target: DraftShape, ...others: DraftShape[]): { ctx: DraftContext; entity: DraftEntity } {
  const entity = newDraft('v', '0', target, {});
  const rest = others.map((s) => newDraft('v', '0', s, {}));
  useProjectStore.setState({ views: [{ id: 'v', kind: 'plan' } as unknown as ProjectView], drafts: [entity, ...rest], dirty: false });
  const ctx = {
    viewId: 'v', layerId: '0',
    entities: () => useProjectStore.getState().drafts,
    referenceShapes: () => [],
    say: () => {},
  } as unknown as DraftContext;
  return { ctx, entity };
}

const lineShapes = () => useProjectStore.getState().drafts.flatMap((d) => (d.shape.type === 'line' ? [d.shape] : []));
const has = (shapes: readonly DraftShape[], s: DraftShape) => shapes.some((x) => JSON.stringify(x) === JSON.stringify(s));

describe('TRIM and EXTEND preview what a click would do', () => {
  beforeEach(() => useProjectStore.setState({ views: [], drafts: [] }));

  it('trim: dashes the piece between the two cutters under the cursor, and the click takes exactly that piece away', () => {
    const { ctx, entity } = setup(line({ x: 0, y: 0 }, { x: 10, y: 0 }), line({ x: 3, y: -1 }, { x: 3, y: 1 }), line({ x: 7, y: -1 }, { x: 7, y: 1 }));
    const tool = trimCommand.create(ctx);
    const at = { x: 5, y: 0 };
    assert.deepEqual(tool.preview?.(at, entity), [line({ x: 3, y: 0 }, { x: 7, y: 0 })], 'the middle piece goes');
    assert.deepEqual(tool.preview?.({ x: 9, y: 0 }, entity), [line({ x: 7, y: 0 }, { x: 10, y: 0 })], 'nearer the end, the end piece');
    tool.onPick?.(entity, at);
    const after = lineShapes();
    assert.ok(has(after, line({ x: 0, y: 0 }, { x: 3, y: 0 })) && has(after, line({ x: 7, y: 0 }, { x: 10, y: 0 })), 'the two outer pieces stay');
    assert.ok(!after.some((s) => s.type === 'line' && s.a.y === 0 && s.b.y === 0 && Math.min(s.a.x, s.b.x) < 5 && Math.max(s.a.x, s.b.x) > 5), 'nothing is left where the preview was');
  });

  it('extend: dashes the line as the click lengthens it to the boundary, and the click makes that line', () => {
    const { ctx, entity } = setup(line({ x: 0, y: 0 }, { x: 4, y: 0 }), line({ x: 9, y: -1 }, { x: 9, y: 1 }));
    const tool = extendCommand.create(ctx);
    const at = { x: 3.5, y: 0 };
    const shown = tool.preview?.(at, entity);
    assert.deepEqual(shown, [line({ x: 0, y: 0 }, { x: 9, y: 0 })]);
    tool.onPick?.(entity, at);
    assert.deepEqual(useProjectStore.getState().drafts.find((d) => d.id === entity.id)?.shape, shown?.[0]);
  });

  it('shows nothing with no entity under the cursor, or where a click would do nothing', () => {
    const { ctx, entity } = setup(line({ x: 0, y: 0 }, { x: 4, y: 0 }));
    assert.deepEqual(trimCommand.create(ctx).preview?.({ x: 2, y: 0 }, null), []);
    assert.deepEqual(trimCommand.create(ctx).preview?.({ x: 2, y: 0 }, entity), [], 'no cutter: nothing to trim');
    assert.deepEqual(extendCommand.create(ctx).preview?.({ x: 3, y: 0 }, entity), [], 'no boundary: nothing to extend to');
  });
});
