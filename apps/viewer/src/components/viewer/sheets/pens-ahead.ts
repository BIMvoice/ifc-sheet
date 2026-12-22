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
 * A small view is merged on the page as before (`PENS_WORKER_MIN_LINES`). So is one the worker lets down, the same pens, later:
 * a worker that dies, answers with an error or does not answer in time (`PENS_WORKER_TIMEOUT_MS`) has that one merge done on the
 * page and is terminated, and the next merge, with those already waiting, goes to a fresh worker. One slow drawing does not cost
 * the session its worker; `PENS_WORKER_FAILURES` such failures in a row, with no answer between them, do, and so at once does a
 * worker that cannot be started at all. From then on every merge is done on the page.
 */

import { hasMergedLines, mergeAhead, type MergeAhead, type StyleItem, type ViewStyler } from '@bimvoice/ifcsheet';
import { buffersOf, overlapPlan } from '@bimvoice/ifcsheet/line-overlap-plan';
import type { PensWorker } from './pens-protocol';

/** A view of fewer lines is merged on the page: about 50 ms at most, and its sheet draws in one go, with nothing to wait for. */
export const PENS_WORKER_MIN_LINES = 25_000;
/** How long the worker may take over one view before that view's merge is done on the page and the worker replaced. */
export const PENS_WORKER_TIMEOUT_MS = 10_000;
/** How many merges in a row the worker may fail (no answer in time, an error, a crash) before the session does without it. */
export const PENS_WORKER_FAILURES = 3;

interface Job { id: number; ahead: MergeAhead; done: () => void }

let makeWorker: (() => PensWorker) | null = typeof Worker === 'undefined'
  ? null
  : () => new Worker(new URL('./pens.worker.ts', import.meta.url), { type: 'module' }) as unknown as PensWorker;
let timeoutMs = PENS_WORKER_TIMEOUT_MS;
let worker: PensWorker | null = null;
/** The session does without the worker: it could not start, or failed too often in a row. The merges are done on the page. */
let off = false;
/** The merges the worker has failed since its last answer. */
let failures = 0;
let nextId = 1;
/** The merge the worker is on, and those waiting for it: one at a time, so each has the whole of the time allowed. */
let current: Job | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const queue: Job[] = [];
/** The merges asked for and not yet in, so two sheets showing one view ask once. */
const asked = new WeakMap<readonly StyleItem[], WeakMap<ViewStyler, Promise<void>>>();

/** Whether these lines' merge goes to the worker: a heavy view, where a worker can run and the session has not given it up. */
export function mergesOffThread(lines: readonly StyleItem[]): boolean {
  return lines.length >= PENS_WORKER_MIN_LINES && makeWorker !== null && !off;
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

/**
 * A view answered from the page, whatever becomes of its merge. One whose merge fails here is answered unmerged: its pens then merge
 * in its render, where the failure shows on that view as it did before the worker, and the views behind it are not left waiting.
 */
function answerHere(job: Job): void {
  try {
    mergeHere(job);
  } catch (err) {
    console.error('[sheets] merging a view\'s lines on the page failed', err);
  } finally {
    job.done();
  }
}

/** No worker can be started: the session does without one, and what was waiting for it is merged on the page. */
function cannotStart(why: unknown): void {
  console.warn('[sheets] the pens worker could not start; lines are merged on the page', why);
  off = true;
  mergePendingNow();
}

/**
 * The worker failed the merge it was on (no answer in time, an error, a crash): that merge is done on the page and the worker let
 * go. Those waiting behind it go to a fresh worker, unless this was one failure too many in a row: then the page does them too.
 */
function failed(why: unknown): void {
  const job = current;
  current = null;
  dropWorker();
  failures++;
  off = failures >= PENS_WORKER_FAILURES;
  console.warn(`[sheets] the pens worker failed (${failures} in a row); ${off ? 'lines are merged on the page from now on' : 'this view\'s lines are merged on the page'}`, why);
  if (job) answerHere(job);
  if (off) mergePendingNow();
  else next();
}

/**
 * Merges on the page, now, every view still waiting for the worker: whatever reads a sheet's paper and has waited long enough for
 * its pens draws the sheet from these (`pens-on-paper.ts`). The worker's late answers to them are dropped.
 */
export function mergePendingNow(): void {
  clearTimeout(timer);
  // The worker may still be working on the merge taken from it: it is let go (no failure counted), or the next merge would wait
  // behind that work and could run out of its time allowed for it.
  if (current) dropWorker();
  const jobs = [...(current ? [current] : []), ...queue.splice(0)];
  current = null;
  for (const job of jobs) answerHere(job);
}

function start(): PensWorker {
  const made = makeWorker!();
  made.onmessage = ({ data }) => {
    // An answer to a merge no longer waited for (it was done on the page meanwhile) is dropped.
    if (!current || data.id !== current.id) return;
    if (!('plan' in data)) return failed(data.error);
    try {
      current.ahead.prime(data.plan);
    } catch (err) {
      return failed(err);
    }
    clearTimeout(timer);
    failures = 0;
    const job = current;
    current = null;
    job.done();
    next();
  };
  made.onerror = (event) => failed(event.message ?? 'worker error');
  return made;
}

function next(): void {
  if (current || !queue.length) return;
  if (!worker) {
    try {
      worker = start();
    } catch (err) {
      cannotStart(err);
      return;
    }
  }
  const job = queue.shift()!;
  let packed: ReturnType<MergeAhead['pack']>;
  try {
    packed = job.ahead.pack();
  } catch {
    // Lines that cannot be packed are no fault of the worker's: the view is answered from the page, where the failure is said.
    answerHere(job);
    next();
    return;
  }
  current = job;
  try {
    timer = setTimeout(() => failed(`no answer in ${timeoutMs} ms`), timeoutMs);
    worker.postMessage({ id: job.id, packed }, buffersOf(packed));
  } catch (err) {
    failed(err);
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
  if (makeWorker === null || off) {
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
 * For tests: replace how a worker is made (`null` = none can run) and how long it is waited for. Starts from a session that has
 * its worker and no failure counted; returns the way back, which merges what is still waiting.
 */
export function setPensWorkerForTests(factory: (() => PensWorker) | null, options: { timeoutMs?: number } = {}): () => void {
  const before = { makeWorker, timeoutMs };
  const reset = () => { mergePendingNow(); dropWorker(); off = false; failures = 0; };
  reset();
  makeWorker = factory;
  timeoutMs = options.timeoutMs ?? PENS_WORKER_TIMEOUT_MS;
  return () => { reset(); makeWorker = before.makeWorker; timeoutMs = before.timeoutMs; };
}
