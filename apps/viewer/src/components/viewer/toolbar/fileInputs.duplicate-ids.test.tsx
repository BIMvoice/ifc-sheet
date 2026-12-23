/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ribbon and the IfcSheet face are mounted together and both call `useFileCommands`; each rendered its own
 * `#file-input-open` and `#file-input-add`, so the page held every id twice, and each registered the window
 * listeners, so one `ifc-lite:open-files` opened two choosers.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act, useState } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { fixtureModel, fixtureModels } from '@/test/store-fixture.js';
import { setEditionForTests } from '@/edition';
import { setLocale } from '@/i18n';
import { useViewerStore } from '@/store';
import { RibbonToolbar } from '../ribbon/RibbonToolbar.js';
import { IfcSheetShell } from '../ifcsheet/IfcSheetShell.js';

const initialState = useViewerStore.getState();

/** Ids of the file inputs clicked, whichever element of that id it was. */
let clicked: string[] = [];
function record(event: Event): void {
  if (event.target instanceof window.HTMLInputElement && event.target.type === 'file') clicked.push(event.target.id);
}

beforeEach(() => {
  setLocale('en');
  setEditionForTests('docs');
  clicked = [];
  document.addEventListener('click', record, true);
  // A loaded model enables the ribbon's Add model; the File tab holds both commands.
  act(() => useViewerStore.setState({ ...fixtureModels(fixtureModel('a')), ribbonTab: 'file', ribbonCollapsed: false }));
});

afterEach(() => {
  cleanup();
  document.removeEventListener('click', record, true);
  setEditionForTests(null);
  act(() => useViewerStore.setState(initialState, true));
});

const clicks = (id: string): number => clicked.filter((c) => c === id).length;

/** The one input with this id. */
function onlyInput(id: string): Element {
  const found = document.querySelectorAll(`#${id}`);
  assert.equal(found.length, 1, `#${id} is in the document ${found.length} times`);
  return found[0];
}

function openFilesEvent(): void {
  act(() => { window.dispatchEvent(new CustomEvent('ifc-lite:open-files')); });
}

/** The ribbon and the face, each mounted and unmounted on demand. */
let show: (next: { ribbon: boolean; shell: boolean }) => void;
function Hosts({ ribbon, shell }: { ribbon: boolean; shell: boolean }) {
  const [shown, setShown] = useState({ ribbon, shell });
  show = (next) => act(() => setShown(next));
  return (
    <>
      {shown.ribbon && <RibbonToolbar />}
      {shown.shell && <IfcSheetShell />}
    </>
  );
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
    onlyInput('file-input-open');
    onlyInput('file-input-add');

    click(shellOpen(shell));
    assert.equal(clicks('file-input-open'), 1);
    click(button(ribbon, '[data-command-id="file:open"]'));
    assert.equal(clicks('file-input-open'), 2);
    click(button(ribbon, '[data-command-id="file:add-model"]'));
    assert.equal(clicks('file-input-add'), 1);
  });

  it('answers ifc-lite:open-files once', () => {
    render(<Hosts ribbon shell />);
    openFilesEvent();
    // Two clicks when both callers listen, as they did before there was one owner.
    assert.equal(clicks('file-input-open'), 1);
  });

  it('hands the inputs and listeners back to the ribbon when the face goes', () => {
    render(<Hosts ribbon shell />);
    show({ ribbon: true, shell: false });
    onlyInput('file-input-open');
    openFilesEvent();
    assert.equal(clicks('file-input-open'), 1);
  });

  it('leaves the face as owner when the ribbon mounts after it', () => {
    render(<Hosts ribbon={false} shell />);
    show({ ribbon: true, shell: true });
    assert.ok(onlyInput('file-input-open').closest('[data-ifcsheet-shell]'), 'the input moved under the inert ribbon');
    openFilesEvent();
    assert.equal(clicks('file-input-open'), 1);
  });

  it('keeps the inputs when only the ribbon is mounted', () => {
    const ribbon = render(<RibbonToolbar />);
    onlyInput('file-input-open');
    click(button(ribbon, '[data-command-id="file:open"]'));
    assert.equal(clicks('file-input-open'), 1);
  });
});
