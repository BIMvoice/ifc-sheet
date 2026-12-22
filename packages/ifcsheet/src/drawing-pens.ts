/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view's faces and lines grouped by pen (#34): every item styled by the view's one styler (`view-style.ts`), the items that
 * share a pen in one group, so a sheet stays a handful of paths. The web app's sheets (`viewport-pens.ts`, hence their PDF and
 * DXF and the view's DXF) and the headless sheets (`sheet-graphic.ts`) both group through here, so they cannot pen an item
 * differently. A segment that several lines lie on is drawn once (`line-overlap.ts`).
 */

import type { StyleItem, ViewStyler } from './view-style.js';
import { packedLines, withPlan, withoutOverlaps, type CoverLine, type StyledLine } from './line-overlap.js';
import type { OverlapPlan, PackedLines } from './line-overlap-plan.js';

const merged = new WeakMap<readonly StyleItem[], WeakMap<ViewStyler, StyledLine<StyleItem>[]>>();

/**
 * `lines` each segment once, styled by `styler` (`withoutOverlaps`). A view's pens, the lines its drafting canvas draws and the
 * lines its symbols give way to are all made from the same merge, so a drawing's lines given as one array are merged once per
 * styler and the result shared: on a heavy elevation the merge takes over a second, and a sheet asked for it twice
 * (a large model, 2026-12-18). A drawing's lines are not changed once made; a new drawing is a new array.
 */
function mergedLines<L extends StyleItem>(lines: Iterable<L>, styler: ViewStyler): readonly StyledLine<L>[] {
  const merge = (list: readonly L[]) => withoutOverlaps(list.map((item) => ({ item, style: styler.line(item) })));
  if (!Array.isArray(lines)) return merge([...lines]);
  const list = lines as readonly L[];
  let byStyler = merged.get(list);
  if (!byStyler) merged.set(list, (byStyler = new WeakMap()));
  let out = byStyler.get(styler) as StyledLine<L>[] | undefined;
  if (!out) byStyler.set(styler, (out = merge(list)));
  return out;
}

/** Whether `lines` are already merged for `styler`: the pens, the lines drawn once and the cover lines then cost no merge. */
export function hasMergedLines(lines: Iterable<StyleItem>, styler: ViewStyler): boolean {
  return Array.isArray(lines) && merged.get(lines)?.has(styler) === true;
}

/** A merge to be worked out elsewhere (a worker): what it reads of the lines, and where its answer goes. */
export interface MergeAhead {
  /** What the merge reads of the lines, in new arrays each time (they may be handed over and lost). */
  pack(): PackedLines;
  /** Keeps the merge `plan` describes as these lines' and this styler's, as if it had been worked out here. The plan must be `overlapPlan` of `pack()`. */
  prime(plan: OverlapPlan): void;
}

/**
 * The merge of `lines` for `styler`, to be worked out ahead of its first use and off the thread (`overlapPlan`, which reads only
 * numbers): the lines are styled here, once, and `prime` keeps the answer where `penGroups`, `linesDrawnOnce` and `coverLinesOf`
 * look for it. The plan is the one `withoutOverlaps` makes, so the merge is the same wherever it was worked out.
 */
export function mergeAhead<L extends StyleItem>(lines: readonly L[], styler: ViewStyler): MergeAhead {
  const styled = lines.map((item) => ({ item, style: styler.line(item) }));
  return {
    pack: () => packedLines(styled),
    prime(plan) {
      let byStyler = merged.get(lines);
      if (!byStyler) merged.set(lines, (byStyler = new WeakMap()));
      // A merge already kept is the same merge: the first stays, as what was made from it is shared by identity.
      if (!byStyler.has(styler)) byStyler.set(styler, withPlan(styled, plan));
    },
  };
}

/** The layer a pen goes on: a colour scheme's fill, a cut face's fill, the hidden, seen and cut lines, a plan's door and window symbols, a material's hatch and its membrane lines (#645). */
export type PenLayer = 'COLOUR' | 'FILL' | 'HIDDEN' | 'SEEN' | 'CUT' | 'SYMBOLS' | 'HATCH' | 'MEMBRANE';

