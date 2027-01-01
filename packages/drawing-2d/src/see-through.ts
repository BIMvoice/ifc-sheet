/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Elements that hide nothing (`GeneratorOptions.seeThrough`). A plan that leaves elements out of its finished drawing (a
 * foundation plan its upper walls) is still cut from all of them, so it keeps its place; but what the reader does not see
 * must not hide what is behind it, or the slab's edge prints dashed under a wall that is not there.
 */

/** The `items` that can hide a line: all of them but those of an element in `seeThrough`, `idOf` its express id. */
export function hidingOnly<T>(items: T[], seeThrough: readonly number[] | undefined, idOf: (item: T) => number): T[] {
  if (!seeThrough?.length) return items;
  const ids = new Set(seeThrough);
  return items.filter((item) => !ids.has(idOf(item)));
}
