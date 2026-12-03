/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which annotations lost or changed their element when the model changed: a
 * tag (`tagOf`), a label (`labelOf`), a DIMALL dimension of a door or window width (`measures`; each a GlobalId), a dimension snapped to model geometry (`anchorA`, `anchorB`: one impact per element at its ends) and a level mark that
 * reads a storey (`ref.storey`, a GlobalId or the storey's name). Section marks
 * name views (`sectionOf`), not model elements, so they have no element to lose
 * (`main` has no detail marks). A hatch made from cut elements (#988) names them, and has lost them only when every one is gone. Pure.
 */

import { hatchSourceOf } from '@bimvoice/ifcsheet/hatch';
import { anchorsOf } from '@/drafting/dimension-anchor';
import type { DraftEntity } from '@/drafting/types';
import type { ModelChange } from './compare';

export interface AnnotationImpact {
  draftId: string;
  viewId: string;
  guid: string;
  /** `lost`: the element is no longer in the model. `changed`: it is, and something about it changed. */
  how: 'lost' | 'changed';
  /** How the element changed (for `changed`). */
  kinds: ModelChange['kinds'];
}

/** The elements an annotation names: one, or for a dimension snapped to model geometry (`anchorA`, `anchorB`) the element at each end. */
function elementsOf(d: DraftEntity): string[] {
  const guid = [d.params.labelOf, d.params.tagOf, d.params.measures].find((g): g is string => typeof g === 'string');
  if (guid) return [guid];
  if (d.shape.type === 'level') return typeof d.shape.ref?.storey === 'string' ? [d.shape.ref.storey] : [];
  return [...new Set(anchorsOf(d).map(({ anchor }) => anchor.g))];
}

/**
 * The annotations naming an element that `has` does not know: those that lost their element, found without a reference
 * to compare with (#922: the project of an earlier version continued on this one, whose model state was never recorded).
 */
export function annotationsWithoutElement(drafts: readonly DraftEntity[], has: (guid: string) => boolean): string[] {
  return drafts.filter((d) => {
    const made = hatchOf(d);
    return made ? made.every((guid) => !has(guid)) : elementsOf(d).some((guid) => !has(guid));
  }).map((d) => d.id);
}

/** The elements a hatch was made from (#988), or null for any other annotation: it has lost them only when every one is gone. */
function hatchOf(d: DraftEntity): string[] | null {
  const guids = d.shape.type === 'hatch' ? hatchSourceOf(d.params)?.guids : undefined;
  return guids && guids.length > 0 ? guids : null;
}

export function annotationImpacts(drafts: readonly DraftEntity[], changes: readonly ModelChange[]): AnnotationImpact[] {
  const byGuid = new Map(changes.map((c) => [c.guid, c]));
  return drafts.flatMap((d): AnnotationImpact[] => {
    const made = hatchOf(d);
    if (made) {
      // A hatch over several elements is lost with the last of them; one gone among others only changes it.
      const hit = made.flatMap((guid) => { const c = byGuid.get(guid); return c ? [c] : []; });
      const gone = made.every((guid) => byGuid.get(guid)?.kinds.includes('removed'));
      if (gone) return [{ draftId: d.id, viewId: d.viewId, guid: made[0], how: 'lost', kinds: ['removed'] }];
      return hit.filter((c) => !c.kinds.includes('removed')).map((c): AnnotationImpact => ({ draftId: d.id, viewId: d.viewId, guid: c.guid, how: 'changed', kinds: c.kinds }));
    }
    return elementsOf(d).flatMap((guid): AnnotationImpact[] => {
      const change = byGuid.get(guid);
      return change ? [{ draftId: d.id, viewId: d.viewId, guid, how: change.kinds.includes('removed') ? 'lost' : 'changed', kinds: change.kinds }] : [];
    });
  });
}