export interface PenGroup<F, L> {
  key: string;
  layer: PenLayer;
  /** Null: a fill. */
  stroke: string | null;
  /** Paper mm (0 for a fill). */
  width: number;
  fill: string | null;
  /** SVG dash text, paper mm (`1.5 1`); absent: solid. */
  dash?: string;
  faces: F[];
  lines: L[];
}

/**
 * The pens of `faces` (filled in the order given, a colour scheme's rooms first) and `lines`, in first-use order. An item the
 * view does not show is left out. `split`, when given, keeps lines of different subjects apart (the CAD layer standard splits a
 * pen per element class and material); it adds to the key only.
 */
export function penGroups<F extends StyleItem, L extends StyleItem>(
  faces: Iterable<F>, lines: Iterable<L>, styler: ViewStyler, split?: (item: F | L) => string,
): PenGroup<F, L>[] {
  const groups = new Map<string, PenGroup<F, L>>();
  const at = (key: string, make: () => Omit<PenGroup<F, L>, 'key' | 'faces' | 'lines'>): PenGroup<F, L> => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, ...make(), faces: [], lines: [] }));
    return g;
  };
  for (const face of faces) {
    const s = styler.face(face);
    if (!s.visible || s.fill === null) continue;
    const fill = s.fill;
    // A cut fill is kept apart by subject as its lines are, so a DXF by element puts each element's poché on its own layer; a scheme's colour is the room's.
    at(s.scheme ? `scheme:${fill}` : `fill:${fill}${split ? split(face) : ''}`, () => ({ layer: s.scheme ? 'COLOUR' : 'FILL', stroke: null, width: 0, fill })).faces.push(face);
  }
  // A segment several items lie on is drawn once, in the heaviest pen (`line-overlap.ts`).
  for (const { item: line, style: s } of mergedLines(lines, styler)) {
    if (!s.visible) continue;
    const who = split ? split(line) : '';
    const dash = s.dash.length ? s.dash.join(' ') : undefined;
    const key = s.kind === 'hidden' ? `hidden:${s.stroke}:${s.weight}:${dash ?? ''}${who}` : `${s.kind === 'cut' ? 'cut' : 'seen'}:${s.stroke}:${s.weight}:${dash ?? ''}${who}`;
    const layer: PenLayer = s.kind === 'hidden' ? 'HIDDEN' : s.kind === 'cut' ? 'CUT' : 'SEEN';
    at(key, () => ({ layer, stroke: s.stroke, width: s.weight, fill: null, ...(dash ? { dash } : {}) })).lines.push(line);
  }
  return [...groups.values()];
}

/**
 * The lines a view draws, each segment once (`line-overlap.ts`): what the sheets' pens are grouped from, for the drafting view's
 * canvas to draw the same lines. A line the view does not draw is passed on as it is.
 */
export function linesDrawnOnce<L extends StyleItem>(lines: Iterable<L>, styler: ViewStyler): L[] {
  return mergedLines(lines, styler).map((l) => l.item);
}

/**
 * The lines a view draws that its door and window symbols give way to (`shapesOffLines`): its cut and seen lines, each once,
 * that the view draws. The engine's sheets and the app's give the same lines.
 */
export function coverLinesOf(lines: Iterable<StyleItem>, styler: ViewStyler): CoverLine[] {
  const out: CoverLine[] = [];
  for (const { item, style } of mergedLines(lines, styler)) {
    if (!style.visible || style.kind === 'hidden' || !item.line) continue;
    out.push({ start: item.line.start, end: item.line.end, cut: style.kind === 'cut' });
  }
  return out;
}

/** Paint order of a sheet's pens: fills, then hidden lines, then lines thinner than the cut pen, then the rest. */
export function penOrder(p: { fill: string | null; layer: string; width: number }, cutPen: number): number {
  return p.fill ? 0 : p.layer === 'HATCH' ? 1 : p.layer === 'HIDDEN' ? 2 : p.width < cutPen ? 3 : 4;
}
