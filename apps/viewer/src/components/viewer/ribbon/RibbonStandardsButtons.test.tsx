/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #1027: the ribbon has Drafting standards and Layers buttons on every tab; each opens the standards dialog. */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { setLocale } from '@/i18n';
import { resolve } from '@/i18n/registry';
import { closeStandards, useStandardsDialog } from '@/project/standards-dialog-store';
import { useViewerStore, type RibbonTabId } from '@/store';
import { RibbonToolbar } from './RibbonToolbar.js';

function button(container: HTMLElement, label: string): HTMLElement {
  const found = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  assert.ok(found, `a "${label}" button is in the ribbon`);
  return found;
}

beforeEach(() => { setLocale('en'); act(() => closeStandards()); });
afterEach(() => { cleanup(); act(() => closeStandards()); });

describe('ribbon standards buttons (#1027)', () => {
  for (const tab of ['home', 'view'] as RibbonTabId[]) {
    it(`opens Drafting standards and its Layers tab from the ${tab} tab`, () => {
      act(() => useViewerStore.setState({ ribbonTab: tab, ribbonCollapsed: false }));
      const ui = render(<RibbonToolbar />);
      assert.equal(useStandardsDialog.getState().tab, null);
      click(button(ui, resolve('standards.open')));
      assert.equal(useStandardsDialog.getState().tab, 'text');
      act(() => closeStandards());
      click(button(ui, resolve('standards.tab.layers')));
      assert.equal(useStandardsDialog.getState().tab, 'layers');
    });
  }
});
