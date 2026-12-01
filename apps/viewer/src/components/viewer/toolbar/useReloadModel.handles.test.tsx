/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #990: in the community meeting a user on Chrome pressed Reload the IFC model and had to navigate to the file. Which
 * way a model was opened decided it: the start page's drop and its Choose button gave the loader a File and no handle,
 * and a handle was never kept for the next session. Here, with fake handles on a disk the test changes, through the real
 * loader (`useIfcLoader.loadFile`) and the real start page: the file that was saved again comes in with one click on
 * Reload, however the model was opened, also in a new session, and every way that cannot say why and opens the picker.
 */

import { hook, load, skip } from '@/test/blank-ifc-loader-harness.js';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { cleanup, click, render } from '@/test/render.js';
import { asHandle, fakeHandle, keepHandlesInFakeIndexedDb, type FakeDisk } from '@/test/fake-file-handle.js';
import { toast } from '@/components/ui/toast';
import { ConfirmDialogHost } from '@/components/ui/confirm-dialog';
import { recallModelHandle } from '@/services/model-handle-store';
import { resetProject } from '@/project/project-store';
import { endModelVersionSwap } from '@/project/model-version';
import { useProjectSync } from '@/project/project-sync';
import { useViewerStore } from '@/store';
import { useWhatChanged } from '@/whatchanged/baseline';
import { EVENT_LOAD_FILE } from '@/lib/tours/events';
import { handlesFromDataTransfer, openIfcFilesWithHandles } from '@/services/file-system-access';
import { WallView } from '../wall/WallView';
import { useReloadModel } from './useReloadModel';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'test', 'fixtures', 'reload');
const v1 = readFileSync(join(FIXTURES, 'house-v1.ifc'));
const v2 = readFileSync(join(FIXTURES, 'house-v2.ifc'));
const doors = (): number => [...useViewerStore.getState().models.values()][0]?.ifcDataStore?.entityIndex.byType.get('IFCDOOR')?.length ?? 0;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });

let reload: () => Promise<void> = async () => {};
function Probe() {
  reload = useReloadModel((f, t, o) => hook!.loadFile(f, t, o));
  useProjectSync();
  return null;
}

type Picker = (options?: { startIn?: unknown }) => Promise<unknown[]>;
let pickerCalls: Array<{ startIn?: unknown }> = [];
let pickerAnswer: unknown[] = [];
let restoreClone: () => void;
let notices: string[] = [];
let actions: Array<{ label: string; onClick: () => void } | undefined> = [];
const onLoadFile = (e: Event): void => { void hook!.loadFile((e as CustomEvent<File>).detail); };

beforeEach(async () => {
  restoreClone = keepHandlesInFakeIndexedDb();
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  pickerCalls = [];
  pickerAnswer = [];
  (window as unknown as { showOpenFilePicker: Picker }).showOpenFilePicker = async (options) => { pickerCalls.push(options ?? {}); return pickerAnswer; };
  notices = [];
  actions = [];
  mock.method(toast, 'info', (message: string, action?: { label: string; onClick: () => void }) => { notices.push(message); actions.push(action); });
  mock.method(toast, 'success', () => {});
  mock.method(toast, 'error', (message: string) => { notices.push(message); });
  localStorage.clear();
  resetProject();
  endModelVersionSwap();
  useWhatChanged.setState({ result: null, running: false, message: null });
  window.addEventListener(EVENT_LOAD_FILE, onLoadFile);
});
afterEach(() => {
  window.removeEventListener(EVENT_LOAD_FILE, onLoadFile);
  delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
  restoreClone();
  cleanup();
  localStorage.clear();
});

const fileOf = (disk: FakeDisk, name = 'house.ifc') => new File([disk.bytes as BlobPart], name, { type: 'application/ifc' });
// happy-dom's DragEvent ignores `dataTransfer` in its init, so the event is handed what a browser gives it.
function dropOnStartPage(files: File[], items: unknown[]): void {
  const event = new window.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files, items } });
  act(() => { document.querySelector('[data-testid="wall-start"]')!.dispatchEvent(event); });
}

