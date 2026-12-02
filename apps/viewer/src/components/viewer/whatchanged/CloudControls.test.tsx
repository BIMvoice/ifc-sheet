/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #970, #971: the switch and the delete, on the sheet's Revisions card and in What changed. */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { REVISION_ID_PARAM } from '@/project/revisions';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { cloudDraft } from '@/whatchanged/cloud';
import { REVISION_STAMP } from '@/whatchanged/run';
import { useWallNav } from '../wall/wall-nav';
import { RevisionsCard } from '../wall/RevisionsCard';
import { WhatChangedPanel } from './WhatChangedPanel';

const view = (id: string): ProjectView => ({ id, name: id, kind: 'plan', createdAt: 0, level: { name: 'L', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 }) as ProjectView;
const sheet = (id: string, viewId: string): ProjectSheet => ({ id, number: id, name: id, createdAt: 0, viewports: [{ id: `${id}-vp`, viewId, x: 100, y: 100, scale: 100, width: 100, height: 100, center: null }] }) as ProjectSheet;
const BOX = { x0: 0, y0: 0, x1: 4, y1: 2 };
const auto = (viewId: string) => cloudDraft(viewId, BOX, 1, { revision: REVISION_STAMP, [REVISION_ID_PARAM]: 'r1' });
const hand = (viewId: string) => cloudDraft(viewId, BOX, 1, { [REVISION_ID_PARAM]: 'r1' });
const hidden = (id: string) => useProjectStore.getState().views.find((v) => v.id === id)?.hiddenLayers ?? [];
const count = () => useProjectStore.getState().drafts.length;

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: null });
  useProjectStore.setState({
    views: [view('v1'), view('v2')],
    sheets: [sheet('s1', 'v1'), sheet('s2', 'v2')],
    revisions: [{ id: 'r1', code: 'A', date: '2026-12-01', description: '', by: '' }],
    drafts: [auto('v1'), auto('v2'), hand('v1'), hand('v2')],
  });
});
afterEach(cleanup);

const button = (ui: HTMLElement, text: string): HTMLButtonElement => {
  const found = [...ui.querySelectorAll('button')].find((b) => b.textContent === text);
  assert.ok(found, `a "${text}" button`);
  return found as HTMLButtonElement;
};

const byHand = (ui: HTMLElement): HTMLInputElement => {
  const label = [...ui.querySelectorAll('label')].find((l) => l.textContent === 'Also delete the clouds drawn by hand');
  assert.ok(label, 'the tick for hand-drawn clouds');
  return label.querySelector('input') as HTMLInputElement;
};

describe('on the sheet\'s Revisions card', () => {
  const card = () => render(<RevisionsCard sheet={useProjectStore.getState().sheets[0]} onClose={() => {}} />);

  it('hides and shows the clouds of this sheet, then of all drawings, and says which is on', () => {
    const ui = card();
    click(button(ui, 'Hide the clouds of this sheet'));
    assert.deepEqual([hidden('v1'), hidden('v2')], [['revisions'], []]);
    assert.equal(button(ui, 'Show the clouds of this sheet').getAttribute('aria-pressed'), 'true');
    click(button(ui, 'Hide the clouds of all drawings'));
    assert.deepEqual([hidden('v1'), hidden('v2')], [['revisions'], ['revisions']]);
    click(button(ui, 'Show the clouds of all drawings'));
    assert.deepEqual([hidden('v1'), hidden('v2')], [[], []]);
    assert.equal(count(), 4, 'hidden or shown, the clouds stay in the project');
  });

  it('one Undo takes the hiding back', () => {
    const ui = card();
    click(button(ui, 'Hide the clouds of all drawings'));
    let undone = false;
    act(() => { undone = undoDrafts(); });
    assert.ok(undone);
    assert.deepEqual([hidden('v1'), hidden('v2')], [[], []]);
    assert.equal(button(ui, 'Hide the clouds of all drawings').getAttribute('aria-pressed'), 'false');
  });

  it('deletes the automatic clouds of this sheet only, says how many, and one Undo brings them back', () => {
    const ui = card();
    click(button(ui, 'Delete the clouds of this sheet'));
    assert.equal(count(), 3);
    assert.match(ui.querySelector('output')?.textContent ?? '', /^1 cloud deleted\.$/);
    assert.ok(useProjectStore.getState().drafts.some((d) => d.viewId === 'v1' && d.params.revision === undefined), 'the hand-drawn one stays');
    assert.ok(undoDrafts());
    assert.equal(count(), 4);
  });

  it('deletes the hand-drawn clouds too when ticked, and asks first only for all drawings', () => {
    const ui = card();
    click(byHand(ui));
    click(button(ui, 'Delete the clouds of this sheet'));
    assert.equal(count(), 2, 'this sheet: no question');
    click(button(ui, 'Delete the clouds of all drawings'));
    assert.equal(count(), 2, 'all with hand-drawn: asks first');
    assert.match(ui.textContent ?? '', /Delete 2 clouds from all drawings, with those drawn by hand\?/);
    click(button(ui, 'Keep them'));
    assert.equal(count(), 2);
    click(button(ui, 'Delete the clouds of all drawings'));
    click(button(ui, 'Delete them'));
    assert.equal(count(), 0);
    assert.ok(undoDrafts());
    assert.equal(count(), 2);
  });
});

describe('in What changed', () => {
  it('offers all drawings alone with no sheet in front, and hides and deletes them', () => {
    const ui = render(<WhatChangedPanel onClose={() => {}} />);
    assert.ok(![...ui.querySelectorAll('button')].some((b) => b.textContent === 'Hide the clouds of this sheet'));
    click(button(ui, 'Hide the clouds of all drawings'));
    assert.deepEqual([hidden('v1'), hidden('v2')], [['revisions'], ['revisions']]);
    click(button(ui, 'Delete the clouds of all drawings'));
    assert.equal(count(), 2, 'by hand stays unless ticked');
    assert.match(ui.querySelector('output')?.textContent ?? '', /^2 clouds deleted\.$/);
  });

  it('offers this sheet as well when one is stepped into', () => {
    useWallNav.setState({ stepped: 's2' });
    const ui = render(<WhatChangedPanel onClose={() => {}} />);
    click(button(ui, 'Hide the clouds of this sheet'));
    assert.deepEqual([hidden('v1'), hidden('v2')], [[], ['revisions']]);
    click(button(ui, 'Delete the clouds of this sheet'));
    assert.deepEqual(useProjectStore.getState().drafts.map((d) => d.viewId), ['v1', 'v1', 'v2']);
  });
});
