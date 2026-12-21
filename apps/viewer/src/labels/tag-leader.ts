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
 *
 * The type decides for every tag stamped with it, not only for the ones placed
 * after it said so: a tag drawn as a leader takes the text form when its type
 * comes to say `never` or `displaced` (`settleTagLeaders`), and a tag whose
 * element has no outline in the view (a room on a section, whose space the
 * drawing does not show) keeps the point it was picked at in its place
 * (`anchorRing`). Before, both kept their arrow whatever the type said.
 */

import type { AnnotationType } from '@/catalogue/types';
import type { AnnotationShape, DraftEntity, Pt } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { centredAnchor, ringToRef, type LeaderMode } from '@bimvoice/ifcsheet';
import { annotationScreenUp } from '@/drafting/annotation';
import { textWidthEm } from '@/drafting/text-width';
import { settleLeader, withLeader } from './label-attach';

/** A tag text with its element's outline: the kind whose leader follows its type's mode. */
export const isLeaderTagText = (d: DraftEntity): boolean => d.shape.type === 'text' && typeof d.params.tagOf === 'string' && typeof d.params.atype === 'string' && typeof d.params.labelRef === 'string';

/** A tag stamped with a tag type, drawn either way (a leader, or a text with its element's outline): the type's leader mode decides which it is. */
export const isTypedTag = (d: DraftEntity): boolean => typeof d.params.tagOf === 'string' && typeof d.params.atype === 'string' && (d.shape.type === 'leader' || isLeaderTagText(d));

/** Half the side of the outline that stands in for an element with none in the view, drawing metres. */
const ANCHOR_HALF = 0.001;

/** The outline a tag keeps when its element has none in the view: a millimetre square round the point the element was picked at, so its leader ends there. */
export const anchorRing = (p: Pt): Pt[] => [
  { x: p.x - ANCHOR_HALF, y: p.y - ANCHOR_HALF }, { x: p.x + ANCHOR_HALF, y: p.y - ANCHOR_HALF }, { x: p.x + ANCHOR_HALF, y: p.y + ANCHOR_HALF }, { x: p.x - ANCHOR_HALF, y: p.y + ANCHOR_HALF },
];

/** The shape of a tag at `to` for the element at `anchor` (outline `ring`; with none, the anchor itself): the leader as ever, or a text with the leader its mode gives it. */
export function tagShape(anchor: Pt, ring: readonly Pt[] | null, to: Pt, text: string, height: number, mode: LeaderMode | undefined, viewId: string): AnnotationShape {
  if (!mode || mode === 'always') return { type: 'leader', pts: [anchor, to], text, height };
  const plain = { type: 'text' as const, p: centredAnchor(to, text, height, undefined, annotationScreenUp(), textWidthEm), text, height, rotation: 0 };
  return withLeader(plain, ring ?? anchorRing(anchor), mode, paperUnitOf(viewId));
}

/**
 * A tag drawn as a leader, as the text its type's `mode` (`never` or `displaced`) makes it: the text where the leader's
 * was, the point its arrow touched kept as its outline, so the mode gives it a leader back to that point or none.
 * Measured in the tag's own view (`up`).
 */
function leaderTagAsText(d: DraftEntity, mode: LeaderMode, paperUnit: number): DraftEntity {
  if (d.shape.type !== 'leader' || d.shape.pts.length < 2) return d;
  const { pts, text, height, leaderEnd } = d.shape;
  const ring = anchorRing(pts[0]!);
  const plain = { type: 'text' as const, p: centredAnchor(pts[pts.length - 1]!, text, height, undefined, annotationScreenUp(), textWidthEm), text, height, rotation: 0, ...(leaderEnd ? { leaderEnd } : {}) };
  return { ...d, shape: withLeader(plain, ring, mode, paperUnit), params: { ...d.params, labelRef: ringToRef(ring) } };
}

/**
 * `drafts` with every typed tag brought in line with where it is and its type's mode; the same array when nothing changed.
 * A tag text takes the leader the mode gives it (a type that says nothing is `always`); a tag still drawn as a leader
 * becomes a text when its type says `never` or `displaced`. A tag whose type is gone keeps what it has.
 */
export function settleTagLeaders(drafts: DraftEntity[], types: readonly AnnotationType[], paperUnit: (viewId: string) => number, screenUp: (viewId: string) => 1 | -1, run: <T>(up: 1 | -1, f: () => T) => T): DraftEntity[] {
  let changed = false;
  const next = drafts.map((d) => {
    if (!isTypedTag(d)) return d;
    const type = types.find((t) => t.id === d.params.atype);
    if (!type || type.tool !== 'tag') return d;
    const mode = type.tagLeader ?? 'always';
    if (d.shape.type === 'leader' && mode === 'always') return d;
    const out = run(screenUp(d.viewId), () => (d.shape.type === 'leader' ? leaderTagAsText(d, mode, paperUnit(d.viewId)) : settleLeader(d, mode, paperUnit(d.viewId))));
    if (out !== d) changed = true;
    return out;
  });
  return changed ? next : drafts;
}
