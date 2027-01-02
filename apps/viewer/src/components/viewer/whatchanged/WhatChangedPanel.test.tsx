/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { useDraftingSession } from '@/drafting/session';
import type { ProjectSheet } from '@/project/types';
import { useWhatChanged } from '@/whatchanged/baseline';
import type { SheetChanges } from '@/whatchanged/report';
import { useWallNav } from '../wall/wall-nav.js';
import { WhatChangedPanel } from './WhatChangedPanel.js';

const sheet = (id: string, number: string, name: string, count: number): SheetChanges => ({ sheetId: id, number, name, views: [], annotations: [], count });

beforeEach(() => {
  resetProject();
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: null });
  useWhatChanged.setState({ running: false, message: 'Compared with the reference model: 4 elements changed in the model.', result: { changed: 4, unread: 0, clouds: 5, sheets: [sheet('s1', 'A-101', 'Ground floor', 3), sheet('s2', 'A-201', 'Elevations', 1), sheet('s3', 'A-301', 'Sections', 0)] } });
});
afterEach(() => { cleanup(); useWhatChanged.setState({ result: null, continued: null, message: null }); });

const buttons = (ui: HTMLElement) => [...ui.querySelectorAll('button')];

describe('WhatChangedPanel', () => {
  it('lists each sheet that shows something that changed, with its count, and says how many are unchanged', () => {
    const ui = render(<WhatChangedPanel onClose={() => {}} />);
    const rows = buttons(ui).map((b) => b.textContent ?? '');
    assert.ok(rows.some((r) => r.startsWith('A-101: 3 changes')), rows.join(' | '));
    assert.ok(rows.some((r) => r.startsWith('A-201: 1 change') && !r.startsWith('A-201: 1 changes')), rows.join(' | '));
    assert.ok(!rows.some((r) => r.startsWith('A-301')));
    assert.match(ui.textContent ?? '', /1 sheet unchanged/);
  });
  it('steps into a sheet on click and closes', () => {
    let closed = 0;
    const ui = render(<WhatChangedPanel onClose={() => { closed++; }} />);
    click(buttons(ui).find((b) => b.textContent?.startsWith('A-101'))!);
    assert.equal(useWallNav.getState().stepped, 's1');
    assert.equal(closed, 1);
  });
  it('shows the dimensions nobody checked: the drawing opens with them selected', async () => {
    useProjectStore.setState({ sheets: [{ id: 's1', number: 'A-101', name: 'Ground floor', createdAt: 0, viewports: [{ id: 'vp', viewId: 'v1', x: 0, y: 0, scale: 100, width: 0, height: 0, center: null }] } as unknown as ProjectSheet] });
    useWhatChanged.setState({ result: null, continued: { removed: 0, added: 0, views: [], unread: [], byHand: [{ viewId: 'v1', name: 'Ground', ids: ['d1', 'd2'] }, { viewId: 'v2', name: 'On no sheet', ids: ['d3'] }] } });
    const ui = render(<WhatChangedPanel onClose={() => {}} />);
    assert.match(ui.textContent ?? '', /3 dimensions drawn, moved or typed over by hand were not checked against the new model, on: Ground, On no sheet\./);
    assert.ok(!buttons(ui).some((b) => b.textContent?.includes('On no sheet')), 'a drawing on no sheet cannot be opened here');
    click(buttons(ui).find((b) => b.textContent === 'Show in Ground (2)')!);
    assert.deepEqual([useWallNav.getState().stepped, useWallNav.getState().focus], ['s1', 'v1']);
    useDraftingSession.setState({ viewId: 'v1', selection: new Set() });
    await new Promise((r) => setTimeout(r, 250));
    assert.deepEqual([...useDraftingSession.getState().selection], ['d1', 'd2']);
    useDraftingSession.setState({ viewId: null, selection: new Set() });
  });
  it('offers to clear the clouds while there are some, and to take the model as the reference only when the project has one', () => {
    const ui = render(<WhatChangedPanel onClose={() => {}} />);
    const clear = buttons(ui).find((b) => b.textContent === 'Clear the clouds')!;
    const accept = buttons(ui).find((b) => b.textContent === 'Use this model as the reference')!;
    assert.equal(clear.disabled, false);
    assert.equal(accept.disabled, true, 'no reference recorded');
  });
});
