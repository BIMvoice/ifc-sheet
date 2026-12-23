/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: several models drawn together (`joinModels`), and what the sheets read of an element by its joined id (`joinedReads`). The
 * models are the hand-written federated pair (`apps/viewer/src/test/fixtures/federated/`), parsed as the engine parses a file, with a
 * small mesh for each of their elements in place of the wasm meshes: what is under test is the ids, not the geometry.
 *
 * The host (the architecture) is NOT at the lowest offset: the structure's ids are moved by 19, the architecture's by 100. So a read
 * that forgets to bring a joined id home (`homeId`) asks the structure's store for the column's joined id, 69, and finds the slab
 * there; and a read that took the host to be the model at offset 0 would read the architecture's walls by the wrong ids.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MeshData } from '@ifc-lite/geometry';
import { homeId, joinModels, partIndexOfId, partOfId, type ModelPart } from './joined-models.js';
import { modelOfStores, openModel } from './model.js';
import { joinedReads } from './set-sheets-joined.js';

const FIXTURES = new URL('../../../apps/viewer/src/test/fixtures/federated/', import.meta.url);
/** Express ids in each file. */
const ARCH = { wallA: 48, wallB: 57, wallC: 64, door: 79 } as const;
const STR = { column: 50, slab: 69 } as const;
const STR_OFFSET = 19;
const ARCH_OFFSET = 100;

/** A small triangle standing for element `expressId`, `x` metres along. */
function mesh(expressId: number, ifcType: string, x: number): MeshData {
  return { expressId, ifcType, positions: new Float32Array([x, 0, 0, x + 1, 0, 0, x, 3, 0]), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), color: [1, 1, 1, 1] };
}

/** `file` parsed as the engine parses it, with one small mesh per element of `elements` (its own express ids). */
async function part(file: string, elements: readonly [number, string][], idOffset: number): Promise<ModelPart> {
  const parsed = await openModel(new Uint8Array(readFileSync(fileURLToPath(new URL(file, FIXTURES)))), { geometry: false, fileName: file });
  const meshes = elements.map(([id, type], i) => mesh(id, type, i));
  return { model: modelOfStores(parsed.dataStore, meshes, undefined, { fileName: file }), name: file, idOffset };
}

describe('two models joined, the host not at the lowest offset (#994)', () => {
  let arch: ModelPart;
  let str: ModelPart;
  beforeAll(async () => {
    arch = await part('arch.ifc', [[ARCH.wallA, 'IfcWall'], [ARCH.wallB, 'IfcWall'], [ARCH.wallC, 'IfcWall'], [ARCH.door, 'IfcDoor']], ARCH_OFFSET);
    str = await part('str.ifc', [[STR.column, 'IfcColumn'], [STR.slab, 'IfcSlab']], STR_OFFSET);
  }, 120_000);

  it('joins the models by offset, each mesh under its joined id and its model index, the host\'s store the whole\'s', () => {
    const joined = joinModels(arch, [str]);
    expect(joined.parts.map((p) => p.name)).toEqual(['str.ifc', 'arch.ifc']);
    expect(joined.host).toBe(arch);
    expect(joined.whole.dataStore).toBe(arch.model.dataStore);
    const byId = new Map(joined.whole.meshes.map((m) => [m.expressId, m]));
    expect(byId.get(STR_OFFSET + STR.column)?.modelIndex).toBe(0);
    expect(byId.get(ARCH_OFFSET + ARCH.wallA)?.modelIndex).toBe(1);
    expect(byId.has(STR.column)).toBe(false);
  });

  it('refuses two models whose ids overlap once moved', () => {
    // The structure's largest id, 69, moved by 19, reaches 88: past an offset of 80.
    expect(() => joinModels({ ...arch, idOffset: 80 }, [str])).toThrow(/overlap/);
  });

  it('finds the model of a joined id: the last whose offset is not above it', () => {
    const { parts } = joinModels(arch, [str]);
    expect(partIndexOfId(parts, STR_OFFSET + STR.column)).toBe(0);
    expect(partIndexOfId(parts, STR_OFFSET)).toBe(0);
    expect(partIndexOfId(parts, ARCH_OFFSET + ARCH.wallA)).toBe(1);
    expect(partIndexOfId(parts, ARCH_OFFSET)).toBe(1);
    expect(partIndexOfId(parts, STR_OFFSET - 1)).toBe(-1);
    expect(partOfId(parts, STR_OFFSET - 1)).toBeUndefined();
    expect(homeId(str, STR_OFFSET + STR.column)).toBe(STR.column);
  });

  it('reads the structure\'s column by its joined id in the structure\'s own store, by its own id', () => {
    const reads = joinedReads(joinModels(arch, [str]), undefined);
    const column = STR_OFFSET + STR.column;
    // Not the slab, which is what the structure's store holds under 69, the column's joined id.
    expect(column).toBe(STR.slab);
    expect(reads.globalIdOf(column)).toBe('2fedStrColumn000000010');
    expect(reads.dxf.nameOf(column)).toBe('Column C1');
    expect(reads.dxf.layerKeyOf(column)).toBe('COLUMN-C1');
    expect(reads.dxf.curtainPanelOf(column)).toBe(false);
  });

  it('reads the host\'s own elements by their joined ids in the host\'s store, the host at offset 100', () => {
    const reads = joinedReads(joinModels(arch, [str]), undefined);
    expect(reads.globalIdOf(ARCH_OFFSET + ARCH.wallA)).toBe('2fedArchWallA000000010');
    expect(reads.dxf.nameOf(ARCH_OFFSET + ARCH.door)).toBe('Door 1');
    // An id below every model's belongs to none: nothing is read, not some host entity.
    expect(reads.globalIdOf(STR_OFFSET - 1)).toBeUndefined();
    expect(reads.dxf.nameOf(STR_OFFSET - 1)).toBeUndefined();
  });

  it('reads what a discipline plan asks of an element in the element\'s own model', () => {
    const reads = joinedReads(joinModels(arch, [str]), undefined);
    expect(reads.factsOf(STR_OFFSET + STR.column)?.className).toBe('IFCCOLUMN');
    expect(reads.factsOf(STR_OFFSET + STR.slab)?.className).toBe('IFCSLAB');
    expect(reads.factsOf(ARCH_OFFSET + ARCH.wallA)?.className).toBe('IFCWALL');
    expect(reads.factsOf(ARCH_OFFSET + ARCH.wallA)?.storeyElevation).toBe(arch.model.storeys[0].elevation);
    expect(reads.factsOf(STR_OFFSET - 1)).toBeNull();
  });
});

