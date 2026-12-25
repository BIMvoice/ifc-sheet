/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a plan draws in front of a facade that is no wall (a balcony, a canopy, entrance steps): a dimension string stands beyond
 * it, so its line and its figures do not run across it. Extension lines cross it, as they do on a drawing made by hand.
 */

import type { Pt } from '../draft-types.js';
import type { Facade } from './facades.js';

/** A line along the facade (`s`) and outward from it (`d`). */
export interface AheadLine { s0: number; s1: number; d0: number; d1: number }

/** How deep (metres) inside a facade's face a line may start and still be of something that stands on the facade: a section's cut line runs on through the building. */
const ON_FACE = 0.3;
/** Nearer the face than this (metres) is the facade's own: a sill, a finish, a plinth. */
const OWN = 0.15;

/** The lines in front of the facade `f` that end within `limit` of its face, in its frame. */
export function linesAhead(lines: readonly { a: Pt; b: Pt }[], f: Facade, limit: number): AheadLine[] {
  const out: AheadLine[] = [];
  for (const { a, b } of lines) {
    const da = a.x * f.n.x + a.y * f.n.y - f.D, db = b.x * f.n.x + b.y * f.n.y - f.D;
    const d0 = Math.min(da, db), d1 = Math.max(da, db);
    if (d0 < -ON_FACE || d1 < OWN || d1 > limit) continue;
    const sa = a.x * f.u.x + a.y * f.u.y, sb = b.x * f.u.x + b.y * f.u.y;
    out.push({ s0: Math.min(sa, sb), s1: Math.max(sa, sb), d0, d1 });
  }
  return out;
}

/**
 * The first place from `offset` outward where a string from `s0` to `s1`, with its figures `band` deep on the facade's side of it,
 * runs across none of the lines; `offset` itself when there is none within `limit`.
 */
export function pastLines(ahead: readonly AheadLine[], s0: number, s1: number, offset: number, band: number, limit: number): number {
  let at = offset;
  for (let round = 0; round < 32 && at <= limit; round++) {
    let far = -Infinity;
    for (const l of ahead) if (l.s1 > s0 && l.s0 < s1 && l.d0 < at && l.d1 > at - band + 1e-6) far = Math.max(far, l.d1);
    if (far === -Infinity) return at;
    at = far + band;
  }
  return offset;
}
