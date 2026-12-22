/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The merge of lines on one line, on a drawing as large as a large model's elevation. A cell of the merge's grid lists its lines
 * by direction, and the lists a line can lie in were merged by registration order for every cell a line's search visited, a
 * scan of every list's head per line taken: about 2.4 s of a 28-sheet set, most of it on lines already seen in the cell before.
 * The lists are now read straight through and only the lines on the line asked about are put in order (`coveredSpans`).
 *
 * The lines here must come out exactly as the merge by registration order gave them: the same lines, in the same order, cut at
 * the same places to the last bit. The spans a line gives up are taken away one by one and a piece under a millimetre is
 * dropped as it goes, so the order they are found in is part of the answer.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { coverLinesOf, linesDrawnOnce, penGroups } from './drawing-pens.js';
import type { DraftShape } from './draft-types.js';
import { shapesOffLines, withoutHiddenOnShapes, type SymbolShapes } from './line-overlap.js';
import { viewStyler, type StyleItem } from './view-style.js';

type P = { x: number; y: number };
// Each number to the micrometre: `Math.sin` and `Math.cos` (a turned plan, a curved face) may differ in their last bit from one
// platform to another (V8 on Linux x86-64 and on macOS arm64), and a pin taken on one must hold on the other. A real change of a
// line or a symbol moves far more than a micrometre, or changes which lines there are.
const micro = (_key: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value, micro)).digest('hex').slice(0, 16);
const styler = viewStyler({ graphics: undefined });
const KINDS = ['cut', 'projection', 'hidden'] as const;

