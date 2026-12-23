/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkCatalogue } from '@/i18n/catalogue-problems';
import ro from '@/i18n/locales/ro';
import { registerLocale, setLocale } from '@/i18n/registry';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { DISCIPLINE_IDS, disciplineViewFor } from './discipline-views';
import { interiorRooms } from './interior-elevation-actions';
import { addProjectSheet, addProjectView, duplicateProjectSheet, duplicateProjectView, projectDocument, resetProject, useProjectStore } from './project-store';
import { parseProjectFile, serializeProject } from './project-file';

/**
 * Names that printed in English on a Romanian project's sheets: a discipline plan, the copy of a drawing or a sheet, a sheet added
 * from the project navigator, a room the model gives no name. They are named like every other generated name, in the language the
 * project recorded, else the interface's, and stored as text.
 */

const LEVEL = { name: 'Parter', elevation: 0, storeyGlobalIds: ['L0'] };
const ENGLISH = {
  disciplines: ['Structural Plan - Parter', 'Foundation Plan - Parter', 'Roof Plan - Parter'],
  copies: ['Structural Plan - Parter Copy', 'Structural Plan - Parter Copy (2)'],
  sheets: ['Unnamed', 'Unnamed Copy'],
  room: 'Room 21640',
};
const ROMANIAN = {
  disciplines: ['Plan de structură - Parter', 'Plan de fundații - Parter', 'Plan de acoperiș - Parter'],
  copies: ['Plan de structură - Parter copie', 'Plan de structură - Parter copie (2)'],
  sheets: ['Fără nume', 'Fără nume copie'],
  room: 'Încăpere 21640',
};

/** Every name above, made the way the app makes it; the project's recorded language stays as it is. */
function made(): typeof ENGLISH {
  useProjectStore.setState({ views: [], sheets: [] });
  const state = useProjectStore.getState;
  const [first] = DISCIPLINE_IDS.map((id) => addProjectView(disciplineViewFor(id, LEVEL, state().views)));
  const disciplines = state().views.map((v) => v.name);
  const copies = [duplicateProjectView(first), duplicateProjectView(first)].map((id) => state().views.find((v) => v.id === id)?.name ?? '');
  duplicateProjectSheet(addProjectSheet());
  return { disciplines, copies, sheets: state().sheets.map((s) => s.name), room: interiorRooms()[0].label };
}

beforeEach(() => {
  registerLocale('ro', checkCatalogue(ro).catalogue);
  resetProject();
  publishDrawingRuntime({
    geometryResult: { meshes: [{ expressId: 21640, ifcType: 'IfcSpace' }] } as never,
    sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false,
  });
});
afterEach(() => {
  setLocale('en');
  resetProject();
  publishDrawingRuntime(null);
});

describe('Names of discipline plans, copies, unnamed sheets and unnamed rooms', () => {
  it('are in English as they were', () => {
    assert.deepEqual(made(), ENGLISH);
  });

  it('are in Romanian in a Romanian project', () => {
    setLocale('ro');
    assert.deepEqual(made(), ROMANIAN);
  });

  it('follow the language the project recorded, not the interface', () => {
    useProjectStore.setState({ language: 'ro' });
    assert.deepEqual(made(), ROMANIAN);
    setLocale('ro');
    useProjectStore.setState({ language: 'en' });
    assert.deepEqual(made(), ENGLISH);
  });

  it('stay as they are when a project that has them is opened under ro', () => {
    made();
    const stored = { views: useProjectStore.getState().views.map((v) => v.name), sheets: useProjectStore.getState().sheets.map((s) => s.name) };
    const file = serializeProject(projectDocument());
    setLocale('ro');
    const read = parseProjectFile(file);
    assert.deepEqual({ views: read.views.map((v) => v.name), sheets: read.sheets.map((s) => s.name) }, stored);
  });

  it('keep the name of what is copied as it is, whatever it holds', () => {
    setLocale('ro');
    const copy = duplicateProjectSheet(addProjectSheet('Plan {name} $& 1:50'));
    assert.equal(useProjectStore.getState().sheets.find((s) => s.id === copy)?.name, 'Plan {name} $& 1:50 copie');
  });
});
