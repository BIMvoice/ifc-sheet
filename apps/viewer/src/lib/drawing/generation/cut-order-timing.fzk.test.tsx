/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A measurement, not a check that runs with the suite: how long the cut of a view takes from FZK-Haus's meshes in the
 * model's order and from its elements in reverse, stage by stage. It runs only with `CUT_ORDER_TIMING=1`:
 *
 *   cd apps/viewer && CUT_ORDER_TIMING=1 TEST_PATTERN='cut-order-timing' pnpm test
 *
 * Why: FZK-Haus's views compared between the two orders once ran for over a quarter of an hour against about a minute
 * (2026-12-18, before the meshes were put in the model's order, #1133). Each view's job is taken as the app makes it
 * (its plane, its bands, its options, its profiles: what the hook sends the generation worker), then
 * `runGenerateJob` is run on it directly, because the hook now sorts the meshes and a reversed input never reaches the
 * generator through it. The times are printed per stage of `Drawing2DGenerator.generate` (cutting, polygons, edges,
 * hidden, merging), with how the two drawings differ.
 *
 * It also measures the other place that quarter of an hour can have gone: `assert.deepEqual` failing on two drawings
 * (`@/test/same-drawing`). It is timed on the first 25, 50 and 100 lines of a drawing against the same lines in
 * reverse, never on a whole drawing, and the size of a whole drawing's printed text is printed with what the diff of
 * two such texts would hold.
 */

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult } from '@ifc-lite/geometry';
import * as IfcWasm from '@ifc-lite/wasm';
import type { MeshOutline2dFn } from '@/hooks/meshOutlineProvider';
import type { ProjectView } from '@/project/types';
import { elementsReversed, meshFile, viewDrawing } from '@/test/view-drawing-harness';
import { drawingDifference } from '@/test/same-drawing';
import { __setGenerationWorkerFactoryForTest, type GenerationWorker } from './client';
import { __setOutlineLoaderForTest, handle, type GenerationRequest } from './drawing-generation.worker';
import { runGenerateJob, type GenerateJob } from './generate-job';

const ON = process.env.CUT_ORDER_TIMING === '1';
/** Far past the suite's two minutes a test: a slow order is what this is here to show, not to cut short. */
const LONG = 2 * 60 * 60 * 1000;
/** Times each order is cut, in turn; the least time of each is compared. */
const ROUNDS = Math.max(1, Number(process.env.CUT_ORDER_ROUNDS) || 1);

const FZK = new URL('../../../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const VIEWS: Exclude<ProjectView, { kind: '3d' }>[] = [
  { id: 'south', name: 'south elevation', kind: 'elevation', direction: 'south', createdAt: 0 },
  { id: 's1', name: 'section s1', kind: 'section', createdAt: 0, plane: { axis: 'front', offset: -5, flipped: false }, viewDepth: 5 },
  { id: 'plan', name: 'ground plan', kind: 'plan', createdAt: 0, level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 },
];

type GenerateRequest = Extract<GenerationRequest, { type: 'generate' }>;

/** The worker's real handler in this realm, keeping every job it is sent. */
function recordingWorker(sent: GenerateRequest[]): GenerationWorker {
  const worker: GenerationWorker = {
    onmessage: null,
    onerror: null,
    postMessage(message, transfer) {
      const data = structuredClone(message, { transfer: transfer ?? [] });
      if (data.type === 'generate') sent.push(data);
      void handle(data, (reply) => {
        const copy = structuredClone(reply);
        queueMicrotask(() => worker.onmessage?.({ data: copy }));
      });
    },
    terminate() {},
  };
  return worker;
}

const STAGES = ['cutting', 'polygons', 'edges', 'hidden', 'merging'] as const;
interface Timed { drawing: Drawing2D; total: number; stages: Record<string, number> }

/** One run of the generator on `job`, with the time between each stage's start and end as it reports them. */
async function timed(job: GenerateJob, outline: MeshOutline2dFn | undefined): Promise<Timed> {
  const began: Record<string, number> = {};
  const stages: Record<string, number> = {};
  const started = performance.now();
  const drawing = await runGenerateJob(job, outline, (stage, progress) => {
    if (progress === 0) began[stage] = performance.now();
    else if (progress === 1 && began[stage] !== undefined) stages[stage] = performance.now() - began[stage];
  });
  return { drawing, total: performance.now() - started, stages };
}

const ms = (value: number | undefined): string => (value === undefined ? '-' : `${Math.round(value)}`);
const row = (label: string, run: Timed): string =>
  `[cut-order] ${label}: ${ms(run.total)} ms (${STAGES.map((s) => `${s} ${ms(run.stages[s])}`).join(', ')}); ${run.drawing.lines.length} lines, ${run.drawing.cutPolygons.length} cut faces`;
