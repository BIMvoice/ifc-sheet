/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The glass panes of windows and the opening lines of doors and windows in an elevation or section (#980, #965), set where a user sets how
 * a drawing is drawn: the Graphics section of the drawing's card, and the project's view templates. Blank panes and opening lines on are
 * the defaults; a project saved without either opens as it was and saves without either; what is set is saved and restored.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openingLinesOn, panePaintOf, resolveViewGraphics } from '@bimvoice/ifcsheet';
import { cleanup, click, render, type } from '@/test/render.js';
import { openSection } from '@/test/open-section.js';
import { clearDraftHistory } from '@/drafting/draft-store';
import { checkCatalogue } from '@/i18n/catalogue-problems';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { loadProjectDocument, projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { parseProjectFile, serializeProject } from '@/project/project-file';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { resetSectionChoices } from './card-section-state';
import { GraphicsCard } from './GraphicsCard';
import { ViewTemplatesPanel } from './ViewTemplatesPanel';

const bounds = { min: { x: 100, y: 0, z: 200 }, max: { x: 112, y: 6, z: 210 } };
const state = () => useProjectStore.getState();
const elevation = () => state().views.find((v) => v.kind === 'elevation' && state().sheets.some((s) => s.viewports?.some((vp) => vp.viewId === v.id)))!;
const template = () => state().viewTemplates!.find((t) => t.kind === 'elevation')!;
const effective = (viewId: string) => resolveViewGraphics(state().views.find((v) => v.id === viewId), state().viewTemplates);

function Card({ viewId }: { viewId: string }) {
  const view = useProjectStore((s) => s.views.find((v) => v.id === viewId))!;
  const sheet = useProjectStore((s) => s.sheets.find((x) => x.viewports?.some((vp) => vp.viewId === viewId)))!;
  return <GraphicsCard sheet={sheet} slot={sheet.viewports!.find((vp) => vp.viewId === viewId)!} view={view} />;
}
function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!;
  act(() => { setter.call(select, value); select.dispatchEvent(new window.Event('change', { bubbles: true })); });
}
const control = <T extends HTMLElement>(ui: ParentNode, label: string): T => {
  const found = ui.querySelector<T>(`[aria-label="${label}"]`);
  assert.ok(found, `a control labelled "${label}"`);
  return found;
};
const linesBox = (ui: ParentNode) => ui.querySelector<HTMLInputElement>('input[data-opening-lines]');
const reopen = () => {
  const text = serializeProject(projectDocument());
  const reopened = parseProjectFile(text);
  resetProject();
  loadProjectDocument(reopened);
  return text;
};

let viewId = '';
beforeEach(() => {
  resetProject();
  resetSectionChoices();
  clearDraftHistory();
  registerLocale('ro', checkCatalogue(ro).catalogue);
  syncProjectWithModels([{ key: 'm', name: 'm' }], [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 3 }]);
  startDrawingSet(null, bounds);
  viewId = elevation().id;
  clearDraftHistory();
});
afterEach(() => {
  cleanup();
  act(() => setLocale('en'));
});

