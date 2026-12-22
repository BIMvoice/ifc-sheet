/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The points a circle or an arc is stroked by (`arcPoints`) are the doubles the stepping copied below gave, `arcPoints` as it stood
 * before its angles were kept per start and end: a drawing's circles now cost no trigonometry, and every point of every PDF, DXF
 * and screen path is still the number it was. Compared bit for bit (`Object.is`, so -0 is not 0).
 */

import { describe, expect, it } from 'vitest';
import { arcPoints } from './dimension-layout.js';
import type { Pt } from './draft-types.js';

/** `arcPoints` before this change, as it was. */
function steppedArc(c: Pt, r: number, start: number, end: number): Pt[] {
  const step = Math.PI / 48;
  let sweep = end - start;
  while (sweep <= 0) sweep += Math.PI * 2;
  const steps = Math.max(2, Math.ceil(sweep / step));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = start + (sweep * i) / steps;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}

/** Where two strokings first differ, bit for bit, or null when every point is the same. */
function firstDifference(got: readonly Pt[], want: readonly Pt[]): string | null {
  if (got.length !== want.length) return `${got.length} points, not ${want.length}`;
  const i = got.findIndex((p, k) => !Object.is(p.x, want[k]!.x) || !Object.is(p.y, want[k]!.y));
  return i < 0 ? null : `point ${i} is (${got[i]!.x}, ${got[i]!.y}), not (${want[i]!.x}, ${want[i]!.y})`;
}

type Arc = [c: Pt, r: number, start: number, end: number];
const TURN = Math.PI * 2;

/** Every arc stroked twice in a row (the second reads the kept angles), compared with the old stepping; the arcs that differ. */
function differing(arcs: readonly Arc[]): string[] {
  const out: string[] = [];
  for (const [c, r, start, end] of arcs) {
    for (const call of ['first', 'again']) {
      const d = firstDifference(arcPoints(c, r, start, end), steppedArc(c, r, start, end));
      if (d && out.length < 5) out.push(`${call} call, centre (${c.x}, ${c.y}), radius ${r}, from ${start} to ${end}: ${d}`);
    }
  }
  return out;
}

describe('arcPoints', () => {
  it('strokes circles and arcs to the points it always did', () => {
    const arcs: Arc[] = [
      [{ x: 0, y: 0 }, 1, 0, TURN], // a circle, as every circle is drawn
      [{ x: 12.5, y: -3.25 }, 0.45, 0, TURN], // another circle: the same angles, its own centre and radius
      [{ x: 0, y: 0 }, 1, 0, Math.PI / 2],
      [{ x: 0, y: 0 }, 1, Math.PI / 2, Math.PI], // the same sweep from another start: its own angles
      [{ x: 1, y: 2 }, 3, Math.PI, 0], // start after end: the arc goes on round
      [{ x: 1, y: 2 }, 3, 1, 1], // no sweep: a full turn
      [{ x: 1, y: 2 }, 3, 1, 1 + 1e-12], // a tiny sweep: two steps
      [{ x: 1, y: 2 }, 3, 1, 1 - 1e-12], // a tiny sweep back: just under a full turn
      [{ x: 1, y: 2 }, 3, -0, TURN], // -0 shares the angles of 0
      [{ x: 1, y: 2 }, 3, 0, -0],
      [{ x: -4, y: 7 }, 2, 3, -5 * Math.PI], // far back: the sweep is wound on, turn by turn
      [{ x: -4, y: 7 }, 2, -5 * Math.PI, 3], // more than a turn forward: more steps, and not kept
      [{ x: 0, y: 0 }, 0, 0.3, 2], // no radius
      [{ x: 0, y: 0 }, -1.5, 0.3, 2], // a negative radius
      [{ x: 0, y: 0 }, 1, Number.NaN, 1], // no points
    ];
    expect(differing(arcs)).toEqual([]);
    expect(arcPoints({ x: 0, y: 0 }, 1, 0, TURN).length).toBeGreaterThan(90);
  });

  it('strokes random arcs to the points it always did, and again after the kept angles start over', () => {
    const next = seeded(48);
    const sweeps = [1e-9, -1e-9, Math.PI / 2, -Math.PI / 2, Math.PI, TURN, -TURN, 0];
    const arcs = Array.from({ length: 1200 }, (): Arc => {
      // Half the starts on twelfths of a half turn, as door swings and drawn arcs mostly are; the rest anywhere in four turns.
      const start = next() < 0.5 ? (Math.round(next() * 24) - 12) * (Math.PI / 12) : (next() * 8 - 4) * Math.PI;
      const end = next() < 0.5 ? start + sweeps[Math.floor(next() * sweeps.length)]! : start + (next() * 14 - 7);
      return [{ x: next() * 200 - 100, y: next() * 200 - 100 }, next() * 5, start, end];
    });
    // 1,200 arcs is more than the angles kept, so the second pass reads arcs the store has dropped and made again.
    expect(differing(arcs)).toEqual([]);
    expect(differing(arcs)).toEqual([]);
  });
});

/** A seeded generator (mulberry32): the same arcs every run, so a failure names an arc that comes back. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