const timeless = (d: Drawing2D): Drawing2D => ({ ...d, stats: { ...d.stats, processingTimeMs: 0 } });

/** How long `assert.deepEqual` takes to fail on `a` against `b`, ms. */
function failingDeepEqualMs(a: unknown, b: unknown): number {
  const started = performance.now();
  try {
    assert.deepEqual(a, b);
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
  }
  return performance.now() - started;
}

/** The lines of text Node's assertion prints `value` as before it diffs two of them (its `inspect` options). */
const printedLines = (value: unknown): number =>
  inspect(value, { compact: false, customInspect: false, depth: 1000, maxArrayLength: Infinity, sorted: true, getters: true, breakLength: Infinity }).split('\n').length;

describe('the time a view takes to cut, by the order of its meshes', { skip: ON ? false : 'a measurement: set CUT_ORDER_TIMING=1' }, () => {
  let geometry: GeometryResult | null = null;
  const jobs = new Map<string, GenerateJob>();
  const outline = (IfcWasm as unknown as { meshOutline2d?: MeshOutline2dFn }).meshOutline2d;

  before(async () => {
    if (!ON) return;
    geometry = await meshFile(FZK);
    if (!geometry) return;
    // Each view's job, as the hook hands it to the worker: the pack is the model's meshes, the job the positions of its own.
    const sent: GenerateRequest[] = [];
    __setOutlineLoaderForTest(async () => outline);
    __setGenerationWorkerFactoryForTest(() => recordingWorker(sent));
    try {
      for (const view of VIEWS) {
        const had = sent.length;
        await viewDrawing(view, geometry);
        const job = sent[had];
        assert.ok(job && sent.length === had + 1, `${view.name}: one job reaches the worker`);
        const all = geometry.meshes;
        jobs.set(view.id, { meshes: Array.from(job.meshIndices, (i) => all[i]), config: job.config, options: job.options, profiles: job.profiles });
      }
    } finally {
      __setGenerationWorkerFactoryForTest(null);
      __setOutlineLoaderForTest(null);
    }
  }, { timeout: LONG });

  after(() => { jobs.clear(); geometry = null; });

  for (const view of VIEWS) {
    it(`${view.name}: the model's order against its elements in reverse`, { timeout: LONG }, async (t) => {
      const job = jobs.get(view.id);
      if (!job) return t.skip('the FZK fixture or the wasm runtime is missing (pnpm build:wasm:fetch)');
      const reversedJob: GenerateJob = { ...job, meshes: elementsReversed(job.meshes) };
      console.log(`[cut-order] ${view.name}: ${job.meshes.length} meshes, ${job.profiles?.length ?? 0} profiles`);
      let model: Timed | null = null, reversed: Timed | null = null;
      for (let round = 0; round < ROUNDS; round++) {
        const m = await timed(job, outline);
        console.log(row(`${view.name}, model order, round ${round + 1}`, m));
        const r = await timed(reversedJob, outline);
        console.log(row(`${view.name}, reversed, round ${round + 1}`, r));
        if (!model || m.total < model.total) model = m;
        if (!reversed || r.total < reversed.total) reversed = r;
      }
      assert.ok(model && reversed);
      console.log(`[cut-order] ${view.name}: reversed takes ${(reversed.total / model.total).toFixed(2)} times the model's order`);
      console.log(`[cut-order] ${view.name}: reversed against model order: ${drawingDifference(timeless(reversed.drawing), timeless(model.drawing)) ?? 'the same drawing'}`);

      // The other suspect: what a failed `assert.deepEqual` of two such drawings costs. On a few lines only.
      const { lines } = model.drawing;
      for (const n of [25, 50, 100]) {
        if (lines.length < n) break;
        const some = lines.slice(0, n);
        console.log(`[cut-order] ${view.name}: assert.deepEqual failing on ${n} lines against the same in reverse: ${ms(failingDeepEqualMs([...some].reverse(), some))} ms`);
      }
      const text = printedLines(timeless(model.drawing)) + printedLines(timeless(reversed.drawing));
      console.log(`[cut-order] ${view.name}: the two drawings print as ${text} lines of text; Node's diff keeps ${2 * text + 1} numbers for each line that differs, ${((8 * (2 * text + 1) * text) / 2 ** 30).toFixed(1)} GB if all do`);

      // The cut itself must not have a slow order: within a few times the model's order, with room for a cold start.
      assert.ok(reversed.total <= 5 * model.total + 5000, `${view.name}: reversed took ${ms(reversed.total)} ms against ${ms(model.total)} ms`);
    });
  }
});
