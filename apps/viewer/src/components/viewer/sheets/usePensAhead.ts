/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A viewport's side of the pens worker (`pens-ahead.ts`): whether its view's lines are merged yet, and what it shows until
 * they are. A view drawn for the first time shows no pens and is marked `data-pens-pending`; one already showing pens keeps
 * them until the new ones are in, so a drawing the person is looking at is never blanked. An answer for lines or a styler the
 * viewport no longer shows changes nothing: what is drawn is always read from the merge of what it shows now.
 */

import { useEffect, useRef, useState } from 'react';
import { hasMergedLines, type StyleItem, type ViewStyler } from '@bimvoice/ifcsheet';
import { mergeOffThread, mergesOffThread } from './pens-ahead';

/**
 * Whether `lines` are merged for `styler`, so their pens cost no long task: at once for a small view or where no worker runs
 * (the pens then merge on the page, as before); for a heavy one, once its merge has been answered, which draws the viewport again.
 * An answer that brought no merge (the merge failed on the page too) counts as well: the viewport then draws, its pens merging in
 * its render, where a failure shows on that view as it did before the worker, rather than staying marked and stopping every export.
 */
export function useLinesMerged(lines: readonly StyleItem[] | undefined, styler: ViewStyler): boolean {
  const [answered, setAnswered] = useState<{ lines: readonly StyleItem[]; styler: ViewStyler } | null>(null);
  const done = answered !== null && answered.lines === lines && answered.styler === styler;
  const merged = !lines || !mergesOffThread(lines) || hasMergedLines(lines, styler) || done;
  useEffect(() => {
    if (merged || !lines) return undefined;
    let shown = true;
    void mergeOffThread(lines, styler).then(() => { if (shown) setAnswered({ lines, styler }); });
    return () => { shown = false; };
  }, [lines, styler, merged]);
  return merged;
}

/** `value`, or while there is none (null: it is being worked out) the last there was; null before the first. */
export function useHeld<T>(value: T | null): T | null {
  const last = useRef<T | null>(null);
  if (value !== null) last.current = value;
  return last.current;
}
