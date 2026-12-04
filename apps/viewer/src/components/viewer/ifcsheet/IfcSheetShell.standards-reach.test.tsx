/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1027: Drafting standards was only at the bottom of the Project menu or inside a selected object. IfcSheet's top bar
 * opens it, and opens it on its Layers tab, in one click each, through the same `openStandards` the other entries use.
 */

import '@/test/setup-dom.js';
(globalThis as unknown as { __APP_VERSION__: string }).__APP_VERSION__ = '0.0.0-test';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { setEditionForTests } from '@/edition';
import { resolve } from '@/i18n/registry';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { closeStandards, useStandardsDialog } from '@/project/standards-dialog-store';
import { useViewerStore } from '@/store';
import { useWallNav } from '../wall/wall-nav.js';
import { IfcSheetShell } from './IfcSheetShell.js';

const SHEETS: ProjectSheet[] = [{ id: 's1', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: [] }];

beforeEach(() => {
  setEditionForTests('docs');
  resetProject();
  useProjectStore.setState({ sheets: SHEETS });
  useViewerStore.setState({ isMobile: false, models: new Map() });
  useWallNav.setState({ stepped: null, focus: null, visit: 0, panel: null, review: null });
  act(() => closeStandards());
});
afterEach(() => {
  cleanup();
  act(() => closeStandards());
  setEditionForTests(null);
});

const barButton = (ui: HTMLElement, label: string): HTMLButtonElement => {
  const found = [...ui.querySelectorAll<HTMLButtonElement>('[data-ifcsheet-shell] header button')].find((b) => b.getAttribute('aria-label') === label);
  assert.ok(found, `the top bar has a button "${label}"`);
  return found;
};

describe('IfcSheet top bar: Drafting standards (#1027)', () => {
  it('opens Drafting standards from the bar', () => {
    const ui = render(<IfcSheetShell />);
    assert.equal(useStandardsDialog.getState().tab, null);
    act(() => click(barButton(ui, resolve('standards.open'))));
    assert.notEqual(useStandardsDialog.getState().tab, null);
  });

  it('opens Drafting standards on its Layers tab from the bar', () => {
    const ui = render(<IfcSheetShell />);
    act(() => useStandardsDialog.setState({ tab: 'dim' }));
    act(() => click(barButton(ui, resolve('standards.tab.layers'))));
    assert.equal(useStandardsDialog.getState().tab, 'layers');
  });
});
