/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A value typed over a tag or a label (#445, `drafting/tag-override.ts`) that the model now contradicts (#992). After a
 * reload the model may say something else about the element (a room that grew has another area); the typed text stays, as
 * it must, but it is listed with both values and marked on the drawing, and the person decides: keep it, or take the
 * model's value back. Only the elements the last comparison found changed are looked at, and a typed value equal to the
 * model's is no difference. One undo step for one tag or for all.
 */

import { commitDrafts } from '@/drafting/draft-store';
import { isParametricLabel, tagOverrideOf, TYPED_KEPT, typedKeptOf, withoutTagOverride } from '@/drafting/tag-override';
import type { DraftEntity } from '@/drafting/types';
import { getLocale } from '@/i18n';
import { labelElementByGlobalId } from '@/labels/label-element';
import { labelModelText } from '@/labels/label-sync';
import { useProjectStore } from '@/project/project-store';
import { currentSheetLocale } from '@/project/units-and-numbers';
import { elementLabel, TAG_FIELDS, type TagField } from '@/tagfields/element-tag';

export interface TypedDifference {
  draftId: string;
  viewId: string;
  guid: string;
  /** What the person typed. */
  typed: string;
  /** What the model says now. */
  model: string;
}

/** The GlobalId a tag or a label names. */
const guidOf = (d: DraftEntity): string | null => {
  const g = d.params.labelOf ?? d.params.tagOf;
  return typeof g === 'string' ? g : null;
};

/** What the model says the tag `d` reads, ignoring the text written over it; null when its element is no longer in the model. */
export function modelTextOf(d: DraftEntity): string | null {
  const guid = guidOf(d);
  if (!guid) return null;
  if (isParametricLabel(d)) return labelModelText(d, useProjectStore.getState().annotationTypes ?? [], labelElementByGlobalId, currentSheetLocale(getLocale()));
  const field = (TAG_FIELDS as readonly string[]).includes(String(d.params.tagField)) ? (d.params.tagField as TagField) : 'mark';
  return elementLabel(guid, field);
}

/** The two texts as one line each, and when they have the same lines (a room's number, name and area) only the lines that differ: "15 m²" against "24.50 m²". */
export function bothValues(d: Pick<TypedDifference, 'typed' | 'model'>): { typed: string; model: string } {
  const lines = (text: string): string[] => text.split('\n').map((l) => l.trim());
  const typed = lines(d.typed);
  const model = lines(d.model);
  const differing = typed.length === model.length ? typed.map((_, i) => i).filter((i) => typed[i] !== model[i]) : null;
  const text = (all: string[]): string => (differing ? differing.map((i) => all[i]) : all).filter(Boolean).join(' / ');
  return { typed: text(typed), model: text(model) };
}

const same = (a: string, b: string): boolean => a.trim() === b.trim();

/** The typed texts, of tags whose element is one of `changed`, that differ from what the model says now and that the person has not chosen to keep against this model value. */
export function typedDifferences(drafts: readonly DraftEntity[], changed: ReadonlySet<string>): TypedDifference[] {
  const out: TypedDifference[] = [];
  for (const d of drafts) {
    const typed = tagOverrideOf(d);
    const guid = guidOf(d);
    if (typed === null || !guid || !changed.has(guid)) continue;
    const model = modelTextOf(d);
    if (model === null || same(typed, model)) continue;
    const kept = typedKeptOf(d);
    if (kept !== null && same(kept, model)) continue;
    out.push({ draftId: d.id, viewId: d.viewId, guid, typed, model });
  }
  return out;
}

const withModelValue = (d: DraftEntity): DraftEntity => withoutTagOverride(d, modelTextOf(d));

/** "Keep typed": the mark goes, and stays away until the model says something else. One undo step. */
export function keepTypedValue(draftId: string): void {
  const drafts = useProjectStore.getState().drafts;
  commitDrafts(drafts.map((d) => {
    const model = d.id === draftId ? modelTextOf(d) : null;
    return model === null ? d : { ...d, params: { ...d.params, [TYPED_KEPT]: model } };
  }));
}

/** "Use model value" for each tag in `draftIds`, all of them one undo step. */
export function takeModelValues(draftIds: ReadonlySet<string>): void {
  const drafts = useProjectStore.getState().drafts;
  commitDrafts(drafts.map((d) => (draftIds.has(d.id) ? withModelValue(d) : d)));
}
