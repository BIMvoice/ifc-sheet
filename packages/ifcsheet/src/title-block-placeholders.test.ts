/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The values Revit writes into an untouched project ("Project Number", "Project Status", "Enter address here",
 * "<Default>"; seen in Office_A_20110811 and eight other models) are not the architect's data: the title block treats
 * them as not in the model (falls back, or reports the field missing). A value the person typed is never filtered.
 * The app's side, over the same STEP text, is `apps/viewer/src/project/title-block-placeholders.test.tsx`.
 */

import { describe, expect, it } from 'vitest';
import { openModel } from './model.js';
import { readStoreFacts } from './title-block-records.js';
import { fieldsWithoutSource, isPlaceholder, projectTitleFields, resolvedTitleBlock } from './title-block-sources.js';

/** Office_A's own records, reduced: Name "Project Number", LongName empty, Phase "Project Status", the default address. */
export const REVIT_DEFAULTS = `ISO-10303-21;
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

const REAL = `ISO-10303-21;
HEADER;FILE_SCHEMA(('IFC2X3'));ENDSEC;
DATA;
#1=IFCORGANIZATION($,'Atelier Verde',$,$,$);
#2=IFCPERSONANDORGANIZATION(#3,#1,$);
#3=IFCPERSON($,$,'cskender',$,$,$,$,$);
#4=IFCAPPLICATION(#1,'2011','Autodesk Revit Architecture 2011','Revit');
#5=IFCOWNERHISTORY(#2,#4,$,.NOCHANGE.,$,$,$,0);
#10=IFCPOSTALADDRESS($,$,$,$,('Strada Pacii 12'),$,'Cluj-Napoca',$,'400000','Romania');
#11=IFCPROJECT('27TOPmxCrDgPimmYFfwtvF',#5,'0001',$,$,'Casa Taran','Faza DTAC',$,$);
#12=IFCBUILDING('27TOPmxCrDgPimmYFfwtvE',#5,$,$,$,$,$,$,.ELEMENT.,$,$,#10);
ENDSEC;
END-ISO-10303-21;`;

/** The project number in Name, Revit's own default in LongName (ISSUE_098, 1269): the field falls back to the next source. */
const DEFAULT_LONG_NAME = REAL.replace("'Casa Taran'", "'Project Name'");
/** Revit's address line beside a real town and state (the "Enter address here" / Chicago, IL rows): only the line goes. */
const PARTLY_DEFAULT_ADDRESS = REAL.replace("('Strada Pacii 12'),$,'Cluj-Napoca',$,'400000','Romania'", "('Enter address here'),$,'Chicago','IL','','USA'");

const facts = async (step: string) => readStoreFacts((await openModel(new TextEncoder().encode(step), { geometry: false })).dataStore);

describe('exporter defaults are not the architect\'s data (title block)', () => {
  it('Office_A\'s untouched project prints nothing for project, phase, organisation and address', async () => {
    const f = await facts(REVIT_DEFAULTS);
    const fields = projectTitleFields(undefined, undefined, f);
    expect(fields.project).toBeUndefined();
    expect(fields.phase).toBeUndefined();
    expect(fields.organisation).toBeUndefined();
    expect(fields.address).toBeUndefined();
    // ... and the list of what is missing names them, as it does for an empty value.
    const missing = fieldsWithoutSource(['project', 'phase', 'organisation', 'address'], resolvedTitleBlock(undefined, undefined, f));
    expect(missing).toEqual(['project', 'phase', 'organisation', 'address']);
  });

  it('a default in LongName falls back to the next source, IfcProject.Name', async () => {
    const f = await facts(DEFAULT_LONG_NAME);
    expect(projectTitleFields(undefined, undefined, f).project).toBe('0001');
  });

  it('the set is not named by a default either (the name the build prints and the title block falls back to)', async () => {
    const named = async (step: string) => (await openModel(new TextEncoder().encode(step), { geometry: false })).projectName;
    expect(await named(REVIT_DEFAULTS)).toBe('');
    expect(await named(DEFAULT_LONG_NAME)).toBe('0001');
    expect(await named(REAL)).toBe('Casa Taran');
  });

  it('a partly default address drops only the default line', async () => {
    const f = await facts(PARTLY_DEFAULT_ADDRESS);
    expect(projectTitleFields(undefined, undefined, f).address).toBe('Chicago, IL, USA');
  });

  it('real values are kept', async () => {
    const f = await facts(REAL);
    expect(projectTitleFields(undefined, undefined, f)).toMatchObject({
      project: 'Casa Taran', phase: 'Faza DTAC', organisation: 'Atelier Verde', address: 'Strada Pacii 12, 400000 Cluj-Napoca, Romania',
    });
  });

  it('a value the person typed is kept, even one that looks like a default', async () => {
    const f = await facts(REVIT_DEFAULTS);
    const typed = { project: 'Project Number', phase: 'Project Status', address: 'Enter address here' };
    expect(projectTitleFields(typed, undefined, f)).toMatchObject(typed);
  });

  it('matches the closed list exactly: a name that only resembles a default is real', () => {
    expect(isPlaceholder('Project Number')).toBe(true);
    expect(isPlaceholder('  Project Number ')).toBe(true);
    expect(isPlaceholder('project number')).toBe(false);
    expect(isPlaceholder('Project Number 12')).toBe(false);
    expect(isPlaceholder('Enter address here, Bucharest')).toBe(false);
  });
});