describe('#990: Reload the IFC model reads the same file again with one click', { skip }, () => {
  it('after the picker: a file saved again comes in, the picker is not opened and no prompt is shown', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<Probe />);
    const opened = await openIfcFilesWithHandles();
    pickerCalls = [];
    await load(opened![0].file);
    assert.equal(doors(), 1);
    disk.bytes = v2;
    await act(async () => { await reload(); });
    await settle();
    assert.equal(doors(), 0, 'the new content is in');
    assert.deepEqual(pickerCalls, [], 'the picker was not asked');
    assert.equal(h.prompts, 0);
  });

  it('after a drop on the start page (it gave the loader only a File before)', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    render(<><Probe /><WallView /></>);
    const dropped = fileOf(disk);
    dropOnStartPage([dropped], [{ kind: 'file', getAsFileSystemHandle: async () => h }]);
    await settle();
    assert.equal([...useViewerStore.getState().models.values()][0]?.sourceHandle, asHandle(h), 'the model carries the dropped file\'s handle');
    disk.bytes = v2;
    await act(async () => { await reload(); });
    await settle();
    assert.equal(doors(), 0);
    assert.deepEqual(pickerCalls, []);
  });

  it('after Choose on the start page (the hidden input gave no handle)', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<><Probe /><WallView /></>);
    click(document.querySelector('[data-testid="wall-start-drop"] input')!); // the label hands its click to its input
    await settle();
    assert.equal(pickerCalls.length, 1, 'Chromium\'s picker opened instead of the input');
    disk.bytes = v2;
    pickerCalls = [];
    await act(async () => { await reload(); });
    await settle();
    assert.equal(doors(), 0);
    assert.deepEqual(pickerCalls, []);
  });

  it('in a new session: the project is reopened, the model comes from the file cache without a handle, and one click reads the file', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<Probe />);
    const opened = await openIfcFilesWithHandles();
    await load(opened![0].file);
    await settle();
    // A new session: nothing is in memory, only the browser's storage is left. The model comes back as a plain File.
    useViewerStore.getState().resetViewerState();
    useViewerStore.getState().clearAllModels();
    await load(fileOf({ bytes: v1 }));
    assert.equal([...useViewerStore.getState().models.values()][0].sourceHandle, undefined, 'a model from the cache has no handle');
    disk.bytes = v2;
    pickerCalls = [];
    await act(async () => { await reload(); });
    await settle();
    assert.equal(doors(), 0, 'the new content is in');
    assert.deepEqual(pickerCalls, [], 'the picker was not asked');
  });

  it('asks the browser for permission on the click when the grant lapsed in the new session', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<Probe />);
    await load((await openIfcFilesWithHandles())![0].file);
    await settle();
    useViewerStore.getState().resetViewerState();
    useViewerStore.getState().clearAllModels();
    await load(fileOf({ bytes: v1 }));
    h.permission = 'prompt';
    disk.bytes = v2;
    await act(async () => { await reload(); });
    await settle();
    assert.equal(h.prompts, 1);
    assert.equal(doors(), 0);
  });

  it('keeps working for a model opened another way (no handle anywhere): says why and opens the picker', async () => {
    render(<Probe />);
    await load(fileOf({ bytes: v1 }, 'other.ifc'));
    await act(async () => { await reload(); });
    assert.equal(pickerCalls.length, 1);
    assert.match(notices.join('\n'), /other\.ifc was opened without a link back to it on disk, so choose it once/);
    assert.equal(doors(), 1, 'nothing changed');
  });

  it('says the file is gone and opens the picker in its folder', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<Probe />);
    await load((await openIfcFilesWithHandles())![0].file);
    pickerCalls = [];
    disk.error = new DOMException('gone', 'NotFoundError');
    await act(async () => { await reload(); });
    assert.match(notices.join('\n'), /house\.ifc is no longer where it was \(moved, renamed or deleted\)/);
    assert.equal(pickerCalls.length, 1);
    assert.equal(pickerCalls[0].startIn, asHandle(h), 'the picker starts where the file was');
    assert.equal(doors(), 1, 'the loaded model is kept');
  });

  it('says access was refused, and offers the picker on a new click rather than after the prompt', async () => {
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk, 'granted', 'denied');
    pickerAnswer = [h];
    render(<Probe />);
    await load((await openIfcFilesWithHandles())![0].file);
    pickerCalls = [];
    h.permission = 'prompt';
    await act(async () => { await reload(); });
    assert.match(notices.join('\n'), /Access to house\.ifc was not given/);
    assert.deepEqual(pickerCalls, [], 'the prompt used the click');
    const action = actions.at(-1);
    assert.ok(action, 'the notice carries a button');
    disk.bytes = v2;
    h.permission = 'granted';
    await act(async () => { action.onClick(); await new Promise((r) => setTimeout(r, 50)); });
    assert.equal(pickerCalls.length, 1);
  });

  it('says why where the browser has no handles (Firefox, Safari)', async () => {
    render(<Probe />);
    await load(fileOf({ bytes: v1 }));
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    const inputs: HTMLInputElement[] = [];
    const create = document.createElement.bind(document);
    mock.method(document, 'createElement', (tag: string) => { const el = create(tag); if (tag === 'input') inputs.push(el as HTMLInputElement); return el; });
    let finished = false;
    await act(async () => { void reload().then(() => { finished = true; }); await new Promise((r) => setTimeout(r, 50)); });
    assert.match(notices.join('\n'), /does not let a page read house\.ifc again without asking/);
    assert.equal(inputs.length, 1, 'the plain file input is the way to choose it');
    await act(async () => { inputs[0].dispatchEvent(new window.Event('cancel')); await new Promise((r) => setTimeout(r, 20)); });
    assert.ok(finished, 'a cancelled choice ends the reload');
  });

  it('keeps opening and reloading when the browser storage fails', async () => {
    (globalThis as { indexedDB?: unknown }).indexedDB = { open() { throw new Error('storage is blocked'); } };
    const disk: FakeDisk = { bytes: v1 };
    const h = fakeHandle('house.ifc', disk);
    pickerAnswer = [h];
    render(<Probe />);
    await load((await openIfcFilesWithHandles())![0].file);
    disk.bytes = v2;
    await act(async () => { await reload(); });
    await settle();
    assert.equal(doors(), 0, 'the handle in memory still reloads it');
  });

  it('gives a dropped file its handle (`handlesFromDataTransfer`), none where the browser offers none', async () => {
    const h = fakeHandle('house.ifc', { bytes: v1 });
    const withHandle = await handlesFromDataTransfer({ items: [{ kind: 'file', getAsFileSystemHandle: async () => h }] } as unknown as DataTransfer);
    assert.equal(withHandle?.[0].handle, asHandle(h));
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    assert.equal(await handlesFromDataTransfer({ items: [{ kind: 'file' }] } as unknown as DataTransfer), null);
  });

  describe('two projects keep files of one name (#990 review)', () => {
    /** The same file name in another folder, another building: v2's content under another IfcProject GlobalId. */
    const other = Buffer.from(v2.toString('latin1').replace('2fedArchProject0000010', '2fedOtherProject000010'), 'latin1');
    const otherV1 = Buffer.from(v1.toString('latin1').replace('2fedArchProject0000010', '2fedOtherProject000010'), 'latin1');
    const press = async (label: string): Promise<void> => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
      assert.ok(button, `the dialog offers "${label}"`);
      await act(async () => { button.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); await new Promise((r) => setTimeout(r, 60)); });
    };
    const dialogText = (): string => document.body.textContent ?? '';

    it('does not replace the model with another project\'s file: asks first, and "Load it anyway" loads it and files it under the new project', async () => {
      const disk: FakeDisk = { bytes: v1 };
      const h = fakeHandle('house.ifc', disk);
      pickerAnswer = [h];
      render(<><Probe /><ConfirmDialogHost /></>);
      await load((await openIfcFilesWithHandles())![0].file);
      disk.bytes = other; // the file at that place is now another building
      pickerCalls = [];
      let finished = false;
      await act(async () => { void reload().then(() => { finished = true; }); await new Promise((r) => setTimeout(r, 200)); });
      assert.match(dialogText(), /house\.ifc on disk is another project than the one loaded/);
      assert.equal(doors(), 1, 'nothing was replaced while the question is open');
      assert.deepEqual(pickerCalls, []);
      await press('Load it anyway');
      await settle();
      assert.ok(finished);
      assert.equal(doors(), 0, 'now the other project\'s file is the model');
      assert.ok(await recallModelHandle({ name: 'house.ifc', size: other.length, guid: '2fedOtherProject000010' }), 'filed under the new project');
    });

    it('"Choose the file" keeps the model and opens the picker where the file was', async () => {
      const disk: FakeDisk = { bytes: v1 };
      const h = fakeHandle('house.ifc', disk);
      pickerAnswer = [h];
      render(<><Probe /><ConfirmDialogHost /></>);
      await load((await openIfcFilesWithHandles())![0].file);
      disk.bytes = other;
      pickerCalls = [];
      pickerAnswer = [];
      await act(async () => { void reload(); await new Promise((r) => setTimeout(r, 200)); });
      await press('Choose the file');
      assert.equal(pickerCalls.length, 1);
      assert.equal(pickerCalls[0].startIn, asHandle(h));
      assert.equal(doors(), 1, 'the loaded model is kept');
    });

    it('in a new session each project reloads from its own file, though the other project\'s file of that name was opened last', async () => {
      const diskA: FakeDisk = { bytes: v1 };
      const diskB: FakeDisk = { bytes: otherV1 };
      const a = fakeHandle('house.ifc', diskA);
      const b = fakeHandle('house.ifc', diskB);
      render(<><Probe /><ConfirmDialogHost /></>);
      pickerAnswer = [a];
      await load((await openIfcFilesWithHandles())![0].file);
      await settle();
      useViewerStore.getState().resetViewerState();
      useViewerStore.getState().clearAllModels();
      pickerAnswer = [b];
      await load((await openIfcFilesWithHandles())![0].file);
      await settle();
      // A new session, project A again, from a plain file; both folders have changed content under the same name.
      useViewerStore.getState().resetViewerState();
      useViewerStore.getState().clearAllModels();
      await load(fileOf({ bytes: v1 }));
      diskA.bytes = v2; // A saved again: the next version of project A
      diskB.bytes = otherV1; // would show a door if it were read
      pickerCalls = [];
      await act(async () => { await reload(); });
      await settle();
      assert.equal(doors(), 0, 'project A\'s own file (v2) is in');
      assert.doesNotMatch(dialogText(), /another project/, 'no question: it is the same project');
      assert.deepEqual(pickerCalls, []);
    });
  });
});
