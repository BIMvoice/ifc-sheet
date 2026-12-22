/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ribbon and the IfcSheet face are mounted together and both call `useFileCommands`; each rendered its own
 * `#file-input-open` and `#file-input-add`, so the page held every id twice.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { fixtureModel, fixtureModels } from '@/test/store-fixture.js';
import { setEditionForTests } from '@/edition';
import { setLocale } from '@/i18n';
import { useViewerStore } from '@/store';
import { RibbonToolbar } from '../ribbon/RibbonToolbar.js';
import { IfcSheetShell } from '../ifcsheet/IfcSheetShell.js';

const initialState = useViewerStore.getState();

beforeEach(() => {
  setLocale('en');
  setEditionForTests('docs');
  // A loaded model enables the ribbon's Add model; the File tab holds both commands.
  act(() => useViewerStore.setState({ ...fixtureModels(fixtureModel('a')), ribbonTab: 'file', ribbonCollapsed: false }));
});

afterEach(() => {
  cleanup();
  setEditionForTests(null);
  act(() => useViewerStore.setState(initialState, true));
});

/** The one input with this id, and a count of the clicks that reach it. */
function onlyInput(id: string): { clicks: () => number } {
  const found = document.querySelectorAll(`#${id}`);
  assert.equal(found.length, 1, `#${id} is in the document ${found.length} times`);
  let count = 0;
  found[0].addEventListener('click', () => { count += 1; });
  return { clicks: () => count };
}

function button(root: HTMLElement, selector: string): HTMLButtonElement {
  const found = root.querySelector<HTMLButtonElement>(selector);
  assert.ok(found, `no button ${selector}`);
  return found;
}

function shellOpen(root: HTMLElement): HTMLButtonElement {
  const found = [...root.querySelectorAll('header button')].find((b) => b.textContent === 'Open a model');
  assert.ok(found, 'no Open in the IfcSheet header');
  return found as HTMLButtonElement;
}

describe('duplicate #file-input-open / #file-input-add with the ribbon and the IfcSheet face both mounted', () => {
  it('renders each input once, and Open and Add from both places reach it', () => {
    const ribbon = render(<RibbonToolbar />);
    const shell = render(<IfcSheetShell />);
    const open = onlyInput('file-input-open');
    const add = onlyInput('file-input-add');

    click(shellOpen(shell));
    assert.equal(open.clicks(), 1);
    click(button(ribbon, '[data-command-id="file:open"]'));
    assert.equal(open.clicks(), 2);
    click(button(ribbon, '[data-command-id="file:add-model"]'));
    assert.equal(add.clicks(), 1);
  });

  it('keeps the inputs when only the ribbon is mounted', () => {
    const ribbon = render(<RibbonToolbar />);
    const open = onlyInput('file-input-open');
    click(button(ribbon, '[data-command-id="file:open"]'));
    assert.equal(open.clicks(), 1);
  });
});
