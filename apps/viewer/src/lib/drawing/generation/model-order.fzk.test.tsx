/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The same model gives the same drawing, whatever order its meshes came in from the geometry workers: two issues of a large model (28 sheets)
 * Tower from one build differed on 17 of 33 PDF streams (2026-12-18), fills painted in another order and overlapping lines
 * joined another way. FZK-Haus's views are cut from its meshes as loaded and with its elements in reverse, and come out the same.
 *
 * Twice over: through the app, which puts a view's meshes in the model's order before it sends them (`inModelOrder`), and
 * with the generator run directly on a view's job, which that order never reaches. Before the generator put its meshes
 * in the order of their elements itself, section s1 had 655 lines from the elements in reverse against 652, and the
 * ground plan 1563 against 1561.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult } from '@ifc-lite/geometry';
import type { ProjectView } from '@/project/types';
import { elementsReversed, meshFile, viewDrawing } from '@/test/view-drawing-harness';
import { viewCutJobs, wasmOutline } from '@/test/view-cut-jobs';
import { assertSameDrawing } from '@/test/same-drawing';
import { runGenerateJob, type GenerateJob } from './generate-job';
import { inModelOrder } from './model-order';

const FZK = new URL('../../../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const VIEWS: Exclude<ProjectView, { kind: '3d' }>[] = [
  { id: 'south', name: 'south', kind: 'elevation', direction: 'south', createdAt: 0 },
  { id: 's1', name: 's1', kind: 'section', createdAt: 0, plane: { axis: 'front', offset: -5, flipped: false }, viewDepth: 5 },
];
/** The views the generator is run on directly: the two above and the ground plan. */
const CUT_VIEWS: Exclude<ProjectView, { kind: '3d' }>[] = [
  ...VIEWS,
  { id: 'plan', name: 'ground plan', kind: 'plan', createdAt: 0, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 },
];
const timeless = (d: Drawing2D | null) => (d ? { ...d, stats: { ...d.stats, processingTimeMs: 0 } } : d);

let geometry: GeometryResult | null = null;
let jobs = new Map<string, GenerateJob>();
before(async () => {
  geometry = await meshFile(FZK);
  if (geometry) jobs = await viewCutJobs(CUT_VIEWS, geometry);
}, { timeout: 10 * 60 * 1000 });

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
      // Not `assert.deepEqual`: on two drawings that differ its message is a diff that does not end (`same-drawing.ts`).
      assertSameDrawing(reversed, loaded, `the ${view.name} view from the elements in reverse`);
    });
  }

  for (const view of CUT_VIEWS) {
    it(`is the same drawing for the ${view.name} view from the generator itself, without the app's sort`, { timeout: 10 * 60 * 1000 }, async (t) => {
      const job = jobs.get(view.id);
      if (!job) return t.skip('the FZK fixture or the wasm runtime is missing (pnpm build:wasm:fetch)');
      const reversedJob: GenerateJob = { ...job, meshes: elementsReversed(job.meshes), profiles: job.profiles && elementsReversed(job.profiles) };
      assert.notDeepEqual(reversedJob.meshes.map((m) => m.expressId), job.meshes.map((m) => m.expressId), 'the reversed job gives the meshes in another order');
      const model = timeless(await runGenerateJob(job, wasmOutline));
      const reversed = timeless(await runGenerateJob(reversedJob, wasmOutline));
      assert.ok(model && model.lines.length > 0, 'the view draws');
      assertSameDrawing(reversed, model, `the ${view.name} view from the elements in reverse`);
    });
  }
});
