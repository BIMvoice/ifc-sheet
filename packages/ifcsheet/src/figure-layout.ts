/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the figures of dimension strings go. A figure that does not fit its
 * span, or would sit on an extension line or on another figure, is moved the
 * way a draughtsman moves it: along the line inside its own span when another
 * string's extension line crosses the middle, else above or below the line in
 * turn, or out past the end of the string, each with a short leader. The figures
 * that fit take their places first (#964). Pure and deterministic: the
 * same strings give the same places, and a figure is never put where it would
 * touch another figure, a line of any string of the facade, or a given obstacle.
 *
 * The frame is the facade's: `u` runs along the strings, `v` outward from the
 * face of the building. A figure sits above its dimension line in the text's
 * own reading frame, which is outward or inward depending on the facade;
 * `sigma` says which (+1 outward). Lifts are in text heights, positive toward
 * the side the figure reads on ("up").
 */

import { clipSegment } from './clip.js';
import { readableDeg } from './draft-look.js';
import type { Pt } from './draft-types.js';
import { leaderPieces, leaderSegments, type FigureLeader } from './figure-leader.js';

/** An axis-aligned obstacle in the facade frame. */
export interface FigureBox { u0: number; u1: number; v0: number; v1: number }

/** One string of a facade, or of a side with several: where its points are, how far out its line is, and how wide each span's figure is. */
export interface FacadeString {
  /** Positions along the string, ascending. */
  points: readonly number[];
  /** Distance of the dimension line from the frame's face. */
  offset: number;
  /** Where the string's own face is in the frame, which its extension lines run from; zero when left out. */
  face?: number;
  /** Width of the figure of each span (`points.length - 1` of them). */
  widths: readonly number[];
}

export interface FigurePlace {
  /** Text heights across the line, toward the reading side (0: on the line). */
  lift: number;
  /** Shift along the string. */
  du: number;
  /** Whether the figure is clear of everything; false only when no place was free. */
  clear: boolean;
}

export interface FigureOptions {
  /** Text height. */
  height: number;
  /** +1 when the figure's reading side is the outward one. */
  sigma: 1 | -1;
  /** How far the extension lines run past the dimension line. */
  over: number;
  /** Other things the figures must keep clear of (section lines and marks, other annotation). */
  obstacles?: readonly FigureBox[];
  /** The shape of a moved figure's leader (#975, #1018): which leaders cross a figure is judged on it. Absent: straight. */
  leader?: FigureLeader;
  /** Set: the extension lines run this far from the dimension line toward the face, not from the face (#976). */
  extLength?: number;
}

/** Lift above and below the line, in text heights: past the extension lines' overshoot on the outward side, short of the next string. */
export const LIFT_UP = 1.3;
export const LIFT_DOWN = -1.9;
/** Gap between the line and the figure's baseline, and the height of the figure's glyphs, in text heights. */
const GAP = 0.3;
const ASCENT = 0.72;
/** Clearance kept round a figure, along and across, in text heights. */
const PAD_U = 0.25;
const PAD_V = 0.15;
/**
 * Clearance along the line of a figure that stays on it, between its two extension lines: with their half-thickness 0.3 mm to the axis
 * of each, for a 2.5 mm figure (#964). A moved figure keeps the wider `PAD_U`: nothing but the gap says which span it belongs to.
 */
const PAD_ON = 0.08;
/** The step, in text heights, a figure slides by along the line inside its span. */
const SLIDE = 0.25;
/** Half-thickness given to a line, in text heights. */
const THIN = 0.04;
/** How many figure widths past the end of a string a narrow span may send its figure. */
const REACH = 3;
const SHIFTS = 16;

const hits = (a: FigureBox, b: FigureBox) => a.u0 < b.u1 && b.u0 < a.u1 && a.v0 < b.v1 && b.v0 < a.v1;

/** The reading side ("up") of text along `along`, in drawing space, for a view whose screen has these signs. */
export function figureUp(along: Pt, screenUp: 1 | -1, screenRight: 1 | -1): Pt {
  const turn = readableDeg((Math.atan2(-screenUp * along.y, screenRight * along.x) * 180) / Math.PI);
  const phi = (turn * Math.PI) / 180;
  return { x: Math.sin(phi) * screenRight, y: -Math.cos(phi) * -screenUp };
}

/** Where along the line, and how far across it, a figure at `lift` sits: its glyph box, in the facade frame. */
function band(line: number, lift: number, o: FigureOptions): [number, number] {
  const h = o.height;
  const a = lift * h + GAP * h, b = a + ASCENT * h;
  const [p, q] = [line + o.sigma * a, line + o.sigma * b];
  return p < q ? [p, q] : [q, p];
}

/** The lines of a facade's strings: each dimension line and every extension line from the face to past its line. */
function lineBoxes(strings: readonly FacadeString[], o: FigureOptions): FigureBox[] {
  const t = THIN * o.height;
  return strings.flatMap((s) => {
    if (s.points.length < 2) return [];
    const far = s.offset + o.over, face = s.face ?? 0;
    // A set length runs back from the line toward the face, never past it.
    const near = o.extLength === undefined ? face : s.offset - Math.sign(s.offset - face) * Math.min(o.extLength, Math.abs(s.offset - face));
    return [
      { u0: s.points[0], u1: s.points[s.points.length - 1], v0: s.offset - t, v1: s.offset + t },
      ...s.points.map((u) => ({ u0: u - t, u1: u + t, v0: Math.min(near, far), v1: Math.max(near, far) })),
    ];
  });
}

/**
 * The places of every figure of a facade's strings, one entry per string, one per span. First the figures that fit on
 * their line at the middle of their span, of every string, then those that fit on it beside the middle, then the rest,
 * string by string from the innermost, span by span: a moved figure never takes the place of one that fits.
 */
export function layoutFacade(strings: readonly FacadeString[], o: FigureOptions): FigurePlace[][] {
  const h = o.height;
  const fixed = [...lineBoxes(strings, o), ...(o.obstacles ?? [])];
  const placed: FigureBox[] = [];
  /** What the placed figures' glyphs fill, and the leaders of the moved ones. */
  const glyphs: FigureBox[] = [], leaders: { a: Pt; b: Pt }[][] = [];
  const free = (b: FigureBox) => !fixed.some((q) => hits(b, q)) && !placed.some((q) => hits(b, q));
  const boxOf = (s: FacadeString, i: number, lift: number, du: number, pad: number): FigureBox => {
    const at = (s.points[i] + s.points[i + 1]) / 2 + du, half = s.widths[i] / 2 + pad * h;
    const [v0, v1] = band(s.offset, lift, o);
    return { u0: at - half, u1: at + half, v0: v0 - PAD_V * h, v1: v1 + PAD_V * h };
  };
  const glyphsOf = (s: FacadeString, i: number, lift: number, du: number): FigureBox => {
    const b = boxOf(s, i, lift, du, 0);
    return { ...b, v0: b.v0 + PAD_V * h, v1: b.v1 - PAD_V * h };
  };
  const put = (s: FacadeString, i: number, lift: number, du: number, pad: number) => {
    placed.push(boxOf(s, i, lift, du, pad));
    glyphs.push(glyphsOf(s, i, lift, du));
  };
  /** The leader a moved figure carries, as `leaderOf` and the style's shape draw it, in the facade's frame: its segments. */
  const leaderTo = (s: FacadeString, i: number, lift: number, du: number) => {
    const u = (s.points[i] + s.points[i + 1]) / 2, half = s.widths[i] / 2;
    const end = lift * h + (lift < 0 ? (GAP + ASCENT) * h : 0);
    const a = { x: u, y: s.offset }, b = { x: u + du + Math.max(-half, Math.min(half, -du)), y: s.offset + o.sigma * end };
    return leaderSegments(leaderPieces(o.leader, a, b, { x: 1, y: 0 }));
  };
  const crosses = (l: readonly { a: Pt; b: Pt }[], b: FigureBox) => l.some((g) => clipSegment(g.a, g.b, { x: b.u0, y: b.v0, w: b.u1 - b.u0, h: b.v1 - b.v0 }) !== null);
  const out: (FigurePlace | undefined)[][] = strings.map((s) => s.widths.map(() => undefined));
  /** Leave on the line, at the first of its `shifts` that is free, every figure still without a place. */
  const onLine = (shifts: (s: FacadeString, i: number) => readonly number[]) => strings.forEach((s, n) => s.widths.forEach((_, i) => {
    const du = out[n][i] ? undefined : shifts(s, i).find((d) => free(boxOf(s, i, 0, d, PAD_ON)));
    if (du === undefined) return;
    put(s, i, 0, du, PAD_ON);
    out[n][i] = { lift: 0, du, clear: true };
  }));
  onLine(() => [0]);
  onLine((s, i) => {
    const room = (s.points[i + 1] - s.points[i] - s.widths[i]) / 2 - (PAD_ON + THIN) * h;
    return Array.from({ length: Math.max(0, Math.floor(room / (SLIDE * h) + 1e-9)) }, (_, k) => (k + 1) * SLIDE * h).flatMap((d) => [d, -d]);
  });
  return strings.map((s, n) => {
    let lifted = 0;
    return s.widths.map((w, i): FigurePlace => {
      const stays = out[n][i];
      if (stays) return stays;
      const mid = (s.points[i] + s.points[i + 1]) / 2;
      const first = s.points[0], last = s.points[s.points.length - 1];
      const sides = lifted % 2 === 0 ? [LIFT_UP, LIFT_DOWN] : [LIFT_DOWN, LIFT_UP];
      const step = w / 2 + PAD_U * h;
      // Out past an end of the string, on the line, one figure's width further for each slot; nearer end first,
      // and only for a span close to that end (further in, the leader would run over other spans).
      const slotW = w + 2 * PAD_U * h;
      const ends = mid - first <= last - mid ? ['start', 'end'] : ['end', 'start'];
      const endCandidates: [number, number][] = [];
      for (let slot = 0; slot < 3; slot++) {
        for (const end of ends) {
          const reach = end === 'start' ? mid - first : last - mid;
          if (reach > REACH * slotW) continue;
          const at = end === 'start' ? first - w / 2 - 2 * PAD_U * h - slot * slotW : last + w / 2 + 2 * PAD_U * h + slot * slotW;
          endCandidates.push([0, at - mid]);
        }
      }
      const candidates: [number, number][] = [...sides.map((l): [number, number] => [l, 0]), ...endCandidates];
      for (let k = 1; k <= SHIFTS; k++) for (const sign of [1, -1]) for (const l of sides) candidates.push([l, (sign * k * step) / 2]);
      // The free place whose leader is shortest (earlier candidates win a tie), of those where it runs through no figure and no leader runs through this one, when there is one.
      const cost = ([lift, du]: [number, number]) => Math.hypot(du, lift * h);
      const open = candidates.filter(([lift, du]) => free(boxOf(s, i, lift, du, PAD_U)));
      const apart = open.filter(([lift, du]) => {
        const own = glyphsOf(s, i, lift, du), leader = leaderTo(s, i, lift, du);
        return !glyphs.some((q) => crosses(leader, q)) && !leaders.some((l) => crosses(l, own));
      });
      const pick = (apart.length ? apart : open).reduce<[number, number] | undefined>((best, c) => (best === undefined || cost(c) < cost(best) - 1e-9 ? c : best), undefined);
      const [lift, du] = pick ?? [sides[0], 0];
      lifted++;
      put(s, i, lift, du, PAD_U);
      leaders.push(leaderTo(s, i, lift, du));
      return { lift, du, clear: pick !== undefined };
    });
  });
}

/**
 * The leader of a figure moved off its line: from `from` (the middle of the dimension line) to the near edge of the
 * figure, whose anchor is `textAt` and whose width is `width` along `along`. It ends at the top of the glyphs when the
 * figure sits on the far side of the line from its reading side, so it never crosses the figure. `null` when the
 * figure is within half a height of where it started.
 */
export function leaderOf(from: Pt, textAt: Pt, height: number, up: Pt, along: Pt, width: number): { a: Pt; b: Pt } | null {
  const dx = textAt.x - from.x, dy = textAt.y - from.y;
  if (Math.hypot(dx, dy) < 0.5 * height) return null;
  const across = dx * up.x + dy * up.y;
  const reach = across < 0 ? (GAP + ASCENT) * height : 0;
  const slide = Math.max(-width / 2, Math.min(width / 2, -(dx * along.x + dy * along.y)));
  return { a: from, b: { x: textAt.x + up.x * reach + along.x * slide, y: textAt.y + up.y * reach + along.y * slide } };
}
