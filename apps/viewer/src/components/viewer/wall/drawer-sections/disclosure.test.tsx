/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, click, render } from '@/test/render.js';
import { resetProject, setPermitPack, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import type { PermitPack } from '@/project/project-store';
import { reloadSectionChoices, resetSectionChoices } from '../card-section-state';
import { DrawerSections } from './DrawerSections';
import type { DrawerContext } from './types';

/**
 * Every titled body section of the project drawer is the same disclosure (#945): a heading button with `aria-expanded`, a panel it
 * hides, the choice kept across a remount and a reload, and the facts of a costly section read only while it is open.
 */

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const context: DrawerContext = { go: () => {}, onClose: () => {}, extent: HOUSE };
const LEVELS = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];

beforeEach(() => {
  resetProject();
  resetSectionChoices();
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
  startDrawingSet(null, HOUSE);
});
afterEach(() => cleanup());

/** The root of each section of the body slot, with the heading button that opens it. */
function bodySections(ui: HTMLElement): { root: Element; button: HTMLButtonElement; name: string }[] {
  return [...ui.children].map((root) => {
    const button = root.querySelector<HTMLButtonElement>('h3 > button[aria-expanded]');
    assert.ok(button, `a body section has a disclosure heading: ${root.outerHTML.slice(0, 120)}`);
    return { root, button, name: (button.textContent ?? '').replace('▸', '').trim() };
  });
}

const panelOf = (ui: HTMLElement, button: HTMLButtonElement): HTMLElement | null => {
  const id = button.getAttribute('aria-controls');
  return id ? ui.ownerDocument.getElementById(id) : null;
};
const hidden = (el: HTMLElement | null): boolean => el === null || Boolean(el.hidden) || el.hasAttribute('hidden');

/** What the drawer opened before it had disclosures everywhere: the forms were closed, the lists open. */
const CLOSED_BY_DEFAULT = /numbering|units|title block|materials|tag|classification|template|lacks|ready/i;

const mountAll = (): HTMLElement => render(<div><DrawerSections slot="body" context={context} /></div>).firstElementChild as HTMLElement;

describe('the project drawer sections are one disclosure (#945)', () => {
  for (const pack of [null, 'germany', 'norway'] as (PermitPack | null)[]) {
    it(`every titled body section has a disclosure, toggles, and keeps the choice (permit pack ${pack ?? 'none'})`, () => {
      if (pack) setPermitPack(pack);
      let ui = mountAll();
      const before = bodySections(ui);
      assert.ok(before.length >= 12, `the drawer shows its sections (${before.length})`);
      // The issue's own examples are among them, with the same control as the ones that had it.
      const names = before.map((s) => s.name.toLowerCase());
      for (const wanted of ['sheets', 'drawing standard', 'opening']) assert.ok(names.some((n) => n.includes(wanted)), `a "${wanted}" section`);
      for (const s of before) {
        const open = s.button.getAttribute('aria-expanded') === 'true';
        assert.equal(open, !CLOSED_BY_DEFAULT.test(s.name), `${s.name}: default state`);
        assert.equal(hidden(panelOf(ui, s.button)), !open, `${s.name}: panel follows the state`);
      }
      const states = before.map((s) => s.button.getAttribute('aria-expanded'));
      for (const s of before) click(s.button);
      const toggled = bodySections(ui);
      toggled.forEach((s, i) => {
        assert.notEqual(s.button.getAttribute('aria-expanded'), states[i], `${s.name}: toggled`);
        assert.equal(hidden(panelOf(ui, s.button)), s.button.getAttribute('aria-expanded') !== 'true', `${s.name}: panel follows the toggle`);
      });
      cleanup();
      ui = mountAll();
      bodySections(ui).forEach((s, i) => assert.equal(s.button.getAttribute('aria-expanded'), toggled[i].button.getAttribute('aria-expanded'), `${s.name}: kept on remount`));
      cleanup();
      reloadSectionChoices();
      ui = mountAll();
      bodySections(ui).forEach((s, i) => assert.equal(s.button.getAttribute('aria-expanded'), toggled[i].button.getAttribute('aria-expanded'), `${s.name}: kept after reload`));
    });
  }

  it('reads the readiness facts only while that section is open', () => {
    const ui = mountAll();
    const ready = bodySections(ui).find((s) => /lacks|ready/i.test(s.name));
    assert.ok(ready, 'the readiness section');
        assert.equal(panelOf(ui, ready.button), null, 'nothing of it mounted while closed');
    click(ready.button);
    assert.ok(panelOf(ui, ready.button), 'mounted once opened');
    click(ready.button);
    assert.equal(panelOf(ui, ready.button), null, 'unmounted again when closed');
  });

  it('keeps the opening-symbols select named and findable while the section is open', () => {
    const ui = mountAll();
    const select = ui.querySelector('select[data-opening-lines]');
    assert.ok(select, 'the select');
    assert.ok(select.getAttribute('aria-label'), 'with an accessible name');
  });
});
