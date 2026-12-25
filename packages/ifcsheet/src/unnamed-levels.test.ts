/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { withLevelName } from './level-names.js';
import { unnamedLevelName, withNameLanguage } from './names.js';
import { defaultViews, levelsFromStoreys, namedStorey } from './view-defaults.js';

describe('a storey the model gives no name', () => {
  const read = () => levelsFromStoreys([{ ...namedStorey('', 0), globalId: 'S0' }, { ...namedStorey(null, 2.9999), globalId: 'S1' }, { ...namedStorey('  ', -2.5), globalId: 'S2' }, { ...namedStorey('Roof', 6), globalId: 'S3' }]);

  it('is named by its height, and so is its plan', () => {
    expect(read().map((l) => l.name)).toEqual(['Roof', 'Level +3.00', 'Level ±0.00', 'Level -2.50']);
    expect(defaultViews(read()).filter((v) => v.kind === 'plan').map((v) => v.name)).toEqual(expect.arrayContaining(['Level +3.00']));
  });

  it('is named in the language of the project, with its decimal mark', () => {
    const storeys = [namedStorey('', 3)]; // read before the language is known, as the command line does
    expect(withNameLanguage('ro', () => levelsFromStoreys(storeys)[0].name)).toBe('Nivel +3,00');
    expect(withNameLanguage('ro', () => read().map((l) => l.name))).toEqual(['Roof', 'Nivel +3,00', 'Nivel ±0,00', 'Nivel -2,50']);
  });

  it('takes the name another model gives the same level, also a longer one', () => {
    const [level] = levelsFromStoreys([{ ...namedStorey('', 3), globalId: 'A' }, { ...namedStorey('Second floor, north wing', 3), globalId: 'B' }]);
    expect(level).toMatchObject({ name: 'Second floor, north wing', storeyGlobalIds: ['A', 'B'] });
  });

  it('does not print its height twice on a level mark that shows names', () => {
    const mark = { type: 'level', value: 3, showName: true };
    expect(withLevelName(mark, undefined, read())).toEqual(mark);
    expect(withLevelName(mark, undefined, withNameLanguage('ro', read))).toEqual(mark);
    expect(withLevelName({ ...mark, value: 6 }, undefined, read())).toMatchObject({ storeyName: 'Roof' });
  });

  it('is named the same way whatever the size of the height', () => {
    expect([0.004, -0.004, 131.2, -12].map(unnamedLevelName)).toEqual(['Level ±0.00', 'Level ±0.00', 'Level +131.20', 'Level -12.00']);
  });
});
