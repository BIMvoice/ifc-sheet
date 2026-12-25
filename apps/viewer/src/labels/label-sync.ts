/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Parametric labels follow their elements, as element tags do: a label is a
 * text (`params.labelOf`, the element's GlobalId) stamped with its label type
 * (`params.atype`). When the model changes (a property edited, an element
 * renamed, a load) or the type's template does, every label re-reads its
 * element and takes the new text and frame, and its leader the type's end. The text is derived data, so it
 * changes without an undo step. A label whose element is gone, or whose type
 * is gone, keeps what it last said.
 */

import { useEffect } from 'react';
import type { AnnotationType } from '@/catalogue/types';
import type { DraftEntity } from '@/drafting/types';
import { isParametricLabel, tagOverrideOf } from '@/drafting/tag-override';
import { withAnnotationScreenUp } from '@/drafting/annotation';
import { paperUnitOf } from '@/project/drafting-standards';
import { viewScreenFrame, viewScreenUp } from '@/project/view-screen-up';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { refreshCeilingTags } from '@/rcp/ceiling-tag-sync';
import { settleLeader } from './label-attach';
import { isLeaderTagText, settleTagLeaders } from './tag-leader';
import { labelElementByGlobalId } from './label-element';
import { extrasOf, labelFrameOf, resolveWithExtras, withLeaderEnd } from '@bimvoice/ifcsheet';
import type { LabelElement } from '@bimvoice/ifcsheet';
import { parseTemplate, type ParsedTemplate } from '@bimvoice/ifcsheet';
import type { SheetLocale } from '@bimvoice/ifcsheet/names';
import { useSheetLocale } from '@/project/units-and-numbers';

export { isParametricLabel };

const parsed = new Map<string, ParsedTemplate>();
function templateOf(text: string): ParsedTemplate {
  let t = parsed.get(text);
  if (!t) {
    if (parsed.size > 200) parsed.clear();
    t = parseTemplate(text);
    parsed.set(text, t);
  }
  return t;
}

/** What the model says a parametric label should read now, whatever text is written over it; null when its type or its element is not there. */
export function labelModelText(d: DraftEntity, types: readonly AnnotationType[], element: (globalId: string) => LabelElement | null, locale: SheetLocale): string | null {
  const spec = types.find((t) => t.id === d.params.atype)?.label;
  const el = spec ? element(String(d.params.labelOf)) : null;
  return spec && el ? resolveWithExtras(templateOf(spec.template), el, locale, spec.missing, extrasOf(d.params)) : null;
}

/** `drafts` with every parametric label brought in line with its element and type; the same array when nothing changed. */
export function settleLabels(drafts: DraftEntity[], types: readonly AnnotationType[], element: (globalId: string) => LabelElement | null, locale: SheetLocale, paperUnit: (viewId: string) => number = () => 0.1, screenUp: (viewId: string) => 1 | -1 = () => -1, screenRight: (viewId: string) => 1 | -1 = () => 1): DraftEntity[] {
  let changed = false;
  const next = drafts.map((d) => {
    if (!isParametricLabel(d) || d.shape.type !== 'text') return d;
    const spec = types.find((t) => t.id === d.params.atype)?.label;
    const el = spec ? element(String(d.params.labelOf)) : null;
    if (!spec) return d;
    let out = d;
    if (el) {
      // A text the person wrote over the label (#542) stays; the frame still follows the type.
      const text = tagOverrideOf(d) ?? resolveWithExtras(templateOf(spec.template), el, locale, spec.missing, extrasOf(d.params));
      // A door's or a window's own frame where the type gives one (#924).
      const frame = labelFrameOf(spec, () => el.className());
      if (text !== d.shape.text || frame !== d.shape.frame) {
        const { frame: _old, ...rest } = d.shape;
        out = { ...d, shape: { ...rest, text, ...(frame ? { frame } : {}) } };
      }
    }
    // The end of its leader follows the type too (#842), whether or not the element is loaded.
    if (out.shape.type === 'text') {
      const shape = withLeaderEnd(out.shape, spec.leaderEnd);
      if (shape !== out.shape) out = { ...out, shape };
    }
    // Where the label is, and how big its text now makes it, decide whether it has a leader.
    // ...measured in the label's own view, not the one the session is in: opening a project must not move a leader (#297).
    out = withAnnotationScreenUp(screenUp(d.viewId), () => settleLeader(out, spec.leader, paperUnit(d.viewId)), screenRight(d.viewId));
    if (out !== d) changed = true;
    return out;
  });
  return changed ? next : drafts;
}

export function refreshParametricLabels(locale: SheetLocale): void {
  const { drafts, annotationTypes } = useProjectStore.getState();
  const rightOf = (viewId: string) => viewScreenFrame(viewId).right;
  const labels = settleLabels(drafts, annotationTypes ?? [], labelElementByGlobalId, locale, (viewId) => paperUnitOf(viewId), (viewId) => viewScreenUp(viewId), rightOf);
  // A tag text whose type says when its leader shows (#1028) follows the same rule. A tag saved as a leader is left as it is.
  const next = settleTagLeaders(labels, annotationTypes ?? [], (viewId) => paperUnitOf(viewId), (viewId) => viewScreenUp(viewId), withAnnotationScreenUp, rightOf);
  if (next !== drafts) useProjectStore.setState({ drafts: next, dirty: true });
}

export function useParametricLabelSync(): void {
  // A language switch re-writes the labels' numbers ("12,50" / "12.50"): the text is derived, like the rest of the label.
  const locale = useSheetLocale();
  const mutationVersion = useViewerStore((s) => s.mutationVersion);
  const models = useViewerStore((s) => s.models);
  const types = useProjectStore((s) => s.annotationTypes);
  // The sources of the tag fields: a label takes the text the new sources give.
  const tagFields = useProjectStore((s) => s.tagFields);
  const drafts = useProjectStore((s) => s.drafts);
  const count = useProjectStore((s) => s.drafts.filter((d) => isParametricLabel(d) || isLeaderTagText(d)).length);
  // `drafts` too: a label dragged by hand gains or loses its leader. Settling twice changes nothing, so this cannot loop.
  useEffect(() => {
    if (count > 0) refreshParametricLabels(locale);
  }, [mutationVersion, models, types, count, drafts, tagFields, locale]);
  // The ceiling tags' heights follow the language the same way (#269).
  useEffect(() => { refreshCeilingTags(locale); }, [locale, drafts]);
}
