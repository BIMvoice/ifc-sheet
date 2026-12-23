/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The storeys of the whole plot, as the urban indicators count them. The project keeps each building's levels apart (two houses'
 * ground floors are two levels, "Parter (Casa)" and "Parter (Garaj)", each with its plan); POT, CUT and the rural scope are per
 * plot, so every building counts: the levels of one stated elevation, whatever building they stand in, are one storey of the
 * plot, its built area what stands on all of them. A storey of the plot is named by the storeys' own name (`storeyName`, not the
 * name with the building), the shortest of them, so a choice saved by storey name (`UrbanSettings.cutExcluded`) still finds it.
 */

import type { ProjectLevel } from './document.js';
import { sameElevation } from './view-defaults.js';

export interface PlotLevels {
  /** One level per stated elevation, top-down like the project's levels; the storeys of every level in it. */
  levels: ProjectLevel[];
  /** The plot level each of the project's levels is in, by its index. */
  plotOf: readonly number[];
}

/** The plot levels of the project's `levels`: grouped by stated elevation from the lowest up, as the project matched them before buildings were read. */
export function plotLevels(levels: readonly ProjectLevel[]): PlotLevels {
  const order = levels.map((_, i) => i).sort((a, b) => levels[a].elevation - levels[b].elevation || a - b);
  const groups: { elevation: number; members: number[] }[] = [];
  for (const i of order) {
    const group = groups.find((g) => sameElevation(g.elevation, levels[i].elevation));
    if (group) group.members.push(i);
    else groups.push({ elevation: levels[i].elevation, members: [i] });
  }
  groups.reverse();
  const plotOf = new Array<number>(levels.length).fill(-1);
  const plot = groups.map((group, index): ProjectLevel => {
    for (const i of group.members) plotOf[i] = index;
    const names = group.members.map((i) => levels[i].storeyName ?? levels[i].name);
    // The shortest name, and of two as short the first in alphabetical order, as one level of several models is named.
    const name = names.reduce((best, n) => (n.length < best.length || (n.length === best.length && n < best) ? n : best));
    return { name, elevation: group.elevation, storeyGlobalIds: [...new Set(group.members.flatMap((i) => levels[i].storeyGlobalIds))] };
  });
  return { levels: plot, plotOf };
}

/** The plot level of the project level `index` (`plotLevels`); null for none. */
export function plotLevelOf(plot: PlotLevels, index: number | null): number | null {
  if (index === null) return null;
  const at = plot.plotOf[index];
  return at === undefined || at < 0 ? null : at;
}
