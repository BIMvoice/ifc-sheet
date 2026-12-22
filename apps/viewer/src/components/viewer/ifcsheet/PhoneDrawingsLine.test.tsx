/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A phone opening IfcSheet is told where the drawings went (the new-user walk, #1174). Under 768 px IfcSheet's face is
 * not laid out and the engine's 3D viewer is all there is: the line says the drawings need a wider screen, lies over
 * nothing, and once put away stays away in this browser.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { resolveEnglish as t } from '@/i18n/registry';
import { setEditionForTests } from '@/edition';
import { PHONE_LINE_DISMISSED_KEY, PhoneDrawingsLine } from './IfcSheetFace.js';

const line = (ui: HTMLElement) => ui.querySelector('[data-phone-drawings-line]');
const dismiss = (ui: HTMLElement) => line(ui)?.querySelector(`button[aria-label="${t('narrowWindow.phoneLineDismiss')}"]`) ?? null;

beforeEach(() => {
  localStorage.removeItem(PHONE_LINE_DISMISSED_KEY);
  setEditionForTests('docs');
});
afterEach(() => {
  cleanup();
  localStorage.removeItem(PHONE_LINE_DISMISSED_KEY);
  setEditionForTests(null);
});

describe('the line on a phone that says where the drawings went', () => {
  it('says the drawings need a wider screen, as one line in the flow that lies over nothing', () => {
    const ui = render(<PhoneDrawingsLine />);
    const shown = line(ui);
    assert.ok(shown, 'the line is there');
    assert.equal(shown?.querySelector('output')?.textContent, t('narrowWindow.phoneLine'));
    // In the flow, not an overlay: an absolute or fixed line would lie over the viewer's controls and take their taps.
    assert.ok(!/\b(absolute|fixed)\b/.test(shown?.className ?? ''), `laid out in the flow: ${shown?.className}`);
  });

  it('is put away with its button, and stays away on the next visit', () => {
    const ui = render(<PhoneDrawingsLine />);
    const button = dismiss(ui);
    assert.ok(button, 'the button that puts the line away');
    click(button as Element);
    assert.equal(line(ui), null, 'the line is gone');
    cleanup();

    const again = render(<PhoneDrawingsLine />);
    assert.equal(line(again), null, 'a new visit does not show it again');
  });

  it('is not shown in the engine\'s own edition, which has no drawings to point to', () => {
    setEditionForTests('full');
    const ui = render(<PhoneDrawingsLine />);
    assert.equal(line(ui), null);
  });
});
