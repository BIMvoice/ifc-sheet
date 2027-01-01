/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Waiting for a sheet's pens before its paper is read. Whatever writes, prints or pictures a sheet reads the paper as drawn,
 * and a viewport whose heavy view is still with the pens worker is marked `data-pens-pending` and holds none of that view's
 * lines yet (`usePensAhead.ts`). `pensOnPaper` is the one wait every reader goes through: the export buttons of a sheet on
 * screen and the print of a stepped-into sheet (`whenPensDrawn`), the print preview, a comment's picture for BCF
 * (`review/snapshot.ts`) and the issue (`issue/capture.ts`).
 *
 * A door or window schedule whose cards still wait for the views cut from the model is marked `data-views-pending`
 * (`useElementViews.ts`) and waited for the same way; those are cut on the page already, so there is nothing to merge.
 *
 * With none waiting, the usual case, there is nothing to wait for. Otherwise the worker is given `workerMs` (none, for a
 * button the person just pressed), then the page merges what is still out (`mergePendingNow`) and the paper is given `hereMs`
 * to draw from it. A paper that still has a viewport waiting after that is not read: the file would lack that view's lines.
 */

import { toast } from '@/components/ui/toast';
import { resolve } from '@/i18n/registry';
import { mergePendingNow } from './pens-ahead';

/** How long the paper may take to draw its pens once the page has merged them, before the reading is given up on. */
const PENS_ON_PAPER_MS = 5_000;
/** How often the paper is looked at while it is waited for. */
const LOOK_MS = 30;

/** The paper, or how to find it: an issue's paper is looked up each time, as the sheet may be drawn again while it is waited for. */
type Paper = Element | null | (() => Element | null);

interface PensOnPaperOptions {
  /** How long the pens worker is waited for before the page merges what is still out; default none. */
  workerMs?: number;
  /** How long the paper may then take to draw its pens; default 5 s. */
  hereMs?: number;
  /** Stops the wait (a Cancel): the answer is then false. */
  signal?: AbortSignal;
}

/** Whether a viewport of the paper still waits for its view's lines, or a schedule for its views. A paper that is not there has none waiting. */
export function pensPending(paper: Paper): boolean {
  const svg = typeof paper === 'function' ? paper() : paper;
  return svg !== null && svg.querySelector('[data-pens-pending], [data-views-pending]') !== null;
}

/** Waits `ms`, or less when `signal` is aborted. */
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((r) => {
  if (signal?.aborted) return r();
  const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); r(); };
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', done, { once: true });
});

/** Whether the paper's marks cleared within `ms`, not stopped. */
async function cleared(paper: Paper, ms: number, signal?: AbortSignal): Promise<boolean> {
  const end = Date.now() + ms;
  while (pensPending(paper)) {
    if (signal?.aborted || Date.now() >= end) return false;
    await sleep(LOOK_MS, signal);
  }
  return true;
}

/**
 * Whether every viewport of the paper has its pens, waited for as the header says. True: the paper can be read. False: a
 * mark did not clear in time, or the wait was stopped; the paper must not be read.
 */
export async function pensOnPaper(paper: Paper, options: PensOnPaperOptions = {}): Promise<boolean> {
  const { workerMs = 0, hereMs = PENS_ON_PAPER_MS, signal } = options;
  if (!pensPending(paper)) return true;
  if (workerMs > 0 && await cleared(paper, workerMs, signal)) return true;
  if (signal?.aborted) return false;
  mergePendingNow();
  return cleared(paper, hereMs, signal);
}

/** What is exported of a sheet on screen. */
export type PaperExport = 'svg' | 'print' | 'dxf';

/** The exports of each paper that are waiting for its pens: a second press of the same button meanwhile is not a second file. */
const awaited = new WeakMap<Element, Set<PaperExport>>();

/**
 * Runs an export of the sheet on screen once its pens are drawn. With no viewport waiting `run` is called here and now, in the
 * click's own turn (a print needs that); otherwise after `pensOnPaper`, and where that fails nothing is written and the person is told.
 * While an export of a paper waits, the same export asked again is ignored: one click gives one file. Another kind (a print
 * pressed while the SVG waits) is not: it waits too, and runs. An export is free again once it has run or been given up on.
 */
export function whenPensDrawn(paper: SVGSVGElement, kind: PaperExport, run: () => void, ms = PENS_ON_PAPER_MS): void {
  const waiting = awaited.get(paper) ?? new Set<PaperExport>();
  if (waiting.has(kind)) return;
  if (!pensPending(paper)) {
    run();
    return;
  }
  waiting.add(kind);
  awaited.set(paper, waiting);
  void pensOnPaper(paper, { hereMs: ms }).then((drawn) => {
    waiting.delete(kind);
    if (drawn) run();
    else toast.error(resolve('sheets.pensNotReady'), 'pens-not-ready');
  });
}
