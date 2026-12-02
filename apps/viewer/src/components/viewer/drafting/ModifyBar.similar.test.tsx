/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The bar under a selection (#981, #982): "Select similar" is there for any selection and selects what is like it, "Match
 * properties" for one object and starts MATCHPROP from it. Both run the typed command, so the button and the command line agree.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { clearDraftHistory } from '@/drafting/draft-store';
import { attachDraftingView, cancelCommand, useDraftingSession } from '@/drafting/session';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { DraftEntity } from '@/drafting/types';
import { ModifyBar } from './ModifyBar';

const sq = (x: number) => [{ x, y: 0 }, { x: x + 1, y: 0 }, { x: x + 1, y: 1 }, { x, y: 1 }];
const hatch = (id: string, x: number, pattern: string): DraftEntity => ({ id, viewId: 'view-1', layerId: '0', params: {}, shape: { type: 'hatch', loops: [sq(x)], pattern, scale: 1, angle: 0 } });

function Bar() {
  const selection = useDraftingSession((s) => s.selection);
  const drafts = useProjectStore((s) => s.drafts);
  return <ModifyBar entities={drafts.filter((d) => selection.has(d.id))} transform={{ scale: 1, x: 0, y: 0 }} axis="down" areaWidth={800} />;
}

const button = (ui: HTMLElement, label: string) => [...ui.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label);
const selection = () => [...useDraftingSession.getState().selection].sort();

beforeEach(() => {
  cancelCommand();
  resetProject();
  useProjectStore.setState({ drafts: [hatch('a', 0, 'ANSI31'), hatch('b', 2, 'ANSI31'), hatch('c', 4, 'BRICK')] });
  clearDraftHistory();
  attachDraftingView(null, 'down', () => []);
  attachDraftingView('view-1', 'down', () => []);
  useDraftingSession.setState({ selection: new Set(['a']) });
});
afterEach(() => cleanup());

describe('the selection bar offers select similar and match properties', () => {
  it('Select similar selects what is like the selected hatch', () => {
    const ui = render(<Bar />);
    const similar = button(ui, 'Select similar');
    assert.ok(similar, 'a labelled button');
    click(similar);
    assert.deepEqual(selection(), ['a', 'b']);
  });

  it('Match properties, with one object selected, starts MATCHPROP from it', () => {
    const ui = render(<Bar />);
    click(button(ui, 'Match properties')!);
    assert.equal(useDraftingSession.getState().commandId, 'matchprop');
    assert.equal(useDraftingSession.getState().prompt?.key, 'drafting.prompt.matchTargets');
  });

  it('Match properties is not offered for several objects', () => {
    act(() => { useDraftingSession.setState({ selection: new Set(['a', 'b']) }); });
    const ui = render(<Bar />);
    assert.ok(button(ui, 'Select similar'));
    assert.equal(button(ui, 'Match properties'), undefined);
  });
});
