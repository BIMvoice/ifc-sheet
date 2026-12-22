/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The meshes (or profiles) a drawing is made from, in the order of their elements: by model, then by express id, an
 * element's own items by what they are (their geometry, below).
 *
 * The generator works through its meshes one after another, and where two of them tie, the earlier one wins: at equal
 * depth a pixel of the depth raster stays with the mesh drawn first (`rasterizeTriangle`), which decides the lines that
 * read their own surface; of two meshes that are one body moved, the first is the body the other is outlined from
 * (`RepeatedBodies.place`); and cut faces, cut lines and merged lines come out element by element as first met
 * (`PolygonBuilder.buildPolygons`, `mergeDrawingLines`). With the meshes in the order a loader happened to deliver
 * them, the same model gave another drawing each time (a section of 655 lines against 652). In this order every such
 * tie falls to the element with the lower model index and express id, whatever order the meshes came in.
 *
 * A mesh carries no number of its own within its element, so the meshes of one element are told apart by their
 * geometry: where they stand (`origin`), how large they are, their colour, their numbers one by one, then their material. Two issues of
 * one build still differed where an element's meshes had come in another order (its lines merged from another first
 * line, a dashed line split another way). Only two items that are the same in all of that keep the order they came in,
 * and those draw the same whichever is first.
 *
 * Items already in this order are returned as they are, the same array.
 */
export function inElementOrder<T extends ElementItem>(items: T[]): T[] {
  let ordered = true;
  for (let i = 1; i < items.length && ordered; i++) ordered = before(items[i - 1], items[i]) <= 0;
  if (ordered) return items;
  // The places sorted, not a pair made per item: a large model's list is a million meshes long.
  const order = new Uint32Array(items.length);
  for (let i = 0; i < order.length; i++) order[i] = i;
  order.sort((a, b) => before(items[a], items[b]) || a - b);
  return Array.from(order, (i) => items[i]);
}

/** What `inElementOrder` reads of an item: its element, and whatever geometry it carries (a mesh's, a profile's). */
export interface ElementItem {
  expressId: number;
  modelIndex?: number;
}

type Numbers = ArrayLike<number>;

/**
 * The lists of numbers an element's items are told apart by: a mesh's (`origin`, `color`, `positions`, `indices`) and a
 * profile's (`ProfileEntry`: its transform, direction and points). The short ones are compared first, so two meshes of one
 * element rarely reach their vertices.
 */
const LONG_FIELDS = ['positions', 'indices', 'outerPoints', 'holeCounts', 'holePoints'] as const;
const FIELDS = ['origin', 'color', 'extrusionDir', 'transform', ...LONG_FIELDS] as const;

const numbersOf = (item: object, field: string): Numbers | undefined => {
  const value = (item as Record<string, unknown>)[field];
  return Array.isArray(value) || ArrayBuffer.isView(value) ? (value as unknown as Numbers) : undefined;
};

/** Two numbers in order; a NaN has a place of its own, before every number, so the order is total (broken geometry does carry NaN vertices). */
function compareNumber(x: number, y: number): number {
  if (x === y) return 0;
  const xNaN = Number.isNaN(x), yNaN = Number.isNaN(y);
  if (xNaN || yNaN) return xNaN && yNaN ? 0 : xNaN ? -1 : 1;
  return x < y ? -1 : 1;
}

/** By length, then number by number; a list an item lacks comes first. Two items that share one list are not walked. */
function compareNumbers(a: Numbers | undefined, b: Numbers | undefined): number {
  if (a === b) return 0;
  if (!a || !b) return (a ? 1 : 0) - (b ? 1 : 0);
  if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) {
    const by = compareNumber(a[i], b[i]);
    if (by) return by;
  }
  return 0;
}

/** The single numbers that still tell two items apart: a profile's depth, and a mesh's material and geometry item (the material decides a cut hatch). */
const SCALARS = ['extrusionDepth', 'materialId', 'geometryItemId'] as const;

const numberOf = (item: object, field: string): number => {
  const value = (item as Record<string, unknown>)[field];
  return typeof value === 'number' ? value : 0;
};

function before(a: ElementItem, b: ElementItem): number {
  const byElement = (a.modelIndex ?? 0) - (b.modelIndex ?? 0) || a.expressId - b.expressId;
  if (byElement || a === b) return byElement;
  // The sizes of the long lists before any of their numbers: one pass over two meshes only when they are as large as each other.
  for (const field of LONG_FIELDS) {
    const size = (numbersOf(a, field)?.length ?? -1) - (numbersOf(b, field)?.length ?? -1);
    if (size) return size;
  }
  for (const field of FIELDS) {
    const by = compareNumbers(numbersOf(a, field), numbersOf(b, field));
    if (by) return by;
  }
  // Compared, not subtracted: the difference of two infinities is a NaN, which would tie with everything.
  for (const field of SCALARS) {
    const by = compareNumber(numberOf(a, field), numberOf(b, field));
    if (by) return by;
  }
  return 0;
}
