/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #972: the choice (clouds, highlight on screen only, nothing) and Changes: Show, Hide, Clear, mounted as the user meets them. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { click, cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { useWhatChanged } from '@/whatchanged/baseline';
import { setHighlight } from '@/whatchanged/marking';
import { ChangeMarkingControls } from './ChangeMarkingControls';

const button = (ui: HTMLElement, name: string): HTMLButtonElement => {
  const found = [...ui.querySelectorAll('button')].find((b) => b.textContent === name);
  assert.ok(found, `a button "${name}"`);
  return found;
};

beforeEach(() => {
  resetProject();
  useWhatChanged.setState({ highlightGuids: new Set<string>(), highlightShown: true });
});
afterEach(cleanup);

describe('the change marking controls (#972)', () => {
  it('shows clouds as chosen until the user chooses, then keeps the choice in the project', () => {
    const ui = render(<ChangeMarkingControls />);
    assert.equal(button(ui, 'Revision clouds').getAttribute('aria-pressed'), 'true');
    click(button(ui, 'Highlight on screen only'));
    assert.equal(useProjectStore.getState().changeMarking, 'highlight');
    assert.equal(useProjectStore.getState().dirty, true);
    assert.equal(button(ui, 'Highlight on screen only').getAttribute('aria-pressed'), 'true');
    click(button(ui, 'Nothing'));
    assert.equal(useProjectStore.getState().changeMarking, 'none');
    click(button(ui, 'Revision clouds'));
    assert.equal(useProjectStore.getState().changeMarking, undefined, 'clouds is the default, so nothing is kept for it');
  });

  it('says the highlight is the app\'s only', () => {
    assert.match(render(<ChangeMarkingControls />).textContent ?? '', /never in a PDF, SVG or DXF/);
  });

  it('offers Show, Hide and Clear once something is highlighted, and they do what they say', () => {
    const ui = render(<ChangeMarkingControls />);
    assert.equal(button(ui, 'Clear').disabled, true, 'nothing to clear yet');
    assert.match(ui.textContent ?? '', /No changes are highlighted/);
    setHighlight(['G1', 'G2']);
    // The component re-reads the store on its own.
    return Promise.resolve().then(() => {
      assert.match(ui.textContent ?? '', /Changed elements highlighted: 2/);
      click(button(ui, 'Hide'));
      assert.equal(useWhatChanged.getState().highlightShown, false);
      assert.equal(useWhatChanged.getState().highlightGuids.size, 2, 'hiding keeps what is marked');
      click(button(ui, 'Show'));
      assert.equal(useWhatChanged.getState().highlightShown, true);
      click(button(ui, 'Clear'));
      assert.equal(useWhatChanged.getState().highlightGuids.size, 0);
    });
  });
});
