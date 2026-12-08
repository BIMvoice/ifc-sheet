/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isIso7200, iso7200CaptionsFor, iso7200TitleBlock, ownTitleBlockPack, paperLabel, parseSetTemplate, serializeSetTemplate, type ProjectDocument as EngineDocument } from '@bimvoice/ifcsheet';
import { sheetGraphic } from '@bimvoice/ifcsheet/headless';
import { blur, cleanup, click, render, type } from '@/test/render.js';
import { useViewerStore } from '@/store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import { setProjectTitleBlockField } from '@/project/sheets';
import { effectiveTitleBlock } from '@/project/title-block-model';
import type { ProjectLevel, ProjectSheet } from '@/project/types';
import { sheetTitleBlockMisfits } from '@/check/title-block-fit';
import { captureProjectTemplate } from '@/set-template/capture';
import { myTemplate, saveMine, useMine } from '@/set-template/mine';
import { startSet } from '@/set-template/start';
import { armTemplate, useSetTemplates } from '@/set-template/store';
import { parseStandardPack, serializeStandardPack } from '@/standards/standard-pack-file';
import { SheetPaper } from '../sheets/SheetPaper';
import { ProjectDrawer } from './ProjectDrawer.js';
import { useWallNav } from './wall-nav.js';

/**
 * The ISO 7200:2004 title block on the Wall (ISO 7200:2004, field tables 1 to 3 and clause 6): chosen from the title block layout
 * section, in the interface language or in another, it is the project's layout on every sheet, prints what the engine prints,
 * has its extra fields in the panel, tells an empty mandatory field in the readiness list, and is kept in "My template" and
 * as a library item (.bvlib) like an imported title block.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
const state = () => useProjectStore.getState();

beforeEach(() => {
  window.localStorage.clear();
  resetProject();
  useMine.setState({ mine: null });
  useSetTemplates.setState({ pending: null, report: null, kept: [] });
  useViewerStore.setState({ models: new Map() });
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: 'drawer' });
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
  startDrawingSet(null, HOUSE);
});
afterEach(() => cleanup());

/** The title block's texts as the sheet's paper prints them (its viewports left out). */
function printed(sheet: ProjectSheet): string[] {
  const ui = render(
    <SheetPaper sheet={{ ...sheet, viewports: [] }} projectName={state().name} content={() => ({ view: undefined, drawing: null, drafts: [] })}
      layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />,
  );
  const out = [...ui.querySelectorAll('[data-title-block] text')].map((t) => t.textContent ?? '');
  cleanup();
  return out;
}

const button = (ui: HTMLElement, name: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent === name);
const inputOf = (ui: HTMLElement, caption: string) => [...ui.querySelectorAll('label')].find((l) => l.firstElementChild?.textContent?.startsWith(caption))?.querySelector('input');

function choose(select: HTMLSelectElement, value: string): void {
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(set);
  act(() => {
    set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

const TYPED = { organisation: 'Studio Alfa', drawnBy: 'Ana Popescu', projectNumber: 'P-24', date: '2026-12-08' };
const misfits = () => sheetTitleBlockMisfits(state().titleBlockTemplate, state().sheets, { projectFields: effectiveTitleBlock(), projectName: state().name, params: state().titleBlockParams, sheets: state().sheets, schedules: state().schedules, revisions: state().revisions, drafts: state().drafts, views: state().views, asIndicated: 'as indicated' });

describe('choosing the ISO 7200 layout in the title block layout section', () => {
  it('replaces the layout with the ISO 7200 one, in the interface language, and every sheet prints its fields', () => {
    for (const [k, v] of Object.entries(TYPED)) setProjectTitleBlockField(k, v);
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    const use = button(ui, 'Use the ISO 7200 layout');
    assert.ok(use, 'the section offers the layout');
    assert.equal(state().titleBlockTemplate, undefined, 'nothing is kept until it is chosen');
    click(use);
    assert.ok(isIso7200(state().titleBlockTemplate), 'the project\'s own layout is the ISO 7200 one');
    assert.equal(state().sheets.length >= 2, true);
    for (const s of state().sheets) {
      const texts = printed(s);
      for (const want of ['Legal owner', 'Identification number', 'Date of issue', 'Approved by', 'Created by', 'Document type', 'Studio Alfa', `P-24-${s.number}`, 'Ana Popescu', String(state().sheets.length), 'en', paperLabel(s.paper ?? 'A1'), 'In preparation', 'Sheet']) {
        assert.ok(texts.includes(want), `${s.number} prints "${want}": ${texts.join(' | ')}`);
      }
    }
  });

  it('is offered in Romanian, German and English, whichever the interface speaks', () => {
    /** Picks the captions' language in the drawer and chooses the layout; the sheets' texts after it. */
    const chosenIn = (language: string): string[] => {
      const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
      const select = [...ui.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'de'));
      assert.ok(select, 'a captions language');
      assert.deepEqual([...select.options].map((o) => o.value), ['en', 'ro', 'de']);
      choose(select, language);
      click(button(ui, 'Use the ISO 7200 layout')!);
      cleanup();
      return printed(state().sheets[0]);
    };
    const de = chosenIn('de');
    for (const want of ['Rechtlicher Eigentümer', 'Sachnummer / Identnummer', 'Genehmigt von', 'Erstellt durch', 'Dokumentart', 'Dokumentenstatus']) assert.ok(de.includes(want), `German "${want}"`);
    const ro = chosenIn('ro');
    for (const want of ['Proprietar', 'Nr. de identificare', 'Aprobat', 'Întocmit', 'Tip document', 'Stare document']) assert.ok(ro.includes(want), `Romanian "${want}"`);
  });

  it('prints on screen what the engine prints (the PDF and the command line): the same texts in the same order', () => {
    for (const [k, v] of Object.entries({ ...TYPED, approvedBy: 'Ion Ionescu', supplementaryTitle: 'Phase 1', keywords: 'house' })) setProjectTitleBlockField(k, v);
    click(button(render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />), 'Use the ISO 7200 layout')!);
    cleanup();
    const s = state();
    const doc: EngineDocument = { name: s.name, models: [], views: [], sheets: s.sheets, titleBlock: effectiveTitleBlock(), titleBlockTemplate: s.titleBlockTemplate, titleBlockParams: s.titleBlockParams };
    for (const sheet of s.sheets) {
      const engine = sheetGraphic({ ...sheet, viewports: [] }, doc, new Map()).texts.map((t) => t.text);
      assert.deepEqual(printed(sheet).filter((t) => t !== ''), engine, sheet.number);
    }
  });

  it('puts its fields in the panel once it is chosen, typed values print, and a field left empty uses its default', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    assert.equal(inputOf(ui, 'Approved by'), undefined, 'the ISO fields wait for the layout');
    click(button(ui, 'Use the ISO 7200 layout')!);
    const approved = inputOf(ui, 'Approved by');
    assert.ok(approved, 'the approval person field');
    type(approved, 'Ion Ionescu');
    blur(approved);
    const number = inputOf(ui, 'Identification number');
    assert.ok(number);
    assert.match(number.placeholder, /project number and the sheet number/);
    type(number, 'DOC-0042');
    blur(number);
    for (const s of state().sheets) {
      const texts = printed(s);
      assert.ok(texts.includes('Ion Ionescu') && texts.includes('DOC-0042'), `${s.number}: ${texts.join(' | ')}`);
      assert.ok(!texts.includes(`P-24-${s.number}`));
    }
  });
});

