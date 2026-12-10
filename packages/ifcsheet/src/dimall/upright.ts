/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Figures of short spans, written upright (a detail's strings). At 1:20 a span of 3.75 mm cannot carry "0.08" written along its line
 * (about 8 mm), so the figure is written horizontally, unrotated, just beside the line, centred on its own span, without a leader.
 * A span that even an upright figure does not fit in (shorter than the text) is left to the figure layout, which moves it out
 * with a short leader.
 */

import type { Pt } from '../draft-types.js';
import type { Rect } from '../text-leader.js';
import type { PlannedString } from './types.js';

/** Height of the text box above its baseline, in text heights (as `textBoxOf` draws it). */
const ASCENT = 1;
/** Clearance kept round a figure, in text heights. */
const PAD = 0.12;
const GAPS = [0.35, 0.7, 1.1];
const SLIDE = 0.25;

const hits = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Per span of `s`: where its upright figure is written (`textAt`, the baseline's middle), or null when the figure fits along its
 * span (it stays on the line) or no upright place was free. `up` is the reading direction of unrotated text in drawing space;
 * `widthOf` the width of the figure of a span; `obstacles` the lines and boxes it keeps clear of; `taken` receives the boxes used.
 */
export function uprightPlaces(s: PlannedString, spans: readonly { a: Pt; b: Pt }[], height: number, up: Pt, widthOf: (metres: number, height: number) => number, obstacles: readonly Rect[], taken: Rect[]): (Pt | null)[] {
  const pref = s.upright;
  if (pref === undefined) return spans.map(() => null);
  const n = s.outward, hh = ASCENT * height, pad = PAD * height;
  // The string's own extension lines bound the spans.
  const own = s.points.map((p): Rect => {
    const q = { x: p.x + n.x * (s.offset + 0.6 * height), y: p.y + n.y * (s.offset + 0.6 * height) };
    return { x0: Math.min(p.x, q.x) - 0.02 * height, y0: Math.min(p.y, q.y) - 0.02 * height, x1: Math.max(p.x, q.x) + 0.02 * height, y1: Math.max(p.y, q.y) + 0.02 * height };
  });
  return spans.map(({ a, b }): Pt | null => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const w = widthOf(len, height);
    if (w <= len - 0.6 * height) return null;
    const ua = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const reachAlong = (Math.abs(ua.x) * w + Math.abs(ua.y) * hh) / 2;
    const room = len / 2 - reachAlong - pad / 2;
    if (room < 0) return null;
    const reachAcross = (Math.abs(n.x) * w + Math.abs(n.y) * hh) / 2;
    const mid = { x: (a.x + b.x) / 2 + n.x * s.offset, y: (a.y + b.y) / 2 + n.y * s.offset };
    const slides = [0, ...Array.from({ length: Math.floor(room / (SLIDE * height)) }, (_, k) => (k + 1) * SLIDE * height).flatMap((d) => [d, -d])];
    for (const gap of GAPS) for (const side of [pref, -pref]) for (const slide of slides) {
      const d = side * (reachAcross + gap * height);
      const c = { x: mid.x + n.x * d + ua.x * slide, y: mid.y + n.y * d + ua.y * slide };
      const box: Rect = { x0: c.x - w / 2 - pad, y0: c.y - hh / 2 - pad, x1: c.x + w / 2 + pad, y1: c.y + hh / 2 + pad };
      if ([...obstacles, ...own, ...taken].some((r) => hits(box, r))) continue;
      taken.push(box);
      return { x: c.x - up.x * (hh / 2), y: c.y - up.y * (hh / 2) };
    }
    // None free beside its span (lines of the drawing cross it): out past the nearer end of the string, with a leader.
    const ends = [s.points[0], s.points[s.points.length - 1]].map((p) => ({ x: p.x + n.x * s.offset, y: p.y + n.y * s.offset }));
    const ahead = ua;
    const order = [0, 1].sort((i, j) => Math.hypot(ends[i].x - mid.x, ends[i].y - mid.y) - Math.hypot(ends[j].x - mid.x, ends[j].y - mid.y));
    for (const gap of GAPS) for (const e of order) for (const side of [pref, -pref, 0]) {
      const out = e === 0 ? -1 : 1;
      const c = {
        x: ends[e].x + ahead.x * out * (reachAlong + gap * height) + n.x * side * (reachAcross + gap * height),
        y: ends[e].y + ahead.y * out * (reachAlong + gap * height) + n.y * side * (reachAcross + gap * height),
      };
      const box: Rect = { x0: c.x - w / 2 - pad, y0: c.y - hh / 2 - pad, x1: c.x + w / 2 + pad, y1: c.y + hh / 2 + pad };
      if ([...obstacles, ...own, ...taken].some((r) => hits(box, r))) continue;
      // Its leader, from the middle of its span's line, runs clear of the figures already placed.
      const runs = Array.from({ length: 24 }, (_, i) => ({ x: mid.x + ((c.x - mid.x) * (i + 1)) / 25, y: mid.y + ((c.y - mid.y) * (i + 1)) / 25 }));
      if (runs.some((q) => taken.some((r) => q.x > r.x0 && q.x < r.x1 && q.y > r.y0 && q.y < r.y1))) continue;
      taken.push(box);
      return { x: c.x - up.x * (hh / 2), y: c.y - up.y * (hh / 2) };
    }
    return null;
  });
}
