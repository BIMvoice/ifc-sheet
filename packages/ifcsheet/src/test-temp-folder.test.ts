/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename } from 'node:path';
import { expect, it } from 'vitest';

it('tests write their temp files in the folder of this run, which the global setup removes (vitest.config.ts)', () => {
  expect(basename(tmpdir())).toMatch(/^ifcsheet-vitest-/);
  expect(existsSync(tmpdir())).toBe(true);
});
