/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two drafting faults put into the annotated AC20-FZK-Haus by hand, for the tests of the drawing check and its fixes: the annotation
 * itself no longer makes them. The figure "5.45" is dragged 17.5 mm from its line, which has a safe fix; "11.40" is dragged onto the
 * attic's roof wall, which has none. The annotation leaves one fault of its own, "7.11" 22.6 mm along its line, whose own place the
 * room's name takes: it has no safe fix either.
 */

type Draft = { shape: object };
type Dim = { type: string; a: { x: number; y: number }; b: { x: number; y: number }; textAt?: { x: number; y: number } };

/** `drafts` with the two figures dragged. */
export function dragFigures<D extends Draft>(drafts: readonly D[]): D[] {
  const lengths = { bedroom: 5.45, attic: 11.4 };
  let dragged = 0;
  const out = drafts.map((d) => {
    const s = d.shape as Dim;
    if (s.type !== 'dimension' || s.textAt) return d;
    const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), is = (l: number) => Math.abs(length - l) < 0.005;
    const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
    const textAt = is(lengths.bedroom) ? { x: mid.x - 1.75, y: mid.y } : is(lengths.attic) ? { x: mid.x, y: mid.y - 0.35 } : null;
    if (!textAt) return d;
    dragged++;
    return { ...d, shape: { ...s, textAt } };
  });
  if (dragged !== 2) throw new Error(`${dragged} figures dragged, not 2: the annotation of FZK changed`);
  return out;
}

/** What the drawing check then finds on the set, and what is left of it after the safe fixes. A long leader more in both until "7.11" went back on its line, when a room's name began to step aside for a dimension (`room-labels.ts`). */
export const DRAGGED_FAULTS = { 'text-over-cut': 1, 'long-leader': 1 };
export const DRAGGED_LEFT = { 'text-over-cut': 1 };
