/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Which files of a build are kept for offline use (#993). */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { precacheList } from './precache-list.js';

const none = new Map<string, string[]>();

describe('precacheList', () => {
  it('keeps the app, its engine, workers and fonts', () => {
    const files = ['assets/main-a.js', 'assets/ifc-lite_bg-a.wasm', 'assets/parser.worker-a.js', 'fonts/Inter-Bold.ttf', 'manifest.json', 'samples/bloc-p4.ifc'];
    assert.deepEqual(precacheList(files, none), [...files].sort());
  });

  it('leaves out what is of no use without internet, sign-in pages, maps and the worker itself', () => {
    assert.deepEqual(precacheList(['sw.js', 'index.html', 'oauth/bcf/callback.html', 'cesium/Assets/a.json', 'assets/main-a.js.map', 'assets/esbuild-a.wasm', 'assets/maplibre-gl-worker-a.js', 'assets/McpLanding-a.js', 'laz-probe.html'], none), []);
  });

  it('keeps an online-only chunk that a kept one cannot load without, and what that one needs', () => {
    const graph = new Map([['assets/main-a.js', ['assets/three-a.js']], ['assets/three-a.js', ['assets/maplibre-gl-a.js']]]);
    assert.deepEqual(precacheList(['assets/main-a.js', 'assets/three-a.js', 'assets/maplibre-gl-a.js'], graph), ['assets/main-a.js', 'assets/maplibre-gl-a.js', 'assets/three-a.js']);
  });
});
