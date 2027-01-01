/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `GeneratorOptions.seeThrough`: a plan cut at 1 m of a slab, a low wall standing on its edge (under the cut) and a tall
 * one on its middle (cut). With both, the slab's edge is hidden under the low wall and its step is left out inside the cut
 * one; with the walls see-through both print in full, and the walls are still drawn.
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { Drawing2DGenerator, createSectionConfig } from './drawing-generator.js';
import type { Drawing2D, DrawingLine } from './types.js';

function box(expressId: number, ifcType: string, min: [number, number, number], max: [number, number, number]): MeshData {
  const [[x0, y0, z0], [x1, y1, z1]] = [min, max];
  return {
    expressId, ifcType, modelIndex: 0, normals: new Float32Array(24), color: [1, 1, 1, 1],
    positions: new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]),
    indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]),
  };
}

const SLAB = 1, LOW = 2, TALL = 3, PAD = 4;
const meshes = (): MeshData[] => [
  box(SLAB, 'IfcSlab', [0, -0.2, 0], [10, 0, 6]),
  // Over the slab's edge at z = 0.
  box(LOW, 'IfcWall', [2, 0, -0.3], [8, 0.8, 0.3]),
  // Over the pad's edge at x = 5, cut by the plan.
  box(TALL, 'IfcWall', [4.8, 0, 2], [5.2, 2, 5]),
  box(PAD, 'IfcSlab', [5, 0, 1], [7, 0.1, 5.5]),
];

async function plan(seeThrough?: number[]): Promise<Drawing2D> {
  const generator = new Drawing2DGenerator();
  await generator.initialize();
  const config = createSectionConfig('y', 1, { projectionDepth: 1.5, clipProjectionBands: true, projectionBelowDepth: 1.5, projectionAboveDepth: 1e-3, includeHiddenLines: true, scale: 100 });
  return generator.generate(meshes(), config, { useGPU: false, includeHiddenLines: true, includeProjection: true, includeEdges: true, mergeLines: true, seeThrough });
}

/** Length of the lines of `id` along the line `axis = at`, by visibility. */
function along(drawing: Drawing2D, id: number, axis: 'x' | 'y', at: number): Record<string, number> {
  const on = (l: DrawingLine) => l.entityId === id && Math.abs(l.line.start[axis] - at) < 1e-3 && Math.abs(l.line.end[axis] - at) < 1e-3;
  const sums: Record<string, number> = { visible: 0, hidden: 0 };
  for (const l of drawing.lines.filter(on)) sums[l.visibility] += Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y);
  return sums;
}

describe('elements that hide nothing', () => {
  it('without the option a wall hides the edge under it, and a cut wall the edge inside it', async () => {
    const drawing = await plan();
    expect(along(drawing, SLAB, 'y', 0).hidden).toBeCloseTo(6, 1);
    expect(along(drawing, SLAB, 'y', 0).visible).toBeCloseTo(4, 1);
    const pad = along(drawing, PAD, 'x', 5);
    expect(pad.visible + pad.hidden).toBeCloseTo(1.5, 1);
  });

  it('see-through walls are drawn and leave both edges visible from end to end', async () => {
    const drawing = await plan([LOW, TALL]);
    expect(along(drawing, SLAB, 'y', 0)).toEqual({ visible: expect.closeTo(10, 3), hidden: 0 });
    expect(along(drawing, PAD, 'x', 5)).toEqual({ visible: expect.closeTo(4.5, 3), hidden: 0 });
    expect(drawing.lines.some((l) => l.entityId === LOW)).toBe(true);
    expect(drawing.cutPolygons.map((p) => p.entityId)).toEqual([TALL]);
    expect(drawing.bounds).toEqual((await plan()).bounds);
  });

  it('an empty list changes nothing', async () => {
    const { lines, cutPolygons } = await plan([]);
    const plain = await plan();
    expect(lines).toEqual(plain.lines);
    expect(cutPolygons).toEqual(plain.cutPolygons);
  });
});
