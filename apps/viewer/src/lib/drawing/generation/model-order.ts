/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The meshes and profiles a drawing is cut from, in the model's order: by model, then by express id, an element's own meshes by
 * their geometry (the generator's `inElementOrder`, the one order). The model's meshes arrive from several geometry workers at
 * once, so their order changed from one load to the next, and with it the drawing's: the order its fills are painted in and how
 * its overlapping lines join (two issues of a large model from the same build differed on 17 of 33 PDF streams, 2026-12-18).
 */

import { inElementOrder } from '@ifc-lite/drawing-2d';

export function inModelOrder<T extends { expressId: number; modelIndex?: number }>(items: readonly T[]): T[] {
  return inElementOrder([...items]);
}

const held = new WeakMap<object, { length: number; ordered: readonly unknown[] }>();

/**
 * `meshes` in the model's order, worked out once per mesh list and again when the list grows (a model still loading): what a
 * sheet reads beside its views' drawings (the door and window symbols, the coloured surfaces, a colour scheme's rooms) comes
 * out in the order of the meshes it is read from, so those are put in the same order as the cut's. The model's own list is
 * left as it is: the 3D view and the generation worker hold it by identity.
 * A list is read again only when its length changes: the store replaces `geometryResult.meshes` or appends to it, and never
 * edits a mesh in place.
 */
export function heldInModelOrder<T extends { expressId: number; modelIndex?: number }>(meshes: readonly T[]): readonly T[];
export function heldInModelOrder<T extends { expressId: number; modelIndex?: number }>(meshes: readonly T[] | undefined): readonly T[] | undefined;
export function heldInModelOrder<T extends { expressId: number; modelIndex?: number }>(meshes: readonly T[] | undefined): readonly T[] | undefined {
  if (!meshes) return meshes;
  const known = held.get(meshes);
  if (known && known.length === meshes.length) return known.ordered as readonly T[];
  const ordered = inModelOrder(meshes);
  held.set(meshes, { length: meshes.length, ordered });
  return ordered;
}
