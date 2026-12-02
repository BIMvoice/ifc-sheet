/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #980: a pane is cut to what lies in front of it (a balcony, a canopy), so the hatch or fill never shows through a nearer element, and
 * what lies behind it, or beside it, changes nothing. The view looks down -z: a point at z = -5 is five metres into the view.
 */

import { describe, expect, it } from 'vitest';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import type { DraftShape } from './draft-types.js';
import { glassPanes, occluders, visiblePanes } from './pane-regions.js';

const plane = { axis: 'z', position: 0, flipped: false } as SectionPlaneConfig;
type P = { x: number; y: number };

/** An upright slab as two triangles spanning x0..x1, y0..y1 at depth `z`. */
function slab(expressId: number, x0: number, y0: number, x1: number, y1: number, z: number, color: number[] = [0.8, 0.8, 0.8, 1], ifcType = 'IFCSLAB'): MeshData {
  return {
    expressId, ifcType, color,
    positions: new Float32Array([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    normals: new Float32Array(12),
  } as unknown as MeshData;
}

const area = (pts: readonly P[]): number => {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; sum += a.x * b.y - b.x * a.y; }
  return Math.abs(sum / 2);
};
const total = (shapes: readonly DraftShape[]): number => shapes.reduce((n, s) => n + (s.type === 'polyline' ? area(s.pts) : 0), 0);
const pane: DraftShape = { type: 'polyline', closed: true, pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] };
const WINDOW = 7;
const FRONT = 5;

const cut = (others: MeshData[]): DraftShape[] => {
  const occ = occluders(others, plane, [{ x0: 0, y0: 0, x1: 1, y1: 1 }], () => true);
  return visiblePanes([pane], FRONT, WINDOW, occ);
};

describe('the pane of a window in an elevation is cut to what lies in front of it (#980)', () => {
  it('keeps a pane whole when nothing is in front: the wall behind and a slab beside it do not hide it', () => {
    const behind = slab(1, -5, -5, 5, 5, -8);
    const beside = slab(2, 1.5, 0, 3, 1, -2);
    expect(total(cut([behind, beside]))).toBeCloseTo(1, 6);
    expect(cut([behind, beside])).toEqual([pane]);
  });

  it('keeps the part a nearer slab leaves free, and none of the part behind it', () => {
    // A balcony slab seen from the front covers the lower half of the pane, a metre and a half nearer.
    const shown = cut([slab(3, -1, -1, 2, 0.5, -3.5)]);
    expect(total(shown)).toBeCloseTo(0.5, 1);
    for (const s of shown) if (s.type === 'polyline') for (const p of s.pts) expect(p.y).toBeGreaterThanOrEqual(0.48);
  });

  it('leaves out a pane that is wholly covered', () => {
    expect(cut([slab(4, -1, -1, 2, 2, -3)])).toEqual([]);
  });

  it('is not hidden by its own window, by glass in front of it, or by what the view plane cuts away', () => {
    expect(cut([slab(WINDOW, -1, -1, 2, 2, -3)])).toEqual([pane]);
    expect(cut([slab(5, -1, -1, 2, 2, -3, [0.6, 0.8, 0.9, 0.3], 'IFCWINDOW')])).toEqual([pane]);
    // In front of the plane (z > 0) the drawing has cut it away: it hides nothing.
    expect(cut([slab(6, -1, -1, 2, 2, 2)])).toEqual([pane]);
  });
});

describe('the glass a window has in its mesh (#980)', () => {
  const box = (x0: number, x1: number, color: number[]): MeshData => ({
    expressId: 9, ifcType: 'IFCWINDOW', color,
    positions: new Float32Array([x0, 0, -5, x1, 0, -5, x1, 1, -5, x0, 1, -5, x0, 0, -5.02, x1, 0, -5.02, x1, 1, -5.02, x0, 1, -5.02]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0]),
  }) as unknown as MeshData;

  it('is one pane for each translucent part that is joined, and none for the opaque frame', () => {
    const panes = glassPanes([box(0, 0.5, [0.7, 0.8, 0.9, 0.12]), box(0.6, 1.1, [0.7, 0.8, 0.9, 0.12]), box(0, 1.1, [0.4, 0.3, 0.2, 1])], plane);
    expect(panes).toHaveLength(2);
    expect(total(panes)).toBeCloseTo(0.5 + 0.5, 6);
  });
});
