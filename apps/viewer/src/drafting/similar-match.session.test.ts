/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * SELECTSIMILAR (#981) and MATCHPROP (#982) through the drafting session: started by typed name, driven by clicks, windows and
 * typed words, with the locked layer, the other drawing and the undo stack in play. Three hatches in a row on view-1
 * (ANSI31, ANSI31, BRICK), one more ANSI31 on a locked layer, and one on another drawing.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, useProjectStore } from '@/project/project-store';
import { clearDraftHistory, editDrafts, undoDrafts } from './draft-store.js';
import { attachDraftingView, cancelCommand, clickDrawing, pressEnter, pressEscape, startDraftCommand, submitCommandLine, useDraftingSession, windowSelect } from './session.js';
import { resetMatchParts } from './match-properties.js';
import type { DraftEntity, EntityShape } from './types.js';

const square = (x: number): { x: number; y: number }[] => [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }];
const hatch = (x: number, pattern: string, extra: object = {}): EntityShape => ({ type: 'hatch', loops: [square(x)], pattern, scale: 1, angle: 0, ...extra });
const mk = (id: string, shape: EntityShape, layerId = '0', viewId = 'view-1', params: DraftEntity['params'] = {}): DraftEntity => ({ id, viewId, layerId, shape, params });
const TOL = 0.05;
const inside = (x: number) => ({ x: x + 0.5, y: 0.5 });
const selection = () => [...useDraftingSession.getState().selection].sort();
const draft = (id: string) => useProjectStore.getState().drafts.find((d) => d.id === id)!;
const pattern = (id: string) => (draft(id).shape as { pattern: string }).pattern;
const saidKeys = () => useDraftingSession.getState().history.map((h) => h.key);

beforeEach(() => {
  cancelCommand();
  resetProject();
  resetMatchParts();
  useProjectStore.setState({
    draftLayers: [
      { id: '0', name: '0', color: '#000000', visible: true, locked: false },
      { id: 'lock', name: 'lock', color: '#000000', visible: true, locked: true },
    ],
    drafts: [
      mk('a', hatch(0, 'ANSI31')),
      mk('b', hatch(2, 'ANSI31')),
      mk('c', hatch(4, 'BRICK', { scale: 3, angle: 0.5, color: '#ff0000' })),
      mk('locked', hatch(6, 'ANSI31'), 'lock'),
      mk('far', hatch(8, 'ANSI31'), '0', 'view-2'),
    ],
  });
  clearDraftHistory();
  useDraftingSession.setState({ selection: new Set(), ortho: false, history: [], lastCommandId: null });
  attachDraftingView(null, 'down', () => []);
  attachDraftingView('view-1', 'down', () => []);
});

describe('SELECTSIMILAR through the session', () => {
  it('from a selected hatch it selects the hatches of its pattern on this drawing, none locked, hidden or elsewhere', () => {
    useDraftingSession.setState({ selection: new Set(['a']) });
    submitCommandLine('SELECTSIMILAR', null);
    assert.deepEqual(selection(), ['a', 'b']);
  });

  it('with nothing selected it waits for a click and starts from the object clicked; the short name SIM works', () => {
    submitCommandLine('SIM', null);
    assert.equal(useDraftingSession.getState().prompt?.key, 'drafting.prompt.similarPick');
    clickDrawing(inside(4), TOL, false);
    assert.deepEqual(selection(), ['c']);
    clickDrawing(inside(0), TOL, false);
    assert.deepEqual(selection(), ['a', 'b'], 'a second click starts again from that object');
  });

  it('KIND widens it to every hatch, LAYER narrows it to the layer, each a toggle', () => {
    useDraftingSession.setState({ selection: new Set(['a']) });
    startDraftCommand('selectsimilar');
    submitCommandLine('KIND', null);
    assert.deepEqual(selection(), ['a', 'b', 'c']);
    submitCommandLine('LAYER', null);
    assert.deepEqual(selection(), ['a', 'b', 'c'], 'the same layer for all of them here');
    submitCommandLine('KIND', null);
    assert.deepEqual(selection(), ['a', 'b']);
  });

  it('ALL says how many more there are on the other drawings and leaves the selection on this one', () => {
    useDraftingSession.setState({ selection: new Set(['a']) });
    startDraftCommand('selectsimilar');
    submitCommandLine('ALL', null);
    assert.deepEqual(selection(), ['a', 'b']);
    const line = useDraftingSession.getState().history.find((h) => h.key === 'drafting.msg.similarElsewhere');
    assert.equal(line?.params?.count, 1);
  });

  it('the selected ones are then edited together as one undo step', () => {
    useDraftingSession.setState({ selection: new Set(['a']) });
    startDraftCommand('selectsimilar');
    const ids = [...useDraftingSession.getState().selection];
    editDrafts({ update: new Map(ids.map((id) => [id, { ...(draft(id).shape as object), scale: 5 } as EntityShape])) });
    assert.deepEqual(['a', 'b'].map((id) => (draft(id).shape as { scale: number }).scale), [5, 5]);
    undoDrafts();
    assert.deepEqual(['a', 'b'].map((id) => (draft(id).shape as { scale: number }).scale), [1, 1]);
  });

  it('Enter ends the command and leaves the selection', () => {
    useDraftingSession.setState({ selection: new Set(['a']) });
    startDraftCommand('selectsimilar');
    pressEnter();
    assert.equal(useDraftingSession.getState().commandId, null);
    assert.deepEqual(selection(), ['a', 'b']);
  });
});