describe('a drawing\'s Graphics section: the panes of its windows and its opening lines', () => {
  it('starts blank with the opening lines on, and a project saved so carries neither setting', () => {
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    assert.equal(linesBox(ui)!.checked, true);
    assert.equal(control<HTMLInputElement>(ui, 'Pane colour of Windows').value, '#a8d0e6', 'the picker offers a colour, none is set');
    assert.equal(control<HTMLSelectElement>(ui, 'Pane hatch of Windows').value, '');
    assert.equal(panePaintOf(effective(viewId)), null);
    assert.equal(openingLinesOn(effective(viewId)), true);
    assert.doesNotMatch(serializeProject(projectDocument()), /paneFill|paneHatch|elevationOpeningLines/);
  });

  it('switches the opening lines off and on, writing the flag only while it is off', () => {
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    click(linesBox(ui)!);
    assert.equal(state().views.find((v) => v.id === viewId)!.graphics?.elevationOpeningLines, false);
    assert.equal(openingLinesOn(effective(viewId)), false);
    assert.equal(linesBox(ui)!.checked, false);
    click(linesBox(ui)!);
    assert.equal(state().views.find((v) => v.id === viewId)!.graphics, undefined, 'back to the default: nothing is kept');
  });

  it('gives the panes a hatch and a colour, which is the Windows category of the drawing', () => {
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    choose(control<HTMLSelectElement>(ui, 'Pane hatch of Windows'), 'LINES45');
    assert.equal(state().views.find((v) => v.id === viewId)!.graphics?.categories?.windows?.paneHatch, 'LINES45');
    type(control<HTMLInputElement>(ui, 'Pane colour of Windows'), '#336699');
    assert.deepEqual(panePaintOf(effective(viewId)), { fill: '#336699', hatch: 'LINES45', hatchScale: 0.4 });
    type(control<HTMLInputElement>(ui, 'Pane hatch scale of Windows'), '0.8');
    assert.equal(panePaintOf(effective(viewId))!.hatchScale, 0.8);
    // Back to blank: choosing no hatch takes its scale with it, and "No colour" the colour.
    choose(control<HTMLSelectElement>(ui, 'Pane hatch of Windows'), '');
    click([...ui.querySelectorAll('button')].find((b) => b.textContent === 'No colour')!);
    assert.equal(panePaintOf(effective(viewId)), null);
  });

  it('keeps both across save and reopen', () => {
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    click(linesBox(ui)!);
    choose(control<HTMLSelectElement>(ui, 'Pane hatch of Windows'), 'CROSS');
    type(control<HTMLInputElement>(ui, 'Pane colour of Windows'), '#336699');
    cleanup();
    reopen();
    assert.equal(openingLinesOn(effective(viewId)), false);
    assert.deepEqual(panePaintOf(effective(viewId)), { fill: '#336699', hatch: 'CROSS', hatchScale: 0.4 });
  });

  it('opens a project from before as it was: its drawing says nothing of either, and saves as it was', () => {
    // Compared as JSON, which is what a file holds (a -0 and a 0 are one there).
    const asFile = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
    const views = asFile(state().views);
    const templates = asFile(state().viewTemplates);
    const text = reopen();
    assert.deepEqual(asFile(state().views), views);
    assert.deepEqual(asFile(state().viewTemplates), templates);
    assert.doesNotMatch(text, /paneFill|paneHatch|elevationOpeningLines/);
    assert.equal(panePaintOf(effective(viewId)), null);
    assert.equal(openingLinesOn(effective(viewId)), true);
  });

  it('is not offered on a plan: it has no opening lines in elevation', () => {
    const plan = state().views.find((v) => v.kind === 'plan')!;
    const ui = render(<Card viewId={plan.id} />);
    openSection(ui, 'Graphics');
    assert.equal(linesBox(ui), null);
  });

  it('has its texts in Romanian too', () => {
    act(() => setLocale('ro'));
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Grafică');
    assert.match(ui.textContent ?? '', /Linii de deschidere în fațade și secțiuni/);
    assert.ok(ui.querySelector('[aria-label="Culoarea vitrajului pentru Ferestre"]'));
  });
});

describe('a view template: the panes of its windows and its opening lines', () => {
  function templateRow() {
    const ui = render(<ViewTemplatesPanel />);
    ui.querySelector('details')!.open = true;
    return ui;
  }

  it('says its elevations draw no opening lines, and a drawing that follows it takes that unless it says otherwise', () => {
    const ui = templateRow();
    const box = [...ui.querySelectorAll<HTMLInputElement>('input[data-opening-lines]')];
    assert.equal(box.length, 2, 'the elevation and the section templates have it, the plans template does not');
    const mine = box.find((b) => b.closest('li')!.querySelector<HTMLInputElement>('input[aria-label="Template name"]')!.value === template().name)!;
    click(mine);
    assert.equal(template().graphics.elevationOpeningLines, false);
    assert.equal(openingLinesOn(effective(viewId)), false, 'the drawing follows the template');
    // The drawing\'s card shows it off, and switching it on there is the drawing\'s own word over the template\'s.
    cleanup();
    const card = render(<Card viewId={viewId} />);
    openSection(card, 'Graphics');
    assert.equal(linesBox(card)!.checked, false);
    click(linesBox(card)!);
    assert.equal(state().views.find((v) => v.id === viewId)!.graphics?.elevationOpeningLines, true);
    assert.equal(openingLinesOn(effective(viewId)), true);
    // Switched on in the template again: the template's flag is the default and is not kept.
    cleanup();
    click([...templateRow().querySelectorAll<HTMLInputElement>('input[data-opening-lines]')].find((b) => !b.checked)!);
    assert.equal('elevationOpeningLines' in template().graphics, false);
  });

  it('gives the panes of every drawing that follows it a hatch and a colour', () => {
    const ui = templateRow();
    const row = [...ui.querySelectorAll('li')].find((li) => li.querySelector<HTMLInputElement>('input[aria-label="Template name"]')?.value === template().name)!;
    choose(row.querySelector<HTMLSelectElement>('[aria-label="Pane hatch of Windows"]')!, 'LINES45');
    type(row.querySelector<HTMLInputElement>('[aria-label="Pane colour of Windows"]')!, '#a0c4ff');
    assert.deepEqual(template().graphics.categories?.windows, { paneHatch: 'LINES45', paneFill: '#a0c4ff' });
    assert.deepEqual(panePaintOf(effective(viewId)), { fill: '#a0c4ff', hatch: 'LINES45', hatchScale: 0.4 });
    cleanup();
    reopen();
    assert.deepEqual(panePaintOf(effective(viewId)), { fill: '#a0c4ff', hatch: 'LINES45', hatchScale: 0.4 });
  });
});