describe('the sites of models joined: all of them, as the app cuts them, and the same ground twice only once (#1186)', () => {
  /** An id for the site in each file, below the next model's offset once moved. */
  const SITE = { arch: 40, str: 20 } as const;

  it('takes the site of the only model that has one, under its joined id', async () => {
    const withSite = await part('arch.ifc', [[ARCH.wallA, 'IfcWall'], [SITE.arch, 'IfcSite']], ARCH_OFFSET);
    const without = await part('str.ifc', [[STR.column, 'IfcColumn']], STR_OFFSET);
    expect(joinModels(withSite, [without]).site.map((m) => m.expressId)).toEqual([ARCH_OFFSET + SITE.arch]);
  }, 120_000);

  it('of two models with different ground (a plot and a landscape model), takes both: neither is dropped', async () => {
    // The architecture's site stands 1 m along (its second element), the structure's at 0: two grounds.
    const archSite = await part('arch.ifc', [[ARCH.wallA, 'IfcWall'], [SITE.arch, 'IfcSite']], ARCH_OFFSET);
    const strSite = await part('str.ifc', [[SITE.str, 'IfcSite'], [STR.column, 'IfcColumn']], STR_OFFSET);
    expect(joinModels(archSite, [strSite]).site.map((m) => m.expressId)).toEqual([STR_OFFSET + SITE.str, ARCH_OFFSET + SITE.arch]);
  }, 120_000);

  it('of two models that both carry the same ground, takes it once: it is not cut twice', async () => {
    // Both sites stand 1 m along, vertex for vertex: one ground exported by both models.
    const archSite = await part('arch.ifc', [[ARCH.wallA, 'IfcWall'], [SITE.arch, 'IfcSite']], ARCH_OFFSET);
    const strSite = await part('str.ifc', [[STR.column, 'IfcColumn'], [SITE.str, 'IfcSite']], STR_OFFSET);
    const joined = joinModels(archSite, [strSite]);
    expect(joined.site.map((m) => m.expressId)).toEqual([STR_OFFSET + SITE.str]);
    // Both are still among the meshes drawn as the model; only the cut beside the building takes one.
    expect(joined.whole.meshes.filter((m) => m.ifcType === 'IfcSite').length).toBe(2);
  }, 120_000);

  it('is empty when no model has a site', async () => {
    const archOnly = await part('arch.ifc', [[ARCH.wallA, 'IfcWall']], ARCH_OFFSET);
    const strOnly = await part('str.ifc', [[STR.column, 'IfcColumn']], STR_OFFSET);
    expect(joinModels(archOnly, [strOnly]).site).toEqual([]);
  }, 120_000);
});
