/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, press, type, blur, render } from '@/test/render.js';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { projectDocument, resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import type { ProjectLevel } from '@/project/types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { useViewerStore } from '@/store';
import { ProjectDrawer } from './ProjectDrawer.js';
import { useWallNav } from './wall-nav.js';
import { forgetRecoveryOffer, offerRecovery } from '@/project/recovery-store';

/**
 * The project drawer: a click goes to a sheet, brings a drawing forward on
 * its sheet, or adds a schedule on a sheet of its own; the cross deletes.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: 'drawer' });
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
  startDrawingSet(null, HOUSE);
});
afterEach(() => cleanup());

const button = (ui: HTMLElement, text: string | RegExp) => {
  const b = [...ui.querySelectorAll('button')].find((x) => (typeof text === 'string' ? x.textContent === text : text.test(x.textContent ?? '')));
  assert.ok(b, `a button ${String(text)}`);
  return b;
};

describe('ProjectDrawer', () => {
  it('keeps a session on offer within reach after the intro is gone, with both answers', () => {
    offerRecovery({ key: 'k', doc: projectDocument(), savedAt: 0, modelName: 'house.ifc' });
    try {
      const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
      assert.match(ui.textContent ?? '', /Recover previous session/);
      button(ui, 'Restore it');
      button(ui, 'Discard');
    } finally {
      forgetRecoveryOffer();
    }
  });

  it('offers the library file beside new, open and save', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    button(ui, 'Import library');
    button(ui, 'Export library');
  });

  it('steps into a sheet and closes', () => {
    let closed = 0;
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => { closed++; }} />);
    click(button(ui, /^A-201/));
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-201');
    assert.equal(useWallNav.getState().stepped, sheet?.id);
    assert.equal(closed, 1);
  });

  it('brings a drawing forward on the sheet it hangs on', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(button(ui, 'East Elevation'));
    const east = useProjectStore.getState().views.find((v) => v.name === 'East Elevation');
    const sheet = useProjectStore.getState().sheets.find((s) => s.viewports?.some((vp) => vp.viewId === east?.id));
    assert.deepEqual([useWallNav.getState().stepped, useWallNav.getState().focus], [sheet?.id, east?.id]);
  });

  it('adds a material takeoff on a new A-6xx sheet and goes there', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(button(ui, '+ Material takeoff'));
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-601');
    assert.ok(sheet);
    assert.equal(useProjectStore.getState().schedules?.find((s) => s.id === sheet.viewports?.[0]?.viewId)?.kind, 'materials');
    assert.equal(useWallNav.getState().stepped, sheet.id);
  });

  it('adds the quantities by type on a sheet of the schedules series, after the takeoff', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(button(ui, '+ Material takeoff'));
    click(button(ui, '+ Quantities by type'));
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-602');
    assert.ok(sheet);
    assert.equal(useProjectStore.getState().schedules?.find((s) => s.id === sheet.viewports?.[0]?.viewId)?.kind, 'types');
  });

  it('adds a room finishes schedule on a new A-6xx sheet', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(button(ui, '+ Room finishes'));
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-601');
    assert.ok(sheet);
    assert.equal(useProjectStore.getState().schedules?.find((s) => s.id === sheet.viewports?.[0]?.viewId)?.kind, 'finishes');
  });

  it('starts a blank sheet past the set\'s series', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(button(ui, '+ Sheet'));
    assert.ok(useProjectStore.getState().sheets.some((s) => s.number === 'A-901'));
  });

  it('deletes with the cross', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    const remove = ui.querySelector<HTMLButtonElement>('button[aria-label="Remove North Elevation"]');
    assert.ok(remove);
    click(remove);
    assert.ok(!useProjectStore.getState().views.some((v) => v.name === 'North Elevation'));
  });
  it('says beside a drawing that it cannot be drawn, and why', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    const east = useProjectStore.getState().views.find((v) => v.name === 'East Elevation');
    assert.ok(east);
    assert.equal(ui.querySelector('[data-viewport-state]'), null, 'nothing to say before a drawing is asked for');
    act(() => patchViewDrawing(east.id, { status: 'error', error: 'Its level is not in the loaded models.' }));
    const row = button(ui, 'East Elevation').parentElement;
    const state = row?.querySelector('[data-viewport-state]');
    assert.equal(state?.getAttribute('data-viewport-state'), 'failed');
    assert.match(state?.textContent ?? '', /Its level is not in the loaded models/);
    assert.equal(ui.querySelectorAll('[data-viewport-state]').length, 1, 'on that drawing only');
  });
});

describe('renaming a row of the drawer', () => {
  const nameOf = (id: string) => useProjectStore.getState().views.find((v) => v.id === id)?.name;
  const east = () => useProjectStore.getState().views.find((v) => v.name === 'East Elevation')!;

  it('opens the name field from the pencil, and Enter renames in the project', () => {
    const id = east().id;
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    click(ui.querySelector<HTMLButtonElement>('button[aria-label="Rename East Elevation"]')!);
    const field = ui.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    assert.ok(field, 'the field is open');
    assert.ok(field.closest('[data-owns-keys]'), 'typing here reaches no drawing tool');
    type(field, 'Façade East');
    press(field, 'Enter');
    blur(field);
    assert.equal(nameOf(id), 'Façade East');
    assert.equal(ui.querySelector('input[aria-label="Name"]'), null);
  });

  it('opens the name field from F2 on the row, and Escape leaves the name', () => {
    const id = east().id;
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    press(button(ui, 'East Elevation'), 'F2');
    const field = ui.querySelector<HTMLInputElement>('input[aria-label="Name"]');
    assert.ok(field);
    type(field, 'Nope');
    press(field, 'Escape');
    blur(field);
    assert.equal(nameOf(id), 'East Elevation');
    assert.equal(ui.querySelector('input[aria-label="Name"]'), null);
  });

  it('keeps the drawer open after Enter: the key that ends the rename does not click the row it gives the focus to', () => {
    let closed = 0;
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => { closed++; }} />);
    press(button(ui, 'East Elevation'), 'F2');
    const field = ui.querySelector<HTMLInputElement>('input[aria-label="Name"]')!;
    type(field, 'Façade East');
    field.focus();
    const enter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    act(() => { field.dispatchEvent(enter); });
    assert.ok(document.activeElement === button(ui, 'Façade East'), 'the row has the focus');
    // A browser clicks the button that has the focus when the key press was not cancelled.
    if (!enter.defaultPrevented) click(document.activeElement!);
    assert.equal(closed, 0);
  });

  it('gives the focus back to the row after Escape, and does not take it from what was clicked instead', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    press(button(ui, 'East Elevation'), 'F2');
    press(ui.querySelector('input[aria-label="Name"]')!, 'Escape');
    assert.ok(document.activeElement === button(ui, 'East Elevation'), 'Escape: the row has the focus');
    press(button(ui, 'East Elevation'), 'F2');
    const other = button(ui, 'Open');
    act(() => other.focus());
    blur(ui.querySelector<HTMLInputElement>('input[aria-label="Name"]') ?? other);
    assert.equal(ui.querySelectorAll('input[aria-label="Name"]').length, 0);
    assert.ok(document.activeElement === other, 'a click elsewhere: it keeps the focus');
  });

  it('still opens with a single click, and never closes the drawer for the pencil', () => {
    let closed = 0;
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => { closed++; }} />);
    click(ui.querySelector<HTMLButtonElement>('button[aria-label="Rename East Elevation"]')!);
    assert.equal(closed, 0);
    press(ui.querySelector('input[aria-label="Name"]')!, 'Escape');
    click(button(ui, 'East Elevation'));
    assert.equal(closed, 1);
  });
});

describe('a short window (the list must stay reachable)', () => {
  it('scrolls the project file buttons, the recovery offer, the top sections and the list together under a fixed title', () => {
    offerRecovery({ key: 'k', doc: projectDocument(), savedAt: 0, modelName: 'house.ifc' });
    try {
      const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
      const scroller = ui.querySelector('[data-drawer-scroll]');
      assert.ok(scroller);
      assert.ok(scroller.className.includes('overflow-y-auto'));
      for (const inside of [button(ui, 'Restore it'), button(ui, 'Open'), button(ui, 'East Elevation')]) assert.ok(scroller.contains(inside));
      const top = ui.querySelector('aside')!;
      const fixed = [...top.children].filter((c) => c !== scroller);
      assert.deepEqual(fixed.map((c) => c.tagName), ['HEADER'], 'only the title stays put');
      assert.ok(fixed[0].contains(ui.querySelector('button[aria-label="Close"]')));
    } finally {
      forgetRecoveryOffer();
    }
  });
});

describe('the drawer title (#653)', () => {
  const title = (ui: HTMLElement) => ui.querySelector('header p:nth-of-type(2)')?.textContent;

  it('names the project the way the title block does while the file gives it no name, and keeps a name it was given', async () => {
    const store = await parseStep(readFileSync(resolve(process.cwd(), 'src/test/__fixtures__/AC20-FZK-Haus.ifc')));
    seedModel('fzk', 0, store, 1);
    try {
      const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
      assert.equal(title(ui), 'Projekt-FZK-Haus', 'the IfcProject name, not "Untitled project"');
      act(() => { useProjectStore.setState({ name: 'Casa Mare' }); });
      assert.equal(title(ui), 'Casa Mare', 'a name the person gave comes first');
    } finally {
      useViewerStore.setState({ models: new Map() });
    }
  });

  it('still reads "Untitled project" with no model to name it', () => {
    const ui = render(<ProjectDrawer extent={HOUSE} onClose={() => {}} />);
    assert.equal(title(ui), 'Untitled project');
  });
});
