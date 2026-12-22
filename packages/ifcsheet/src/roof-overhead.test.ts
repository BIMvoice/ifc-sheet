/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A roof above a plan's cut is drawn as one dashed outline of its footprint, not the outline of each piece it is built
 * of (a sample model's barrel roof, 21 `IfcSlab` ROOF pieces, drew 133 dashed lines on its top floor plan). Synthetic
 * slabs, cut by the real generator, then `drawingWithRoofOutline` as the app and the engine call it.
 */

import { createSectionConfig, Drawing2DGenerator, type Drawing2D, type DrawingLine } from '@ifc-lite/drawing-2d';
import type { MeshData } from '@ifc-lite/geometry';
import { describe, expect, it } from 'vitest';
import { drawingWithRoofOutline, overheadRoofsOf, roofIdsOf } from './roof-overhead.js';
import type { IfcDataStore } from '@ifc-lite/parser';
import { RelationshipType } from '@ifc-lite/data';

/** A box from `min` to `max` (world metres, Y up). */
function box(expressId: number, ifcType: string, min: [number, number, number], max: [number, number, number]): MeshData {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const positions = new Float32Array([
    x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1,
    x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, // bottom, top
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, // sides
  ]);
  const normals = new Float32Array(positions.length);
  return { expressId, ifcType, positions, normals, indices, color: [0.8, 0.8, 0.8, 1] };
}

const CUT = 1.2;
const ROOF_A = 101, ROOF_B = 102, ROOF_CUT = 103, CEILING = 104;
const roofs = new Set([ROOF_A, ROOF_B, ROOF_CUT]);
const isRoof = (m: MeshData) => roofs.has(m.expressId);

async function plan(meshes: MeshData[]): Promise<Drawing2D> {
  const config = createSectionConfig('y', CUT, {
    projectionDepth: 1.2, projectionBelowDepth: 1.2, projectionAboveDepth: 3, clipProjectionBands: true, includeHiddenLines: false,
  });
  const generator = new Drawing2DGenerator();
  await generator.initialize();
  try {
    return await generator.generate(meshes, config, { includeHiddenLines: true, includeProjection: true, includeEdges: true, mergeLines: true });
  } finally {
    generator.dispose();
  }
}

const linesOf = (d: Drawing2D, id: number): DrawingLine[] => d.lines.filter((l) => l.entityId === id);
const onX = (l: DrawingLine, x: number) => Math.abs(l.line.start.x - x) < 1e-3 && Math.abs(l.line.end.x - x) < 1e-3;
const length = (ls: readonly DrawingLine[]) => ls.reduce((s, l) => s + Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y), 0);

describe('a roof above a plan cut', () => {
  // Two roof slabs side by side, both wholly above the cut: x 0..4 and 4..8, z 0..3.
  const a = box(ROOF_A, 'IfcSlab', [0, 2.5, 0], [4, 2.7, 3]);
  const b = box(ROOF_B, 'IfcSlab', [4, 2.5, 0], [8, 2.7, 3]);

  it('is drawn as one outline of the pieces it is built of, with no seam between them', async () => {
    const raw = await plan([a, b]);
    const roofLines = (d: Drawing2D) => [...linesOf(d, ROOF_A), ...linesOf(d, ROOF_B)];
    // As generated, each slab outlines itself, so the seam at x = 4 is drawn (the defect).
    expect(roofLines(raw).some((l) => onX(l, 4))).toBe(true);

    const drawn = drawingWithRoofOutline(raw, overheadRoofsOf([a, b], raw.config.plane, isRoof));
    const outline = roofLines(drawn);
    expect(outline.every((l) => l.visibility === 'hidden')).toBe(true);
    expect(outline.some((l) => onX(l, 4))).toBe(false);
    // One rectangle 8 x 3: its four sides, 22 m of dashed line.
    expect(outline).toHaveLength(4);
    expect(length(outline)).toBeCloseTo(22, 3);
  });

  it('leaves a roof piece the cut passes through, and what is not a roof, as they were', async () => {
    const through = box(ROOF_CUT, 'IfcSlab', [0, 1, 4], [8, 1.5, 6]);
    const ceiling = box(CEILING, 'IfcSlab', [0, 2.5, 7], [8, 2.7, 9]);
    const raw = await plan([a, b, through, ceiling]);
    const drawn = drawingWithRoofOutline(raw, overheadRoofsOf([a, b, through, ceiling], raw.config.plane, isRoof));
    expect(linesOf(drawn, ROOF_CUT)).toEqual(linesOf(raw, ROOF_CUT));
    expect(linesOf(drawn, CEILING)).toEqual(linesOf(raw, CEILING));
    expect(drawn.cutPolygons).toEqual(raw.cutPolygons);
  });

  it('draws nothing for a roof the plan does not reach', async () => {
    const raw = await plan([]);
    expect(drawingWithRoofOutline(raw, overheadRoofsOf([a, b], raw.config.plane, isRoof)).lines).toHaveLength(0);
  });
});

describe('roofIdsOf', () => {
  it('takes an IfcRoof and what is aggregated into it, at any depth', () => {
    const parts = new Map<number, number[]>([[1, [2]], [2, [3, 1]]]); // 2 aggregates 1 back: a loop in the file
    const store = {
      entityIndex: { byType: new Map([['IFCROOF', [1]]]) },
      relationships: { getRelated: (id: number, type: RelationshipType) => (type === RelationshipType.Aggregates ? parts.get(id) ?? [] : []) },
    } as unknown as IfcDataStore;
    expect([...roofIdsOf(store)].sort()).toEqual([1, 2, 3]);
  });
});
