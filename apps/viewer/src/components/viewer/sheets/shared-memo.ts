/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A memo shared by every component that draws the same drawing (#154): the
 * Wall's sheet, the sheet editor and its stepped preview each style and pen
 * a view's drawing, and opening a sheet used to redo all of it. Values are
 * held per drawing object (weakly, so a replaced drawing takes its values
 * with it) and per list of inputs, compared by identity like a `useMemo`.
 */

/** Entries kept per drawing: one per distinct set of inputs it is drawn with (a view at two scales). */
const PER_KEY = 4;

export type SharedMemo<V> = WeakMap<object, { deps: readonly unknown[]; value: V }[]>;

export function sharedMemo<V>(): SharedMemo<V> {
  return new WeakMap();
}

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/** `compute()`, or what it returned before for `key` with the same `deps`. */
export function memoOn<V>(memo: SharedMemo<V>, key: object, deps: readonly unknown[], compute: () => V): V {
  const entries = memo.get(key);
  const hit = entries?.find((e) => same(e.deps, deps));
  if (hit) return hit.value;
  const value = compute();
  const next = [{ deps, value }, ...(entries ?? [])].slice(0, PER_KEY);
  memo.set(key, next);
  return value;
}

const hitOf = <V>(memo: SharedMemo<V>, key: object, deps: readonly unknown[]) => memo.get(key)?.find((e) => same(e.deps, deps));

function keep<V>(memo: SharedMemo<V>, key: object, deps: readonly unknown[], value: V): V {
  memo.set(key, [{ deps, value }, ...(memo.get(key) ?? [])].slice(0, PER_KEY));
  return value;
}

/** A value worked out in steps: each `yield` is a place where the work may stop for the page (a turn), `return` gives the value. */
export type Steps<V> = Generator<void, V, void>;

/** The value of `steps`, worked out in one go. */
export function finish<V>(steps: Steps<V>): V {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** The value of `steps`, with `turn` between two steps. */
export async function finishInTurns<V>(steps: Steps<V>, turn: () => Promise<void>): Promise<V> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await turn();
  }
}

/** Where a render leaves the values it did not work out, for the one who asked to work them out between two renders. */
export interface MemoQueue {
  /** `run` works one value out, with `turn` between its steps, and keeps it where the next render finds it. */
  later(label: string, run: (turn: () => Promise<void>) => Promise<void>): void;
}

/**
 * `memoOn` for a value worked out in steps. With no `queue` it is `memoOn`. With one, a value that is not held is not
 * worked out in the render: the render gets `standIn` (the value of "not there yet": no drawing, no pens) and the work is
 * left on the queue, which works it out in turns and keeps it under the same key and inputs, so the next render finds it.
 * The issue draws a sheet's paper this way (`issue/capture-sliced.ts`): the same components, their heavy values made
 * between renders where the page can answer.
 */
export function memoOnLater<V>(memo: SharedMemo<V>, key: object, deps: readonly unknown[], steps: () => Steps<V>, queue: MemoQueue | null, standIn: V, label: string): V {
  const hit = hitOf(memo, key, deps);
  if (hit) return hit.value;
  if (!queue) return keep(memo, key, deps, finish(steps()));
  queue.later(label, async (turn) => {
    if (!hitOf(memo, key, deps)) keep(memo, key, deps, await finishInTurns(steps(), turn));
  });
  return standIn;
}
