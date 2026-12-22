/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A heavy view's line merge, off the main thread. A sheet's pens are grouped from its view's lines with every segment drawn
 * once (the engine's `penGroups`), and that merge is the one long task left in drawing a sheet: a quarter of a second for a
 * large model's heaviest views, 1.8 s of a 28-sheet issue, the page standing still for each.
 *
 * The lines are styled here and packed into typed arrays (`mergeAhead`), the arrays handed to `pens.worker.ts`, and the plan
 * that comes back is kept where the engine's pens look for their merge. The worker runs the engine's own numeric core
 * (`overlapPlan`), the one the merge on the page runs, so the pens are the same wherever the merge was done.
 *
 * A small view is merged on the page as before (`PENS_WORKER_MIN_LINES`). A worker that cannot start, fails, or does not answer
 * in time (`PENS_WORKER_TIMEOUT_MS`) leaves the merge to the page too, for the rest of the session: the same pens, later.
 */

import { hasMergedLines, mergeAhead, type MergeAhead, type StyleItem, type ViewStyler } from '@bimvoice/ifcsheet';
import { buffersOf, overlapPlan } from '@bimvoice/ifcsheet/line-overlap-plan';
import type { PensWorker } from './pens-protocol';

/** A view of fewer lines is merged on the page: about 50 ms at most, and its sheet draws in one go, with nothing to wait for. */
export const PENS_WORKER_MIN_LINES = 25_000;
/** How long the worker may take over one view before its merge, and every later one, is done on the page. */
export const PENS_WORKER_TIMEOUT_MS = 10_000;

interface Job { id: number; ahead: MergeAhead; done: () => void }

let makeWorker: (() => PensWorker) | null = typeof Worker === 'undefined'
  ? null
  : () => new Worker(new URL('./pens.worker.ts', import.meta.url), { type: 'module' }) as unknown as PensWorker;
let timeoutMs = PENS_WORKER_TIMEOUT_MS;
let worker: PensWorker | null = null;
/** The worker failed once: the merges are done on the page from then on. */
let failed = false;
let nextId = 1;
/** The merge the worker is on, and those waiting for it: one at a time, so each has the whole of the time allowed. */
let current: Job | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const queue: Job[] = [];
/** The merges asked for and not yet in, so two sheets showing one view ask once. */
const asked = new WeakMap<readonly StyleItem[], WeakMap<ViewStyler, Promise<void>>>();

/** Whether these lines' merge goes to the worker: a heavy view, where a worker can run and has not failed. */
export function mergesOffThread(lines: readonly StyleItem[]): boolean {
  return lines.length >= PENS_WORKER_MIN_LINES && makeWorker !== null && !failed;
}

const mergeHere = (job: Job): void => job.ahead.prime(overlapPlan(job.ahead.pack()));

function dropWorker(): void {
  clearTimeout(timer);
  if (!worker) return;
  worker.onmessage = null;
  worker.onerror = null;
  worker.terminate();
  worker = null;
}

/** The worker is given up on: what it was asked for is merged on the page, and so is everything after. */
function fail(why: unknown): void {
  console.warn('[sheets] the pens worker failed; lines are merged on the page', why);
  failed = true;
  dropWorker();
  mergePendingNow();
}

/**
 * Merges on the page, now, every view still waiting for the worker: an issue that has waited long enough for a sheet's pens
 * draws the sheet from these (`issue/capture.ts`). The worker's late answers to them are dropped.
 */
export function mergePendingNow(): void {
  clearTimeout(timer);
  const jobs = [...(current ? [current] : []), ...queue.splice(0)];
  current = null;
  for (const job of jobs) {
    // Each view is answered whatever becomes of another's merge. One whose merge fails here is answered unmerged: its pens then merge
    // in its render, where the failure shows on that view as it did before the worker, and the views behind it are not left waiting.
    try {
      mergeHere(job);
    } catch (err) {
      console.error('[sheets] merging a view\'s lines on the page failed', err);
    } finally {
      job.done();
    }
  }
}

function start(): PensWorker {
  const made = makeWorker!();
  made.onmessage = ({ data }) => {
    // An answer to a merge no longer waited for (it was done on the page meanwhile) is dropped.
    if (!current || data.id !== current.id) return;
    if (!('plan' in data)) return fail(data.error);
    try {
      current.ahead.prime(data.plan);
    } catch (err) {
      return fail(err);
    }
    clearTimeout(timer);
    const job = current;
    current = null;
    job.done();
    next();
  };
  made.onerror = (event) => fail(event.message ?? 'worker error');
  return made;
}

function next(): void {
  if (current || !queue.length) return;
  try {
    worker ??= start();
    current = queue.shift()!;
    const packed = current.ahead.pack();
    timer = setTimeout(() => fail(`no answer in ${timeoutMs} ms`), timeoutMs);
    worker.postMessage({ id: current.id, packed }, buffersOf(packed));
  } catch (err) {
    fail(err);
  }
}

/**
 * Has `lines` merged for `styler` ahead of their pens; done when the merge is kept (`hasMergedLines`). It never fails: where
 * the worker cannot do it, the page does.
 */
export function mergeOffThread(lines: readonly StyleItem[], styler: ViewStyler): Promise<void> {
  if (hasMergedLines(lines, styler)) return Promise.resolve();
  const known = asked.get(lines)?.get(styler);
  if (known) return known;
  const ahead = mergeAhead(lines, styler);
  if (makeWorker === null || failed) {
    ahead.prime(overlapPlan(ahead.pack()));
    return Promise.resolve();
  }
  const promise = new Promise<void>((done) => { queue.push({ id: nextId++, ahead, done }); });
  let byStyler = asked.get(lines);
  if (!byStyler) asked.set(lines, (byStyler = new WeakMap()));
  byStyler.set(styler, promise);
  next();
  return promise;
}

/**
 * For tests: replace how a worker is made (`null` = none can run) and how long it is waited for. Starts from a worker that has
 * not failed; returns the way back, which merges what is still waiting.
 */
export function setPensWorkerForTests(factory: (() => PensWorker) | null, options: { timeoutMs?: number } = {}): () => void {
  const before = { makeWorker, timeoutMs };
  const reset = () => { mergePendingNow(); dropWorker(); failed = false; };
  reset();
  makeWorker = factory;
  timeoutMs = options.timeoutMs ?? PENS_WORKER_TIMEOUT_MS;
  return () => { reset(); makeWorker = before.makeWorker; timeoutMs = before.timeoutMs; };
}
