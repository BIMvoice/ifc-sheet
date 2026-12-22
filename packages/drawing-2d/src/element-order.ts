/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The meshes (or profiles) a drawing is made from, in the order of their elements: by model, then by express id, an
 * element's own items in the order they came in (a mesh carries no number of its own within its element).
 *
 * The generator works through its meshes one after another, and where two of them tie, the earlier one wins: at equal
 * depth a pixel of the depth raster stays with the mesh drawn first (`rasterizeTriangle`), which decides the lines that
 * read their own surface; of two meshes that are one body moved, the first is the body the other is outlined from
 * (`RepeatedBodies.place`); and cut faces, cut lines and merged lines come out element by element as first met
 * (`PolygonBuilder.buildPolygons`, `mergeDrawingLines`). With the meshes in the order a loader happened to deliver
 * them, the same model gave another drawing each time (a section of 655 lines against 652). In this order every such
 * tie falls to the element with the lower model index and express id, whatever order the meshes came in.
 *
 * Items already in this order are returned as they are, the same array.
 */
export function inElementOrder<T extends { expressId: number; modelIndex?: number }>(items: T[]): T[] {
  const before = (a: T, b: T) => (a.modelIndex ?? 0) - (b.modelIndex ?? 0) || a.expressId - b.expressId;
  let ordered = true;
  for (let i = 1; i < items.length && ordered; i++) ordered = before(items[i - 1], items[i]) <= 0;
  if (ordered) return items;
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => before(a.item, b.item) || a.i - b.i)
    .map(({ item }) => item);
}
