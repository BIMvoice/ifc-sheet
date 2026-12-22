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
  it('orders by model, then by express id, and keeps items it cannot tell apart as they came', () => {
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

  it('orders the meshes of one element by their geometry, whatever order they came in', () => {
    // Before, an element's meshes kept the order they came in: every one of these orders was "in order" and came back as given.
    const near = box(4, [0, 0, 0], [1, 1, 1]), far = box(4, [5, 0, 0], [6, 1, 1]);
    const moved = { ...box(4, [0, 0, 0], [1, 1, 1]), origin: [2, 0, 0] as [number, number, number] };
    const red: MeshData = { ...box(4, [0, 0, 0], [1, 1, 1]), color: [1, 0, 0, 1] };
    const small: MeshData = { ...near, positions: near.positions.slice(0, 9), indices: new Uint32Array([0, 1, 2]) };
    const meshes = [near, far, moved, red, small];
    const expected = inElementOrder(meshes);
    expect(new Set(expected).size).toBe(meshes.length);
    for (const order of orders(meshes)) {
      const got = inElementOrder(order);
      expect(got.map((m) => meshes.indexOf(m))).toEqual(expected.map((m) => meshes.indexOf(m)));
    }
    expect(inElementOrder(expected)).toBe(expected);
  });

  it('gives a NaN a place, so three meshes that differ at a NaN vertex come out in one order', () => {
    // Before, a NaN tied with every number: A = B and A = C but B < C, so [C, A, B] and [B, C, A] both read as "in order" and came back as given.
    const at = (x: number): MeshData => { const mesh = box(4, [0, 0, 0], [1, 1, 1]); mesh.positions[0] = x; return mesh; };
    const meshes = [at(Number.NaN), at(1), at(2)];
    for (const order of orders(meshes)) expect(inElementOrder(order).map((m) => meshes.indexOf(m))).toEqual([0, 1, 2]);
    const [a, b, c] = meshes;
    expect(inElementOrder([c, a, b])).toEqual(inElementOrder([b, c, a]));
  });

  it('orders two profiles by depth when one is infinitely deep, and two meshes by their material', () => {
    const profile = (extrusionDepth: number) => ({ expressId: 8, outerPoints: new Float32Array([0, 0, 1, 0, 1, 1]), extrusionDepth });
    const profiles = [profile(Number.POSITIVE_INFINITY), profile(Number.NaN), profile(2), profile(Number.POSITIVE_INFINITY)];
    for (const order of orders(profiles)) expect(inElementOrder(order).map((p) => p.extrusionDepth)).toEqual([Number.NaN, 2, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]);
    const shared = box(4, [0, 0, 0], [1, 1, 1]);
    const brick = { ...shared, materialId: 7 }, plaster = { ...shared, materialId: 3 };
    expect(inElementOrder([brick, plaster])).toEqual([plaster, brick]);
    expect(inElementOrder([plaster, brick])).toEqual([plaster, brick]);
  });

  it('orders the profiles of one element by their own numbers', () => {
    const profile = (depth: number, x: number) => ({
      expressId: 8, ifcType: 'IfcWall', modelIndex: 0, outerPoints: new Float32Array([0, 0, x, 0, x, 1]), holeCounts: new Uint32Array(0),
      holePoints: new Float32Array(0), transform: new Float32Array(16), extrusionDir: new Float32Array([0, 0, 1]), extrusionDepth: depth,
    });
    const profiles = [profile(3, 1), profile(2, 1), profile(2, 4)];
    const expected = inElementOrder(profiles);
    for (const order of orders(profiles)) expect(inElementOrder(order).map((p) => profiles.indexOf(p))).toEqual(expected.map((p) => profiles.indexOf(p)));
    expect(expected.map((p) => profiles.indexOf(p))).toEqual([1, 0, 2]);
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

  it('draws the meshes of one element in one order, whichever came first', async () => {
    // Two meshes of element 10 side by side. Before, they kept the order they came in, so the element's cut lines
    // came out first mesh first: two loads of one model that delivered them the other way round drew another drawing.
    const first = box(10, [0, 0, -1], [1, 1, 1]), second = box(10, [5, 0, -1], [6, 1, 1]), other = box(7, [2, 3, -1], [3, 4, 1]);
    const a = await drawn([first, other, second], plan(0), false);
    const b = await drawn([second, other, first], plan(0), false);
    expect(a.lines[0].entityId).toBe(7);
    expect(a.lines.filter((l) => l.entityId === 10).length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });

  it('is the same drawing with every mesh in reverse, an element\'s own meshes included, lines merged', async () => {
    // An element of three meshes that share edges: its lines merge from the first line met, which the meshes' order decides.
    const parts = [box(60, [0, 0, -1], [1, 1, 1]), box(60, [1, 0, -1], [2, 1, 1]), box(60, [2, 0, -1], [3, 2, 1])];
    const all = [...parts, ...below, box(7, [5, 3, -1], [6, 4, 1])];
    const expected = await drawn(all, plan(0), true);
    expect(expected.lines.some((l) => l.entityId === 60)).toBe(true);
    for (const order of orders(parts)) expect(await drawn([...below, ...order, all[all.length - 1]], plan(0), true)).toEqual(expected);
    expect(await drawn([...all].reverse(), plan(0), true)).toEqual(expected);
  });
});
