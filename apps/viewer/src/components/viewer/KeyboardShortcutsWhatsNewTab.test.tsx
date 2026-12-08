/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The What's New tab lists IfcSheet's own changes by week, newest first, with the newest week open, and it reads the
 * committed file that the user guide's /docs/whats-new/ page reads too. English and Romanian.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, click, render } from '@/test/render.js';
import { checkCatalogue } from '@/i18n/catalogue-problems';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { WHATS_NEW, type WhatsNewData } from '@/whats-new/data';
import { WhatsNewTab } from './KeyboardShortcutsWhatsNewTab.js';

const DATA: WhatsNewData = {
  since: '2026-11-01',
  weeks: [
    { week: '2026-W49', monday: '2026-11-30', items: [
      { number: 1015, date: '2026-12-02', title: 'Revision clouds: one round changes that lie together', category: 'Drawings' },
      { number: 1033, date: '2026-12-03', title: 'Add a drawing on a new sheet no longer does nothing', category: 'Fixed' },
    ] },
    { week: '2026-W48', monday: '2026-11-23', items: [
      { number: 947, date: '2026-11-24', title: 'MCP prints a book: ifcsheet_export_pdf takes book', category: 'Engine/CLI' },
    ] },
  ],
};

beforeEach(() => {
  registerLocale('ro', checkCatalogue(ro).catalogue);
  setLocale('en');
});
afterEach(() => {
  cleanup();
  act(() => setLocale('en'));
});

describe("What's New tab", () => {
  it('opens the newest week and lists its changes; an older week opens on a click', () => {
    const root = render(<WhatsNewTab data={DATA} />);
    const text = () => root.textContent ?? '';
    assert.match(text(), /Week of 2026-11-30/);
    assert.match(text(), /Revision clouds: one round changes that lie together/);
    assert.match(text(), /no longer does nothing/);
    assert.ok(!text().includes('ifcsheet_export_pdf'), 'an older week starts closed');
    const older = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('2026-11-23'));
    assert.ok(older);
    click(older);
    assert.match(text(), /ifcsheet_export_pdf/);
  });

  it('links to the same list in the user guide', () => {
    const root = render(<WhatsNewTab data={DATA} />);
    assert.equal(root.querySelector('a')?.getAttribute('href'), '/docs/whats-new/');
  });

  it('says so when the file lists nothing', () => {
    const root = render(<WhatsNewTab data={{ since: '2026-11-01', weeks: [] }} />);
    assert.match(root.textContent ?? '', /No changes are listed yet/);
  });

  it('reads Romanian', () => {
    act(() => setLocale('ro'));
    const root = render(<WhatsNewTab data={DATA} />);
    assert.match(root.textContent ?? '', /Săptămâna din 2026-11-30/);
    assert.match(root.textContent ?? '', /2 schimbări/);
  });

  it('shows the committed file by default: the newest week of the real list', () => {
    const root = render(<WhatsNewTab />);
    assert.ok(WHATS_NEW.weeks.length > 0, 'changes.json is empty: run pnpm whats-new:generate');
    assert.ok((root.textContent ?? '').includes(WHATS_NEW.weeks[0].items[0].title));
  });
});
