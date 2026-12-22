/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a sheet works out from a view's drawing, shared by every sheet that shows it (`shared-memo.ts`, #154).
 *
 * The lines a view's door and window symbols give way to (`coverLinesOf`), held per drawing and styler (`shared-memo.ts`) as
 * its pens are: every sheet that shows the view, the Wall's and the issue's, used to merge the same lines again. On the set of a large model (28 sheets)
 * that was 25 s of the issue's main thread (2026-12-18, production build).
 */
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { coverLinesOf, type ViewStyler } from '@bimvoice/ifcsheet';
import { memoOn, sharedMemo } from './shared-memo';
import type { viewportPens } from './viewport-pens';

/** A viewport's pens, per drawing and its inputs. */
export const pensMemo = sharedMemo<ReturnType<typeof viewportPens>>();

const covers = sharedMemo<ReturnType<typeof coverLinesOf>>();

export function sharedCoverLines(drawing: Drawing2D, styler: ViewStyler): ReturnType<typeof coverLinesOf> {
  return memoOn(covers, drawing, [styler], () => coverLinesOf(drawing.lines, styler));
}
