/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Placing a run of labels: each takes the first free place among those its
 * element offers (`label-candidates.ts`), where free means clear of the
 * labels already placed, of the boxes of existing annotations and of the
 * outlines of the view's elements. Labels go in the order given, so the
 * same view gives the same result.
 */

import type { Pt } from '../draft-types.js';
import { candidateCentres, orientedBox } from './label-candidates.js';
import { RectIndex } from './rect-index.js';
import { growRect, rectAround, rectHitsRing, ringBounds, unionRect, type Rect } from './label-geometry.js';
import type { ViewElement } from './view-elements.js';

/** Clear space between a label and its element, paper millimetres. */
export const LABEL_GAP_MM = 1.5;
/** Labels, and labels and annotations, keep at least this far apart, paper millimetres. */
export const LABEL_CLEAR_MM = 0.75;
/** The largest gap a label type may ask for, paper millimetres (#842). */
export const LABEL_GAP_MAX_MM = 20;

/** A label type's stored gap (#842): a number of paper millimetres from 0 to `LABEL_GAP_MAX_MM`, else none. */
export const asLabelGap = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= LABEL_GAP_MAX_MM ? v : undefined);

/**
 * The clear space a label type's labels keep, paper millimetres (#842). Without a gap of its own (or with the standard
 * one) a label stands `LABEL_GAP_MM` from its element and `LABEL_CLEAR_MM` from the other labels, the annotations and
 * the other elements, as it always has; with one it keeps that gap from all of them.
 */
export function labelSpacing(gap?: number): { gap: number; clear: number } {
  return gap === undefined || gap === LABEL_GAP_MM ? { gap: LABEL_GAP_MM, clear: LABEL_CLEAR_MM } : { gap, clear: gap };
}

export interface LayoutElement {
  id: string;
  ring: readonly Pt[];
  /** Every cut piece of the element, `ring` itself (the same array) among them (`ViewElement.pieces`): a label keeps off each one. Absent: `ring` alone. */
  pieces?: readonly (readonly Pt[])[];
}

/** A view's element as a label keeps clear of it: its outline and every cut piece of it. */
export const layoutElementOf = (e: ViewElement): LayoutElement => ({ id: String(e.renderId), ring: e.ring, ...(e.pieces ? { pieces: e.pieces } : {}) });

export interface LayoutItem {
  id: string;
  ring: readonly Pt[];
  /** The label's outer size. */
  w: number;
  h: number;
  /** Places to try before the ones beside the element, in this order (a door tag clear of the door's swing). */
  preferred?: readonly Pt[];
  /** Places to try after all the others, in this order, before settling for the least bad. */
  fallback?: readonly Pt[];
  /** The places of its own (a door's room, on a section): a free one of these is taken before any other free place. */
  home?: (centre: Pt) => boolean;
  /** What a free place costs beside its lines (`LayoutScene.linesIn`), in lines: a leader, one over a name. */
  cost?: (centre: Pt) => number;
}

export interface LayoutScene {
  /** Every element the view draws, the labelled ones included. */
  elements: readonly LayoutElement[];
  /** Boxes of annotations already on the view: a list, or a grid (`rect-index.ts`) the caller keeps for a view with many; the labels placed are added to a grid. */
  annotations: readonly Rect[] | RectIndex;
  /** Those of the annotations that are words (the names of the rooms): with no free place a label keeps off them as off the other labels of its run. */
  names?: readonly Rect[];
  /** Drawing units per paper millimetre. */
  paperUnit: number;
  /** The label type's gap, paper millimetres (`LabelSpec.gap`, #842); absent: the standard spacing (`labelSpacing`). */
  gapMm?: number;
  /** How many of the lines the drawing shows run through a box: a free place with none is taken before one with some (an elevation's marks). */
  linesIn?: (box: Rect) => number;
}

export interface Placed {
  centre: Pt;
  /** False when every place was taken and this is the least bad. */
  free: boolean;
}

/** The elements whose bounds cover more than this share of the view's are a backdrop (a floor slab): a label may lie over them. */
const BACKDROP_SHARE = 0.3;

/** One outline a label keeps clear of: an element's outline (`piece` false) or another of its cut pieces (`piece` true). */
export interface SolidPiece {
  id: string;
  ring: readonly Pt[];
  b: Rect;
  piece: boolean;
}

/**
 * What a label keeps clear of among a view's elements: every cut piece of each (`LayoutElement.pieces`), its outline among them,
 * leaving out a backdrop (an element whose bounds cover more than `BACKDROP_SHARE` of all of theirs: a floor slab seen below the
 * cut), which a label may lie over. Door and window marks (`layoutLabels`) and room tags (`tagall/plan.ts`) both read it.
 */
