/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Placing parametric labels: the draft a label type makes for one element,
 * and the targets (element, class, anchor) of the view in front.
 */

import type { AnnotationType } from '@/catalogue/types';
import { annotationScreenRight, annotationScreenUp } from '@/drafting/annotation';
import { textWidthEm } from '@/drafting/text-width';
import type { DraftEntity, Pt } from '@/drafting/types';
import { styledParams } from '@/project/drafting-standards';
import { renderIdGlobalId } from '@/project/element-guid';
import { freshProjectId } from '@/project/view-defaults';
import { labelElementByGlobalId } from './label-element';
import { rectsOf } from './label-annotations';
import {
  labelDraft as engineLabelDraft, labelSize as engineLabelSize, layoutElementOf, layoutLabels,
  type ElementReader, type LabelEnv, type LabelExtras, type LabelPlacement, type LabelTarget, type SheetLocale, type ViewElement,
} from '@bimvoice/ifcsheet';

export type { ElementReader, LabelPlacement };

/** What the engine's labels need of the app: the elements `read` finds, the drawing's up, the browser's text measure, the project's styles, a fresh id. */
export function labelEnv(read: ElementReader = labelElementByGlobalId): LabelEnv {
  return { read, up: annotationScreenUp(), right: annotationScreenRight(), widthOf: textWidthEm, styled: styledParams, newId: () => freshProjectId('draft') };
}

/** The elements of a view with their GlobalId and class; one a loaded model does not have is left out. */
export function labelTargets(elements: readonly ViewElement[]): LabelTarget[] {
  return elements.flatMap((e) => {
    const guid = renderIdGlobalId(e.renderId);
    const className = guid ? labelElementByGlobalId(guid)?.className() : undefined;
    return guid && className ? [{ guid, className, anchor: e.anchor, renderId: e.renderId, ring: e.ring }] : [];
  });
}

/** The label of `type` for the element `guid`, centred on `centre`; `ring` is the element's outline, which a leader runs to. Null when the element is not loaded or the type is no label type. */
export function labelDraft(type: AnnotationType, guid: string, centre: Pt, at: LabelPlacement, ring?: readonly Pt[], extras: LabelExtras = {}, read: ElementReader = labelElementByGlobalId): DraftEntity | null {
  return engineLabelDraft(labelEnv(read), type, guid, centre, at, ring, extras);
}

/** The size a label of `type` for `guid` fills; null as for `labelDraft`. */
export function labelSize(type: AnnotationType, guid: string, textHeight: number, locale: SheetLocale, extras: LabelExtras = {}, read: ElementReader = labelElementByGlobalId): { w: number; h: number } | null {
  return engineLabelSize(labelEnv(read), type, guid, textHeight, locale, extras);
}

/** Where a label of `type` for `target` goes beside the element, clear of `others` (the view's elements), the annotations on the view and the labels placed before it, by the type's gap. */
export function defaultCentres(type: AnnotationType, targets: readonly LabelTarget[], elements: readonly ViewElement[], existing: readonly DraftEntity[], at: LabelPlacement): Map<string, Pt> {
  const items = targets.flatMap((t) => {
    const size = labelSize(type, t.guid, at.textHeight, at.locale);
    return size ? [{ id: String(t.renderId), ring: t.ring, ...size }] : [];
  });
  const scene = {
    // Every cut piece of an element is kept clear of, as the engine's TAGALL does: a label placed by the biggest alone sat on a wall piece beside its window.
    elements: elements.map(layoutElementOf),
    annotations: rectsOf(existing),
    paperUnit: at.paperUnit,
    // The type's own clear space round its labels (#842); absent, the standard one, as the engine's TAGALL reads it.
    ...(type.label?.gap === undefined ? {} : { gapMm: type.label.gap }),
  };
  const placed = layoutLabels(items, scene);
  return new Map(targets.flatMap((t) => {
    const p = placed.get(String(t.renderId));
    return p ? [[t.guid, p.centre] as [string, Pt]] : [];
  }));
}
