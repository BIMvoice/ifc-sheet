/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Files a test builds from and reads back: a copy of an IFC with a name changed, and a DXF that was written. */

import { readFileSync, writeFileSync } from 'node:fs';

/** Writes `from` to `to` with `name` changed to `next`; throws when the model does not hold the name, so the copy is never the original. */
export function copyRenamed(from: string, to: string, name: string, next: string): void {
  const parts = readFileSync(from, 'latin1').split(name);
  if (parts.length < 2) throw new Error(`${from} does not hold "${name}"`);
  writeFileSync(to, parts.join(next), 'latin1');
}

/** A written DXF, as text. */
export const writtenDxf = (path: string): string => readFileSync(path, 'latin1');
