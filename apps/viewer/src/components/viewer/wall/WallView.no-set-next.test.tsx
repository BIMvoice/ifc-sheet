/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model that gave nothing to draw is not a dead end. The Wall said "… has no geometry to lay a drawing set out on."
 * and nothing else: no control on the page, so the only way on was to find "Open a model" in the top bar. The page
 * now takes another IFC file where it stands, and offers the demo project. While the model is still being read it
 * offers neither, since there is nothing to give up on yet.
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeometryResult } from '@ifc-lite/geometry';
import { cleanup, render, waitFor } from '@/test/render.js';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { EVENT_LOAD_FILE } from '@/lib/tours/events';
import { resolveEnglish as t } from '@/i18n/registry';
import { resetProject } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { EVENT_LOAD_FILES } from '../open-model-files-event';
import { WallView } from './WallView';

const MODEL = { id: 'm', name: 'rooms.ifc', visible: true, geometryResult: null } as never;
const FAILED = { id: 'bad', name: 'broken.ifc', visible: true, geometryResult: null, loadState: 'error', loadError: null } as never;
const publishNoMeshes = () => publishDrawingRuntime({ geometryResult: { meshes: [] } as unknown as GeometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });

const status = (ui: HTMLElement) => (ui.querySelector('output')?.textContent ?? '').trim();
const fileField = (ui: HTMLElement) => ui.querySelector<HTMLInputElement>('[data-wall-no-set] input[type="file"]');
const button = (ui: HTMLElement, name: string) => [...ui.querySelectorAll('[data-wall-no-set] button')].find((b) => b.textContent === name);

/** What the browser does when the person picks files in the field. */
function choose(field: HTMLInputElement, ...files: File[]): void {
  Object.defineProperty(field, 'files', { configurable: true, value: files });
  act(() => { field.dispatchEvent(new window.Event('change', { bubbles: true })); });
}

let one: File[] = [];
let several: File[][] = [];
const onOne = (e: Event): void => { one.push((e as CustomEvent<File>).detail); };
const onSeveral = (e: Event): void => { several.push((e as CustomEvent<File[]>).detail); };

beforeEach(() => {
  resetProject();
  one = [];
  several = [];
  useViewerStore.setState({ geometryStreamingActive: false, loading: false, models: new Map([['m', MODEL]]) });
  window.addEventListener(EVENT_LOAD_FILE, onOne);
  window.addEventListener(EVENT_LOAD_FILES, onSeveral);
});
afterEach(() => {
  window.removeEventListener(EVENT_LOAD_FILE, onOne);
  window.removeEventListener(EVENT_LOAD_FILES, onSeveral);
  cleanup();
  publishDrawingRuntime(null);
  useViewerStore.setState({ geometryStreamingActive: false, loading: false, models: new Map() });
});

describe('the Wall after a model that gave nothing to draw', () => {
  it('takes another IFC file where it stands, and sends it down the load path', async () => {
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => status(ui).includes('no geometry'), 'the no-geometry line');
    const field = fileField(ui);
    assert.ok(field, 'a file field on the page');
    assert.equal(field.closest('label')?.textContent, t('wallNoSet.choose'), 'named by its label');
    const ifc = new File(['x'], 'House.ifc');
    choose(field, ifc);
    assert.deepEqual(one, [ifc]);
    assert.deepEqual(several, []);
  });

  it('opens several IFC files together, and refuses by name a file that is not IFC', async () => {
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => fileField(ui) !== null, 'the file field');
    const pair = [new File(['x'], 'arch.ifc'), new File(['x'], 'struct.ifc')];
    choose(fileField(ui)!, ...pair);
    assert.deepEqual(several, [pair]);
    choose(fileField(ui)!, new File(['x'], 'scan.glb'));
    assert.deepEqual(one, [], 'nothing that is not IFC is loaded');
    assert.match(ui.querySelector('[role="alert"]')?.textContent ?? '', /scan\.glb is not an IFC file/);
  });

  it('offers the demo project too, and says what a drawing needs', async () => {
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => fileField(ui) !== null, 'the file field');
    assert.ok(button(ui, t('wallNoSet.demo')), 'the demo project button');
    assert.ok((ui.textContent ?? '').includes(t('wallNoSet.next')));
  });

  it('offers the same when every model failed to load', async () => {
    useViewerStore.setState({ models: new Map([['bad', FAILED]]) });
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => status(ui).includes('broken.ifc'), 'the failure line');
    assert.ok(fileField(ui), 'a file field on the page');
    assert.ok(button(ui, t('wallNoSet.demo')));
  });

  it('offers nothing while the model is still being read', async () => {
    act(() => publishNoMeshes());
    useViewerStore.setState({ loading: true });
    const ui = render(<WallView />);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(status(ui), 'Reading the model…');
    assert.equal(fileField(ui), null);
    assert.equal(button(ui, t('wallNoSet.demo')), undefined);
  });
});
