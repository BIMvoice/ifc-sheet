/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An export says when it is done, with the file's name (the walk of a new user found that a DXF, an issued PDF and a zipped
 * DXF set each saved a file and the app said nothing). The files go through the app's one save path, `downloadBlob`, as every
 * export does; the line is announced and lies in the flow of the face's footer.
 */

import '@/test/setup-dom.js';
import '@/test/download-capture.js';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { cleanup, render } from '@/test/render.js';
import { registerLocale, resolve, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { downloadBlob } from '@/lib/export/download';
import { SAVED_LINE_MS, SAVED_TOGETHER_MS, SavedFileLine } from './SavedFileLine.js';

const line = (ui: HTMLElement) => ui.querySelector('output[data-saved-file-line]');
const save = (name: string) => act(() => downloadBlob(new Blob(['x']), name));

afterEach(() => {
  cleanup();
  setLocale('en');
});

describe('the line that says an export is done', () => {
  it('names the file a DXF export saved, in a polite live region in the flow', () => {
    const ui = render(<SavedFileLine />);
    assert.equal(line(ui)?.textContent, '', 'nothing before a save');
    save('A-101 Floor plans 1.dxf');
    assert.equal(line(ui)?.textContent, 'Saved A-101 Floor plans 1.dxf');
    assert.equal(line(ui)?.getAttribute('aria-live'), 'polite');
    assert.ok(!/\b(absolute|fixed)\b/.test(line(ui)?.className ?? ''), 'in the flow, over nothing');
  });

  it('names the files of one export together, and a later export alone', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const ui = render(<SavedFileLine />);
    save('Issue 1.pdf');
    save('Issue 1 drawing list.csv');
    assert.equal(line(ui)?.textContent, 'Saved 2 files: Issue 1.pdf, Issue 1 drawing list.csv');
    act(() => t.mock.timers.tick(SAVED_TOGETHER_MS + 50));
    save('Issue 2 dxf.zip');
    assert.equal(line(ui)?.textContent, 'Saved Issue 2 dxf.zip');
  });

  it('goes after a while: it says what was just done', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const ui = render(<SavedFileLine />);
    save('A-101 Floor plans 1.dxf');
    act(() => t.mock.timers.tick(SAVED_LINE_MS - 50));
    assert.equal(line(ui)?.textContent, 'Saved A-101 Floor plans 1.dxf', 'still there just before');
    act(() => t.mock.timers.tick(100));
    assert.equal(line(ui)?.textContent, '');
  });

  it('is in Romanian, with its plural', () => {
    registerLocale('ro', ro);
    setLocale('ro');
    assert.equal(resolve('savedFile.line', { count: 1, files: 'A-101.dxf' }), 'S-a salvat A-101.dxf');
    assert.equal(resolve('savedFile.line', { count: 2, files: 'a.pdf, b.csv' }), 'S-au salvat 2 fișiere: a.pdf, b.csv');
    assert.equal(resolve('savedFile.line', { count: 20, files: '…' }), 'S-au salvat 20 de fișiere: …');
  });
});
