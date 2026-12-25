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
 * A tag whose element has no outline in the view (a room on a section, whose
 * space the drawing does not show) keeps the point it was picked at in its
 * place (`anchorRing`), so its type still decides its leader.
 *
 * A project saved before the type could say so holds such tags drawn as
 * leaders. Opening it changes none of them: the leader is read and drawn as it
 * was saved, elbow and text where they were. A tag takes the text form the
 * first time the person edits it, in that edit's own undo step
 * (`tag-first-edit.ts`), and only when the text form can hold it
 * (`leaderTagAsText`).
 */

import type { AnnotationType } from '@/catalogue/types';
import type { AnnotationShape, DraftEntity, Pt } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { centredAnchor, leaderTextRight, ringToRef, type LeaderMode } from '@bimvoice/ifcsheet';
import { annotationScreenRight, annotationScreenUp } from '@/drafting/annotation';
import { textBlock } from '@/drafting/text-block';
import { textWidthEm } from '@/drafting/text-width';
import { settleLeader, withLeader } from './label-attach';

/** A tag text with its element's outline: the kind whose leader follows its type's mode. */
export const isLeaderTagText = (d: DraftEntity): boolean => d.shape.type === 'text' && typeof d.params.tagOf === 'string' && typeof d.params.atype === 'string' && typeof d.params.labelRef === 'string';

/** Half the side of the outline that stands in for an element with none in the view, drawing metres. */
const ANCHOR_HALF = 0.001;

/** The outline a tag keeps when its element has none in the view: a millimetre square round the point the element was picked at, so its leader ends there. */
export const anchorRing = (p: Pt): Pt[] => [
  { x: p.x - ANCHOR_HALF, y: p.y - ANCHOR_HALF }, { x: p.x + ANCHOR_HALF, y: p.y - ANCHOR_HALF }, { x: p.x + ANCHOR_HALF, y: p.y + ANCHOR_HALF }, { x: p.x - ANCHOR_HALF, y: p.y + ANCHOR_HALF },
];

/** The shape of a tag at `to` for the element at `anchor` (outline `ring`; with none, the anchor itself): the leader as ever, or a text with the leader its mode gives it. */
export function tagShape(anchor: Pt, ring: readonly Pt[] | null, to: Pt, text: string, height: number, mode: LeaderMode | undefined, viewId: string): AnnotationShape {
  if (!mode || mode === 'always') return { type: 'leader', pts: [anchor, to], text, height };
  const plain = { type: 'text' as const, p: centredAnchor(to, text, height, undefined, annotationScreenUp(), textWidthEm, 0, annotationScreenRight()), text, height, rotation: 0 };
  return withLeader(plain, ring ?? anchorRing(anchor), mode, paperUnitOf(viewId));
}

/** The gap a leader leaves between its end and its text, paper millimetres (`drawLeader` in the engine's `sheet-marks.ts`). */
const LEADER_TEXT_GAP_MM = 0.75;
/** How far under a leader's end the baseline of its text runs, in text heights (the same place). */
const LEADER_BASELINE = 0.35;

/**
 * A tag drawn as a leader, as the text its type's `mode` (`never` or `displaced`) makes it, or null when the text form
 * cannot hold it: a text carries one straight leader, so a leader with an elbow stays the leader it is. The text stands
 * where the leader's stood on the paper (beyond the end of the last segment, on the side it was on), and the point the
 * arrow touched is kept as its outline, so the mode gives it a leader back to that point or none. The style it was given
 * as a leader is the style a text takes (`styledParamsIn`), so its params stay. Measured in the tag's own view: `right`
 * is its screen-right sign, the screen-up one the annotation frame's.
 */
export function leaderTagAsText(d: DraftEntity, mode: LeaderMode, paperUnit: number, right: 1 | -1): DraftEntity | null {
  if (d.shape.type !== 'leader' || d.shape.pts.length !== 2) return null;
  const { pts, text, height, leaderEnd } = d.shape;
  const end = pts[1]!;
  const gap = LEADER_TEXT_GAP_MM * paperUnit;
  const width = textBlock(text, height).box.x1;
  // A text's point is the start of its first line: the left of the block on screen, whichever way the view's x runs.
  const x = leaderTextRight(pts, right) ? end.x + right * gap : end.x - right * (gap + width);
  const plain = { type: 'text' as const, p: { x, y: end.y - annotationScreenUp() * LEADER_BASELINE * height }, text, height, rotation: 0, ...(leaderEnd ? { leaderEnd } : {}) };
  const ring = anchorRing(pts[0]!);
  return { ...d, shape: withLeader(plain, ring, mode, paperUnit), params: { ...d.params, labelRef: ringToRef(ring) } };
}

/**
 * `drafts` with the leader of every tag text brought in line with where it is and its type's mode; the same array when
 * nothing changed. A type that says nothing leaves its tags as they are, and a tag drawn as a leader is never touched
 * here: this runs when a project opens, and opening changes nothing the person drew.
 */
export function settleTagLeaders(drafts: DraftEntity[], types: readonly AnnotationType[], paperUnit: (viewId: string) => number, screenUp: (viewId: string) => 1 | -1, run: <T>(up: 1 | -1, f: () => T, right?: 1 | -1) => T, screenRight: (viewId: string) => 1 | -1 = () => 1): DraftEntity[] {
  let changed = false;
  const next = drafts.map((d) => {
    if (!isLeaderTagText(d)) return d;
    const mode = types.find((t) => t.id === d.params.atype)?.tagLeader;
    if (!mode) return d;
    const out = run(screenUp(d.viewId), () => settleLeader(d, mode, paperUnit(d.viewId)), screenRight(d.viewId));
    if (out !== d) changed = true;
    return out;
  });
  return changed ? next : drafts;
}
