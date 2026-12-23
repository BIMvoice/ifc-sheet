/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A model whose storeys hold nothing drawn, or that has no storey, is framed on what it draws and gets the set the app gives it:
 * one plan cut at mid-height (`draftSet.note.noStoreys`). The engine framed only what storeys contain, so such a model had no
 * extent and `ifcsheet build` refused it as having "no geometry": 44 of the models the night run tried, from files of one
 * element to a site of ten buildings with no storeys.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet } from './index.js';
import { openModel } from './headless.js';

const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const WALLS = fileURLToPath(new URL('./__fixtures__/walls-no-storey.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the storey-less model tests: ${missing}`);

const text = readFileSync(WALLS, 'utf8');
/** The same two walls contained nowhere: no spatial structure holds them. */
const loose = text.replace(/^#96=IFCRELCONTAINEDINSPATIALSTRUCTURE.*\n/m, '');
const bytes = (ifc: string) => new TextEncoder().encode(ifc);

describe.skipIf(missing !== null)('a model with no storey is drawn', () => {
  it('two walls in a building with no storey frame the extent, and the set has one plan cut at mid-height', async () => {
    const model = await openModel(bytes(text));
    expect(model.storeys).toEqual([]);
    expect(new Set(model.buildingMeshes.map((m) => m.expressId)).size).toBe(2);
    const extent = model.extent!;
    expect(extent).not.toBeNull();
    // 6 m by 4 m on plan, 3 m high (Y up).
    expect(extent.max.y - extent.min.y).toBeCloseTo(3, 1);
    expect(Math.max(extent.max.x - extent.min.x, extent.max.z - extent.min.z)).toBeCloseTo(6, 1);
    expect(Math.min(extent.max.x - extent.min.x, extent.max.z - extent.min.z)).toBeCloseTo(4, 1);
    const set = generateDefaultSet(model)!;
    expect(set).not.toBeNull();
    expect(set.document.views.filter((v) => v.kind === 'plan')).toHaveLength(1);
    expect(set.notes).toContainEqual({ key: 'draftSet.note.noStoreys', params: { height: 1.5 } });
    expect(set.document.sheets.length).toBeGreaterThan(0);
  }, 120_000);

  it('the same walls contained nowhere are framed too', async () => {
    expect(loose).not.toContain('IFCRELCONTAINEDINSPATIALSTRUCTURE');
    const model = await openModel(bytes(loose));
    expect(new Set(model.buildingMeshes.map((m) => m.expressId)).size).toBe(2);
    expect(generateDefaultSet(model)).not.toBeNull();
  }, 120_000);

  it.skipIf(!existsSync(BIN))('ifcsheet build prints its set, with exit 0, where it said the model had no geometry', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-storeyless-'));
    try {
      const file = join(dir, 'walls.ifc');
      writeFileSync(file, text);
      const r = spawnSync(process.execPath, [BIN, 'build', file, '--out', join(dir, 'a.pdf')], { encoding: 'utf8', maxBuffer: 1 << 26 });
      expect(r.stderr).not.toContain('has no geometry');
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/a\.pdf: \d+ sheets? \(Walls, no storey\)/);
      expect(existsSync(join(dir, 'a.pdf'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
