/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A file that opened cut off or damaged is said to be, in the app's language, until it is put away or opened whole. */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { contiguousSourceBytes, type IfcDataStore } from '@ifc-lite/parser';
import { Toaster } from '@/components/ui/toast';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { cleanup, render } from '@/test/render.js';
import { noticeDamagedFile } from './damagedFileNotice.js';

const WHOLE = 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n#1=IFCWALL($);\n#2=IFCWALL($);\nENDSEC;\nEND-ISO-10303-21;\n';
const store = (text: string, malformedRecordCount = 0) =>
  ({ entityCount: 1, source: contiguousSourceBytes(new TextEncoder().encode(text)), malformedRecordCount }) as unknown as IfcDataStore;
const CUT = WHOLE.slice(0, WHOLE.indexOf('#2=') + 6);

let root: HTMLElement;
const shown = () => root.querySelector('[role="alert"]')?.textContent ?? '';
beforeEach(() => { root = render(<Toaster />); });
afterEach(() => {
  act(() => { noticeDamagedFile('house.ifc', null); });
  setLocale('en');
  cleanup();
});

describe('the notice of a damaged file', () => {
  it('says a cut-off file is, once, and goes when the file opens whole', () => {
    act(() => { noticeDamagedFile('house.ifc', store(CUT)); noticeDamagedFile('house.ifc', store(CUT)); });
    assert.ok(shown().startsWith('house.ifc looks cut off, so the drawings may be incomplete; export it again.'), shown());
    assert.equal(root.querySelectorAll('[data-toast-seq]').length, 1);
    act(() => noticeDamagedFile('house.ifc', store(WHOLE)));
    assert.equal(shown(), '');
  });

  it('says it in Romanian', () => {
    registerLocale('ro', ro);
    setLocale('ro');
    act(() => noticeDamagedFile('house.ifc', store(CUT)));
    assert.ok(shown().startsWith('„house.ifc” pare trunchiat, deci desenele pot fi incomplete; exportați-l din nou.'), shown());
  });

  it('says a file with a record that could not be read is damaged, and nothing of a whole one or of a model with no source', () => {
    act(() => noticeDamagedFile('house.ifc', store(WHOLE, 1)));
    assert.match(shown(), /^house\.ifc looks damaged \(part of it could not be read\)/);
    act(() => noticeDamagedFile('house.ifc', { entityCount: 3 } as unknown as IfcDataStore));
    assert.equal(shown(), '');
  });
});
