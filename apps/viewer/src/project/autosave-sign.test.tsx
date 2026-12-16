/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1066: the alert is told once, so a quiet sign beside Save stays while the drawings are not autosaved. Saving to a
 * file takes the alert away, but when the storage is still full (with work no file holds) the next change is
 * refused again and nothing else would say so: the sign stays until a write goes through.
 */

import '@/test/setup-dom.js';
import { cleanup, render, waitFor } from '@/test/render.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AutosaveSign } from '@/components/viewer/ifcsheet/AutosaveSign';
import { toast } from '@/components/ui/toast';
import { addProjectSheet, addProjectView, projectDocument, resetProject, useProjectStore } from './project-store.js';
import { serializeProject } from './project-file.js';
import { autosaveKey } from './project-saved.js';
import { AUTOSAVE_FAILED, autosaveWritten, projectSavedToFile } from './autosave-notice.js';
import { writeAutosave } from './recovery.js';

const KEY = autosaveKey([{ key: 'hash-house', name: 'house.ifc' }]);
const OTHER = autosaveKey([{ key: 'hash-unsaved', name: 'unsaved.ifc' }]);
const NOW = new Date('2026-12-16T10:00:00Z');

/** A storage of `quota` characters, keys and values counted, as the browser counts its quota. */
function storageWithQuota(quota: number) {
  const m = new Map<string, string>();
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  const store = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const before = m.get(k);
      m.set(k, v);
      if (used() > quota) {
        if (before === undefined) m.delete(k);
        else m.set(k, before);
        throw new DOMException('exceeded the quota', 'QuotaExceededError');
      }
    },
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
  };
  return Object.defineProperty(store, 'length', { get: () => m.size }) as typeof store & { readonly length: number };
}

function work(): void {
  resetProject();
  useProjectStore.setState({ models: [{ key: 'hash-house', name: 'house.ifc' }] });
  addProjectSheet();
}

const sign = (body: HTMLElement) => body.querySelector('[data-autosave-sign]');

describe('the "Not autosaved" sign beside Save (#1066)', () => {
  beforeEach(() => {
    autosaveWritten();
    toast.dismissKey(AUTOSAVE_FAILED);
  });
  afterEach(() => cleanup());

  it('stays after a save to a file while the next change is refused, and goes when a write goes through', async () => {
    work();
    // The storage holds another model's unsaved work and has no room for this slot: nothing can be removed for it.
    const slot = KEY.length + serializeProject(projectDocument(), NOW, 0).length;
    const otherText = 'x'.repeat(2_000);
    const storage = storageWithQuota(OTHER.length + otherText.length + Math.floor(slot / 2));
    storage.setItem(OTHER, otherText);
    const ui = render(<AutosaveSign className="" />);
    assert.equal(sign(ui.ownerDocument.body), null, 'no sign while the autosave keeps the work');

    await writeAutosave(KEY, projectDocument(), storage, NOW);
    await waitFor(() => sign(ui.ownerDocument.body) !== null, 'the sign to show');
    assert.equal(sign(ui.ownerDocument.body)?.textContent, 'Not autosaved');
    assert.match(sign(ui.ownerDocument.body)?.getAttribute('title') ?? '', /not autosaved.*save the project to a file/is);

    // Saved to a file: the alert goes. Then another change, refused as the storage is still full.
    projectSavedToFile();
    addProjectSheet();
    await writeAutosave(KEY, projectDocument(), storage, NOW);
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(sign(ui.ownerDocument.body), 'the sign stays: the change after the save is not autosaved');

    // Room again (the other work was saved and cleared): the next write goes through and the sign goes.
    storage.removeItem(OTHER);
    await writeAutosave(KEY, projectDocument(), storage, NOW);
    await waitFor(() => sign(ui.ownerDocument.body) === null, 'the sign to go');
  });

  it('shows too when the slot is written but a capture beside it is refused', async () => {
    work();
    addProjectView({ kind: '3d', name: 'Perspective', viewpoint: null, projection: 'perspective', raster: { href: 'data:image/png;base64,AAAA', widthPx: 10, heightPx: 10, widthMm: 10, heightMm: 10 } });
    const storage = storageWithQuota(Infinity);
    const ui = render(<AutosaveSign className="" />);
    const real = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined });
    try {
      await writeAutosave(KEY, projectDocument(), storage, NOW);
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: real });
    }
    assert.ok(storage.getItem(KEY), 'the slot itself was written');
    await waitFor(() => sign(ui.ownerDocument.body) !== null, 'the sign to show for the refused capture');
  });
});
