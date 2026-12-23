/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The scan's count of records it could not read reaches the parsed store, and the store the app rebuilds from its worker's message. */

import { expect, it, vi } from 'vitest';
import { IfcParser } from '../src/index.js';
import { fromTransport, toTransport } from '../src/data-store-transport.js';

const WHOLE = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('0000000000000000000001',$,'P',$,$,$,$,$,$);\n#2=IFCCARTESIANPOINT((0.,0.));\n#3=IFCCARTESIANPOINT((1.,0.));\nENDSEC;\nEND-ISO-10303-21;\n";

it.each([
  ['a whole file', WHOLE, 0],
  ['a file with a record that lost its end', WHOLE.replace('((0.,0.));', '((0.,0.))x'), 1],
])('%s', async (_, text, count) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    const bytes = new TextEncoder().encode(text);
    const store = await new IfcParser().parseColumnar(bytes.slice().buffer);
    expect(store.malformedRecordCount).toBe(count);
    expect(fromTransport(toTransport(store).payload, bytes).malformedRecordCount).toBe(count);
  } finally {
    warn.mockRestore();
  }
});
