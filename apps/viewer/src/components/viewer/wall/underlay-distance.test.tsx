/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Scale by two points" with AutoCAD mode off (#457): after the two clicks it asks for the distance between them in metres, and
 * there was no field to type it in. Typed keys went nowhere and Enter ended the tool with the underlay unscaled (the e2e spec
 * underlay-pdf-image, 2026-12-23). The command line now opens for the distance, as it does for AXIS's label (#1123), and the
 * distance typed in it scales the underlay.
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, press, render, type } from '@/test/render.js';
import { useAutocadMode } from '@/lib/commands/autocad-mode';
import { attachDraftingView, cancelCommand, clickDrawing, startDraftCommand } from '@/drafting/session';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { defaultViews } from '@/project/view-defaults';
import type { ModelExtent } from '@/project/drawing-set';
import { addUnderlay } from '@/underlay/underlay-actions';
import { SteppedSheet } from './SteppedSheet.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
// A scan 1,000 × 500 pixels at 1 cm a pixel: 10 m by 5 m before it is scaled.
const M_PER_PX = 0.01;

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  const levels = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
  useProjectStore.setState({ levels, views: defaultViews(levels) });
  startDrawingSet(null, HOUSE);
  useAutocadMode.setState({ on: false });
});
afterEach(() => {
  act(() => cancelCommand());
  cleanup();
});

/** The plan of the ground floor open on its sheet, an underlay under it; returns the underlay's id. */
function mountWithUnderlay(): { ui: HTMLElement; id: string } {
  const sheet = useProjectStore.getState().sheets[1];
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  const id = addUnderlay({ viewId: plan.id, name: 'scan.png', kind: 'image', href: 'data:image/png;base64,', widthPx: 1000, heightPx: 500, mPerPx: M_PER_PX });
  const ui = render(<SteppedSheet sheet={sheet} extent={HOUSE} proposals={[]} initialFocus={plan.id} onBack={() => {}} onStep={() => {}} />);
  act(() => { attachDraftingView(plan.id, 'down', () => []); });
  return { ui, id };
}

const mPerPx = (id: string) => useProjectStore.getState().underlays?.find((u) => u.id === id)?.mPerPx;

describe('scaling an underlay by two points with AutoCAD mode off', () => {
  it('opens the command line for the distance, and the distance typed there scales the underlay', () => {
    const { ui, id } = mountWithUnderlay();
    act(() => { startDraftCommand('underlayscale'); });
    assert.equal(ui.querySelector('textarea'), null, 'no command line while the points are clicked');

    // Two points 4 m apart on the scan, which the person knows are 5 m apart.
    act(() => { clickDrawing({ x: 1, y: 1 }, 0.01, false); });
    act(() => { clickDrawing({ x: 5, y: 1 }, 0.01, false); });
    const field = ui.querySelector('textarea');
    assert.ok(field, 'the command line shows for the distance');
    assert.equal(ui.querySelector('[data-tool-prompt]'), null);

    act(() => type(field, '5'));
    act(() => press(field, 'Enter'));
    const scaled = mPerPx(id);
    assert.ok(scaled !== undefined && Math.abs(scaled - M_PER_PX * 5 / 4) < 1e-12, `1 cm a pixel times 5 / 4, got ${scaled}`);
    assert.equal(ui.querySelector('textarea'), null, 'the tool is done, and the command line is gone again');
  });
});
