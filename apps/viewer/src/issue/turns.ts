/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Turns of the event loop inside a long piece of the issue, so the page answers (a Cancel, a scroll, a repaint)
 * while it runs, and the marks a measure reads to say which piece a long task belonged to.
 */

/** Gives the page a turn of the event loop. */
export type Turn = () => Promise<void>;

/**
 * A turn of the event loop. A message, not a timer: timers set one from another wait 4 ms each, which over the
 * hundreds of slices of a large set is seconds of doing nothing.
 */
export const pageTurn: Turn = () => new Promise<void>((resolve) => {
  if (typeof MessageChannel === 'undefined') {
    setTimeout(resolve, 0);
    return;
  }
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    resolve();
  };
  channel.port2.postMessage(null);
});

/** A turn only when the last one was over `ms` ago: for work whose pieces differ a thousandfold in size. */
export function breather(ms = 50, turn: Turn = pageTurn): Turn {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < ms) return;
    await turn();
    last = performance.now();
  };
}

/** What a stopped piece of the issue rejects with: an `AbortError`, as a stopped `fetch` does. A cancel, not a failure. */
export const abortError = (): Error => new DOMException('The issue was cancelled.', 'AbortError');

/** Throws an `AbortError` once `signal` is aborted. */
export function stopIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

/** Whether `err` is a cancel (an `AbortError`), which is said as one and not as something that went wrong. */
export const isAbort = (err: unknown): boolean => typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';

/**
 * `turn`, stopped by `signal`: a Cancel arrives during a turn, so it is read right after one, and once it has
 * arrived no further turn is taken. The work that awaits it ends there, with an `AbortError`.
 */
export function stoppable(turn: Turn, signal: AbortSignal | undefined): Turn {
  if (!signal) return turn;
  return async () => {
    stopIfAborted(signal);
    await turn();
    stopIfAborted(signal);
  };
}

/** The prefix of the measures `phase` leaves on the performance timeline (`tests/e2e/issue-pdf-measure.e2e.spec.ts` reads them). */
export const PHASE_PREFIX = 'ifcsheet:issue:';

const NOTHING = () => {};

/**
 * Starts a named piece of the issue and returns what ends it. It is recorded only when the measure asked for it
 * (`__ifcsheetIssueTimeline` on the window): an issue in the app leaves nothing behind.
 */
export function phase(name: string, sheet = ''): () => void {
  if ((globalThis as { __ifcsheetIssueTimeline?: boolean }).__ifcsheetIssueTimeline !== true) return NOTHING;
  if (typeof performance === 'undefined' || typeof performance.measure !== 'function') return NOTHING;
  const start = performance.now();
  return () => {
    performance.measure(`${PHASE_PREFIX}${name}`, { start, end: performance.now(), detail: sheet });
  };
}
