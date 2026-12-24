/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An .ifczip is read as the model it holds, as the app opens one. `ifcsheet build` refused it ("could not be read: it holds no IFC
 * data"), and the annotated copy could not be written from one. A zip with no single whole model in it is refused in one sentence.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterAll, describe, expect, it } from 'vitest';
import { buildAnnotatedIfc } from './annotated-ifc.js';
import { EXIT, run } from './cli.js';
import { openModel } from './headless.js';

const BUILDING = new Uint8Array(readFileSync(fileURLToPath(new URL('./__fixtures__/wall-joins.ifc', import.meta.url))));
const ANNOTATED = new Uint8Array(readFileSync(fileURLToPath(new URL('./__fixtures__/annotated-2x3.ifc', import.meta.url))));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the .ifczip model tests: ${missing}`);

const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-ifczip-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function ran(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(argv, { stdout: (text) => void (out += text), stderr: (text) => void (err += text) });
  return { code, out, err };
}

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
    // The new entities get new GlobalIds in each run.
    const text = (b: Uint8Array) => new TextDecoder().decode(b).replace(/(=IFC\w+\()'[0-9A-Za-z_$]{22}'/g, "$1'id'");
    expect(text(fromZip.bytes)).toBe(text(plain.bytes));
  });

  it('prints the set and the handover package, with the zip in it as an .ifczip, where it said the file held no IFC data', async () => {
    const file = join(dir, 'model.ifczip');
    writeFileSync(file, zipped(BUILDING));
    const { code, out } = await ran(['build', file, '--out', join(dir, 'a.pdf'), '--handover', join(dir, 'h.zip')]);
    expect(code).toBe(EXIT.ok);
    expect(out).toMatch(/a\.pdf: \d+ sheets? /);
    expect(existsSync(join(dir, 'a.pdf'))).toBe(true);
    const names = Object.keys(unzipSync(new Uint8Array(readFileSync(join(dir, 'h.zip')))));
    expect(names.filter((n) => /\.ifc/i.test(n))).toEqual([expect.stringMatching(/model\.ifczip$/)]);
  }, 180_000);

  it('says of the model inside what it says of a plain file, each once: cut off, and no storeys', async () => {
    const walls = readFileSync(fileURLToPath(new URL('./__fixtures__/walls-no-storey.ifc', import.meta.url)), 'utf8');
    const file = join(dir, 'cut.ifczip');
    writeFileSync(file, zipped(strToU8(walls.slice(0, walls.lastIndexOf('ENDSEC;')))));
    const { code, err } = await ran(['build', file, '--out', join(dir, 'cut.pdf')]);
    expect(err).toBe(`ifcsheet: ${file} looks cut off, so the drawings may be incomplete; export it again.\n`
      + 'ifcsheet: The model has no storeys: one plan is cut at mid-height (1.5 m above its lowest point).\n');
    expect(code).toBe(EXIT.ok);
  }, 120_000);
});

/** The model's text with one byte changed inside the compressed data. */
function flipped(zip: Uint8Array): Uint8Array {
  const copy = zip.slice();
  copy[Math.floor(copy.length / 3)] ^= 0x10;
  return copy;
}

const DAMAGED = 'This .ifcZIP archive is damaged or cut off, so the model in it could not be read.';
const REFUSED: [string, () => Uint8Array, string][] = [
  ['no model in it', () => zipSync({ 'readme.txt': strToU8('no model here') }), 'This .ifcZIP archive contains no .ifc/.ifcxml entry — nothing to parse.'],
  ['two models in it', () => zipSync({ 'a.ifc': BUILDING, 'b.ifc': BUILDING }), 'This .ifcZIP archive contains 2 model files (a.ifc, b.ifc) — expected exactly one.'],
  ['its end cut off', () => zipped(BUILDING).slice(0, -40), DAMAGED],
  ['only its first ten bytes', () => zipped(BUILDING).slice(0, 10), DAMAGED],
  ['one byte changed', () => flipped(zipSync({ 'model.ifc': BUILDING })), DAMAGED],
];

describe('an .ifczip that cannot be read is refused in one plain sentence', () => {
  for (const [what, make, sentence] of REFUSED) {
    for (const command of ['build', 'check', 'rooms', 'check-drawings']) {
      it(`${command}: ${what}`, async () => {
        const file = join(dir, 'model.ifczip');
        writeFileSync(file, make());
        const { code, err } = await ran([command, file, ...(command === 'build' ? ['--out', join(dir, 'o.pdf')] : [])]);
        expect(err).toBe(`ifcsheet: ${command} of model.ifczip failed: ${sentence}\n`);
        expect(code).toBe(EXIT.failed);
      });
    }
  }

  it('a small zip that unpacks past the limit is refused before the model is read', async () => {
    const bomb = zipSync({ 'model.ifc': new Uint8Array(20 * 1024 * 1024) });
    expect(bomb.byteLength).toBeLessThan(100 * 1024);
    await expect(openModel(bomb, { maxModelBytes: 5 * 1024 * 1024 })).rejects.toThrow('declares an uncompressed size of 20.0 MiB, over the 5.0 MiB limit');
  });
});
