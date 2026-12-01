/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What Annotate runs on, in the panel (#989): the default in the three places, the list of drawings to tick, the count and the button's words. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { annotateScopeEn } from '@/i18n/catalogues/annotate-scope.en';
import { annotateScopeRo } from '@/i18n/catalogues/annotate-scope.ro';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { checkCatalogue } from '@/i18n/catalogue-problems';
import { resetScope, useAnnotateWhere } from '@/annotate-set/scope';
import { useAnnotatePanel } from '@/annotate-set/store';
import { useViewerStore } from '@/store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import type { ProjectLevel, ProjectSheet } from '@/project/types';
import { cleanup, click, render } from '@/test/render.js';
import { SteppedSheet } from '../wall/SteppedSheet';
import { useWallNav } from '../wall/wall-nav';
import { AnnotateSet } from './AnnotateSet';

const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
const EXTENT = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };

beforeEach(() => {
  resetProject();
  resetScope();
  act(() => setLocale('en'));
  useAnnotatePanel.setState({ on: { tagall: true, dimall: true, levelall: true }, running: null, summary: null, problem: null });
  useViewerStore.setState({ models: new Map([['m', {} as never]]) });
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: null });
  useAnnotateWhere.setState({ sheetId: null, drawingIds: [] });
  const views = [...defaultViews(LEVELS, 1)];
  const plan = views.find((v) => v.kind === 'plan')!;
  const elevation = views.find((v) => v.kind === 'elevation')!;
  const sheets = [{ id: 's', name: 'Plans', number: 'A-1', series: 'plans', viewports: [{ id: 'v1', viewId: plan.id, x: 5, y: 5, scale: 100 }, { id: 'v2', viewId: elevation.id, x: 150, y: 5, scale: 100 }] } as unknown as ProjectSheet];
  useProjectStore.setState({ levels: LEVELS, views, sheets });
});
afterEach(() => { cleanup(); act(() => setLocale('en')); });

const scopeNow = (ui: HTMLElement): string | undefined => ui.querySelector<HTMLInputElement>('input[name="annotate-scope"]:checked')?.value;
const run = (ui: HTMLElement) => [...ui.querySelectorAll('button')].find((b) => b.getAttribute('aria-pressed') === null && /^Annotate /.test(b.textContent ?? ''))!;
const open = (ui: HTMLElement) => click([...ui.querySelectorAll('button')].find((b) => b.getAttribute('aria-pressed') !== null)!);
const sheet = () => useProjectStore.getState().sheets[0];

describe('what Annotate runs on (#989)', () => {
  it('on the Wall it is the whole set, as before', () => {
    const ui = render(<AnnotateSet />);
    open(ui);
    assert.equal(scopeNow(ui), 'set');
    assert.equal(run(ui).textContent, 'Annotate the set');
  });

  it('inside a sheet with no drawing chosen it is this sheet; with a drawing in front it is that drawing; leaving puts the Wall\'s default back', () => {
    const steps = render(<SteppedSheet sheet={sheet()} extent={EXTENT} proposals={[]} onBack={() => {}} onStep={() => {}} />);
    const panel = render(<AnnotateSet />);
    open(panel);
    assert.equal(scopeNow(panel), 'sheet');
    assert.equal(run(panel).textContent, 'Annotate this sheet');
    assert.match(panel.querySelector('[data-testid="annotate-count"]')?.textContent ?? '', /Will annotate 2 drawings\./);
    cleanup();
    act(() => useWallNav.setState({ panel: null }));

    const inFront = sheet().viewports![0].viewId;
    const front = render(<SteppedSheet sheet={sheet()} extent={EXTENT} proposals={[]} onBack={() => {}} onStep={() => {}} initialFocus={inFront} />);
    const panel2 = render(<AnnotateSet />);
    open(panel2);
    assert.equal(scopeNow(panel2), 'drawing');
    assert.equal(run(panel2).textContent, 'Annotate this drawing');
    assert.match(panel2.querySelector('[data-testid="annotate-count"]')?.textContent ?? '', /Will annotate 1 drawing\./);
    assert.ok(steps && front);
    cleanup();
    assert.equal(useAnnotateWhere.getState().sheetId, null, 'a sheet left is no longer where the user is');
  });

  it('chosen drawings are listed by sheet with a tick, kept while the panel is open and let go of when it closes', () => {
    const ui = render(<AnnotateSet />);
    open(ui);
    click(ui.querySelector<HTMLInputElement>('input[name="annotate-scope"][value="chosen"]')!);
    assert.equal(run(ui).textContent, 'Annotate the chosen drawings');
    assert.match(ui.textContent ?? '', /Tick at least one drawing\./);
    assert.equal(run(ui).disabled, true);
    const list = ui.querySelector('[data-testid="annotate-chosen"]')!;
    assert.match(list.textContent ?? '', /A-1 Plans/);
    const ticks = [...list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    const sheetGroup = ticks.filter((box) => box.closest('div')?.querySelector('p')?.textContent === 'A-1 Plans');
    assert.equal(sheetGroup.length, 2, 'the plan and the elevation of the sheet are under it');
    assert.match(list.textContent ?? '', /Not on a sheet/);
    assert.ok(ticks.length > 2, 'the views on no sheet follow');
    click(ticks[0]);
    assert.match(ui.querySelector('[data-testid="annotate-count"]')?.textContent ?? '', /Will annotate 1 drawing\./);
    click(ui.querySelector<HTMLInputElement>('input[name="annotate-scope"][value="set"]')!);
    click(ui.querySelector<HTMLInputElement>('input[name="annotate-scope"][value="chosen"]')!);
    assert.equal(ui.querySelector<HTMLInputElement>('[data-testid="annotate-chosen"] input[type="checkbox"]')!.checked, true, 'the tick stayed');
    open(ui);
    open(ui);
    click(ui.querySelector<HTMLInputElement>('input[name="annotate-scope"][value="chosen"]')!);
    assert.equal(ui.querySelector<HTMLInputElement>('[data-testid="annotate-chosen"] input[type="checkbox"]')!.checked, false, 'closed, the panel starts again');
  });

  it('this drawing and this sheet cannot be picked from the Wall', () => {
    const ui = render(<AnnotateSet />);
    open(ui);
    assert.equal(ui.querySelector<HTMLInputElement>('input[value="drawing"]')!.disabled, true);
    assert.equal(ui.querySelector<HTMLInputElement>('input[value="sheet"]')!.disabled, true);
  });

  it('reads in Romanian: every key has its Romanian, with the plural forms', () => {
    for (const key of Object.keys(annotateScopeEn)) assert.ok(key in annotateScopeRo, key);
    registerLocale('ro', checkCatalogue(ro).catalogue);
    act(() => setLocale('ro'));
    const ui = render(<AnnotateSet />);
    open(ui);
    assert.match(ui.textContent ?? '', /Tot setul/);
    assert.match(ui.querySelector('[data-testid="annotate-count"]')?.textContent ?? '', /Se adnotează \d+ (de )?desene\./);
  });
});
