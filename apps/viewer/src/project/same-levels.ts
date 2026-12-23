/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether two level lists are the same, as the project store asks before it writes the loaded levels (`syncProjectWithModels`).
 * Everything a level is derived from counts, the storeys it holds included: a model whose footprint arrives with its meshes moves
 * its storey from one building's level to the other's under the same names and floors, and the store must take that.
 */

import type { ProjectLevel } from './types';

export function sameLevels(a: readonly ProjectLevel[], b: readonly ProjectLevel[]): boolean {
  return a.length === b.length && a.every((l, i) => sameLevel(l, b[i]));
}

function sameLevel(a: ProjectLevel, b: ProjectLevel): boolean {
  return a.name === b.name && a.elevation === b.elevation && a.floorY === b.floorY && a.floorZ === b.floorZ
    && a.buildingKey === b.buildingKey && a.storeyName === b.storeyName
    && a.storeyGlobalIds.length === b.storeyGlobalIds.length && a.storeyGlobalIds.every((g, i) => g === b.storeyGlobalIds[i]);
}
