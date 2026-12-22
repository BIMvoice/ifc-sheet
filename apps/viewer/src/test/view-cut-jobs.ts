/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Test-only: the job the app hands the generation worker for a view (its plane, its bands, its options, its meshes and
 * profiles), so a test can run the generator on it directly (`runGenerateJob`). The hook puts a view's meshes in the
 * model's order before it sends them (#1133), so meshes in another order never reach the generator through
 * `viewDrawing`; through a job they do.
 */

import assert from 'node:assert/strict';
import type { GeometryResult } from '@ifc-lite/geometry';
import * as IfcWasm from '@ifc-lite/wasm';
import type { MeshOutline2dFn } from '@/hooks/meshOutlineProvider';
import { __setGenerationWorkerFactoryForTest, type GenerationWorker } from '@/lib/drawing/generation/client';
import { __setOutlineLoaderForTest, handle, type GenerationRequest } from '@/lib/drawing/generation/drawing-generation.worker';
import type { GenerateJob } from '@/lib/drawing/generation/generate-job';
import type { ProjectView } from '@/project/types';
import { viewDrawing } from '@/test/view-drawing-harness';

type GenerateRequest = Extract<GenerationRequest, { type: 'generate' }>;

/** The outline binding of the wasm runtime the tests load, as the worker would load it. */
export const wasmOutline = (IfcWasm as unknown as { meshOutline2d?: MeshOutline2dFn }).meshOutline2d;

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

type CutView = Exclude<ProjectView, { kind: '3d' }>;

/**
 * Each view's job, by view id, as the hook hands it to the worker: the pack is the model's meshes, the job the positions of its own.
 * `draw` opens a view (`viewDrawing`); a caller gives its own to open it with more than the meshes (the data store, the levels).
 */
export async function viewCutJobs(views: readonly CutView[], geometry: GeometryResult, draw: (view: CutView) => Promise<unknown> = (view) => viewDrawing(view, geometry)): Promise<Map<string, GenerateJob>> {
  const jobs = new Map<string, GenerateJob>();
  const sent: GenerateRequest[] = [];
  __setOutlineLoaderForTest(async () => wasmOutline);
  __setGenerationWorkerFactoryForTest(() => recordingWorker(sent));
  try {
    for (const view of views) {
      const had = sent.length;
      await draw(view);
      const job = sent[had];
      assert.ok(job && sent.length === had + 1, `${view.name}: one job reaches the worker`);
      const all = geometry.meshes;
      jobs.set(view.id, { meshes: Array.from(job.meshIndices, (i) => all[i]), config: job.config, options: job.options, profiles: job.profiles });
    }
  } finally {
    __setGenerationWorkerFactoryForTest(null);
    __setOutlineLoaderForTest(null);
  }
  return jobs;
}
