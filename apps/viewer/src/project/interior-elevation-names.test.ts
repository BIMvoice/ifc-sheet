/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkCatalogue } from '@/i18n/catalogue-problems';
import ro from '@/i18n/locales/ro';
import { registerLocale, setLocale } from '@/i18n/registry';
import type { Pt } from '@/drafting/types';
import { interiorElevationSheet, interiorElevationViews } from './interior-elevations';
import { projectDocument, resetProject, useProjectStore } from './project-store';
import { parseProjectFile, serializeProject } from './project-file';

/**
 * A room's interior elevations printed "Interior elevations", "North", "East" in a Romanian project too: their sheet and drawings
 * are named like every other generated name, in the language they are made in, and stored as text.
 */

/** An L whose south-east corner is cut away: two walls face east and two face south. */
const RING: Pt[] = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 4 }, { x: 0, y: 4 }];
const ENGLISH = { sheet: '6 Küche – Interior elevations', views: ['North', 'East 1', 'East 2', 'South 1', 'South 2', 'West'].map((side) => `6 Küche – ${side}`) };
const ROMANIAN = { sheet: '6 Küche – Desfășurate', views: ['Nord', 'Est 1', 'Est 2', 'Sud 1', 'Sud 2', 'Vest'].map((side) => `6 Küche – ${side}`) };

const make = () => {
  const views = interiorElevationViews({ guid: 'G-6', label: '6 Küche', ring: RING, floor: 0, top: 2.5 });
  return { sheet: interiorElevationSheet('6 Küche', views, []), views };
};
const names = () => { const { sheet, views } = make(); return { sheet: sheet.name, views: views.map((v) => v.name) }; };

beforeEach(() => { registerLocale('ro', checkCatalogue(ro).catalogue); resetProject(); });
afterEach(() => { setLocale('en'); resetProject(); });

describe('the names of a room\'s interior elevations', () => {
  it('are in English what they were', () => {
    assert.deepEqual(names(), ENGLISH);
  });

  it('are Romanian under ro, the sides numbered as in English', () => {
    setLocale('ro');
    assert.deepEqual(names(), ROMANIAN);
  });

  it('follow the language the project recorded, not the interface', () => {
    setLocale('ro');
    useProjectStore.setState({ language: 'en' });
    assert.deepEqual(names(), ENGLISH);
    setLocale('en');
    useProjectStore.setState({ language: 'ro' });
    assert.deepEqual(names(), ROMANIAN);
  });

  it('stay as they are when a project that has them is opened under ro', () => {
    const { sheet, views } = make();
    useProjectStore.setState({ sheets: [sheet], views: views.map((v) => ({ ...v, createdAt: 0 })) });
    const file = serializeProject(projectDocument());
    setLocale('ro');
    const read = parseProjectFile(file);
    assert.deepEqual({ sheet: read.sheets[0].name, views: read.views.map((v) => v.name) }, ENGLISH);
  });
});
