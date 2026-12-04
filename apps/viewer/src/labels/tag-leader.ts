/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The leader of an element tag (#1028). A tag type may say when its leader
 * shows, the way a label type does (`never`, `displaced`, `always`). With none
 * set, or `always`, the tag is what it always was: a leader from the element to
 * its text. With `never` or `displaced` it is a text that keeps its element's
 * outline (`params.labelRef`) and takes the leader the label rule gives it
 * (`settleLeader`, one rule for placing and for dragging), on a plan, an
 * elevation and a section alike.
 */

import type { AnnotationType } from '@/catalogue/types';
import type { AnnotationShape, DraftEntity, Pt } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { centredAnchor, type LeaderMode } from '@bimvoice/ifcsheet';
import { annotationScreenUp } from '@/drafting/annotation';
import { textWidthEm } from '@/drafting/text-width';
import { settleLeader, withLeader } from './label-attach';

/** A tag text with its element's outline: the kind whose leader follows its type's mode. */
export const isLeaderTagText = (d: DraftEntity): boolean => d.shape.type === 'text' && typeof d.params.tagOf === 'string' && typeof d.params.atype === 'string' && typeof d.params.labelRef === 'string';

/** The shape of a tag at `to` for the element at `anchor` (outline `ring`): the leader as ever, or a text with the leader its mode gives it. */
export function tagShape(anchor: Pt, ring: readonly Pt[] | null, to: Pt, text: string, height: number, mode: LeaderMode | undefined, viewId: string): AnnotationShape {
  if (!mode || mode === 'always' || !ring) return { type: 'leader', pts: [anchor, to], text, height };
  const plain = { type: 'text' as const, p: centredAnchor(to, text, height, undefined, annotationScreenUp(), textWidthEm), text, height, rotation: 0 };
  return withLeader(plain, ring, mode, paperUnitOf(viewId));
}

/** `drafts` with the leader of every tag text brought in line with where it is and its type's mode; the same array when nothing changed. */
export function settleTagLeaders(drafts: DraftEntity[], types: readonly AnnotationType[], paperUnit: (viewId: string) => number, screenUp: (viewId: string) => 1 | -1, run: <T>(up: 1 | -1, f: () => T) => T): DraftEntity[] {
  let changed = false;
  const next = drafts.map((d) => {
    if (!isLeaderTagText(d)) return d;
    const mode = types.find((t) => t.id === d.params.atype)?.tagLeader;
    if (!mode) return d;
    const out = run(screenUp(d.viewId), () => settleLeader(d, mode, paperUnit(d.viewId)));
    if (out !== d) changed = true;
    return out;
  });
  return changed ? next : drafts;
}
