/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a sheet works out from a view's drawing, shared by every sheet that shows it (`shared-memo.ts`, #154).
 *
 * The lines a view's door and window symbols give way to (`coverLinesOf`), held per drawing and styler (`shared-memo.ts`) as
 * its pens are: every sheet that shows the view, the Wall's and the issue's, used to merge the same lines again. On Holter's set
 * that was 25 s of the issue's main thread (2026-12-18, production build).
 */
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { coverLinesOf, type ViewStyler } from '@bimvoice/ifcsheet';
import type { PlanOverlay } from '@/project/plan-overlays';
import { memoOn, sharedMemo } from './shared-memo';
import type { viewportPens } from './viewport-pens';

/** A viewport's pens, per drawing and its inputs. */
export const pensMemo = sharedMemo<ReturnType<typeof viewportPens>>();
/** No pens: a viewport with no drawing, or one whose pens are being worked out between two renders (`paper-capture.ts`). */
export const NO_PENS: ReturnType<typeof viewportPens> = [];

/** A viewport's symbols off its wall lines (`symbolsOffLines`), per drawing, its overlays and its styler. */
export const offLinesMemo = sharedMemo<PlanOverlay[]>();
/** No overlays: a key plan, or a viewport whose symbols are being taken off its lines between two renders. */
export const NO_OVERLAYS: PlanOverlay[] = [];

const covers = sharedMemo<ReturnType<typeof coverLinesOf>>();

export function sharedCoverLines(drawing: Drawing2D, styler: ViewStyler): ReturnType<typeof coverLinesOf> {
  return memoOn(covers, drawing, [styler], () => coverLinesOf(drawing.lines, styler));
}
