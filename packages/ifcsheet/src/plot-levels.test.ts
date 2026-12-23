/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Two buildings of one file, "Casa" (Parter at 0, Etaj 1 at 3) and "Garaj" (Parter at 0): the project keeps their levels apart and
 * names the two ground floors with their buildings, "Parter (Casa)" and "Parter (Garaj)". What was saved by the name "Parter",
 * when the two were one level, must still find them: the plot's storeys (`plotLevels`, what the urban indicators and their
 * `cutExcluded` choices read) are named "Parter", and a level mark that names its storey "Parter" reads the level's name.
 */

import { describe, expect, it } from 'vitest';
import { storeyNameOf } from './level-names.js';
import { plotLevelOf, plotLevels } from './plot-levels.js';
import { levelsFromStoreys, type StoreyInput } from './view-defaults.js';

const casa = { model: 'plot.ifc', id: 41, name: 'Casa' }, garaj = { model: 'plot.ifc', id: 42, name: 'Garaj' };
const storeys: StoreyInput[] = [
  { name: 'Parter', elevation: 0, globalId: 'cP', building: casa },
  { name: 'Etaj 1', elevation: 3, globalId: 'cE', building: casa },
  { name: 'Parter', elevation: 0, globalId: 'gP', building: garaj },
];

describe('the storeys of a plot with two buildings', () => {
  const levels = levelsFromStoreys(storeys);

  it('are the levels of one stated elevation made one, named by the storeys\' own name', () => {
    expect(levels.map((l) => [l.name, l.storeyName])).toEqual([['Etaj 1', undefined], ['Parter (Casa)', 'Parter'], ['Parter (Garaj)', 'Parter']]);
    const plot = plotLevels(levels);
    expect(plot.levels.map((l) => [l.name, l.elevation, l.storeyGlobalIds])).toEqual([['Etaj 1', 3, ['cE']], ['Parter', 0, ['cP', 'gP']]]);
    expect(levels.map((_, i) => plotLevelOf(plot, i))).toEqual([0, 1, 1]);
    expect(plotLevelOf(plot, null)).toBeNull();
  });

  it('a level mark saved naming its storey "Parter" still reads a name', () => {
    expect(storeyNameOf({ value: 0, ref: { at: { x: 0, y: 0 }, storey: 'Parter' } }, levels)).toBe('Parter (Casa)');
  });
});
