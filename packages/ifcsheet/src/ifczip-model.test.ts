/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An .ifczip is read as the model it holds, as the app opens one. `ifcsheet build` refused it ("could not be read: it holds no IFC
 * data"), and the annotated copy could not be written from one.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildAnnotatedIfc } from './annotated-ifc.js';
import { openModel } from './headless.js';

const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const BUILDING = new Uint8Array(readFileSync(fileURLToPath(new URL('./__fixtures__/one-building.ifc', import.meta.url))));
const ANNOTATED = new Uint8Array(readFileSync(fileURLToPath(new URL('./__fixtures__/annotated-2x3.ifc', import.meta.url))));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the .ifczip model tests: ${missing}`);

/** The model in a zip, beside a note and a picture, as an exporter packs one. */
const zipped = (ifc: Uint8Array, name = 'model.ifc') => zipSync({ [name]: ifc, 'readme.txt': strToU8('exported'), 'textures/wood.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });

describe.skipIf(missing !== null)('an .ifczip is read as the model it holds', () => {
  it('opens with the storeys, meshes and extent of the model inside', async () => {
    const plain = await openModel(BUILDING);
    const fromZip = await openModel(zipped(BUILDING));
    expect(plain.storeys.length).toBeGreaterThan(0);
    expect(fromZip.storeys).toEqual(plain.storeys);
    expect(fromZip.meshes.length).toBe(plain.meshes.length);
    expect(fromZip.extent).toEqual(plain.extent);
  }, 120_000);

  it('writes the annotated copy of the model inside', async () => {
    const view = { viewId: 'v1', name: 'Level 1', scale: 50, storeyGlobalIds: ['0storey000000000000000'], curves: [{ type: 'polyline' as const, points: [{ x: 2, y: 3 }, { x: 2, y: 4 }] }], texts: [] };
    const plain = await buildAnnotatedIfc({ source: ANNOTATED, views: [view] });
    const fromZip = await buildAnnotatedIfc({ source: zipped(ANNOTATED, 'annotated.ifc'), views: [view] });
    expect(new TextDecoder().decode(fromZip.bytes)).toBe(new TextDecoder().decode(plain.bytes));
  });

  describe.skipIf(!existsSync(BIN))('ifcsheet build', () => {
    const build = (bytes: Uint8Array) => {
      const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-ifczip-'));
      try {
        const file = join(dir, 'model.ifczip');
        writeFileSync(file, bytes);
        const r = spawnSync(process.execPath, [BIN, 'build', file, '--out', join(dir, 'a.pdf')], { encoding: 'utf8', maxBuffer: 1 << 26 });
        return { code: r.status, out: r.stdout, err: r.stderr, pdf: existsSync(join(dir, 'a.pdf')) };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };

    it('prints the set of the model inside, with exit 0, where it said the file held no IFC data', () => {
      const r = build(zipped(BUILDING));
      expect(r.err).not.toContain('holds no IFC data');
      expect(r.code).toBe(0);
      expect(r.out).toMatch(/a\.pdf: \d+ sheets? /);
      expect(r.pdf).toBe(true);
    }, 180_000);

    it('says in one line that a zip with no model in it has nothing to read, with no stack trace', () => {
      const r = build(zipSync({ 'readme.txt': strToU8('no model here') }));
      expect(r.code).toBe(1);
      expect(r.err).toContain('contains no .ifc/.ifcxml entry');
      expect(r.err).not.toMatch(/^\s+at /m);
    }, 60_000);
  });
});
