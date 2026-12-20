/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The same model gives the same drawing, whatever order its meshes came in from the geometry workers: two issues of Holter
 * Tower from one build differed on 17 of 33 PDF streams (2026-12-18), fills painted in another order and overlapping lines
 * joined another way. FZK-Haus's views are cut from its meshes as loaded and with its elements in reverse, and come out the same.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult } from '@ifc-lite/geometry';
import type { ProjectView } from '@/project/types';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';
import { inModelOrder } from './model-order';

const FZK = new URL('../../../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const VIEWS: Exclude<ProjectView, { kind: '3d' }>[] = [
  { id: 'south', name: 'south', kind: 'elevation', direction: 'south', createdAt: 0 },
  { id: 's1', name: 's1', kind: 'section', createdAt: 0, plane: { axis: 'front', offset: -5, flipped: false }, viewDepth: 5 },
];
/** The elements in reverse, each one's submeshes in the order its one geometry job made them (as the workers deliver them). */
function elementsReversed(meshes: GeometryResult['meshes']): GeometryResult['meshes'] {
  const byElement = new Map<string, GeometryResult['meshes']>();
  for (const m of meshes) {
    const key = `${m.modelIndex ?? 0}:${m.expressId}`;
    const list = byElement.get(key) ?? [];
    list.push(m);
    byElement.set(key, list);
  }
  return [...byElement.values()].reverse().flat();
}
const timeless = (d: Drawing2D | null) => (d ? { ...d, stats: { ...d.stats, processingTimeMs: 0 } } : d);

let geometry: GeometryResult | null = null;
before(async () => { geometry = await meshFile(FZK); });

describe('a drawing from meshes in another order', () => {
  it('puts items in the model order, keeping an element\'s own items in theirs', () => {
    const items = [{ expressId: 9, k: 'a' }, { expressId: 3, modelIndex: 1, k: 'b' }, { expressId: 3, k: 'c' }, { expressId: 9, k: 'd' }, { expressId: 3, k: 'e' }];
    assert.deepEqual(inModelOrder(items).map((i) => i.k), ['c', 'e', 'a', 'd', 'b']);
    assert.deepEqual(inModelOrder([...items].reverse()).map((i) => i.k), ['e', 'c', 'd', 'a', 'b']);
  });

  for (const view of VIEWS) {
    it(`is the same drawing for the ${view.name} view`, async (t) => {
      if (!geometry) return t.skip('the FZK fixture or the wasm runtime is missing (pnpm build:wasm:fetch)');
      const loaded = timeless(await viewDrawing(view, geometry));
      const reversed = timeless(await viewDrawing(view, { ...geometry, meshes: elementsReversed(geometry.meshes) }));
      assert.ok(loaded && loaded.lines.length > 0, 'the view draws');
      assert.deepEqual(reversed, loaded);
    });
  }
});
