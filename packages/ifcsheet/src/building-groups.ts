/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which buildings of the loaded files are one building, the grouping `levelsFromStoreys` matches storeys within. One file's
 * IfcBuildings are as many buildings. Two files' buildings are one when their plan footprints overlap: the architecture and the
 * structure model of one building. A building that overlaps two of another file (a structure model drawn over two houses) joins
 * the one it overlaps most, so which file loaded first never decides.
 */

import type { Footprint } from './section-proposals.js';
import type { StoreyBuilding } from './view-defaults.js';

/** A building's key: its file and its express id there. */
export const keyOfBuilding = (b: Pick<StoreyBuilding, 'model' | 'id'>): string => `${b.model}#${b.id}`;

/** The plan area two boxes share; 0 when they only touch along an edge or stand apart. */
export function overlapArea(a: Footprint, b: Footprint): number {
  const dx = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
  const dz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
  return dx > 0 && dz > 0 ? dx * dz : 0;
}

/** Text order by code unit: the same on every machine and locale. */
export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The group of every building that has a footprint, by its key: the smallest key of the buildings found to be one. The pairs of
 * buildings of two files that overlap are taken by the area they share, largest first (equal areas: by their names, then their
 * keys); a pair joins their groups unless that would put two buildings of one file in one group. A building without a footprint
 * is in no group (absent from the map): nothing says yet which building of another file it is.
 */
export function buildingGroups(buildings: Iterable<StoreyBuilding>): Map<string, string> {
  const byKey = new Map<string, StoreyBuilding>();
  for (const b of buildings) if (b.footprint && !byKey.has(keyOfBuilding(b))) byKey.set(keyOfBuilding(b), b);
  const keys = [...byKey.keys()].sort(byText);
  const pairs: { a: string; b: string; area: number }[] = [];
  for (const [i, a] of keys.entries()) {
    for (const b of keys.slice(i + 1)) {
      const x = byKey.get(a), y = byKey.get(b);
      if (!x?.footprint || !y?.footprint || x.model === y.model) continue;
      const area = overlapArea(x.footprint, y.footprint);
      if (area > 0) pairs.push({ a, b, area });
    }
  }
  const nameOf = (key: string): string => byKey.get(key)?.name ?? '';
  pairs.sort((p, q) => q.area - p.area || byText(nameOf(p.a), nameOf(q.a)) || byText(nameOf(p.b), nameOf(q.b)) || byText(p.a, q.a) || byText(p.b, q.b));
  // Each group's root is its smallest key; the files each group holds a building of.
  const parent = new Map(keys.map((k) => [k, k] as const));
  const files = new Map(keys.map((k) => [k, new Set([byKey.get(k)?.model ?? ''])] as const));
  const root = (key: string): string => {
    let r = key;
    for (let up = parent.get(r); up !== undefined && up !== r; up = parent.get(r)) r = up;
    return r;
  };
  for (const { a, b } of pairs) {
    const ra = root(a), rb = root(b);
    const fa = files.get(ra) ?? new Set<string>(), fb = files.get(rb) ?? new Set<string>();
    if (ra === rb || [...fa].some((f) => fb.has(f))) continue;
    const [keep, join] = byText(ra, rb) < 0 ? [ra, rb] : [rb, ra];
    parent.set(join, keep);
    files.set(keep, new Set([...fa, ...fb]));
  }
  return new Map(keys.map((k) => [k, root(k)] as const));
}
