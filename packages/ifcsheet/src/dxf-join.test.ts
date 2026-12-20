/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { joinRuns, type PrintedRun } from './dxf-join.js';

type XY = [number, number];
const run = (...pts: XY[]): PrintedRun => ({ pts: pts.map(([x, y]) => [String(x), String(y)] as const), closed: false });
const shape = (runs: readonly PrintedRun[]) => runs.map((r) => ({ pts: r.pts.map(([x, y]) => [Number(x), Number(y)]), closed: r.closed }));

describe('joinRuns: one pen\'s lines joined end to end for a DXF', () => {
  it('makes a rectangle of four loose edges one closed outline, whichever way each was drawn', () => {
    expect(shape(joinRuns([run([0, 0], [4, 0]), run([4, 3], [4, 0]), run([0, 3], [4, 3]), run([0, 3], [0, 0])]))).toEqual([{ pts: [[0, 0], [4, 0], [4, 3], [0, 3]], closed: true }]);
  });

  it('starts an open chain at its end, not at the piece it met first', () => {
    const [chain, ...rest] = shape(joinRuns([run([1, 0], [1, 1]), run([0, 0], [1, 0]), run([1, 1], [2, 1])]));
    expect(rest).toEqual([]);
    expect(chain).toEqual({ pts: [[0, 0], [1, 0], [1, 1], [2, 1]], closed: false });
  });

  it('runs a wall\'s line through a T and leaves the other line to end on it', () => {
    expect(shape(joinRuns([run([0, 0], [2, 0]), run([2, 0], [2, 5]), run([2, 0], [6, 0])]))).toEqual([{ pts: [[0, 0], [6, 0]], closed: false }, { pts: [[2, 0], [2, 5]], closed: false }]);
  });

  it('joins nothing at a Y or where four ends meet: which belongs to which is not known', () => {
    const y = [run([0, 0], [-1, -1]), run([0, 0], [1, -1]), run([0, 0], [0, 2])];
    expect(joinRuns(y)).toEqual(y);
    const cross = [run([0, 0], [1, 0]), run([0, 0], [-1, 0]), run([0, 0], [0, 1]), run([0, 0], [0, -1])];
    expect(joinRuns(cross)).toEqual(cross);
  });

  it('keeps the bend of a line that is only nearly straight', () => {
    expect(shape(joinRuns([run([0, 0], [100, 0]), run([100, 0], [200, 0.0001])]))).toEqual([{ pts: [[0, 0], [100, 0], [200, 0.0001]], closed: false }]);
  });

  it('writes a segment drawn twice once, and passes a closed outline through', () => {
    const ring: PrintedRun = { pts: [['0', '0'], ['1', '0'], ['1', '1']], closed: true };
    expect(joinRuns([ring, run([5, 5], [6, 5]), run([6, 5], [5, 5])])).toEqual([ring, run([5, 5], [6, 5])]);
  });

  it('draws what the loose lines drew: every unit of every line on a grid of walls, and nothing else', () => {
    // Every unit segment between neighbouring points of a 12 by 12 grid, kept or not by a fixed pattern, in a scattered order.
    const segments: [XY, XY][] = [];
    for (let x = 0; x < 12; x++) for (let y = 0; y < 12; y++) {
      if ((x * 7 + y * 3) % 5 < 3) segments.push([[x, y], [x + 1, y]]);
      if ((x * 5 + y * 11) % 7 < 4) segments.push([[x, y + 1], [x, y]]);
    }
    const scattered = segments.map((s, i) => ({ s, k: (i * 97) % 283 })).sort((a, b) => a.k - b.k).map(({ s }) => run(...s));
    const units = (runs: readonly PrintedRun[]): string[] => runs.flatMap((r) => {
      const pts = r.closed ? [...r.pts, r.pts[0]] : r.pts;
      return pts.slice(1).flatMap((b, i) => {
        const [ax, ay] = pts[i].map(Number), [bx, by] = b.map(Number), n = Math.abs(bx - ax) + Math.abs(by - ay), dx = Math.sign(bx - ax), dy = Math.sign(by - ay);
        return Array.from({ length: n }, (_, k) => [`${ax + dx * k},${ay + dy * k}`, `${ax + dx * (k + 1)},${ay + dy * (k + 1)}`].sort().join(' '));
      });
    }).sort();
    const joined = joinRuns(scattered);
    expect(units(joined)).toEqual(units(scattered));
    expect(joined.length).toBeLessThan(scattered.length * 0.6);
  });
});
