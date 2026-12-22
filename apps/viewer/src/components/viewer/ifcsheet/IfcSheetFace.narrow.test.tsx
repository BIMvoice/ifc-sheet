/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A window dragged narrow in the middle of the work says so. Under 768 px the layout is the engine's mobile one and
 * IfcSheet's face is not mounted: the sheets and Issue went, the engine's 3D viewer stood in their place, and nothing
 * said why or that the work was kept. The layout's own switch (`isMobile` in the viewer store) drives these tests.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { resolveEnglish as t } from '@/i18n/registry';
import { resetProject, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { isViewportCovered } from '../viewport-cover.js';
import { IfcSheetFace } from './IfcSheetFace.js';

const setNarrow = (narrow: boolean) => act(() => { useViewerStore.setState({ isMobile: narrow }); });
const face = (ui: HTMLElement) => ui.querySelector('[data-ifcsheet-shell]');
const notice = (ui: HTMLElement) => ui.querySelector('[role="alert"][data-narrow-window]');
const show3d = (ui: HTMLElement) => [...ui.querySelectorAll('[data-narrow-window] button')].find((b) => b.textContent === t('narrowWindow.show3d'));

beforeEach(() => {
  resetProject();
  useViewerStore.setState({ isMobile: false, models: new Map() });
});
afterEach(() => {
  cleanup();
  useViewerStore.setState({ isMobile: false });
});

describe('IfcSheet in a window that became too narrow for it', () => {
  it('says why the face went, and brings the face back when the window is wide again', () => {
    const ui = render(<IfcSheetFace />);
    assert.ok(face(ui), 'the face is up in a wide window');
    assert.equal(notice(ui), null);

    setNarrow(true);
    assert.equal(face(ui), null, 'the face is not laid out in a narrow window');
    assert.ok(notice(ui), 'the notice stands in its place');
    assert.ok((notice(ui)?.textContent ?? '').includes(t('narrowWindow.title')));
    assert.ok((notice(ui)?.textContent ?? '').includes(t('narrowWindow.body')));
    assert.equal(isViewportCovered(), true, 'the 3D view behind the notice holds its rendering');

    setNarrow(false);
    assert.ok(face(ui), 'the face is back');
    assert.equal(notice(ui), null);
  });

  it('says the sheets are kept only when there are sheets', () => {
    const ui = render(<IfcSheetFace />);
    setNarrow(true);
    assert.ok(!(notice(ui)?.textContent ?? '').includes(t('narrowWindow.kept')), 'no project yet: nothing to reassure about');
    act(() => { useProjectStore.setState({ sheets: [{ id: 's', number: 'A-101', name: 'Plans', createdAt: 0 }] }); });
    assert.ok((notice(ui)?.textContent ?? '').includes(t('narrowWindow.kept')));
  });

  it('gives way to the 3D model on request, and asks again the next time the window narrows', () => {
    const ui = render(<IfcSheetFace />);
    setNarrow(true);
    const button = show3d(ui);
    assert.ok(button, 'the button that shows the 3D model');
    click(button);
    assert.equal(notice(ui), null, 'the notice is put away');
    assert.equal(isViewportCovered(), false, 'the 3D view renders again');

    setNarrow(false);
    setNarrow(true);
    assert.ok(notice(ui), 'a new narrow spell is explained again');
  });

  it('leaves a window that was narrow from the start to the engine\'s mobile viewer', () => {
    useViewerStore.setState({ isMobile: true });
    const ui = render(<IfcSheetFace />);
    assert.equal(face(ui), null);
    assert.equal(notice(ui), null, 'no notice over the mobile viewer');
    assert.equal(isViewportCovered(), false);
  });

  // As the app starts on a phone: the store says wide until the layout hook's first effect has measured the window. The
  // walk's first version took that first render for a wide window and put the notice over the phone's 3D viewer (#1174).
  it('leaves a phone to the mobile viewer when the store learns it is narrow only after the first render', () => {
    const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    try {
      const ui = render(<IfcSheetFace />);
      setNarrow(true);
      // A boolean, not the element: node's assert would print a whole DOM node on failure.
      assert.equal(notice(ui) === null, true, 'no notice over the mobile viewer');
      assert.equal(isViewportCovered(), false);
    } finally {
      if (width) Object.defineProperty(window, 'innerWidth', width);
      else Reflect.deleteProperty(window, 'innerWidth');
    }
  });
});
