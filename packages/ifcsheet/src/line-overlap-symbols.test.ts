/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Door and window symbols drawn once (#1111's rule, for the symbols): a symbol's line on a wall's cut or seen line, two symbols on
 * one line, a hidden line under a symbol's solid line. Before, FZK's sheets drew 73 symbol segments on a wall line.
 */

import { describe, expect, it } from 'vitest';
import type { DrawingLine } from '@ifc-lite/drawing-2d';
import type { DraftShape } from './draft-types.js';
import { shapesOffLines, withoutHiddenOnShapes, type CoverLine } from './line-overlap.js';

const p = (x: number, y: number) => ({ x, y });
const line = (ax: number, ay: number, bx: number, by: number): DraftShape => ({ type: 'line', a: p(ax, ay), b: p(bx, by) });
const cover = (ax: number, ay: number, bx: number, by: number, cut: boolean): CoverLine => ({ start: p(ax, ay), end: p(bx, by), cut });
const lengthOf = (shapes: readonly DraftShape[]) => shapes.reduce((n, s) => n + (s.type === 'line' ? Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) : 0), 0);

describe('door and window symbols on the lines of the drawing (shapesOffLines)', () => {
  it('drops a thin symbol line lying on a wall\'s cut or seen line, and keeps the rest of the symbol', () => {
    // A door's jamb on the wall's cut line, its sill on a seen line, its leaf across the opening.
    const [door] = shapesOffLines([{ heavy: [], thin: [line(0, 0, 0, 0.2), line(1, 0, 1, 0.2), line(0, 0.1, 1, 0.1)] }], [cover(0, -1, 0, 1, true), cover(1, 0.2, 1, 0, false)]);
    expect(door.thin).toEqual([line(0, 0.1, 1, 0.1)]);
  });

  it('keeps a closed frame whole on the wall lines it lies on: one object on its layer in a DXF', () => {
    const frame: DraftShape = { type: 'polyline', pts: [p(0, 0), p(1, 0), p(1, 0.2), p(0, 0.2)], closed: true };
    const [s] = shapesOffLines([{ heavy: [], thin: [frame, line(0, 0, 1, 0)] }], [cover(0, 0, 1, 0, false), cover(0, 0, 0, 0.2, true)]);
    expect(s.thin).toEqual([frame]);
  });

  it('keeps what a line covers only partly, as the pieces left of it', () => {
    const [s] = shapesOffLines([{ heavy: [], thin: [{ type: 'polyline', pts: [p(0, 0), p(2, 0), p(2, 1)], closed: false }] }], [cover(0.5, 0, 1.5, 0, true)]);
    expect(s.thin.every((x) => x.type === 'line')).toBe(true);
    expect(lengthOf(s.thin)).toBeCloseTo(0.5 + 0.5 + 1, 9);
  });

  it('gives a heavy symbol line (the cut pen) way to a cut line only, never to a thinner seen line', () => {
    const [s] = shapesOffLines([{ heavy: [line(0, 0, 1, 0), line(0, 1, 1, 1)], thin: [] }], [cover(0, 0, 1, 0, true), cover(0, 1, 1, 1, false)]);
    expect(s.heavy).toEqual([line(0, 1, 1, 1)]);
  });

  it('draws once a line two symbols share, the heavy one kept', () => {
    const out = shapesOffLines([{ heavy: [], thin: [line(0, 0, 1, 0)] }, { heavy: [line(1, 0, 0, 0)], thin: [] }], []);
    expect(out.map((s) => [s.heavy.length, s.thin.length])).toEqual([[0, 0], [1, 0]]);
  });

  it('draws once an arc two symbols draw (two doors at one place), and keeps the other half of a circle', () => {
    const swing: DraftShape = { type: 'arc', c: p(0, 0), r: 0.9, start: 0, end: Math.PI / 2 };
    const out = shapesOffLines([{ heavy: [], thin: [swing] }, { heavy: [], thin: [{ ...swing, start: 2 * Math.PI, end: 2.5 * Math.PI }, { ...swing, start: Math.PI / 2, end: Math.PI }] }], []);
    expect(out.map((s) => s.thin.length)).toEqual([1, 1]);
  });

  it('leaves a symbol beside a wall line alone: parallel 5 mm off, or crossing it', () => {
    const thin = [line(0, 0.005, 1, 0.005), line(0.5, -1, 0.5, 1)];
    expect(shapesOffLines([{ heavy: [], thin }], [cover(0, 0, 1, 0, true)])[0].thin).toEqual(thin);
  });
});

describe('a hidden line under a symbol\'s solid line (withoutHiddenOnShapes)', () => {
  const hidden = (ax: number, ay: number, bx: number, by: number): DrawingLine => ({ line: { start: p(ax, ay), end: p(bx, by) }, category: 'hidden', visibility: 'hidden', entityId: 1, ifcType: 'IfcSlab', modelIndex: 0, depth: 0 }) as DrawingLine;

  it('drops the part of a hidden line a symbol draws, and keeps the rest and the lines it does not touch', () => {
    const drawing = { lines: [hidden(0, 0, 3, 0), hidden(0, 1, 3, 1)] };
    const out = withoutHiddenOnShapes(drawing, [line(1, 0, 2, 0)]);
    expect(out.lines).toHaveLength(3);
    expect(out.lines.filter((l) => l.line.start.y === 0).reduce((n, l) => n + Math.abs(l.line.end.x - l.line.start.x), 0)).toBeCloseTo(2, 9);
  });

  it('returns the drawing itself when no symbol lies on a hidden line', () => {
    const drawing = { lines: [hidden(0, 0, 3, 0)] };
    expect(withoutHiddenOnShapes(drawing, [line(0, 1, 3, 1)])).toBe(drawing);
  });
});
