/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #990: Reload the IFC model asked for the file every time. One click reads the same file again, through the handle
 * the model carries or the one kept from an earlier session, and when it cannot, says which of five reasons.
 */

import '../test/setup-dom.js';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { asHandle, fakeHandle, keepHandlesInFakeIndexedDb } from '../test/fake-file-handle.js';
import { forgetModelHandle, recallModelHandle, rememberModelHandle } from './model-handle-store.js';
import { reloadSource } from './reload-source.js';

let restoreClone: () => void;
let originalPicker: unknown;
beforeEach(() => {
  restoreClone = keepHandlesInFakeIndexedDb();
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  originalPicker = (window as unknown as Record<string, unknown>).showOpenFilePicker;
  (window as unknown as Record<string, unknown>).showOpenFilePicker = async () => [];
});
afterEach(() => {
  restoreClone();
  (window as unknown as Record<string, unknown>).showOpenFilePicker = originalPicker;
});

const model = (name: string, sourceHandle?: FileSystemFileHandle) => ({ name, sourceFile: { name }, sourceHandle });

describe('#990 the handle kept for the next session', () => {
  it('is kept per file name and found again by that name in another case', async () => {
    const h = fakeHandle('House.ifc', { bytes: 'a' });
    await rememberModelHandle(asHandle(h), { name: 'House.ifc', size: 1 });
    assert.equal((await recallModelHandle('house.IFC'))?.handle, asHandle(h));
    assert.equal(await recallModelHandle('other.ifc'), null);
    await forgetModelHandle('House.ifc');
    assert.equal(await recallModelHandle('House.ifc'), null);
  });

  it('keeps the newest thirty and never throws when the browser storage fails', async () => {
    for (let i = 0; i < 32; i++) await rememberModelHandle(asHandle(fakeHandle(`m${i}.ifc`, { bytes: 'a' })), { name: `m${i}.ifc`, size: 1 });
    assert.equal(await recallModelHandle('m0.ifc'), null, 'the oldest is dropped');
    assert.ok(await recallModelHandle('m31.ifc'));
    (globalThis as { indexedDB?: unknown }).indexedDB = { open() { throw new Error('storage is blocked'); } };
    await rememberModelHandle(asHandle(fakeHandle('x.ifc', { bytes: 'a' })), { name: 'x.ifc', size: 1 });
    assert.equal(await recallModelHandle('x.ifc'), null);
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
    assert.equal(await recallModelHandle('x.ifc'), null);
  });
});

describe('#990 where Reload reads the file from', () => {
  it('reads through the handle the model was opened with', async () => {
    const h = fakeHandle('house.ifc', { bytes: 'v2' });
    const source = await reloadSource(model('house.ifc', asHandle(h)));
    assert.ok(source.ok);
    assert.equal(await source.file.text(), 'v2');
  });

  it('reads through the handle kept from an earlier session when the model came without one (the file cache, a reopened project)', async () => {
    const disk = { bytes: 'v1' as string };
    const h = fakeHandle('house.ifc', disk);
    await rememberModelHandle(asHandle(h), { name: 'house.ifc', size: 2 });
    disk.bytes = 'v2 saved again';
    const source = await reloadSource(model('house.ifc'));
    assert.ok(source.ok);
    assert.equal(await source.file.text(), 'v2 saved again');
    assert.equal(source.handle, asHandle(h));
  });

  it('asks the browser for permission on the click when the grant has lapsed, and reads on a yes', async () => {
    const h = fakeHandle('house.ifc', { bytes: 'v2' }, 'prompt', 'granted');
    const source = await reloadSource(model('house.ifc', asHandle(h)));
    assert.ok(source.ok);
    assert.equal(h.prompts, 1);
  });

  it('says "denied" when the permission is refused, and offers the old file for the picker to start in', async () => {
    const h = fakeHandle('house.ifc', { bytes: 'v2' }, 'prompt', 'denied');
    const source = await reloadSource(model('house.ifc', asHandle(h)));
    assert.ok(!source.ok);
    assert.equal(source.why, 'denied');
    assert.equal(source.name, 'house.ifc');
    assert.equal(source.startIn, asHandle(h));
  });

  it('says "gone" when the file was moved, renamed or deleted', async () => {
    const h = fakeHandle('house.ifc', { bytes: 'v2', error: new DOMException('not found', 'NotFoundError') });
    const source = await reloadSource(model('house.ifc', asHandle(h)));
    assert.ok(!source.ok);
    assert.equal(source.why, 'gone');
  });

  it('says "unreadable" for any other failure, with the reason', async () => {
    const h = fakeHandle('house.ifc', { bytes: 'v2', error: new DOMException('disk on fire', 'InvalidStateError') });
    const source = await reloadSource(model('house.ifc', asHandle(h)));
    assert.ok(!source.ok);
    assert.equal(source.why, 'unreadable');
    assert.match(source.detail ?? '', /disk on fire/);
  });

  it('says "unknown" when no handle was ever kept for the file (a model opened another way)', async () => {
    const source = await reloadSource(model('never-seen.ifc'));
    assert.ok(!source.ok);
    assert.equal(source.why, 'unknown');
  });

  it('says "unsupported" where the browser has no file handles (Firefox, Safari), and does not look for one', async () => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    const h = fakeHandle('house.ifc', { bytes: 'v2' });
    await rememberModelHandle(asHandle(h), { name: 'house.ifc', size: 2 });
    const source = await reloadSource(model('house.ifc'));
    assert.ok(!source.ok);
    assert.equal(source.why, 'unsupported');
  });

  it('answers "unknown", not an error, when the browser storage fails', async () => {
    delete (globalThis as { indexedDB?: unknown }).indexedDB;
    const source = await reloadSource(model('house.ifc'));
    assert.ok(!source.ok);
    assert.equal(source.why, 'unknown');
  });
});
