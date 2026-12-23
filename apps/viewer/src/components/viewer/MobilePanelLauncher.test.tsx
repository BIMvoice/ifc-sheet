/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A phone's floating buttons show a word under the icon. Their accessible name has to contain it, or speaking the
 * word does not press the button (axe `label-content-name-mismatch`). "Open the panel list" did not hold "Panels".
 */

import '@/test/setup-dom.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { registerLocale, setLocale } from '@/i18n';
import { checkCatalogue } from '@/i18n/check-catalogue';
import { ro } from '@/i18n/locales/ro';
import { MobilePanelLauncher } from './MobilePanelLauncher.js';

afterEach(() => {
  cleanup();
  setLocale('en');
});

describe('MobilePanelLauncher button names', () => {
  it('each button\'s accessible name contains its visible text', () => {
    setLocale('en');
    const ui = render(<MobilePanelLauncher bottomInset={0} />);
    const buttons = [...ui.querySelectorAll('button')];
    assert.equal(buttons.length, 3);
    for (const button of buttons) {
      const visible = (button.textContent ?? '').trim();
      assert.ok(visible, 'a floating button without visible text');
      const name = button.getAttribute('aria-label') ?? visible;
      assert.ok(name.toLowerCase().includes(visible.toLowerCase()), `"${name}" does not contain "${visible}"`);
    }
  });

  it('the Properties button is named in Romanian with the word it shows (#1189 left it "Open Properties")', () => {
    registerLocale('ro', checkCatalogue(ro).catalogue);
    setLocale('ro');
    const ui = render(<MobilePanelLauncher bottomInset={0} />);
    const button = [...ui.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'Proprietăți');
    assert.ok(button, 'no button shows "Proprietăți"');
    assert.equal(button.getAttribute('aria-label'), 'Deschide panoul Proprietăți');
  });
});
