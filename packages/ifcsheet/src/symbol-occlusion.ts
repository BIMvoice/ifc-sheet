/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The lines of a door or window symbol an elevation or section draws, cut to what nothing in front of them hides. The symbols go over
 * the drawing after its hidden lines were removed, so a window behind a free-standing frame, column or beam had its frame and glazing bars
 * drawn straight through the member in front of it (the north elevation of a sample model, where an IfcColumn frame stands 0.9 m in
 * front of the facade's windows). A line is left out where a triangle of another element lies in front of it (`pane-regions.ts`, the same
 * test the panes are cut with), and only an element WHOLLY in front of the symbol's own element cuts it (`farthestDepths`): a symbol is
 * the element's measured box, whose frame reaches into its own wall behind the wall's face (every window of the FZK house), and the wall
 * it sits in, its reveals and anything else reaching back to its depth are left to the drawing as they always were. A point within
 * `EDGE` of a free point counts as free: a frame line lies on the edge of what covers it.
 */

import type { DraftShape } from './draft-types.js';
import { coverTest, nearTriangles, STRIDE } from './occluder-grid.js';
import { boxOfShapes, type Occluders } from './pane-regions.js';
import { flattenShape } from './symbols.js';

type Pt = { x: number; y: number };

/** Metres: a point this close to a free one is on the edge of what covers it, and stays drawn. */
const EDGE = 0.01;
/** Sample spacing along a line (metres) before the change from drawn to hidden is bisected. */
const STEP = 0.05;
/** Halvings of the gap between two samples that disagree: under half a millimetre for a step of 5 cm. */
const BISECTIONS = 7;

/** The farthest view depth of each element among `occ`'s triangles, by express id. */
export function farthestDepths(occ: Occluders): Map<number, number> {
  const out = new Map<number, number>();
  for (let t = 0; t < occ.count; t++) {
    const o = t * STRIDE;
    const d = Math.max(occ.tri[o + 6], occ.tri[o + 7], occ.tri[o + 8]);
    if (d > (out.get(occ.owner[t]) ?? -Infinity)) out.set(occ.owner[t], d);
  }
  return out;
}

/**
 * `shapes` (one symbol's lines, drawing frame) cut to the parts no element wholly in front of it hides: `limit` is the depth a cover
 * must be nearer than all over (the element's nearest view depth less `IN_FRONT`), `self` its express id, `farthest` the elements' farthest
 * depths (`farthestDepths`). A shape nothing covers is returned as it is; a covered one as the open polylines of its free runs; a wholly
 * covered one is left out.
 */
export function visibleSymbolShapes(shapes: readonly DraftShape[], limit: number, self: number, occ: Occluders, farthest: ReadonlyMap<number, number>): DraftShape[] {
  if (shapes.length === 0 || occ.count === 0) return [...shapes];
  const box = boxOfShapes(shapes.map((s) => ({ type: 'polyline' as const, pts: flattenShape(s).pts, closed: false })));
  if (!box) return [...shapes];
  const around = { x0: box.x0 - EDGE, y0: box.y0 - EDGE, x1: box.x1 + EDGE, y1: box.y1 + EDGE };
  const near = nearTriangles(occ, around, self, limit).filter((o) => (farthest.get(occ.owner[o / STRIDE]) ?? Infinity) < limit);
  if (near.length === 0) return [...shapes];
  const at = coverTest(occ, near, around, limit);
  // Hidden only where the point and its four neighbours at `EDGE` are all covered.
  const hidden = (p: Pt) => at(p.x, p.y) && at(p.x + EDGE, p.y) && at(p.x - EDGE, p.y) && at(p.x, p.y + EDGE) && at(p.x, p.y - EDGE);
  const out: DraftShape[] = [];
  for (const shape of shapes) {
    const { pts, closed } = flattenShape(shape);
    const ring = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
    const runs: Pt[][] = [];
    let run: Pt[] | null = null;
    let whole = true;
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i], b = ring[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
      const lerp = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      let prevT = 0;
      let prevHidden = hidden(a);
      if (prevHidden) whole = false;
      if (!prevHidden && !run) run = [a];
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const p = k === n ? b : lerp(t);
        const h = hidden(p);
        if (h) whole = false;
        if (h !== prevHidden) {
          let lo = prevT, hi = t;
          for (let j = 0; j < BISECTIONS; j++) {
            const mid = (lo + hi) / 2;
            if (hidden(lerp(mid)) === prevHidden) lo = mid; else hi = mid;
          }
          const cut = lerp((lo + hi) / 2);
          if (prevHidden) run = [cut];
          else if (run) { run.push(cut); runs.push(run); run = null; }
        }
        prevT = t;
        prevHidden = h;
      }
      if (!prevHidden && run) run.push(b);
    }
    if (whole) { out.push(shape); continue; }
    if (run && run.length > 1) runs.push(run);
    for (const r of runs) {
      const pts2 = r.filter((p, i) => i === 0 || p.x !== r[i - 1].x || p.y !== r[i - 1].y);
      if (pts2.length > 1) out.push({ type: 'polyline', pts: pts2, closed: false });
    }
  }
  return out;
}
