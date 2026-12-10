/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A window behind a free-standing column: the elevation's window symbol is cut where the column stands in front of it. The north
 * elevation of the BIMcollab sample (sheet A-201) drew the frames and glazing bars of the windows behind its IfcColumn frame (#3293,
 * 0.9 m in front of the facade) straight through the frame's members: the drawing's own lines were hidden there, but the symbols are
 * drawn over the drawing and nothing cut them (`symbol-occlusion.ts`).
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { elevationOpeningSymbols } from './elevation-openings.js';
import { symbolShapes, type OpeningSymbol } from './opening-symbols.js';
import { flattenShape } from './symbols.js';

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** A box in the renderer frame (Y up), placed with the identity: its front and back faces face world z. */
function box(expressId: number, ifcType: string, [x0, x1, y0, y1, z0, z1]: number[]): MeshData {
  const positions = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  return { expressId, ifcType, positions, normals: new Float32Array(24), indices, color: [1, 1, 1, 1], localToWorld: I } as unknown as MeshData;
}

/** The viewer looks from +z. */
const plane = { axis: 'z', position: 50, flipped: false } as unknown as SectionPlaneConfig;
const reads = { typedOf: () => null, operationOf: () => null, flipsOf: () => 0 };
const WINDOW = box(1, 'IfcWindow', [-0.6, 0.6, 0.9, 2.1, -0.05, 0.05]);
/** The wall the window sits in, its face 0.1 m nearer than the window's: four pieces around the opening, which ends on the window's edges. */
const WALL = [
  box(2, 'IfcWall', [-3, -0.6, 0, 3, -0.15, 0.15]), box(2, 'IfcWall', [0.6, 3, 0, 3, -0.15, 0.15]),
  box(2, 'IfcWall', [-0.6, 0.6, 0, 0.9, -0.15, 0.15]), box(2, 'IfcWall', [-0.6, 0.6, 2.1, 3, -0.15, 0.15]),
];
/** A free-standing column 1 m in front of the facade, 0.2 m wide, across the middle of the window. */
const COLUMN = box(3, 'IfcColumn', [-0.1, 0.1, 0, 3, 1, 1.3]);

const windowOf = (meshes: MeshData[]): OpeningSymbol => {
  const s = elevationOpeningSymbols(meshes, plane, new Set(meshes.map((m) => m.expressId)), new Set(), reads).find((x) => x.kind === 'window');
  if (!s) throw new Error('no window symbol');
  return s;
};
/** Every point along the symbol's lines, 5 mm apart. */
const pointsOf = (s: OpeningSymbol) => symbolShapes(s).flatMap((shape) => {
  const { pts, closed } = flattenShape(shape);
  const ring = closed ? [...pts, pts[0]] : pts;
  return ring.slice(1).flatMap((b, i) => {
    const a = ring[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.005));
    return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
  });
});

describe('a window symbol behind a free-standing column (BIMcollab A-201)', () => {
  it('the premise: the window has a symbol whose lines cross the column\'s width', () => {
    const pts = pointsOf(windowOf([WINDOW, ...WALL]));
    expect(pts.some((p) => Math.abs(p.x) < 0.05 && p.y > 0.95 && p.y < 2.05)).toBe(true);
  });

  it('draws no line of the window where the column covers it', () => {
    const pts = pointsOf(windowOf([WINDOW, ...WALL, COLUMN]));
    // A line keeps the last centimetre into the cover (`symbol-occlusion.ts`, EDGE): 0.1 mm at 1:100.
    const behind = pts.filter((p) => Math.abs(p.x) < 0.085);
    expect(behind, JSON.stringify(behind.slice(0, 5))).toEqual([]);
  });

  it('keeps the window\'s lines beside the column, its frame on the edge of the wall\'s opening included', () => {
    const whole = pointsOf(windowOf([WINDOW, ...WALL]));
    const cut = pointsOf(windowOf([WINDOW, ...WALL, COLUMN]));
    const beside = (p: { x: number }) => Math.abs(p.x) > 0.11;
    // Every point of the uncut symbol beside the column is still drawn (within the 5 mm sampling).
    const near = (p: { x: number; y: number }) => cut.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.006);
    const lost = whole.filter(beside).filter((p) => !near(p));
    expect(lost, JSON.stringify(lost.slice(0, 5))).toEqual([]);
    // The frame's sides lie on the opening's edges, where the wall's face ends: both are kept from sill to head.
    for (const side of [-0.6, 0.6]) {
      const ys = cut.filter((p) => Math.abs(p.x - side) < 1e-4).map((p) => p.y);
      expect(Math.min(...ys)).toBeCloseTo(0.9, 2);
      expect(Math.max(...ys)).toBeCloseTo(2.1, 2);
    }
  });

  it('leaves whole a window whose frame reaches behind the face of its own wall (every window of the FZK house)', () => {
    // The opening is 5 cm smaller than the window each way: the wall's face covers the frame's edge, but the wall reaches back past
    // the window, so it is not wholly in front of it and the symbol stays as the drawing always had it.
    const rebate = [
      box(2, 'IfcWall', [-3, -0.55, 0, 3, -0.15, 0.15]), box(2, 'IfcWall', [0.55, 3, 0, 3, -0.15, 0.15]),
      box(2, 'IfcWall', [-0.55, 0.55, 0, 0.95, -0.15, 0.15]), box(2, 'IfcWall', [-0.55, 0.55, 2.05, 3, -0.15, 0.15]),
    ];
    expect(windowOf([WINDOW, ...rebate])).toEqual(windowOf([WINDOW]));
  });

  it('draws no symbol for a window wholly behind a member, rather than an empty one', () => {
    const wide = box(3, 'IfcColumn', [-1, 1, 0, 3, 1, 1.3]);
    const meshes = [WINDOW, ...WALL, wide];
    expect(elevationOpeningSymbols(meshes, plane, new Set(meshes.map((m) => m.expressId)), new Set(), reads)).toEqual([]);
  });

  it('leaves the symbol as it was when nothing stands in front of it', () => {
    expect(windowOf([WINDOW, ...WALL, box(3, 'IfcColumn', [-0.1, 0.1, 0, 3, -2, -1.7])])).toEqual(windowOf([WINDOW, ...WALL]));
  });
});
