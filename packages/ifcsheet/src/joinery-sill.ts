/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sill height of a window as its model has it: the lowest point of its body above the floor of its storey. IFC has no attribute for it, so
 * the schedule printed a dash beside a window the section on the next sheet showed 0.80 above the floor. Both heights are in the meshes' frame
 * (`storeyFloorY`), so a model far from the origin measures the same.
 */

import type { MeshData } from '@ifc-lite/geometry';
import type { ScheduleOccurrence } from './joinery-schedule.js';

/** Metres above `floorY`, to the millimetre; undefined without a body or a floor, and for a body that starts below the floor (the window of another storey). */
export function measuredSill(meshes: readonly MeshData[] | undefined, floorY: number | null): number | undefined {
  if (floorY === null) return undefined;
  let low = Infinity;
  for (const m of meshes ?? []) {
    if ((m.geometryClass ?? 0) === 2) continue;
    const oy = m.origin?.[1] ?? 0;
    for (let i = 1; i < m.positions.length; i += 3) low = Math.min(low, m.positions[i] + oy);
  }
  const sill = Math.round((low - floorY) * 1000) / 1000;
  return Number.isFinite(sill) && sill >= 0 ? sill + 0 : undefined;
}

/** How many heights a cell lists before it says they vary. */
const MAX_LISTED = 3;

/** The sills of a type's elements, metres, lowest first; empty when none has one, `varies` when only some have one or there are more than a cell lists. */
export function sillsOf(occurrences: readonly Pick<ScheduleOccurrence, 'sill'>[]): readonly number[] | 'varies' {
  const sills = new Set(occurrences.map((o) => o.sill));
  const known = [...sills].filter((m) => m !== undefined).sort((a, b) => a - b);
  return known.length > 0 && (known.length < sills.size || known.length > MAX_LISTED) ? 'varies' : known;
}
