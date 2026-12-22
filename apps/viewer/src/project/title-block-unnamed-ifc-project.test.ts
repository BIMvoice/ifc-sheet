/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An IFC model whose IfcProject has no Name and no LongName (a sample model) prints its file name in the
 * title block's Project field, as `ifcsheet build` does (`projectNameOf`); a name the person typed wins.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { useViewerStore } from '@/store';
import { resetProject, setProjectName } from './project-store';
import { effectiveTitleBlock } from './title-block-model';

const FZK = readFileSync(resolve(process.cwd(), 'src/test/__fixtures__/AC20-FZK-Haus.ifc'), 'latin1');
// The FZK model with its IfcProject's Name emptied and its LongName removed, as a sample model has them.
const UNNAMED = FZK.replace(/(IFCPROJECT\('[^']*',#\d+,)'[^']*','[^']*'/, "$1'',$");

async function openUnnamed(file: string): Promise<void> {
  seedModel('house', 0, await parseStep(UNNAMED), 1);
  useViewerStore.setState({ models: new Map([...useViewerStore.getState().models].map(([k, m]) => [k, { ...m, name: file }])) });
}

beforeEach(() => { resetProject(); useViewerStore.setState({ models: new Map() }); });
afterEach(() => { useViewerStore.setState({ models: new Map() }); });

describe('an IFC project with no name', () => {
  it('prints the file name in the Project field', async () => {
    assert.notEqual(UNNAMED, FZK, 'the fixture kept its project name');
    await openUnnamed('ISSUE_034_HouseZ.ifc');
    assert.equal(effectiveTitleBlock().project, 'ISSUE 034 HouseZ');
  });

  it('leaves the Project field to the name the person gave the project', async () => {
    await openUnnamed('ISSUE_034_HouseZ.ifc');
    setProjectName('Casa Alfa');
    assert.equal(effectiveTitleBlock().project, undefined);
  });

  it('prints a typed Project field over the file name', async () => {
    await openUnnamed('ISSUE_034_HouseZ.ifc');
    assert.equal(effectiveTitleBlock({ project: 'Typed' }).project, 'Typed');
  });
});