describe('MATCHPROP through the session', () => {
  it('pick the source, then click a target: it takes pattern, scale, angle and colour; one undo puts it back', () => {
    submitCommandLine('MA', null);
    assert.equal(useDraftingSession.getState().prompt?.key, 'drafting.prompt.matchSource');
    clickDrawing(inside(4), TOL, false);
    assert.equal(useDraftingSession.getState().prompt?.key, 'drafting.prompt.matchTargets');
    clickDrawing(inside(0), TOL, false);
    assert.deepEqual(draft('a').shape, { type: 'hatch', loops: [square(0)], pattern: 'BRICK', scale: 3, angle: 0.5, color: '#ff0000' });
    assert.equal(pattern('b'), 'ANSI31', 'only the one clicked');
    undoDrafts();
    assert.equal(pattern('a'), 'ANSI31');
  });

  it('starts from the one object selected', () => {
    useDraftingSession.setState({ selection: new Set(['c']) });
    submitCommandLine('MATCHPROP', null);
    assert.equal(useDraftingSession.getState().prompt?.key, 'drafting.prompt.matchTargets');
  });

  it('a window over several targets is one undo step, and a locked layer is not touched', () => {
    useDraftingSession.setState({ selection: new Set(['c']) });
    startDraftCommand('matchprop');
    windowSelect({ x: -1, y: -1 }, { x: 8, y: 2 }, false, false);
    assert.deepEqual(['a', 'b', 'locked'].map(pattern), ['BRICK', 'BRICK', 'ANSI31']);
    assert.equal(pattern('far'), 'ANSI31', 'another drawing');
    assert.deepEqual(selection(), ['c'], 'the selection is not changed by a window while matching');
    undoDrafts();
    assert.deepEqual(['a', 'b'].map(pattern), ['ANSI31', 'ANSI31'], 'one step for the whole window');
  });

  it('a hatch on a locked layer cannot be clicked as a target', () => {
    useDraftingSession.setState({ selection: new Set(['c']) });
    startDraftCommand('matchprop');
    clickDrawing(inside(6), TOL, false);
    assert.equal(pattern('locked'), 'ANSI31');
  });

  it('a part switched off is not copied, and the choice lasts for the next MATCHPROP', () => {
    useDraftingSession.setState({ selection: new Set(['c']) });
    startDraftCommand('matchprop');
    submitCommandLine('HATCH', null);
    clickDrawing(inside(0), TOL, false);
    assert.equal(pattern('a'), 'ANSI31');
    assert.ok(saidKeys().includes('drafting.msg.matchNone'));
    pressEscape();
    startDraftCommand('matchprop');
    clickDrawing(inside(0), TOL, false);
    assert.equal(pattern('a'), 'ANSI31', 'still off');
    submitCommandLine('HATCH', null);
    clickDrawing(inside(0), TOL, false);
    assert.equal(pattern('a'), 'BRICK');
  });

  it('Escape ends it and changes nothing more', () => {
    useDraftingSession.setState({ selection: new Set(['c']) });
    startDraftCommand('matchprop');
    pressEscape();
    assert.equal(useDraftingSession.getState().commandId, null);
    assert.equal(pattern('a'), 'ANSI31');
  });
});
