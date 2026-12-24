/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The cut of a mesh that is not closed. The fill used to join the two ends of an open outline with a straight line, however
 * far apart, so a wall round the corner of a room with its inner faces missing filled the room. Now an outline is filled
 * where it closes and left to its lines where it does not.
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { Drawing2DGenerator } from './drawing-generator.js';
import { polygonSignedArea } from './math.js';
import { PolygonBuilder } from './polygon-builder.js';
import type { CutSegment, DrawingPolygon, SectionConfig } from './types.js';

type P = [number, number];
type Colour = [number, number, number, number];

/** The cut segments along `points`, one element's. */
function along(points: P[], color?: Colour): CutSegment[] {
  return points.slice(1).map((b, i) => {
    const a = points[i];
    return {
      p0: { x: a[0], y: a[1], z: 0 }, p1: { x: b[0], y: b[1], z: 0 }, p0_2d: { x: a[0], y: a[1] }, p1_2d: { x: b[0], y: b[1] },
      entityId: 7, ifcType: 'IfcWall', modelIndex: 0, color,
    };
  });
}

const area = (p: DrawingPolygon) => Math.abs(polygonSignedArea(p.polygon.outer)) - p.polygon.holes.reduce((s, h) => s + Math.abs(polygonSignedArea(h)), 0);

function build(segments: CutSegment[]) {
  const unfilled = new Set<CutSegment>();
  const polygons = new PolygonBuilder().buildPolygons(segments, undefined, unfilled);
  return { polygons, filled: polygons.reduce((s, p) => s + area(p), 0), unfilled: segments.map((s, i) => (unfilled.has(s) ? i : -1)).filter((i) => i >= 0) };
}

/** A wall 4 m long and 0.3 m thick whose last corner misses the first by `gap`. */
const wall = (gap: number): P[] => [[0, 0], [4, 0], [4, 0.3], [0, 0.3], [0, gap]];
/** The outer faces and the two ends of a wall round the corner of a room; its inner faces are missing. */
const CORNER: P[] = [[4, 0.3], [4, 0], [0, 0], [0, 3], [0.3, 3]];

describe('the fill of a cut outline that is open', () => {
  it('fills across a gap within the tolerance', () => {
    for (const gap of [0.0005, 0.015]) {
      const { polygons, filled, unfilled } = build(along(wall(gap)));
      expect(polygons).toHaveLength(1);
      expect(filled).toBeCloseTo(1.2, 9);
      expect(unfilled).toEqual([]);
    }
  });

  it('leaves the fill out across a real gap, and names the segments left to their lines', () => {
    for (const gap of [0.03, 0.2]) expect(build(along(wall(gap)))).toEqual({ polygons: [], filled: 0, unfilled: [0, 1, 2, 3] });
    expect(build(along(CORNER))).toEqual({ polygons: [], filled: 0, unfilled: [0, 1, 2, 3] });
  });

  it('fills the closed loop of an element and not its open one', () => {
    const column: P[] = [[7, 0], [7.4, 0], [7.4, 0.4], [7, 0.4], [7, 0]];
    const { polygons, filled, unfilled } = build([...along(CORNER), ...along(column)]);
    expect(polygons).toHaveLength(1);
    expect(filled).toBeCloseTo(0.16, 9);
    expect(unfilled).toEqual([0, 1, 2, 3]);
  });

  it('keeps a hole in the closed loop of an element that has an open one too', () => {
    const { polygons, filled } = build([...along(CORNER), ...along([[6, 0], [8, 0], [8, 2], [6, 2], [6, 0]]), ...along([[6.5, 0.5], [7.5, 0.5], [7.5, 1.5], [6.5, 1.5], [6.5, 0.5]])]);
    expect(polygons.map((p) => p.polygon.holes.length)).toEqual([1]);
    expect(filled).toBeCloseTo(3, 9);
  });

  it('fills an outline in pieces whose ends meet across gaps within the tolerance', () => {
    const { polygons, filled, unfilled } = build([...along([[0, 0], [4, 0], [4, 0.3]]), ...along([[0, 0.0005], [0, 0.3], [3.9995, 0.3]])]);
    expect(polygons).toHaveLength(1);
    expect(filled).toBeCloseTo(1.2, 2);
    expect(unfilled).toEqual([]);
  });

  it('does not join two pieces that miss each other by more', () => {
    expect(build([...along([[0, 0], [4, 0], [4, 0.3]]), ...along([[0, 0.005], [0, 0.3], [3.995, 0.3]])])).toEqual({ polygons: [], filled: 0, unfilled: [0, 1, 2, 3] });
  });

  it('fills a closed outline with a loose line on it, wherever the chain starts', () => {
    const spur = along([[4, 0.3], [5, 1]]);
    for (const segments of [[...spur, ...along(wall(0))], [...along(wall(0)), ...spur], [...along(wall(0)).slice(0, 2), ...spur, ...along(wall(0)).slice(2)]]) {
      expect(build(segments).filled).toBeCloseTo(1.2, 9);
    }
  });

  it('fills an outline one side of which is cut twice', () => {
    for (let side = 0; side < 4; side++) {
      const ring = along(wall(0));
      const twice = { ...ring[side] };
      for (const segments of [[...ring, twice], [twice, ...ring]]) expect(build(segments).filled).toBeCloseTo(1.2, 9);
    }
  });
});

