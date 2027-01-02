/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The API snapshot follows the packages it names, private or not: with every package private, `--update` had emptied it. */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-api-surface.mjs');
let root;
const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
const run = (...args) => { const r = spawnSync(process.execPath, [SCRIPT, '--root', root, ...args], { encoding: 'utf8' }); return { status: r.status, said: r.stdout + r.stderr }; };
const snapshot = () => JSON.parse(readFileSync(join(root, 'scripts/api-surface.json'), 'utf8'));
const pack = (dir, name, types, isPrivate = true) => {
  put(`packages/${dir}/package.json`, JSON.stringify({ name, private: isPrivate, types: './dist/index.d.ts' }));
  put(`packages/${dir}/dist/index.d.ts`, types);
};

describe('the API snapshot of private packages', () => {
  before(() => {
    root = mkdtempSync(join(tmpdir(), 'api-surface-'));
    pack('core', '@x/core', 'export declare function read(): void;\n');
    pack('helper', '@x/helper', 'export declare const fixture: number;\n');
    pack('open', '@x/open', 'export declare const shared: number;\n', false);
    put('scripts/api-surface.json', JSON.stringify({ '@x/core': [] }));
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it('updates a private package it names, adds a published one, and leaves a private one it does not name', () => {
    assert.equal(run('--update').status, 0);
    assert.deepEqual(snapshot(), { '@x/core': ['read: function'], '@x/open': ['shared: const'] });
    assert.equal(run().status, 0);
  });

  it('fails when a private package it names loses an export', () => {
    pack('core', '@x/core', 'export declare function write(): void;\n');
    const { status, said } = run();
    assert.equal(status, 1);
    assert.match(said, /- read: function/);
    assert.match(said, /\+ write: function/);
  });

  it('fails when a package it names is gone', () => {
    rmSync(join(root, 'packages/core'), { recursive: true });
    const { status, said } = run();
    assert.equal(status, 1);
    assert.match(said, /@x\/core: export surface gone/);
  });
});
