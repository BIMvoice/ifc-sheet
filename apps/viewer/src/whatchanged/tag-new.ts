/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * After a reload that brought new rooms, doors or windows (#991): tag them, in one click and one undo step, on the
 * drawings that already tag that kind. TAGALL's own engine places them, view by view (`annotateSet`, the run behind
 * "Annotate the set"), and what it drafts is cut down to the new elements: the labels the rest of the model lacks stay
 * the business of What is missing and Annotate the set. A drawing that has no tag of a kind is left alone: its owner did
 * not tag that kind there.
 */

import { annotateSet } from '@/annotate-set/annotate-set';
import type { DraftEntity } from '@/drafting/types';
import { labelElementByGlobalId } from '@/labels/label-element';
import { useProjectStore } from '@/project/project-store';
import type { AnnotateChoices, TagParts } from '@bimvoice/ifcsheet';
import { countByKind, taggedKindOf, type NewElement, type TaggedKind } from './new-elements';

const PARTS: Record<TaggedKind, keyof TagParts> = { room: 'rooms', door: 'doors', window: 'windows' };
const TAGS_ONLY: AnnotateChoices = { plan: ['tagall'], elevation: ['tagall'], section: ['tagall'] };

/** The kind of element a tag or a label names; null for any other annotation, or when the element is no longer in the model. */
function tagKindOf(d: DraftEntity): TaggedKind | null {
  const guid = d.params.labelOf ?? d.params.tagOf;
  const className = typeof guid === 'string' ? labelElementByGlobalId(guid)?.className() : undefined;
  return className ? taggedKindOf(className) : null;
}

export interface TagNewOffer {
  /** The new elements, by kind, that some drawing already tags that kind of. */
  counts: Record<TaggedKind, number>;
  /** Per drawing, the kinds it already tags. */
  kinds: Map<string, ReadonlySet<TaggedKind>>;
}

/** What the new elements can be tagged on: null when there are none, or no drawing tags their kind. */
export function tagNewOffer(fresh: readonly NewElement[]): TagNewOffer | null {
  if (fresh.length === 0) return null;
  const wanted = new Set(fresh.map((e) => e.kind));
  const kinds = new Map<string, Set<TaggedKind>>();
  const viewIds = new Set(useProjectStore.getState().views.filter((v) => v.kind === 'plan' || v.kind === 'elevation' || v.kind === 'section').map((v) => v.id));
  for (const d of useProjectStore.getState().drafts) {
    if (!viewIds.has(d.viewId)) continue;
    const kind = tagKindOf(d);
    if (!kind || !wanted.has(kind)) continue;
    const here = kinds.get(d.viewId) ?? new Set<TaggedKind>();
    here.add(kind);
    kinds.set(d.viewId, here);
  }
  const reached = new Set([...kinds.values()].flatMap((k) => [...k]));
  const counts = countByKind(fresh.filter((e) => reached.has(e.kind)));
  return reached.size === 0 ? null : { counts, kinds };
}

export interface TagNewResult {
  /** Elements tagged, per kind (one that two drawings tag counts once). */
  placed: Record<TaggedKind, number>;
  cancelled: boolean;
}

/** Tag the new elements on the drawings that tag their kind: one undo step. `run` is `annotateSet`, replaceable for a headless test. */
export async function tagNewElements(fresh: readonly NewElement[], offer: TagNewOffer, run: typeof annotateSet = annotateSet): Promise<TagNewResult> {
  const kindOfGuid = new Map(fresh.map((e) => [e.guid, e.kind] as const));
  const seen: Record<TaggedKind, Set<string>> = { room: new Set(), door: new Set(), window: new Set() };
  const tagParts: TagParts = { rooms: false, doors: false, windows: false };
  for (const kinds of offer.kinds.values()) for (const k of kinds) tagParts[PARTS[k]] = true;
  const summary = await run({
    choices: TAGS_ONLY,
    mode: 'undoable',
    tagParts,
    viewIds: new Set(offer.kinds.keys()),
    keep: (view, d) => {
      const guid = d.params.labelOf;
      const kind = typeof guid === 'string' ? kindOfGuid.get(guid) : undefined;
      if (!kind || !offer.kinds.get(view.id)?.has(kind)) return false;
      seen[kind].add(String(guid));
      return true;
    },
  });
  return { placed: { room: seen.room.size, door: seen.door.size, window: seen.window.size }, cancelled: summary.cancelled };
}
