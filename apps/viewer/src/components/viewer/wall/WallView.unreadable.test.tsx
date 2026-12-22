/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A file that is not IFC at all (the walk of a new user opened 1.5 kB of plain text named `broken.ifc`) opens as a model with
 * no entity in it, and the Wall said "has no geometry to lay a drawing set out on": the wrong reason. It says the file could not
 * be read. A real IFC model with entities and no geometry still gets the no-geometry line.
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
import { resetProject } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { WallView } from './WallView';

const model = (name: string, entityCount: number) => ({ id: 'm', name, visible: true, geometryResult: null, ifcDataStore: { entityCount } }) as never;
const publishNoMeshes = () => publishDrawingRuntime({ geometryResult: { meshes: [] } as unknown as GeometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });
const status = (ui: HTMLElement) => (ui.querySelector('output')?.textContent ?? '').trim();
const settled = (ui: HTMLElement) => status(ui).length > 0 && !status(ui).includes('Reading') && !status(ui).includes('citește');

beforeEach(() => {
  resetProject();
  useViewerStore.setState({ geometryStreamingActive: false, loading: false, models: new Map() });
});
afterEach(() => {
  cleanup();
  publishDrawingRuntime(null);
  setLocale('en');
  useViewerStore.setState({ geometryStreamingActive: false, loading: false, models: new Map() });
});

describe('the Wall on a file that is not IFC', () => {
  it('says the file could not be read, not that it has no geometry', async () => {
    useViewerStore.setState({ models: new Map([['m', model('broken.ifc', 0)]]) });
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => settled(ui), 'the line once the load is over');
    assert.equal(status(ui), 'broken.ifc could not be read: it holds no IFC data. Open an IFC file.');
  });

  it('says so in Romanian', async () => {
    registerLocale('ro', ro);
    setLocale('ro');
    useViewerStore.setState({ models: new Map([['m', model('broken.ifc', 0)]]) });
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => settled(ui), 'the Romanian line');
    assert.equal(status(ui), 'broken.ifc nu a putut fi citit: nu conține date IFC. Deschideți un fișier IFC.');
  });

  it('still says "no geometry" for an IFC model that holds entities and no geometry', async () => {
    useViewerStore.setState({ models: new Map([['m', model('rooms.ifc', 120)]]) });
    act(() => publishNoMeshes());
    const ui = render(<WallView />);
    await waitFor(() => settled(ui), 'the no-geometry line');
    assert.equal(status(ui), 'rooms.ifc has no geometry to lay a drawing set out on.');
  });
});
