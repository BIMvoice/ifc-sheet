/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * LINESTYLE on a cut outline (the Wall audit of 2026-12-17). A cut outline is drawn from the element's cut face, so no line
 * of the drawing is picked there (`project/line-pick.ts` skips cut lines) and a click did nothing, without a word. It says
 * so now, through the session's click path, and only where an element is under the click.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attachDraftingView, cancelCommand, clickDrawing, startDraftCommand, useDraftingSession } from '../session';
import { setElementPicker, setModelLinePicker } from '../session-providers';
import { useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import type { ModelLinePick } from './types';

const WALL_ELEMENT = 7;
const projected: ModelLinePick = { globalId: '2O2Fr$t4X7Zf8NOew3FNr2', a: { x: 20, y: 0 }, b: { x: 30, y: 0 } };
const said = () => useDraftingSession.getState().history.map((l) => l.key);

beforeEach(() => {
  cancelCommand();
  useProjectStore.setState({ views: [{ id: 'v', kind: 'plan' } as unknown as ProjectView], drafts: [], dirty: false });
  attachDraftingView('v', 'down', () => []);
  // A wall cut between x 0 and 1; a line seen beyond the cut at x 20 to 30. Like the screen, the line picker never returns the cut.
  setElementPicker((p) => (p.x >= 0 && p.x <= 1 ? WALL_ELEMENT : null));
  setModelLinePicker((p) => (p.x >= 20 && p.x <= 30 && Math.abs(p.y) < 0.1 ? projected : null));
  useDraftingSession.setState({ history: [] });
  startDraftCommand('linestyle');
});
afterEach(() => {
  cancelCommand();
  setElementPicker(null);
  setModelLinePicker(null);
});

describe('LINESTYLE on a cut outline', () => {
  it('says cut outlines keep their pen, and where an element\'s cut pen is set', () => {
    clickDrawing({ x: 0.5, y: 0 }, 0.05, false);
    assert.ok(said().includes('lineStylePlain.cutOutline'));
    assert.equal(useProjectStore.getState().dirty, false, 'nothing is stored');
  });

  it('says nothing on empty paper', () => {
    clickDrawing({ x: 10, y: 5 }, 0.05, false);
    assert.ok(!said().includes('lineStylePlain.cutOutline'));
  });

  it('restyles a line seen beyond the cut as before', () => {
    clickDrawing({ x: 25, y: 0 }, 0.05, false);
    assert.ok(!said().includes('lineStylePlain.cutOutline'));
    assert.ok(said().includes('drafting.msg.linestyleNoPen'), 'the picked line reached the command (no pen chosen yet)');
  });
});
