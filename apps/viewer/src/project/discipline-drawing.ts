/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan draws of the elements its plane cuts. The drawing a view stores holds all of them: the discipline's
 * filter (`viewOmits`) and the view's hidden categories (`elementShown`) are applied when it is painted (`styledDrawing`). What
 * reads the stored drawing to tag, label or dimension it (`drafting/view-inputs.ts`) asks here, so it reads what is painted.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { disciplineDrawn, disciplineMeasured, drawingWith, type DrawsElement } from '@bimvoice/ifcsheet';
import { hostOfFilling, viewOmits } from './discipline-facts';
import { renderIdGlobalId } from './element-guid';
import type { ProjectView } from './types';

export type { DrawsElement };

/** Whether a discipline plan draws an element; undefined for any other view, whose doors and windows are drawn by their symbols and read from the cut. */
export function disciplineDraws(view: ProjectView): DrawsElement | undefined {
  return view.kind === 'plan' && view.discipline ? disciplineDrawn(view, viewOmits(view), renderIdGlobalId) : undefined;
}

/** What DIMALL reads of a discipline plan (`disciplineMeasured`, the engine's rule): what it draws, and the doors and windows of the walls it draws. */
export function disciplineMeasures(view: ProjectView): DrawsElement | undefined {
  const draws = disciplineDraws(view);
  return draws && disciplineMeasured(draws, hostOfFilling);
}

/** `drawing` with only the elements `draws` keeps; the drawing itself without a filter. */
export function drawingOf(drawing: Drawing2D | null, draws: DrawsElement | undefined): Drawing2D | null {
  return drawing && draws ? drawingWith(drawing, draws) : drawing;
}