describe('the readiness list on an ISO 7200 layout', () => {
  it('names the empty approval person on each sheet, until it is typed; another layout has no such finding', () => {
    for (const [k, v] of Object.entries(TYPED)) setProjectTitleBlockField(k, v);
    assert.deepEqual(misfits(), [], 'the standard layout is not checked');
    click(button(render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />), 'Use the ISO 7200 layout')!);
    cleanup();
    const found = misfits();
    assert.deepEqual(found.map((m) => [m.field, m.kind]), state().sheets.map(() => ['Approved by', 'missing']));
    assert.deepEqual(found.map((m) => m.sheet), state().sheets.map((s) => `${s.number} ${s.name}`.trim()));
    setProjectTitleBlockField('approvedBy', 'Ion Ionescu');
    assert.deepEqual(misfits(), []);
    setProjectTitleBlockField('approvedBy', 'Ion Ionescu-Popescu Junior');
    assert.deepEqual(misfits().map((m) => [m.kind, m.chars, m.max]), state().sheets.map(() => ['long', 26, 20]));
  });
});

describe('keeping the ISO 7200 layout', () => {
  it('saves into My template and a new project that starts from it gets the same layout', () => {
    click(button(render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />), 'Use the ISO 7200 layout')!);
    cleanup();
    const chosen = state().titleBlockTemplate;
    assert.ok(isIso7200(chosen));
    const template = parseSetTemplate(serializeSetTemplate(captureProjectTemplate('Office')));
    assert.ok(saveMine(template));
    assert.ok(myTemplate(), 'mine is kept');
    resetProject();
    useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
    assert.equal(state().titleBlockTemplate, undefined);
    armTemplate(myTemplate()!);
    assert.ok(startSet(null, HOUSE));
    assert.deepEqual(state().titleBlockTemplate, chosen, 'the layout comes back as it was');
    assert.ok(printed(state().sheets[0]).includes('Document status'));
  });

  it('saves as a library item (.bvlib) like an imported title block, and the item read back is the same layout', () => {
    const layout = iso7200TitleBlock(iso7200CaptionsFor('ro'));
    const pack = ownTitleBlockPack(layout, 'ISO 7200');
    assert.equal(pack.id, 'title-block-iso-7200');
    const back = parseStandardPack(serializeStandardPack(pack, new Date(0)));
    assert.deepEqual(back.titleBlockTemplate, layout);
    assert.ok(isIso7200(back.titleBlockTemplate));
  });

  it('the section offers to save the chosen layout as a library item', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    assert.equal(button(ui, 'Save as a library item (.bvlib)'), undefined, 'nothing to save before a layout is the project\'s own');
    click(button(ui, 'Use the ISO 7200 layout')!);
    assert.ok(button(ui, 'Save as a library item (.bvlib)'));
  });
});
