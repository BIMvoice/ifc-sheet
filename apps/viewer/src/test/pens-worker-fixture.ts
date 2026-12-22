/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * For the tests of the pens worker (`components/viewer/sheets/pens-ahead.ts`): a drawing heavy enough to be merged off the
 * thread, and a worker in the test's own process that answers when the test says so, behind the hand-over a real one has.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { buffersOf } from '@bimvoice/ifcsheet/line-overlap-plan';
import { PENS_WORKER_MIN_LINES } from '@/components/viewer/sheets/pens-ahead';
import { answerPensRequest, type PensRequest, type PensWorker } from '@/components/viewer/sheets/pens-protocol';

const line = (category: 'cut' | 'projection', x0: number, y: number, x1: number, entityId: number) =>
  ({ line: { start: { x: x0, y }, end: { x: x1, y } }, category, visibility: 'visible', entityId, ifcType: 'IfcWall', modelIndex: 0, depth: 0 });

/**
 * A drawing of `count` lines, new objects every call (the merge and the pens are kept per lines array). Seen lines 5 cm apart,
 * and at every fiftieth a cut line with a seen line half on it, so the merge has something to take away: pens made without it
 * would hold more ink. `shift` moves it, to tell one drawing's pens from another's.
 */
export function heavyDrawing(shift = 0, count = PENS_WORKER_MIN_LINES + 2000): Drawing2D {
  const lines: ReturnType<typeof line>[] = [];
  for (let i = 0; lines.length < count; i++) {
    const y = shift + i * 0.05;
    lines.push(line('projection', shift, y, shift + 0.5, 2));
    if (i % 50 === 0) lines.push(line('cut', 1, y, 2, 1), line('projection', 1.5, y, 2.5, 2));
  }
  const top = shift + lines.length * 0.05;
  return {
    config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 5, includeHiddenLines: false, creaseAngle: 30, scale: 100 },
    lines, cutPolygons: [], projectionPolygons: [],
    bounds: { min: { x: 0, y: 0 }, max: { x: 3, y: top } },
    stats: { cutLineCount: 0, projectionLineCount: lines.length, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 0, totalTriangles: 0, processingTimeMs: 0 },
  } as unknown as Drawing2D;
}

export interface HeldWorker {
  worker: PensWorker;
  /** The requests received, in order, as a worker receives them: the sender's arrays handed over. */
  posts: PensRequest[];
  terminated: () => boolean;
  /** The engine's answer to request `index`, handed back as a worker's is. Call it inside `act`. */
  answer(index: number): void;
  /** The worker dies, as on a script error. */
  crash(): void;
}

/** A worker that answers only when told to. */
export function heldWorker(): HeldWorker {
  const posts: PensRequest[] = [];
  let terminated = false;
  const worker: PensWorker = {
    onmessage: null, onerror: null,
    terminate: () => { terminated = true; },
    postMessage: (message, transfer) => { posts.push(structuredClone(message, { transfer })); },
  };
  return {
    worker, posts, terminated: () => terminated,
    answer(index) {
      const reply = answerPensRequest(posts[index]);
      worker.onmessage?.({ data: structuredClone(reply, { transfer: 'plan' in reply ? buffersOf(reply.plan) : [] }) });
    },
    crash: () => worker.onerror?.({ message: 'the worker script failed' }),
  };
}
