/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fieldsWithoutSource, projectTitleFields, readStoreFacts } from '@bimvoice/ifcsheet';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { useViewerStore } from '@/store';
import { resetProject } from './project-store';
import { effectiveTitleBlock, resolvedTitleBlock } from './title-block-model';

/**
 * Revit's untouched defaults (Office_A_20110811 and eight other models) are not the architect's data: the app's sheet
 * and the engine's PDF both read them as "not in the model" (`isPlaceholder`, one list), and a value typed by the
 * person is kept. The engine's side, from the bytes: `packages/ifcsheet/src/title-block-placeholders.test.ts`.
 */

const REVIT_DEFAULTS = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC2X3'));ENDSEC;
DATA;
#1=IFCORGANIZATION($,'Organization Name',$,$,$);
#2=IFCPERSONANDORGANIZATION(#3,#1,$);
#3=IFCPERSON($,$,'cskender',$,$,$,$,$);
#4=IFCAPPLICATION(#1,'2011','Autodesk Revit Architecture 2011','Revit');
#5=IFCOWNERHISTORY(#2,#4,$,.NOCHANGE.,$,$,$,0);
#10=IFCPOSTALADDRESS($,$,$,$,('Enter address here'),$,'<Default>','','','');
#11=IFCPROJECT('27TOPmxCrDgPimmYFfwtvF',#5,'Project Number',$,$,'','Project Status',$,$);
#12=IFCBUILDING('27TOPmxCrDgPimmYFfwtvE',#5,$,$,$,$,$,$,.ELEMENT.,$,$,#10);
ENDSEC;
END-ISO-10303-21;`;

/** The project number in Name, Revit's default in LongName (ISSUE_098), a real town beside the default address line. */
const MIXED = REVIT_DEFAULTS
  .replace("'Project Number',$,$,''", "'0001',$,$,'Project Name'")
  .replace("'<Default>','','',''", "'Chicago','IL','',''");

beforeEach(() => {
  resetProject();
  useViewerStore.setState({ models: new Map() });
});
afterEach(() => useViewerStore.setState({ models: new Map() }));

describe('the title block treats exporter defaults as not in the model, on screen and in the engine', () => {
  it('an untouched Revit project prints no project, phase, organisation or address, and the fields are reported missing', async () => {
    const store = await parseStep(REVIT_DEFAULTS);
    seedModel('m', 0, store, 1);
    const app = effectiveTitleBlock({});
    // The default is no name, so the project reads the file's name (the model here is called "m"); the engine does the same (`projectNameOf`).
    assert.deepEqual(app, projectTitleFields({}, undefined, { ...readStoreFacts(store), file: () => 'm' }));
    assert.equal(app.project, 'm');
    for (const f of ['phase', 'organisation', 'address']) assert.equal(app[f], undefined, f);
    assert.deepEqual(fieldsWithoutSource(['phase', 'organisation', 'address'], resolvedTitleBlock({}, undefined)), ['phase', 'organisation', 'address']);
  });

  it('a default in LongName falls back to Name, and only the default address line goes', async () => {
    const store = await parseStep(MIXED);
    seedModel('m', 0, store, 1);
    const app = effectiveTitleBlock({});
    assert.deepEqual(app, projectTitleFields({}, undefined, readStoreFacts(store)));
    assert.equal(app.project, '0001');
    assert.equal(app.address, 'Chicago, IL');
  });

  it('a typed value that looks like a default is kept', async () => {
    const store = await parseStep(REVIT_DEFAULTS);
    seedModel('m', 0, store, 1);
    const typed = { project: 'Project Number', phase: 'Project Status' };
    assert.equal(effectiveTitleBlock({ ...typed }).project, 'Project Number');
    assert.equal(effectiveTitleBlock({ ...typed }).phase, 'Project Status');
  });
});
