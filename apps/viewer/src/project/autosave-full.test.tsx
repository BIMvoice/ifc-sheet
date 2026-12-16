/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1066: with the browser's storage for the site full, the alert that the drawings are not autosaved came
 * back every few seconds and saving the project did not stop it. The storage here has a fixed quota and is
 * filled with the autosave slots of other models, as a person who opened many models has it.
 */

import '@/test/setup-dom.js';
import { cleanup, render, waitFor } from '@/test/render.js';
import { latestToast } from '@/test/toasts.js';
import { Toaster, toast } from '@/components/ui/toast';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addProjectSheet, projectDocument, resetProject, useProjectStore } from './project-store.js';
import { noteProjectFile, parseProjectFile, serializeProject } from './project-file.js';
import { autosaveKey } from './project-saved.js';
import { AUTOSAVE_FAILED, autosaveWritten, projectSavedToFile } from './autosave-notice.js';
import { writeAutosave } from './recovery.js';
import type { ProjectModelRef } from './types.js';

const MODELS: ProjectModelRef[] = [{ key: 'hash-house', name: 'house.ifc' }];
const KEY = autosaveKey(MODELS);
const OLD_AT = new Date('2026-11-01T10:00:00Z');
const NOW = new Date('2026-12-11T16:00:00Z');

/** A browser storage holding at most `quota` characters, keys and values counted, as Chrome counts its quota. */
function storageWithQuota(quota: number) {
  const m = new Map<string, string>();
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const store = Object.assign(m, {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const before = m.get(k);
      m.set(k, v);
      if (used() > quota) {
        if (before === undefined) m.delete(k);
        else m.set(k, before);
        throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${k}' exceeded the quota.`, 'QuotaExceededError');
      }
    },
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
  });
  // A getter, as the browser's: Object.assign would copy the count once.
  return Object.defineProperty(store, 'length', { get: () => m.size }) as typeof store & { readonly length: number };
}

/** The autosave of other models `key`, as an earlier session wrote it; `savedToFile` also notes a project file holding it. */
function otherSlot(storage: ReturnType<typeof storageWithQuota>, key: string, savedToFile: boolean): void {
  resetProject();
  useProjectStore.setState({ models: [{ key, name: `${key}.ifc` }] });
  addProjectSheet();
  const doc = projectDocument();
  storage.set(autosaveKey(doc.models), serializeProject(doc, OLD_AT, 0));
  if (savedToFile) noteProjectFile(doc, OLD_AT.getTime() + 1, storage);
}

/** The project in front: a sheet on house.ifc. */
function work(): void {
  resetProject();
  useProjectStore.setState({ models: MODELS });
  addProjectSheet();
}

/** Room for the other slots and about half of the slot in front: the write of the slot in front is refused. */
function fullStorage(others: { key: string; savedToFile: boolean }[]) {
  const probe = storageWithQuota(Infinity);
  for (const o of others) otherSlot(probe, o.key, o.savedToFile);
  work();
  const slotSize = KEY.length + serializeProject(projectDocument(), NOW, 0).length;
  const quota = [...probe].reduce((n, [k, v]) => n + k.length + v.length, 0) + Math.floor(slotSize / 2);
  const storage = storageWithQuota(quota);
  for (const [k, v] of probe) storage.set(k, v);
  work();
  return storage;
}

describe('autosave with the browser storage full (#1066)', () => {
  beforeEach(() => {
    autosaveWritten();
    toast.dismissKey(AUTOSAVE_FAILED);
  });
  afterEach(() => cleanup());

  it('makes room by removing the oldest autosave of other models that a project file holds, and writes', async () => {
    const storage = fullStorage([{ key: 'hash-saved-a', savedToFile: true }, { key: 'hash-unsaved', savedToFile: false }]);
    const ui = render(<Toaster />);
    await writeAutosave(KEY, projectDocument(), storage, NOW);
    assert.equal(parseProjectFile(storage.get(KEY)!).sheets.length, 1, 'the slot in front holds the work');
    assert.equal(storage.has(autosaveKey([{ key: 'hash-saved-a', name: '' }])), false, 'the slot a file holds made room');
    assert.equal(storage.has(autosaveKey([{ key: 'hash-unsaved', name: '' }])), true, 'work no file holds is never removed');
    assert.doesNotMatch(latestToast(ui.ownerDocument.body), /autosaved/, 'nothing to tell');
  });

  it('tells the person once, in words, when no room can be made: not again on each later write, even after it is closed', async () => {
    const storage = fullStorage([{ key: 'hash-unsaved', savedToFile: false }]);
    const ui = render(<Toaster />);
    await writeAutosave(KEY, projectDocument(), storage, NOW);
    await waitFor(() => /storage for IfcSheet is full/.test(latestToast(ui.ownerDocument.body)), 'the notice to show');
    assert.doesNotMatch(latestToast(ui.ownerDocument.body), /exceeded the quota/, 'not the browser\'s own message');
    // The person closes it, and goes on drawing: each change is autosaved a moment later, and refused.
    toast.dismissKey(AUTOSAVE_FAILED);
    await waitFor(() => !/storage for IfcSheet is full/.test(ui.ownerDocument.body.textContent ?? ''), 'the notice to close');
    for (let i = 0; i < 5; i++) {
      addProjectSheet();
      await writeAutosave(KEY, projectDocument(), storage, NOW);
    }
    // The Toaster draws on its next render: give it the time a notice put back would take to show.
    await new Promise((r) => setTimeout(r, 200));
    assert.doesNotMatch(ui.ownerDocument.body.textContent ?? '', /autosaved/, 'the later writes, refused as well, do not bring the notice back');
    assert.equal(storage.has(autosaveKey([{ key: 'hash-unsaved', name: '' }])), true, 'the other models\' unsaved work is kept');
  });

  it('saving the project to a file takes the notice away', async () => {
    const storage = fullStorage([{ key: 'hash-unsaved', savedToFile: false }]);
    const ui = render(<Toaster />);
    await writeAutosave(KEY, projectDocument(), storage, NOW);
    await waitFor(() => /storage for IfcSheet is full/.test(latestToast(ui.ownerDocument.body)), 'the notice to show');
    projectSavedToFile();
    await waitFor(() => !/storage for IfcSheet is full/.test(ui.ownerDocument.body.textContent ?? ''), 'the notice to go');
  });

  it('writes the slot without indentation: a third smaller than the file a person saves', () => {
    work();
    const doc = projectDocument();
    assert.ok(serializeProject(doc, NOW, 0).length < serializeProject(doc, NOW).length * 0.8);
    assert.deepEqual(parseProjectFile(serializeProject(doc, NOW, 0)), parseProjectFile(serializeProject(doc, NOW)), 'read back the same');
  });
});
