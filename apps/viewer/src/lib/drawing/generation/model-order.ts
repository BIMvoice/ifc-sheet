/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The meshes and profiles a drawing is cut from, in the model's order: by model, then by express id. The model's meshes arrive
 * from several geometry workers at once, so their order changed from one load to the next, and with it the drawing's: the
 * order its fills are painted in and how its overlapping lines join (two issues of Holter Tower from the same build differed
 * on 17 of 33 PDF streams, 2026-12-18). Stable, so an element's own submeshes keep the order its one job made them in.
 */
export function inModelOrder<T extends { expressId: number; modelIndex?: number }>(items: readonly T[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => (a.item.modelIndex ?? 0) - (b.item.modelIndex ?? 0) || a.item.expressId - b.item.expressId || a.i - b.i)
    .map(({ item }) => item);
}
