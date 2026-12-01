/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #986: a hatch pattern chosen in the Hatch tool's card, in a material's row or in the card of a hatch already drawn brings its own
 * scale and angle, unless the user set one. Red before: the pattern changed and the scale stayed 1, the angle 0.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { clearDraftHistory, newDraft } from '@/drafting/draft-store';
import { defaultDraftSettings } from '@/drafting/session-settings';
import { baseDraftSettings, patchDraftSettings } from '@/drafting/session';
import { resetProject, useProjectStore } from '@/project/project-store';
import { materialGraphics } from '@/project/materials';
import { HatchSettings, hatchesOf } from './HatchSettings';
import { MaterialRow } from './MaterialRow';

/** Choose `value` in a select the way a user does (React needs the prototype setter). */
function choose(select: HTMLSelectElement, value: string): void {
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(set);
  act(() => {
    set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

const loops = [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]];

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  patchDraftSettings({ hatchPattern: defaultDraftSettings().hatchPattern, hatchScale: defaultDraftSettings().hatchScale, hatchAngle: defaultDraftSettings().hatchAngle });
});
afterEach(cleanup);

describe('a hatch pattern comes with its own scale and angle (#986)', () => {
  it('starts the Hatch tool on LINES45 at its own default, not the old global 1 and 0', () => {
    assert.equal(baseDraftSettings().hatchPattern, 'LINES45');
    assert.equal(baseDraftSettings().hatchScale, 0.4);
  });

  it('takes the concrete default when concrete is chosen in the tool, and keeps a scale the user set when the next pattern is chosen', () => {
    const ui = render(<HatchSettings />);
    choose(ui.querySelector('select')!, 'CONCRETE2');
    assert.deepEqual([baseDraftSettings().hatchPattern, baseDraftSettings().hatchScale, baseDraftSettings().hatchAngle], ['CONCRETE2', 0.2, 20]);
    // The user sets a scale of their own; the next pattern leaves it, and the angle, which was concrete's default, goes to the new one's.
    act(() => patchDraftSettings({ hatchScale: 0.7 }));
    choose(ui.querySelector('select')!, 'EARTH');
    assert.deepEqual([baseDraftSettings().hatchPattern, baseDraftSettings().hatchScale, baseDraftSettings().hatchAngle], ['EARTH', 0.7, 0]);
  });

  it('changes the pattern of a hatch already drawn to the new default, and does not touch a hatch that is not chosen', () => {
    const layerId = useProjectStore.getState().draftLayers[0]?.id ?? 'layer';
    const chosen = newDraft('v', layerId, { type: 'hatch', loops, pattern: 'LINES45', scale: 1, angle: 0 });
    const other = newDraft('v', layerId, { type: 'hatch', loops, pattern: 'LINES45', scale: 1, angle: 0 });
    useProjectStore.setState({ drafts: [chosen, other] });
    const selected = hatchesOf([chosen]);
    const ui = render(<HatchSettings selected={selected} />);
    choose(ui.querySelector('select')!, 'CONCRETE2');
    const after = useProjectStore.getState().drafts;
    const shape = (id: string) => after.find((d) => d.id === id)!.shape as { pattern: string; scale: number; angle: number };
    assert.deepEqual([shape(chosen.id).pattern, shape(chosen.id).scale, shape(chosen.id).angle], ['CONCRETE2', 0.2, 20]);
    assert.deepEqual([shape(other.id).pattern, shape(other.id).scale, shape(other.id).angle], ['LINES45', 1, 0]);
  });

  it('gives a material the pattern default when its hatch is chosen, and keeps a scale it was given', () => {
    const ui = render(<ul><MaterialRow material={materialGraphics('Mystery', [])} patterns={[]} hatchNames={['STEEL', 'CONCRETE2']} /></ul>);
    choose(ui.querySelector('select')!, 'CONCRETE2');
    const row = useProjectStore.getState().materials?.find((m) => m.name === 'Mystery');
    assert.deepEqual([row?.hatch, row?.hatchScale], ['CONCRETE2', 0.2]);
  });
});
