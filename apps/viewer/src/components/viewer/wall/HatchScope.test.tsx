/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #985: the Hatch tool's card chooses what a click fills and points to the materials that hatch cut elements by themselves; #984: the
 * card of a hatch drawn offers this one, all joined, the same material, the same pattern, and changes them all in one undo step.
 * Red before: neither choice was in the cards, and a pattern chosen changed only the one hatch clicked.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { clearDraftHistory, newDraft, undoDrafts } from '@/drafting/draft-store';
import { defaultDraftSettings } from '@/drafting/session-settings';
import { baseDraftSettings, patchDraftSettings } from '@/drafting/session';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { Pt } from '@/drafting/types';
import { hatchesOf } from './HatchSettings';
import { HatchToolScope } from './HatchScope';
import { SelectedHatchCard } from './SelectedHatchCard';
import { useWallNav } from './wall-nav';

function choose(select: HTMLSelectElement, value: string): void {
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(set);
  act(() => {
    set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

const ring = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const radio = (ui: HTMLElement, value: string) => ui.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  patchDraftSettings({ hatchScope: defaultDraftSettings().hatchScope });
  useWallNav.setState({ panel: null });
});
afterEach(cleanup);

describe('the Hatch tool card chooses what a click fills (#985)', () => {
  it('starts on This area, switches to All joined and Same material, and its Materials link opens the drawer', () => {
    const ui = render(<HatchToolScope />);
    assert.equal(radio(ui, 'area').checked, true);
    click(radio(ui, 'joined'));
    assert.equal(baseDraftSettings().hatchScope, 'joined');
    assert.equal(radio(ui, 'joined').checked, true);
    click(radio(ui, 'material'));
    assert.equal(baseDraftSettings().hatchScope, 'material');
    const link = [...ui.querySelectorAll('button')].find((b) => b.textContent === 'Materials')!;
    click(link);
    assert.equal(useWallNav.getState().panel, 'drawer');
  });
});

describe('the card of a hatch drawn changes this one or all joined (#984)', () => {
  it('offers the four choices with their counts, and All joined changes the joined hatches in one undo step', () => {
    const layerId = useProjectStore.getState().draftLayers[0]?.id ?? 'layer';
    const hatch = (r: Pt[], pattern = 'LINES45') => newDraft('v', layerId, { type: 'hatch', loops: [r], pattern, scale: 1, angle: 0 });
    const drafts = [hatch(ring(0, 0, 6, 0.3)), hatch(ring(0, 0.3, 0.3, 4)), hatch(ring(5.7, 0.3, 6, 4)), hatch(ring(20, 0, 21, 1)), hatch(ring(30, 0, 31, 1), 'CROSS')];
    useProjectStore.setState({ drafts });
    const ui = render(<SelectedHatchCard hatches={hatchesOf([drafts[0]])} />);
    const labels = [...ui.querySelectorAll('[data-hatch-change-scope] label')].map((l) => l.textContent);
    assert.deepEqual(labels, ['This hatch', 'All joined (3)', 'Same material (1)', 'Same pattern (4)']);
    click(radio(ui, 'joined'));
    choose(ui.querySelector('select')!, 'CONCRETE2');
    const patterns = () => useProjectStore.getState().drafts.map((d) => (d.shape.type === 'hatch' ? d.shape.pattern : ''));
    assert.deepEqual(patterns(), ['CONCRETE2', 'CONCRETE2', 'CONCRETE2', 'LINES45', 'CROSS']);
    act(() => undoDrafts());
    assert.deepEqual(patterns(), ['LINES45', 'LINES45', 'LINES45', 'LINES45', 'CROSS']);
  });
});
