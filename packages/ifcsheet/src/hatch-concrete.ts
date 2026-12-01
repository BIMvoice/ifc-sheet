/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The CONCRETE2 hatch (#969): aggregate (small triangles of every size, angle and place) and sand (dots), laid out once on a
 * large tile that repeats every {@link CONCRETE_TILE} pattern units (about 1.1 m at its default scale), so no two triangles
 * in a wall alike.
 *
 * A `.pat` family cannot be random, but a lattice of one can be large: a family of lines at direction u = (a, b) (whole numbers,
 * no common factor) repeats a dash every `TILE * |u|` along the line, and its lines lie `TILE / |u|` apart, so one dash is
 * copied on the lattice TILE x TILE and the tile is the area of that lattice. Each triangle edge is one such family (a single
 * dash on the line through the edge), the sand is a few families with many dots. Every number is drawn from a seeded integer
 * generator and rounded to a millionth, so the pattern is the same on every machine, on screen, in SVG, PDF and DXF, and
 * the plain `.pat` the DXF carries is the pattern itself. The pattern is anchored at the drawing's origin, so two walls side by
 * side show one texture.
 */

import type { HatchLineFamily } from './hatch-pattern.js';

/** The repeat of the tile, in pattern units. */
export const CONCRETE_TILE = 56;
/** Triangles are laid on a grid of this many units, so every edge direction is a whole-number vector. */
const STEP = 0.25;
const CELLS = 8;
const CELL = CONCRETE_TILE / STEP / CELLS;
const SEED = 969;
/** Longest edge direction (`|u|`), which keeps the lines of a family at least `TILE / 7` apart (few lines per region). */
const MAX_DIRECTION = 7;
const DOT_LENGTH = 0.3;
const DOTS_PER_FAMILY = 44;
const SAND_DIRECTIONS: readonly (readonly [number, number])[] = [[1, 3], [3, -1], [2, 5], [5, -2], [3, 4], [4, -3]];

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6 + 0; // + 0: no minus zero

/** mulberry32: integer arithmetic only, so the same numbers on every engine. */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** A family of lines in direction u whose lattice is the tile's, with `dashes` along its first line from `origin`. */
function tiledFamily(u: readonly [number, number], origin: readonly [number, number], dashes: number[]): HatchLineFamily {
  const [a, b] = u;
  const len = Math.hypot(a, b);
  // A whole-number step (c, e) with a*e - b*c = 1: line k starts at k * TILE * (c, e), so the lines tile the plane with no gap.
  let best: [number, number] | null = null;
  for (let c = -MAX_DIRECTION; c <= MAX_DIRECTION; c++) {
    for (let e = -MAX_DIRECTION; e <= MAX_DIRECTION; e++) {
      if (a * e - b * c === 1 && (!best || Math.abs(c) + Math.abs(e) < Math.abs(best[0]) + Math.abs(best[1]))) best = [c, e];
    }
  }
  if (!best) throw new Error(`concrete tile: no lattice step for direction ${a},${b}`);
  const period = r6(CONCRETE_TILE * len);
  const shift = (((CONCRETE_TILE * (a * best[0] + b * best[1])) / len) % period + period) % period;
  return {
    angleDeg: r6((Math.atan2(b, a) * 180) / Math.PI),
    origin: { x: r6(origin[0]), y: r6(origin[1]) },
    deltaX: r6(shift),
    deltaY: r6(CONCRETE_TILE / len),
    dashes,
  };
}

/** The line family of one triangle edge from `p` by `(ex, ey)` grid steps. */
function edgeFamily(p: readonly [number, number], ex: number, ey: number): HatchLineFamily {
  const g = gcd(ex, ey);
  const u: [number, number] = [ex / g, ey / g];
  const period = r6(CONCRETE_TILE * Math.hypot(u[0], u[1]));
  const length = r6(Math.hypot(ex, ey) * STEP);
  return tiledFamily(u, [p[0] * STEP, p[1] * STEP], [length, -r6(period - length)]);
}

interface Triangle {
  edges: [number, number][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A triangle of edges 1 to 2.5 units whose three edge directions are short whole-number vectors. */
function triangle(rand: () => number): Triangle {
  const pick = (): number => Math.floor(rand() * 21) - 10;
  for (;;) {
    const b: [number, number] = [pick(), pick()];
    const c: [number, number] = [pick(), pick()];
    const edges: [number, number][] = [b, [c[0] - b[0], c[1] - b[1]], [-c[0], -c[1]]];
    const sound = edges.every(([x, y]) => {
      const l = Math.hypot(x, y);
      const g = gcd(x, y);
      return l >= 4 && l <= 10 && Math.hypot(x / g, y / g) <= MAX_DIRECTION;
    });
    if (!sound || Math.abs(b[0] * c[1] - b[1] * c[0]) < 24) continue;
    return { edges, minX: Math.min(0, b[0], c[0]), minY: Math.min(0, b[1], c[1]), maxX: Math.max(0, b[0], c[0]), maxY: Math.max(0, b[1], c[1]) };
  }
}

/** The families of CONCRETE2. */
export function concreteFamilies(): HatchLineFamily[] {
  const rand = generator(SEED);
  const out: HatchLineFamily[] = [];
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const t = triangle(rand);
      // Anywhere in its cell that keeps the whole triangle in it.
      const x0 = i * CELL - t.minX + Math.floor(rand() * (CELL - (t.maxX - t.minX) + 1));
      const y0 = j * CELL - t.minY + Math.floor(rand() * (CELL - (t.maxY - t.minY) + 1));
      let at: [number, number] = [x0, y0];
      for (const [ex, ey] of t.edges) {
        out.push(edgeFamily(at, ex, ey));
        at = [at[0] + ex, at[1] + ey];
      }
    }
  }
  for (const u of SAND_DIRECTIONS) {
    const period = r6(CONCRETE_TILE * Math.hypot(u[0], u[1]));
    const slots = Math.floor((period - DOT_LENGTH) / (2 * DOT_LENGTH));
    const at = new Set<number>();
    while (at.size < DOTS_PER_FAMILY) at.add(Math.floor(rand() * slots));
    const dashes: number[] = [];
    let pos = 0;
    for (const slot of [...at].sort((p, q) => p - q)) {
      const start = r6(slot * 2 * DOT_LENGTH);
      if (start > pos) dashes.push(-r6(start - pos));
      dashes.push(DOT_LENGTH);
      pos = r6(start + DOT_LENGTH);
    }
    if (period > pos) dashes.push(-r6(period - pos));
    out.push(tiledFamily(u, [0, 0], dashes));
  }
  return out;
}
