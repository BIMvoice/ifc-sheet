/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * On a plan the window marks along one side of the building stand on the same side of their wall, as they are drawn by hand:
 * outside it, in the row the dimension strings leave them, or all inside where more than one in four has no space outside (a loggia, balconies).
 * Placed one by one they do not: what little stands beside each window (a balcony, a column, a wall layer) decides. So the
 * marks are placed looking outside first, and the sides where too few found a place there are placed again looking inside first.
 */

import type { Pt } from '../draft-types.js';
import { LONG_RATIO, orientedBox } from '../labels/label-candidates.js';
import { ringBounds, unionRect } from '../labels/label-geometry.js';
import type { LayoutElement, LayoutItem, Placed } from '../labels/label-layout.js';

/** How far from its window (paper millimetres) a mark goes to stand on the side of the others. */
const NEAR_MM = 10;
/** A side's marks stand outside when at least this many find a place there for each one that does not. */
const OUTSIDE_SHARE = 3;

interface Window { id: string; key: string; side: (c: Pt) => 1 | -1 | 0; far: (c: Pt) => number }

/** A window as its wall runs: which side of the building it is on, and on which side of it a point is (1 outside, -1 inside, 0 in line with it). */
function windowOf(item: LayoutItem, middle: Pt): Window | null {
  const { c, v, hu, hv } = orientedBox(item.ring);
  if (hu < LONG_RATIO * hv) return null;
  const depth = (p: Pt) => (p.x - c.x) * v.x + (p.y - c.y) * v.y;
  const out = -depth(middle) >= 0 ? 1 : -1;
  const n = { x: v.x * out, y: v.y * out };
  // How far a mark on that side reaches back toward the window: half its size along the normal.
  const half = (Math.abs(v.x) * item.w + Math.abs(v.y) * item.h) / 2;
  return {
    id: item.id, key: `${Math.round((Math.atan2(n.y, n.x) * 36) / Math.PI + 72) % 72}`,
    side: (p) => { const d = depth(p) * out; return d - half > hv - 1e-6 ? 1 : d + half < -hv + 1e-6 ? -1 : 0; },
    far: (p) => Math.abs(depth(p)) - half - hv,
  };
}

/** The window marks looking for a place outside their wall first, and once `placed` so, the ones to place looking inside first. */
export function windowSides(items: readonly LayoutItem[], isWindow: (id: string) => boolean, elements: readonly LayoutElement[], paperUnit: number): { outside: LayoutItem[]; settled: (placed: ReadonlyMap<string, Placed>) => LayoutItem[] } {
  const all = unionRect(elements.map((e) => ringBounds(e.ring)));
  const middle = all ? { x: (all.x0 + all.x1) / 2, y: (all.y0 + all.y1) / 2 } : null;
  const windows = new Map(items.flatMap((i) => { const w = middle && isWindow(i.id) ? windowOf(i, middle) : null; return w ? [[i.id, w] as const] : []; }));
  const looking = (wanted: (w: Window) => 1 | -1): LayoutItem[] => items.map((item) => {
    const w = windows.get(item.id);
    return w ? { ...item, home: (c) => w.side(c) === wanted(w) && w.far(c) <= NEAR_MM * paperUnit } : item;
  });
  return {
    outside: looking(() => 1),
    settled: (placed) => {
      const inside = new Map<string, number>();
      for (const w of windows.values()) {
        const spot = placed.get(w.id);
        const isOut = !!spot?.free && w.side(spot.centre) > 0 && w.far(spot.centre) <= NEAR_MM * paperUnit;
        inside.set(w.key, (inside.get(w.key) ?? 0) + (isOut ? -1 : OUTSIDE_SHARE));
      }
      return looking((w) => (inside.get(w.key)! > 0 ? -1 : 1));
    },
  };
}
