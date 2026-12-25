/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the cross-reference marks and the drafts of a view stand, one box each (drawing metres), for the view's title to keep clear of
 * (`viewTitleLayout`, #557). Measured as the sheet prints them (annotation at the viewport's scale) and with the input's own screen up,
 * as `fitWithCrossReferences` does.
 */

import { annotationAtFactor, annotationFactor } from '@/project/viewport-annotation';
import { withAnnotationFrame } from './annotation';
import { draftsExtent } from './drafting-view';
import { withCrossReferences, type PlanCrossRefInput } from './cross-ref-plan';
import { isGeometry, type DraftEntity, type Pt } from './types';

export interface DrawingBox { min: Pt; max: Pt }

export function crossReferenceBoxes(input: PlanCrossRefInput): DrawingBox[] {
  const marks = withCrossReferences(input).filter((d) => !input.drafts.includes(d));
  if (marks.length === 0) return [];
  return printedBoxes(marks, annotationFactor(input.viewportScale, input.view?.scale), input.screenUp);
}

/**
 * The box of each of `drafts` as the sheet prints it, drawing metres: a view's title keeps clear of its dimensions, tags and notes too,
 * as the engine's PDF has it (`printedPaperBoxes`). The marks alone let the title print across the dimension strings under a plan.
 */
export function printedBoxes(drafts: readonly DraftEntity[], factor: number, screenUp: PlanCrossRefInput['screenUp'], screenRight: 1 | -1 = 1): DrawingBox[] {
  return withAnnotationFrame(screenUp, screenRight, () => drafts
    .map((d) => draftsExtent([isGeometry(d.shape) || factor === 1 ? d : { ...d, shape: annotationAtFactor(d.shape, factor) }]))
    .filter((b): b is DrawingBox => b !== null));
}
