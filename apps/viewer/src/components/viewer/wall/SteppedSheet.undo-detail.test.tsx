/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { addDetail } from '@/drafting/commands/detail';
import { clearDraftHistory, redoDrafts, undoDrafts } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { setProjectTitleBlockField } from '@/project/sheets';
import { defaultViews } from '@/project/view-defaults';
import { SteppedSheet } from './SteppedSheet.js';

/** A detail made inside a sheet is hung on a sheet of its own. Undo took the detail and left that sheet, empty; the next undo took the client's name. */
const HOUSE = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };

beforeEach(() => {
  resetProject();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  clearDraftHistory();
});
afterEach(() => cleanup());

describe('undo after a detail', () => {
  it('takes back the detail, its mark and its sheet in one, and leaves what was typed before', () => {
    const state = () => useProjectStore.getState();
    const plan = state().views.find((v) => v.kind === 'plan')!;
    const drafts = state().drafts.length;
    const was = { sheets: state().sheets.map((s) => s.id), views: state().views.map((v) => v.id) };
    const now = () => ({ sheets: state().sheets.map((s) => s.id), views: state().views.map((v) => v.id) });
    setProjectTitleBlockField('client', 'A. Client');
    render(<SteppedSheet sheet={state().sheets[0]} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} />);
    let id: string | null = null;
    act(() => { id = addDetail(plan.id, { x: 1, y: 1 }, { x: 3, y: 3 }, { textStyle: '', dimStyle: '' }); });
    const made = now();
    assert.ok(state().sheets.some((s) => !was.sheets.includes(s.id) && s.viewports?.some((vp) => vp.viewId === id)), 'the detail hangs on a new sheet');

    act(() => { undoDrafts(); });
    assert.deepEqual(now(), was);
    assert.equal(state().drafts.length, drafts);
    assert.equal(state().titleBlock?.client, 'A. Client');
    act(() => { redoDrafts(); });
    assert.deepEqual(now(), made);
    act(() => { undoDrafts(); undoDrafts(); });
    assert.equal(state().titleBlock?.client, undefined, 'the step before it is the name');
  });
});
