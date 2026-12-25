/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The level mark at the top of a building says it is the top of the parapet when the model has one there. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { annotateSetHeadless } from '../annotate/headless.js';
import { generateDefaultSet } from '../default-set.js';
import { openModel } from '../headless.js';
import { levelLabel, withLevelName } from '../level-names.js';
import type { LevelMarkShape } from '../draft-types.js';
import { parapetAtTop, type ElementWords } from './parapet.js';

const wall = (name: string, predefinedType = 'NOTDEFINED', className = 'IfcWall'): ElementWords => ({ className, name, predefinedType });

describe('a parapet at the top of the building', () => {
  it.each([
    ['a wall typed PARAPET', wall('W-12', 'PARAPET'), 10, true],
    ['a wall named in Romanian', wall('Atic'), 10, true],
    ['a wall named among other words', wall('Basic Wall:Parapet 300:1234'), 10, true],
    ['one under its coping', wall('Atic'), 9.95, true],
    ['one of a lower wing', wall('Atic'), 7, false],
    ['a gable', wall('Exterior wall'), 10, false],
    ['a word that only contains one', wall('Acvatic pool wall'), 10, false],
    ['a covering named after it', wall('Atic', 'CLADDING', 'IfcCovering'), 10, false],
  ])('%s', (_, words, top, says) => {
    expect(parapetAtTop([{ renderId: 1, top }], 10, () => words)).toBe(says);
  });

  it('is said beside the figure, in the language of the sheet, while the mark reads that height', () => {
    const mark: LevelMarkShape = { type: 'level', p: { x: 0, y: 15.05 }, value: 15.05, height: 0.25, showName: true, parapet: 15.05 };
    expect(levelLabel('en', mark)).toBe('+15.05 Top of parapet');
    expect(levelLabel('ro', mark)).toBe('+15,05 Atic');
    expect(levelLabel('en', { ...mark, value: 14 })).toBe('+14.00');
    expect(levelLabel('en', withLevelName(mark, { levelNames: false }, []))).toBe('+15.05');
    expect(levelLabel('en', withLevelName(mark, undefined, []))).toBe('+15.05 Top of parapet');
  });
});

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const missing = !existsSync(at('../../../wasm/pkg/ifc-lite_bg.wasm'));

describe.skipIf(missing)('annotate the set', () => {
  it.each([
    ['bloc-p4, whose top walls are named Atic', '../../../../apps/viewer/public/samples/bloc-p4.ifc', '+15.05 Top of parapet'],
    ['AC20-FZK-Haus, which ends in a ridge', '../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', null],
  ])('%s', async (_, file, label) => {
    const model = await openModel(new Uint8Array(readFileSync(at(file))));
    const set = generateDefaultSet(model, {})!;
    const upright = set.document.views.filter((v) => v.kind === 'section' || v.kind === 'elevation');
    const { all } = await annotateSetHeadless({ model, set, choices: { plan: [], elevation: ['levelall'], section: ['levelall'] }, viewIds: new Set(upright.map((v) => v.id)) });
    for (const v of upright) {
      const tops = all.flatMap((d) => (d.viewId === v.id && d.shape.type === 'level' && d.params.levelAll === 'top' ? [levelLabel('en', withLevelName(d.shape, v, set.levels))] : []));
      expect(tops, v.name).toHaveLength(1);
      if (label) expect(tops[0], v.name).toBe(label);
      else expect(tops[0], v.name).not.toMatch(/parapet/i);
    }
  }, 300_000);
});
