/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #985, #988: one hatch over the joined cut walls of a plan, or over every cut face of a material, and its loops rebuilt from the
 * faces a new version of the model cuts. On plain rectangles here; on AC20-FZK-Haus in `hatch-cut.fzk.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import {
  cutHatchAt, elementSourceAt, hatchSourceOf, hatchSourceParams, joinedCutFaces, pointInHatch, rebuildCutHatch, sameLoops, touchingHatches, unionHatchLoops,
  type CutFace,
} from './hatch-cut.js';
import { hatchSegments } from './hatch-fill.js';
import { findPattern } from './hatch-library.js';
import type { Pt } from './hatch-pt.js';

const ring = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const face = (guid: string, x0: number, y0: number, x1: number, y1: number, material: string | null = 'Brick', ifcType = 'IFCWALL'): CutFace =>
  ({ guid, ifcType, material, outer: ring(x0, y0, x1, y1), holes: [] });
const area = (r: readonly Pt[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);

/** Four walls round a 5.4 x 3.4 room, a fifth wall standing apart, a slab under them and a concrete column apart. */
const room = (): CutFace[] => [
  face('S', 0, 0, 6, 0.3), face('N', 0, 3.7, 6, 4), face('W', 0, 0.3, 0.3, 3.7), face('E', 5.7, 0.3, 6, 3.7),
  face('APART', 10, 0, 10.3, 4),
  face('SLAB', -1, -1, 7, 5, 'Brick', 'IFCSLAB'),
  face('COL', 20, 0, 20.4, 0.4, 'Concrete', 'IFCCOLUMN'),
];

describe('one hatch over joined cut walls (#985)', () => {
  it('joins the four walls of a room into one outline with the room as a hole, and leaves the wall apart and the slab out', () => {
    const faces = room();
    const hatch = cutHatchAt({ x: 3, y: 0.15 }, faces, 'joined')!;
    expect(hatch.source).toEqual({ mode: 'joined', guids: ['E', 'N', 'S', 'W'] });
    expect(hatch.loops).toHaveLength(2);
    const [outer, hole] = [...hatch.loops].sort((a, b) => area(b) - area(a));
    expect(area(outer)).toBeCloseTo(24, 9);
    expect(area(hole)).toBeCloseTo(5.4 * 3.4, 9);
    // It fills as one: the room is not hatched, the walls are, with no stroke stopping at a joint.
    const strokes = hatchSegments(hatch.loops, findPattern('LINES45')!, { scale: 0.1, angleDeg: 0 }).segments;
    expect(strokes.length).toBeGreaterThan(0);
    const inRoom = strokes.some((s) => [s.a, s.b].some((p) => p.x > 0.31 && p.x < 5.69 && p.y > 0.31 && p.y < 3.69));
    expect(inRoom).toBe(false);
  });

  it('a click on a wall under its plaster finish takes the wall, not the covering cut over it', () => {
    const faces = [face('FINISH', 0, 0, 6, 0.3, null, 'IFCCOVERING'), ...room()];
    expect(cutHatchAt({ x: 3, y: 0.15 }, faces, 'joined')!.source.guids).toEqual(['E', 'N', 'S', 'W']);
    // A plaster band 15 mm thick cut beside the wall: a click on it means the wall; a covering far from any wall stays itself.
    const band = [face('PLASTER', 0.3, 0.3, 5.7, 0.315, null, 'IFCCOVERING'), face('FAR', 30, 0, 31, 0.015, null, 'IFCCOVERING'), ...room().filter((f) => f.guid !== 'SLAB')];
    expect(cutHatchAt({ x: 3, y: 0.31 }, band, 'joined')!.source.guids).toEqual(['E', 'N', 'S', 'W']);
    expect(cutHatchAt({ x: 3, y: 0.31 }, band, 'material')!.source.material).toBe('Brick');
    expect(cutHatchAt({ x: 30.5, y: 0.01 }, band, 'joined')!.source.guids).toEqual(['FAR']);
  });

  it('takes every face of an element it reaches: a layered wall\'s bands go with it', () => {
    const faces = [face('A', 0, 0, 4, 0.1, 'Plaster'), face('A', 0, 0.1, 4, 0.3, 'Brick'), face('B', 4, 0, 4.3, 3)];
    expect(joinedCutFaces(faces, [2])).toEqual([0, 1, 2]);
  });

  it('every cut face of the material clicked, of any category, and nothing of another material', () => {
    const faces = room();
    const hatch = cutHatchAt({ x: 10.1, y: 1 }, faces, 'material')!;
    expect(hatch.source.mode).toBe('material');
    expect(hatch.source.material).toBe('Brick');
    expect(hatch.source.guids).toEqual(['APART', 'E', 'N', 'S', 'SLAB', 'W']);
    expect(cutHatchAt({ x: 20.2, y: 0.2 }, faces, 'material')!.source.guids).toEqual(['COL']);
    expect(cutHatchAt({ x: 30, y: 30 }, faces, 'joined')).toBeNull();
    expect(cutHatchAt({ x: 1, y: 0.1 }, [face('X', 0, 0, 2, 0.2, null)], 'material')).toBeNull();
  });

  it('a closed area that is one element\'s cut face follows that element; any other area does not', () => {
    const faces = room();
    expect(elementSourceAt({ x: 3, y: 0.15 }, ring(0, 0, 6, 0.3), faces)).toEqual({ mode: 'element', guids: ['S'], material: 'Brick' });
    expect(elementSourceAt({ x: 3, y: 0.15 }, ring(0, 0, 3, 0.3), faces)).toBeNull();
  });

  it('records its source in params and reads it back; a hatch without one has none', () => {
    const source = { mode: 'joined' as const, guids: ['2XPyKWY018sA1ygZKgQPtU', '3PfS__Y_DBAfq5naM6zD2Z'] };
    expect(hatchSourceOf(hatchSourceParams(source))).toEqual(source);
    expect(hatchSourceOf({ textStyle: 'x' })).toBeNull();
  });
});

describe('a hatch made from cut elements follows the model (#988)', () => {
  it('rebuilds from where the walls are now: the east wall moved 1 m out widens the hatch and its hole', () => {
    const before = room();
    const hatch = cutHatchAt({ x: 3, y: 0.15 }, before, 'joined')!;
    const after = before.map((f) => (f.guid === 'E' ? face('E', 6.7, 0.3, 7, 3.7) : f.guid === 'S' || f.guid === 'N' ? face(f.guid, 0, f.outer[0].y, 7, f.outer[2].y) : f));
    const rebuilt = rebuildCutHatch(hatch.source, after)!;
    expect(sameLoops(rebuilt.loops, hatch.loops)).toBe(false);
    const [outer, hole] = [...rebuilt.loops].sort((a, b) => area(b) - area(a));
    expect(area(outer)).toBeCloseTo(28, 9);
    expect(area(hole)).toBeCloseTo(6.4 * 3.4, 9);
    expect(sameLoops(rebuildCutHatch(hatch.source, before)!.loops, hatch.loops)).toBe(true);
  });

  it('takes in a wall joined to them now, and drops the face of an element no longer cut', () => {
    const hatch = cutHatchAt({ x: 3, y: 0.15 }, room(), 'joined')!;
    const withNew = [...room(), face('NEW', 6, 1, 10, 1.2)];
    expect(rebuildCutHatch(hatch.source, withNew)!.source.guids).toEqual(['APART', 'E', 'N', 'NEW', 'S', 'W']);
    const withoutWest = room().filter((f) => f.guid !== 'W');
    const rebuilt = rebuildCutHatch(hatch.source, withoutWest)!;
    // The west wall is no longer cut: its face goes, its name stays, so the hatch takes it in again if it comes back.
    expect(rebuilt.source.guids).toEqual(['E', 'N', 'S', 'W']);
    expect(rebuildCutHatch(rebuilt.source, room())!.loops).toHaveLength(2);
    expect(rebuilt.loops).toHaveLength(1);
  });

  it('gives null when every element it was made from is gone: the caller keeps the hatch and lists it', () => {
    const hatch = cutHatchAt({ x: 3, y: 0.15 }, room(), 'joined')!;
    expect(rebuildCutHatch(hatch.source, [face('OTHER', 0, 0, 1, 1)])).toBeNull();
    expect(rebuildCutHatch({ mode: 'material', guids: [], material: 'Brick' }, [face('C', 0, 0, 1, 1, 'Concrete')])).toBeNull();
    expect(rebuildCutHatch({ mode: 'element', guids: ['S'], material: 'Brick' }, [face('S', 0, 0, 1, 1, 'Concrete')])).toBeNull();
  });

  it('unions 300 walls and rebuilds them in under 100 ms', () => {
    // A grid of rooms 4 m apart: 15 x 10 bays, each wall shared by its neighbours, 300 walls in all.
    const faces: CutFace[] = [];
    for (let i = 0; i < 15; i++) for (let j = 0; j < 10; j++) {
      faces.push(face(`h${i}-${j}`, i * 4, j * 4, i * 4 + 4, j * 4 + 0.2));
      faces.push(face(`v${i}-${j}`, i * 4, j * 4 + 0.2, i * 4 + 0.2, j * 4 + 4));
    }
    expect(faces).toHaveLength(300);
    const t0 = performance.now();
    const hatch = cutHatchAt({ x: 2, y: 0.1 }, faces, 'joined')!;
    const t1 = performance.now();
    const rebuilt = rebuildCutHatch(hatch.source, faces)!;
    const t2 = performance.now();
    console.info(`[hatch-cut] 300 walls: union ${(t1 - t0).toFixed(1)} ms, rebuild ${(t2 - t1).toFixed(1)} ms`);
    expect(hatch.source.guids).toHaveLength(300);
    expect(unionHatchLoops(faces).length).toBe(hatch.loops.length);
    expect(t1 - t0).toBeLessThan(100);
    expect(t2 - t1).toBeLessThan(100);
    expect(rebuilt.loops.length).toBe(hatch.loops.length);
  });
});

describe('the hatches joined to a chosen one (#984)', () => {
  it('groups hatches whose loops touch, cross or lie one in another, and leaves one apart', () => {
    const hatches = [[ring(0, 0, 4, 0.3)], [ring(4, 0, 4.3, 3)], [ring(4, 3, 8, 3.3)], [ring(20, 0, 21, 1)], [ring(6, 3.05, 6.5, 3.2)], [ring(30, 0, 31, 1)]];
    expect(touchingHatches(hatches, [0])).toEqual([0, 1, 2, 4]);
    expect(touchingHatches(hatches, [3])).toEqual([3]);
    expect(touchingHatches(hatches, [3, 5])).toEqual([3, 5]);
  });

  it('finds a point inside a hatch, not in its hole', () => {
    const p = pointInHatch([ring(0, 0, 6, 4), ring(0.3, 0.3, 5.7, 3.7)])!;
    const inHole = p.x > 0.3 && p.x < 5.7 && p.y > 0.3 && p.y < 3.7;
    expect(inHole).toBe(false);
    expect(p.x >= 0 && p.x <= 6 && p.y >= 0 && p.y <= 4).toBe(true);
  });
});
