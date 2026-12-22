/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * After a reload the start page says the work is kept. The project is autosaved in the browser under its models and
 * comes back when the same IFC is opened, but the start page showed nothing of it: a reload looked like work lost.
 * The autosave here is written by the app's own writer (`writeAutosave`), the files by its own recent-files list.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { resolveEnglish as t } from '@/i18n/registry';
import { recordRecentFiles } from '@/lib/recent-files';
import { autosaveKey } from '@/project/project-saved';
import { projectDocument, resetProject } from '@/project/project-store';
import { planAutosave, markSessionOpen, writeAutosave } from '@/project/recovery';
import { useViewerStore } from '@/store';
import { WallView } from './WallView';

const note = (ui: HTMLElement) => ui.querySelector('[data-testid="wall-start"] [data-kept-work]');

beforeEach(() => {
  localStorage.clear();
  resetProject();
  useViewerStore.setState({ models: new Map() });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the start page and work kept from an earlier visit', () => {
  it('says nothing on a first visit', () => {
    const ui = render(<WallView />);
    assert.ok(ui.querySelector('[data-testid="wall-start"]'), 'the start page is up');
    assert.equal(note(ui), null);
  });

  it('says the work is kept and how to get it back, once a project was autosaved', async () => {
    await writeAutosave(autosaveKey([{ key: 'placement-1', name: 'House.ifc' }]), projectDocument());
    const ui = render(<WallView />);
    const text = note(ui)?.textContent ?? '';
    assert.ok(text.includes(t('keptWork.title')), 'the work is kept');
    assert.ok(text.includes(t('keptWork.body')), 'and opening the same file brings it back');
  });

  it('says so too when the work is kept as a session that ended unexpectedly, to be offered back', async () => {
    // What a window dragged narrow and wide again leaves: the session marker still set, so the next start of
    // the same models moves the autosave to its recoverable slot and empties the autosave slot.
    const key = autosaveKey([{ key: 'placement-1', name: 'House.ifc' }]);
    await writeAutosave(key, projectDocument());
    markSessionOpen(key);
    assert.ok(planAutosave(key).recoverable, 'the session is kept to be offered back');
    assert.equal(localStorage.getItem(key), null, 'and the autosave slot is empty');
    const ui = render(<WallView />);
    assert.ok((note(ui)?.textContent ?? '').includes(t('keptWork.title')), 'the work is kept all the same');
  });

  it('does not take the marker of an open session, alone, for kept work', () => {
    markSessionOpen(autosaveKey([{ key: 'placement-1', name: 'House.ifc' }]));
    const ui = render(<WallView />);
    assert.equal(note(ui), null);
  });

  it('names the files opened here before, three at most, newest first', async () => {
    await writeAutosave(autosaveKey([{ key: 'placement-1', name: 'House.ifc' }]), projectDocument());
    for (const name of ['a.ifc', 'b.ifc', 'c.ifc', 'House.ifc']) recordRecentFiles([{ name, size: 10 }]);
    const ui = render(<WallView />);
    assert.ok((note(ui)?.textContent ?? '').includes(t('keptWork.recent', { names: 'House.ifc, c.ifc, b.ifc' })));
  });

  it('does not take a list of opened files alone for kept work', () => {
    recordRecentFiles([{ name: 'House.ifc', size: 10 }]);
    const ui = render(<WallView />);
    assert.equal(note(ui), null, 'a file that was opened but left no project is nothing to come back to');
  });
});
