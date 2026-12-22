/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A vitest `globalSetup`: one temp folder per run, removed when the run ends, pass or fail.
 * It runs in the main process before the workers are started, and vitest builds their environment from
 * `process.env`, so `tmpdir()` in the tests (and in the processes they spawn) lands inside the folder.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAMES = ['TMPDIR', 'TMP', 'TEMP'] as const;

export default function setup(): () => void {
  const before = NAMES.map((name) => [name, process.env[name]] as const);
  const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-vitest-'));
  for (const name of NAMES) process.env[name] = dir;
  return () => {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  };
}