/** A fixed sequence, the same every run (a linear congruential one), not `Math.random`. */
function sequence(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/**
 * An elevation's worth of lines, as a facade gives them: long horizontal boards a few centimetres apart, each drawn by several
 * elements, whole, in part, reversed and a hair off; mullions crossing them; diagonals of a roof; the short facets of curved
 * faces, each drawn twice in single and double precision; and pieces that overlap a line by less than the tolerance.
 */
function facade(count: number, seed: number): StyleItem[] {
  const next = sequence(seed);
  const lines: StyleItem[] = [];
  const add = (a: P, b: P) => {
    const kind = KINDS[Math.floor(next() * 3)];
    lines.push({ entityId: 1 + Math.floor(next() * 400), ifcType: next() < 0.5 ? 'IfcWall' : 'IfcCovering', category: kind, ...(kind === 'hidden' ? { visibility: 'hidden' } : {}), line: { start: a, end: b } } as StyleItem);
  };
  const piece = (a: P, b: P) => {
    // A part of a line: from somewhere along it to somewhere further, either way round, at times a hair off it.
    const t0 = next() * 0.8, t1 = t0 + 0.02 + next() * (1 - t0 - 0.02);
    const off = next() < 0.2 ? (next() - 0.5) * 1.6e-3 : next() < 0.3 ? 7.5e-9 : 0;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const p = (t: number): P => ({ x: a.x + dx * t - (dy / len) * off, y: a.y + dy * t + (dx / len) * off });
    if (next() < 0.5) add(p(t0), p(t1)); else add(p(t1), p(t0));
  };
  while (lines.length < count) {
    const what = next();
    if (what < 0.45) {
      // A board: 6 to 30 m long, on a 4 cm module, some below and left of the origin.
      const y = -3 + Math.floor(next() * 400) * 0.04, x = -12 + next() * 20, a = { x, y }, b = { x: x + 6 + next() * 24, y };
      add(a, b);
      for (let k = Math.floor(next() * 5); k > 0; k--) piece(a, b);
    } else if (what < 0.65) {
      const x = -12 + Math.floor(next() * 160) * 0.25, y = -3 + next() * 6, a = { x, y }, b = { x, y: y + 1 + next() * 9 };
      add(a, b);
      for (let k = Math.floor(next() * 4); k > 0; k--) piece(a, b);
    } else if (what < 0.8) {
      // A roof's edge and rafters on it: one slope, many lines.
      const slope = [0.35, 0.7, -0.5, 1.9][Math.floor(next() * 4)], x = -10 + Math.floor(next() * 12) * 2.5, a = { x, y: 9 }, run = 2 + next() * 8, b = { x: x + run, y: 9 + run * slope };
      add(a, b);
      for (let k = Math.floor(next() * 4); k > 0; k--) piece(a, b);
    } else {
      // A curved face: facets a few millimetres to a few centimetres long, each a second time rounded to single precision.
      const c = { x: -8 + Math.floor(next() * 8) * 4, y: Math.floor(next() * 4) * 3 }, r = 0.05 + next() * 1.5, n = 8 + Math.floor(next() * 40);
      // Points on a half circle from + − × ÷ alone ((1 − u², 2u) / (1 + u²)), so the drawing is the same to the bit on every platform.
      const at = (i: number): P => { const u = (2 * i) / n - 1, q = 1 + u * u; return { x: c.x + (r * (1 - u * u)) / q, y: c.y + (r * 2 * u) / q }; };
      const single = (p: P): P => ({ x: Math.fround(p.x), y: Math.fround(p.y) });
      for (let i = 0; i < n && lines.length < count; i++) {
        add(at(i), at(i + 1));
        if (next() < 0.7) add(single(at(i + 1)), single(at(i)));
      }
    }
  }
  return lines;
}

const drawn = (lines: readonly StyleItem[]) => linesDrawnOnce(lines, styler).map((l) => [l.entityId, l.category, l.line!.start.x, l.line!.start.y, l.line!.end.x, l.line!.end.y]);

describe('the line merge on a large drawing', () => {
  it('draws the same lines, in the same order, cut at the same places', () => {
    const lines = facade(24000, 11);
    const out = drawn(lines);
    // Taken with the merge that read each cell's lists by registration order (before this change), on this drawing.
    expect(hash(out)).toBe('addd9ec71c691cd7');
  });

  it('groups them into the same pens, and gives the same lines for the symbols to give way to', () => {
    const lines = facade(9000, 29);
    expect(hash(penGroups([], lines, styler).map((g) => [g.key, g.lines.map((l) => [l.entityId, l.line])]))).toBe('5387a2b521fb8063');
    expect(hash(coverLinesOf([...lines], styler))).toBe('c8c2086e7dcd608f');
  });

  it('gives the same lines when the same drawing is merged again, from a new array', () => {
    const lines = facade(6000, 5);
    expect(drawn([...lines])).toEqual(drawn([...lines]));
  });

  it('takes the same parts off the symbols\' shapes and the hidden lines under them', () => {
    const next = sequence(3);
    const lines = facade(8000, 17);
    const cover = coverLinesOf(lines, styler);
    // Symbols on the lines: jambs and sills along them, frames, leaves across them and swings.
    const symbols = Array.from({ length: 600 }, (): SymbolShapes => {
      const on = lines[Math.floor(next() * lines.length)].line!, t = next() * 0.7, w = 0.1 + next() * 0.2;
      const at = (s: number): P => ({ x: on.start.x + (on.end.x - on.start.x) * s, y: on.start.y + (on.end.y - on.start.y) * s });
      const a = at(t), b = at(t + w), up = { x: a.x, y: a.y + 0.9 };
      const frame: DraftShape = { type: 'polyline', pts: [a, b, { x: b.x, y: b.y + 0.1 }, { x: a.x, y: a.y + 0.1 }], closed: true };
      const sill: DraftShape = { type: 'polyline', pts: [at(t - 0.05), a, b, at(t + w + 0.05)], closed: false };
      return {
        heavy: [{ type: 'line', a, b: at(t + w / 2) }, ...(next() < 0.3 ? [frame] : [])],
        thin: [sill, { type: 'line', a, b: up }, { type: 'arc', c: a, r: 0.9, start: 0, end: Math.PI / 2 }, { type: 'line', a: b, b: a }],
      };
    });
    const off = shapesOffLines(symbols, cover);
    expect(hash(off)).toBe('d6620207d02a18a2');
    const drawing = { lines: lines.map((l) => ({ ...l, depth: 0, modelIndex: 0 })) } as unknown as Pick<Drawing2D, 'lines'>;
    expect(hash(withoutHiddenOnShapes(drawing, off.flatMap((s) => [...s.heavy, ...s.thin])).lines.map((l) => [l.entityId, l.line]))).toBe('e5ed3166822e6a26');
  });
});