describe('the fill of a layered wall whose section is open', () => {
  const RED: Colour = [1, 0, 0, 1], BLUE: Colour = [0, 0, 1, 1];

  it('closes the layers of a whole wall along the interface, as before', () => {
    const { polygons, filled, unfilled } = build([...along([[4, 0.1], [4, 0], [0, 0], [0, 0.1]], RED), ...along([[0, 0.1], [0, 0.3], [4, 0.3], [4, 0.1]], BLUE)]);
    expect(polygons.map((p) => p.color)).toEqual([RED, BLUE]);
    expect(filled).toBeCloseTo(1.2, 9);
    expect(unfilled).toEqual([]);
  });

  it('fills no layer of a wall with its inner faces missing', () => {
    // The outer layer has its outer faces and ends, the inner layer only its two ends.
    const { filled, unfilled } = build([...along([[4, 0.1], [4, 0], [0, 0], [0, 3], [0.1, 3]], RED), ...along([[4, 0.1], [4, 0.3]], BLUE), ...along([[0.1, 3], [0.3, 3]], BLUE)]);
    expect(filled).toBe(0);
    expect(unfilled).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('the drawing of a mesh with faces missing', () => {
  /** The upright faces, 3 m high, over `points` on the ground; y is up. */
  function faces(expressId: number, points: P[]): MeshData {
    const positions: number[] = [], normals: number[] = [], indices: number[] = [];
    points.slice(1).forEach((b, i) => {
      const a = points[i], n = positions.length / 3;
      positions.push(a[0], 0, a[1], b[0], 0, b[1], b[0], 3, b[1], a[0], 3, a[1]);
      for (let k = 0; k < 4; k++) normals.push(b[1] - a[1], 0, a[0] - b[0]);
      indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
    return { expressId, ifcType: 'IfcWall', positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices), color: [0.5, 0.5, 0.5, 1] } as MeshData;
  }
  const config: SectionConfig = { plane: { axis: 'y', position: 1.2, flipped: true }, projectionDepth: 1, includeHiddenLines: false, creaseAngle: 30, scale: 50 };

  it('keeps every cut line and says which have no fill to outline them', async () => {
    const drawing = await new Drawing2DGenerator().generate([faces(7, CORNER), faces(8, [[7, 0], [9, 0], [9, 0.3], [7, 0.3], [7, 0]])], config);
    expect(drawing.cutPolygons.map((p) => p.entityId)).toEqual([8]);
    const cut = drawing.lines.filter((l) => l.category === 'cut');
    const length = (id: number) => cut.filter((l) => l.entityId === id).reduce((s, l) => s + Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y), 0);
    expect(length(7)).toBeCloseTo(7.6, 5);
    expect(length(8)).toBeCloseTo(4.6, 5);
    expect(cut.filter((l) => l.entityId === 7).every((l) => l.unfilled)).toBe(true);
    expect(cut.filter((l) => l.entityId === 8).some((l) => 'unfilled' in l)).toBe(false);
  });
});
