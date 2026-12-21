/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A drawing is the same whatever order its meshes come in. Before, the generator let the earlier of two tied meshes
 * win (the pixel at equal depth, the body a copy is outlined from, the order cut faces and lines come out in), so
 * FZK-Haus's section had 655 lines from its elements in reverse against 652.
 */

import { describe, it, expect } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { Drawing2DGenerator } from './drawing-generator.js';
import { inElementOrder } from './element-order.js';
import type { Drawing2D, SectionConfig } from './types.js';

/** An axis-aligned box, wound outward. */
function box(expressId: number, min: [number, number, number], max: [number, number, number], modelIndex = 0): MeshData {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const positions = new Float32Array([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const indices = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]);
  return { expressId, ifcType: 'IfcWall', modelIndex, positions, normals: new Float32Array(positions.length), indices, color: [1, 1, 1, 1] };
}

/** A plan looking down z, cut at `position`, seeing 20 m below. */
function plan(position: number): SectionConfig {
  return {
    plane: { axis: 'z', position, flipped: false },
    projectionDepth: 20, projectionBelowDepth: 20, projectionAboveDepth: 0.001,
    includeHiddenLines: true, creaseAngle: 30, scale: 100,
  };
}

async function drawn(meshes: MeshData[], config: SectionConfig, mergeLines: boolean): Promise<Drawing2D> {
  const generator = new Drawing2DGenerator();
  try {
    await generator.initialize();
    const drawing = await generator.generate(meshes, config, { useGPU: false, mergeLines, includeProjection: true, includeEdges: true, includeHiddenLines: true });
    return { ...drawing, stats: { ...drawing.stats, processingTimeMs: 0 } };
  } finally {
    generator.dispose();
  }
}

/** Every order of `items`. */
function orders<T>(items: T[]): T[][] {
  if (items.length < 2) return [items];
  return items.flatMap((item, i) => orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

describe('inElementOrder', () => {
  it('orders by model, then by express id, and keeps an element\'s own items as they came', () => {
    const items = [{ expressId: 9, k: 'a' }, { expressId: 3, modelIndex: 1, k: 'b' }, { expressId: 3, k: 'c' }, { expressId: 9, k: 'd' }, { expressId: 3, k: 'e' }];
    expect(inElementOrder(items).map((i) => i.k)).toEqual(['c', 'e', 'a', 'd', 'b']);
    expect(items.map((i) => i.k)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('gives the same order for the elements in any order', () => {
    const elements = [[{ expressId: 4, k: 'a' }, { expressId: 4, k: 'b' }], [{ expressId: 2, k: 'c' }], [{ expressId: 1, modelIndex: 1, k: 'd' }]];
    for (const order of orders(elements)) expect(inElementOrder(order.flat()).map((i) => i.k)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('hands back the items themselves when they are in order already', () => {
    const items = [{ expressId: 1 }, { expressId: 1 }, { expressId: 5 }, { expressId: 2, modelIndex: 1 }];
    expect(inElementOrder(items)).toBe(items);
  });
});

describe('a drawing from meshes in any order', () => {
  // Three elements a plan cuts (their cut faces and cut lines), two of them one body moved (the first met is the body
  // the other is outlined from), over two slabs that overlap with their tops at one depth (the pixels both cover go to
  // the one drawn first) and a third lower down that the two hide in part.
  const cut = [box(30, [0, 0, -1], [1, 4, 1]), box(10, [3, 0, -1], [4, 4, 1]), box(20, [6, 0, -1], [8, 3, 1])];
  const below = [box(50, [-1, -1, -3], [5, 3, -2]), box(40, [2, 1, -3], [9, 5, -2]), box(45, [0, 0, -6], [7, 6, -5])];
  const model = inElementOrder([...cut, ...below]);

  for (const mergeLines of [false, true]) {
    it(`is the same drawing with the elements in reverse${mergeLines ? ', lines merged' : ''}`, async () => {
      const expected = await drawn(model, plan(0), mergeLines);
      expect(expected.cutPolygons.map((p) => p.entityId)).toEqual([10, 20, 30]);
      expect(expected.lines.some((l) => l.category !== 'cut' && l.visibility === 'visible')).toBe(true);
      expect(expected.lines.some((l) => l.entityId === 45 && l.visibility === 'hidden')).toBe(true);
      expect(await drawn([...model].reverse(), plan(0), mergeLines)).toEqual(expected);
      expect(await drawn([...below, ...cut], plan(0), mergeLines)).toEqual(expected);
    });
  }

  it('is the same drawing with two models\' elements interleaved', async () => {
    const other = [box(10, [10, 0, -1], [11, 4, 1], 1), box(5, [12, 0, -3], [14, 4, -2], 1)];
    const expected = await drawn([...model, ...other], plan(0), true);
    expect(expected.cutPolygons.map((p) => `${p.modelIndex}:${p.entityId}`)).toEqual(['0:10', '0:20', '0:30', '1:10']);
    expect(await drawn([other[1], ...below, other[0], ...cut], plan(0), true)).toEqual(expected);
  });

  it('keeps the meshes of one element in the order they came', async () => {
    // Two meshes of element 10 side by side: their cut faces stay first mesh first, behind element 7's.
    const first = box(10, [0, 0, -1], [1, 1, 1]), second = box(10, [5, 0, -1], [6, 1, 1]), other = box(7, [2, 3, -1], [3, 4, 1]);
    const a = await drawn([first, other, second], plan(0), false);
    const b = await drawn([second, other, first], plan(0), false);
    const xOf = (d: Drawing2D) => d.lines.filter((l) => l.entityId === 10 && l.category === 'cut').map((l) => Math.min(l.line.start.x, l.line.end.x) < 2);
    expect(a.lines[0].entityId).toBe(7);
    expect(xOf(a)[0]).toBe(true);
    expect(xOf(b)[0]).toBe(false);
  });
});
