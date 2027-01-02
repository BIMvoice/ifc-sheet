/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { blur, cleanup, click, render, type } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import type { ProjectLevel, ProjectSheet } from '@/project/types';
import { setProjectTitleBlockField } from '@/project/sheets';
import { applyRomanianTitleBlock } from '@/project/title-block-template-actions';
import { romanianTitleBlock } from '@/project/title-block-ro';
import { SheetPaper } from '../sheets/SheetPaper';
import { ProjectDrawer } from './ProjectDrawer.js';
import { TitleBlockCard } from './TitleBlockForm.js';
import { useWallNav } from './wall-nav.js';

/**
 * The title block on the Wall: filled once in the project drawer, it prints
 * on every sheet; a sheet's own card changes it on that sheet only, and puts
 * it back to the project's value.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];

beforeEach(() => {
  resetProject();
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: 'drawer' });
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
  startDrawingSet(null, HOUSE);
});
afterEach(() => cleanup());

/** The texts the sheet's paper prints, ` | `-separated (its viewports left out: only the title block matters here). */
function printed(sheet: ProjectSheet): string {
  const ui = render(
    <SheetPaper sheet={{ ...sheet, viewports: [] }} projectName={useProjectStore.getState().name} content={() => ({ view: undefined, drawing: null, drafts: [] })}
      layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />,
  );
  return [...ui.querySelectorAll('text')].map((t) => t.textContent).join(' | ');
}

function input(ui: HTMLElement, label: string): HTMLInputElement {
  const found = [...ui.querySelectorAll('label')].find((l) => l.firstElementChild?.textContent?.startsWith(label))?.querySelector('input');
  assert.ok(found, `a field ${label}`);
  return found;
}

function fill(el: HTMLInputElement, value: string): void {
  type(el, value);
  blur(el);
}

describe('Title block on the Wall', () => {
  it('a phase and a project number typed in the drawer print on every sheet', () => {
    const sheet = useProjectStore.getState().sheets[0];
    assert.doesNotMatch(printed(sheet), /Phase|Project no\./);
    setProjectTitleBlockField('phase', 'Permit');
    setProjectTitleBlockField('projectNumber', '2027-014');
    for (const s of useProjectStore.getState().sheets) assert.match(printed(s), /Phase \| Permit \| Project no\. \| 2027-014/);
  });

  it('a filled field the layout has no place for says it is not printed', () => {
    setProjectTitleBlockField('projectManager', 'A. Manager');
    setProjectTitleBlockField('client', 'A. Client');
    const ui = render(<TitleBlockCard sheet={useProjectStore.getState().sheets[0]} onClose={() => {}} />);
    const noteOf = (label: string) => input(ui, label).closest('div')!.querySelector('[role="note"]')?.textContent ?? '';
    assert.match(noteOf('Project manager'), /^Not printed/);
    assert.equal(noteOf('Client'), '');
    cleanup();
    applyRomanianTitleBlock(romanianTitleBlock((key) => key));
    const ro = render(<TitleBlockCard sheet={useProjectStore.getState().sheets[0]} onClose={() => {}} />);
    assert.equal(input(ro, 'Project manager').closest('div')!.querySelector('[role="note"]'), null);
  });

  it('a client typed once in the project drawer prints on every sheet', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    fill(input(ui, 'Client'), 'Cluj County');
    const sheets = useProjectStore.getState().sheets;
    assert.ok(sheets.length >= 2);
    for (const s of sheets) assert.match(printed(s), /Cluj County/, `${s.number} prints the client`);
  });

  it('a sheet says otherwise for one field, and goes back to the project\'s value', () => {
    const drawer = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    fill(input(drawer, 'Drawn by'), 'IC');
    const [a, b] = useProjectStore.getState().sheets;

    const card = render(<TitleBlockCard sheet={a} onClose={() => {}} />);
    fill(input(card, 'Drawn by'), 'PC');
    const now = () => useProjectStore.getState().sheets;
    assert.match(printed(now()[0]), /PC/);
    assert.doesNotMatch(printed(now()[0]), /\bIC\b/);
    assert.match(printed(now().find((s) => s.id === b.id)!), /\bIC\b/);

    cleanup();
    const again = render(<TitleBlockCard sheet={now()[0]} onClose={() => {}} />);
    const back = [...again.querySelectorAll('button')].find((x) => x.textContent === 'As on every sheet');
    assert.ok(back, 'the own field offers the project\'s value back');
    click(back);
    assert.match(printed(now()[0]), /\bIC\b/);
  });

  it('a field left as it is on a sheet stays the project\'s', () => {
    const [a] = useProjectStore.getState().sheets;
    const card = render(<TitleBlockCard sheet={a} onClose={() => {}} />);
    blur(input(card, 'Date'));
    assert.equal(useProjectStore.getState().sheets[0].titleBlock, undefined);
  });
});

describe('the Romanian-only fields (#653)', () => {
  const RO_ONLY = ['Registration / authorisation no.', 'Capacity of the authors', 'Requirement', 'Report / expertise no.'];
  const listed = (ui: HTMLElement): string[] => RO_ONLY.filter((label) => [...ui.querySelectorAll('label')].some((l) => l.firstElementChild?.textContent?.startsWith(label)));

  it('are not listed in a project drawn to no Romanian standard, and the other fields still are', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    assert.deepEqual(listed(ui), []);
    input(ui, 'Client');
    input(ui, 'Project manager');
  });

  it('are listed once the Romanian layout is the project\'s', () => {
    applyRomanianTitleBlock(romanianTitleBlock((k: string) => k as never));
    assert.deepEqual(listed(render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />)), RO_ONLY);
  });

  it('are listed once the Romanian standards pack is installed', () => {
    useProjectStore.setState({ installedStandard: { id: 'ro-stas', version: 1, previous: {} } });
    assert.deepEqual(listed(render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />)), RO_ONLY);
  });

  it('are listed for a field that already holds a value, and only that one', () => {
    setProjectTitleBlockField('reportNumber', 'R-12');
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    assert.deepEqual(listed(ui), ['Report / expertise no.']);
    assert.equal(input(ui, 'Report / expertise no.').value, 'R-12');
  });
});
