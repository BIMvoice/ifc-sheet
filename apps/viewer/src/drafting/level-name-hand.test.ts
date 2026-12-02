/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #979: a level mark put by hand at a storey's height asks for the storey's name beside its figure; one between storeys does not.
 * The name itself is read from the model when it is drawn, so nothing but the request is saved.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, useProjectStore } from '@/project/project-store';
import { clearDraftHistory } from './draft-store.js';
import { attachDraftingView, cancelCommand, clickDrawing, pressEnter, setAnnotationProviders, startDraftCommand, useDraftingSession } from './session.js';
import type { EntityShape } from './types.js';

const TOL = 0.05;
const shapes = (): EntityShape[] => useProjectStore.getState().drafts.map((d) => d.shape);

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  useDraftingSession.setState({ selection: new Set(), ortho: false, history: [], lastCommandId: null });
  attachDraftingView('view-1', 'down', () => []);
  useProjectStore.setState({ levels: [{ name: 'Ground floor', elevation: 0, storeyGlobalIds: ['g0'] }, { name: 'Roof', elevation: 2.7, storeyGlobalIds: ['g1'] }] });
  setAnnotationProviders(() => [], (p) => p.y);
});

describe('LEVEL by hand (#979)', () => {
  it('at a storey asks for the name, and saves no text of it', () => {
    startDraftCommand('level');
    clickDrawing({ x: 0, y: 2.7 }, TOL, false);
    pressEnter();
    const [mark] = shapes();
    assert.ok(mark.type === 'level' && mark.showName === true);
    assert.equal('storeyName' in mark, false);
  });

  it('between storeys prints the figure alone', () => {
    startDraftCommand('level');
    clickDrawing({ x: 0, y: 1.2 }, TOL, false);
    pressEnter();
    const [mark] = shapes();
    assert.ok(mark.type === 'level' && mark.showName === undefined);
  });
});
