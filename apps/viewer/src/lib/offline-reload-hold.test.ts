/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A tab that runs from its offline files is never reloaded by the version-skew recoveries (#993). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handlePreloadError, type ChunkSkewDeps, type VitePreloadErrorEvent } from './chunk-version-skew.js';
import { recoverFromWorkerScriptSkew } from './wasm-version-skew.js';

describe('the offline reload hold', () => {
  for (const held of [true, false]) {
    it(held ? 'holds both recoveries back' : 'leaves an online tab\'s recoveries as they were', () => {
      let reloads = 0;
      const deps: ChunkSkewDeps = {
        now: () => 1,
        reload: () => { reloads += 1; },
        hasRecentReload: () => false,
        rememberReload: () => true,
        holdReload: () => held,
        markReloadPending: () => {},
      };
      const event = { payload: new Error('Failed to fetch dynamically imported module: /assets/a.js'), preventDefault() {} } as unknown as VitePreloadErrorEvent;
      assert.equal(handlePreloadError(event, deps), held ? 'surfaced' : 'reloaded');
      assert.equal(recoverFromWorkerScriptSkew(deps), !held);
      assert.equal(reloads, held ? 0 : 2);
    });
  }
});