export function solidPieces(elements: readonly LayoutElement[]): SolidPiece[] {
  const bounds = elements.map((e) => ({ e, b: ringBounds(e.ring) }));
  const all = unionRect(bounds.map((x) => x.b));
  const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);
  return bounds.filter((x) => !all || area(x.b) <= BACKDROP_SHARE * area(all))
    .flatMap(({ e }) => (e.pieces ?? [e.ring]).map((ring) => ({ id: e.id, ring, b: ringBounds(ring), piece: ring !== e.ring })));
}

/** How many of a view's elements a place comes nearer than the clear space, and whether the label would lie over a cut piece (`over`). With `first` it stops at the first one met: whether the place is clear, not how far from it. */
export type SolidHits = (id: string, c: Pt, w: number, h: number, first?: boolean) => { n: number; over: boolean };

/**
 * What a place of a label meets among the view's elements, read off a grid of step `cell`: an element's outline is kept its
 * clear space from; its other cut pieces (a wall its openings cut in four, a window's frame beside its glass) are kept off: a
 * label never lies over one. Measured on FZK at a 6 mm gap: two window marks sat on the wall piece beside their window, the
 * biggest piece being the only one looked at. Off, not the clear space from them, so a label that already lay clear of the cut
 * stays where it was.
 */
export function solidHits(elements: readonly LayoutElement[], clear: number, cell: number): SolidHits {
  const index = new RectIndex<SolidPiece>(cell);
  for (const o of solidPieces(elements)) index.add(o.b, o);
  return (id, c, w, h, first = false) => {
    const bare = rectAround(c, w, h);
    const r = growRect(bare, clear);
    let n = 0, over = false;
    index.query(r, (_, o) => {
      // A piece, its own element's included: kept off. Its own outline: the label stands its gap from it already.
      if (o.piece) {
        if (rectHitsRing(bare, o.ring)) { n++; over = true; }
      } else if (o.id !== id && rectHitsRing(r, o.ring)) n++;
      return first && n > 0;
    });
    return { n, over };
  };
}

export function layoutLabels(items: readonly LayoutItem[], scene: LayoutScene): Map<string, Placed> {
  const spacing = labelSpacing(scene.gapMm);
  const gap = spacing.gap * scene.paperUnit, clear = spacing.clear * scene.paperUnit;
  const all = unionRect(scene.elements.map((e) => ringBounds(e.ring)));
  const away = (c: Pt): Pt => {
    if (!all) return { x: 0, y: 0 };
    const d = { x: c.x - (all.x0 + all.x1) / 2, y: c.y - (all.y0 + all.y1) / 2 };
    const l = Math.hypot(d.x, d.y);
    return l < 1e-9 ? { x: 0, y: 0 } : { x: d.x / l, y: d.y / l };
  };
  // What a place is tested against sits on a grid as coarse as the biggest label: a place meets the few boxes near it, not all of them.
  const cell = Math.max(1e-6, ...items.map((i) => Math.max(i.w, i.h)));
  const taken = scene.annotations instanceof RectIndex ? scene.annotations : new RectIndex(cell);
  if (!(scene.annotations instanceof RectIndex)) for (const a of scene.annotations) taken.add(a);
  const solid = solidHits(scene.elements, clear, cell);
  const out = new Map<string, Placed>();
  /** The labels of this run and the names on the view: a label printed on one is read as neither. */
  const labels = new RectIndex(cell);
  for (const r of scene.names ?? []) labels.add(r);
  for (const item of items) {
    const box = orientedBox(item.ring);
    const centres = [...(item.preferred ?? []), ...candidateCentres({ box, w: item.w, h: item.h, gap, away: away(box.c) }), ...(item.fallback ?? [])];
    const hits = (c: Pt): { n: number; over: boolean } => {
      const { n, over } = solid(item.id, c, item.w, item.h);
      return { n: n + taken.count(growRect(rectAround(c, item.w, item.h), clear)), over };
    };
    let pick: (Placed & { rank: number }) | null = null;
    // With no free place, the least bad: one off the other labels and the names before one over them, then off every cut piece, then the fewest things too near.
    let least = { c: centres[0] ?? box.c, covers: Infinity, n: Infinity };
    // The best free place: in its home before out of it, then through the fewest lines (and what `cost` adds), then the first offered.
    for (const c of centres) {
      const { n, over } = hits(c);
      if (n === 0) {
        const rank = (item.home && !item.home(c) ? 1e6 : 0) + (item.cost?.(c) ?? 0) + (scene.linesIn?.(rectAround(c, item.w, item.h)) ?? 0);
        if (!pick || rank < pick.rank) pick = { centre: c, free: true, rank };
        if (rank === 0) break;
        continue;
      }
      const covers = (labels.any(rectAround(c, item.w, item.h)) ? 2 : 0) + (over ? 1 : 0);
      if (covers < least.covers || (covers === least.covers && n < least.n)) least = { c, covers, n };
    }
    const placed: Placed = pick ? { centre: pick.centre, free: true } : { centre: least.c, free: false };
    out.set(item.id, placed);
    const at = rectAround(placed.centre, item.w, item.h);
    taken.add(at);
    labels.add(at);
  }
  return out;
}
