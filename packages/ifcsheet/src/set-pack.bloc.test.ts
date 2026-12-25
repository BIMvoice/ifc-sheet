/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * `ifcsheet build --per-sheet fit` on bloc-p4: four annotated plans at 1:100 measure 322 by 251 mm each with their dimension strings,
 * marks and titles, so A1 (821 by 524 mm to draw in) holds them two by two. No paper is stepped up and no drafting fault appears.
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { run } from './cli.js';

const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the drawings per sheet test: ${missing}`);

describe.skipIf(missing !== null)('as many annotated drawings to a sheet as fit, on bloc-p4', () => {
  it('draws the set on four sheets instead of six, with no drafting fault', async () => {
    const checked = async (...args: string[]) => {
      let out = '', err = '';
      expect(await run(['check-drawings', BLOC, '--annotate', '--json', ...args], { stdout: (s) => { out += s; }, stderr: (s) => { err += s; } }), err).toBe(0);
      return JSON.parse(out) as { sheets: number; faults: unknown[] };
    };
    const [two, fit] = [await checked(), await checked('--per-sheet', 'fit')];
    expect([two.sheets, fit.sheets]).toEqual([6, 4]);
    expect(fit.faults).toEqual([]);
  }, 300_000);
});
