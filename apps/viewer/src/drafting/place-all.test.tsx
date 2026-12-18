/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL, TAGALL and LEVELALL show what they would add before adding it (the Wall audit of 2026-12-17: they committed with no
 * preview). Started in the drafting view, the marks are drawn faintly and nothing is placed; Enter or a click places them all in
 * one undo step, Esc places nothing, and a command with nothing to place ends as it is named and says why.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ProjectLevel, ProjectView } from '@/project/types';
import { resetProject, useProjectStore } from '@/project/project-store';
import { cleanup, render } from '@/test/render.js';
import { DraftOverlay } from '@/components/viewer/drafting/DraftOverlay';
import { clearDraftHistory, undoDrafts } from './draft-store.js';
import { attachDraftingView, cancelCommand, clickDrawing, pressEnter, runningCommand, startDraftCommand, useDraftingSession } from './session.js';
import { setAnnotationProviders, setViewElementsProvider, setWorkPlaneProvider } from './session-providers.js';

const section = { id: 'sec', name: 'Section A', kind: 'section', createdAt: 0, scale: 100 } as unknown as ProjectView;
const plan = { ...section, id: 'plan', kind: 'plan' } as unknown as ProjectView;
// A building 10 m wide and 6 m high, and two storeys: LEVELALL marks the ground floor, the first floor and the top.
const building = [{ renderId: 1, anchor: { x: 5, y: 3 }, ring: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 0, y: 6 }] }];
const levels = [{ id: 'l0', name: 'Ground', elevation: 0, floorY: 0 }, { id: 'l1', name: 'First', elevation: 3, floorY: 3 }] as unknown as ProjectLevel[];
const drafts = () => useProjectStore.getState().drafts;
const last = () => useDraftingSession.getState().history.at(-1)?.key;

function onView(view: ProjectView): void {
  attachDraftingView(null, 'down', () => []);
  attachDraftingView(view.id, 'down', () => []);
  setWorkPlaneProvider(() => null, () => view);
  setViewElementsProvider(() => building);
  setAnnotationProviders(() => [], (p) => p.y);
}

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  useProjectStore.setState({ levels });
  useDraftingSession.setState({ selection: new Set(), history: [], lastCommandId: null });
});
afterEach(() => {
  cancelCommand();
  setViewElementsProvider(null);
  cleanup();
});

describe('LEVELALL shows its marks before it places them', () => {
  it('draws them faintly and places nothing until Enter, then all of them in one undo step', () => {
    onView(section);
    startDraftCommand('levelall');
    const ghosts = runningCommand()?.ghosts?.() ?? [];
    assert.ok(ghosts.length >= 2, `the marks it would add: ${ghosts.length}`);
    assert.ok(ghosts.every((g) => g.shape.type === 'level'));
    assert.equal(drafts().length, 0, 'nothing is placed while they show');
    assert.equal(useDraftingSession.getState().prompt?.params?.count, ghosts.length, 'the prompt counts them');
    pressEnter();
    assert.equal(runningCommand(), null);
    assert.deepEqual(drafts().map((d) => d.id), ghosts.map((g) => g.id), 'Enter places what was shown');
    assert.equal(last(), 'drafting.msg.levelAllDoneRight');
    assert.ok(undoDrafts());
    assert.equal(drafts().length, 0, 'one undo takes them all back');
  });
  it('places them on a click as well', () => {
    onView(section);
    startDraftCommand('levelall');
    const shown = runningCommand()?.ghosts?.().length ?? 0;
    clickDrawing({ x: 40, y: 40 }, 0.05, false);
    assert.equal(drafts().length, shown);
    assert.equal(runningCommand(), null);
  });
  it('places nothing on Esc', () => {
    onView(section);
    startDraftCommand('levelall');
    assert.ok(runningCommand()?.ghosts?.().length);
    cancelCommand();
    assert.equal(drafts().length, 0);
  });
  it('ends as it is named, saying why, when there is nothing to place', () => {
    onView(plan);
    startDraftCommand('levelall');
    assert.equal(runningCommand(), null);
    assert.equal(useDraftingSession.getState().commandId, null);
    assert.equal(last(), 'drafting.msg.levelAllViewOnly');
  });
});

describe('the drafting overlay', () => {
  it('draws a running command\'s ghosts faintly, apart from the drawn entities', () => {
    onView(section);
    startDraftCommand('levelall');
    const ghosts = runningCommand()?.ghosts?.() ?? [];
    const ui = render(
      <DraftOverlay entities={[]} layers={[]} selection={new Set()} hoverId={null} preview={[]} ghosts={ghosts} snap={null} cursor={null} window={null} highlight={[]} extraPatterns={[]} transform={{ x: 0, y: 0, scale: 20 }} axis="down" />,
    );
    const group = ui.querySelector('[data-ghosts]');
    assert.ok(group, 'the ghosts have their own group');
    assert.equal(group.getAttribute('opacity'), '0.55');
    assert.ok(group.querySelectorAll('path, text').length >= ghosts.length, 'each mark is drawn');
  });
});
