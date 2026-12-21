/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Adding an annotation the way the annotate tools do: the current style, and the annotation type when it is the tool's (`annotate.ts`, `axis.ts`). */

import { editDrafts, newDraft } from '../draft-store';
import { insertedText, styledParams } from '@/project/drafting-standards';
import type { AnnotationShape, DraftParamValue } from '../types';
import type { DraftContext } from './types';

/** The drafting command that draws a shape. */
export function toolOfShape(shape: AnnotationShape): string {
  switch (shape.type) {
    case 'dimension': return shape.variant === 'linear' ? 'dimlinear' : 'dimaligned';
    case 'radial': return shape.diameter ? 'dimdiameter' : 'dimradius';
    case 'angular': return 'dimangular';
    default: return shape.type;
  }
}

export function addAnnotation(ctx: DraftContext, shape: AnnotationShape, extra: Record<string, string> = {}): void {
  // The current style, and an override when the height was typed differently.
  const params: Record<string, DraftParamValue> = { ...styledParams(ctx.viewId, shape, { textStyle: ctx.settings.currentTextStyle, dimStyle: ctx.settings.currentDimStyle }), ...extra };
  const type = ctx.settings.annotationType;
  if (type && type.tool === toolOfShape(shape)) params.atype = type.id;
  editDrafts({ add: [newDraft(ctx.viewId, ctx.layerId, insertedText(shape, params), params)] });
}
