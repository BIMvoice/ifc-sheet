/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One ground line for the app and the engine on a model without terrain (AC20-FZK-Haus): the south elevation stands on a
 * single heavy line at the ground storey, the same segment in the app's drawing and the engine's (`drawingWithGround`).
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { GeometryResult } from '@ifc-lite/geometry';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { generateDefaultSet, groundLevelY } from '@bimvoice/ifcsheet';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';
import type { ProjectLevel, ProjectView } from './types';

const IFC = new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const MM = 1e-3;

describe('the ground line of a model without terrain is the app\'s and the engine\'s', () => {
  let l: { geometry: GeometryResult; model: OpenedModel; levels: readonly ProjectLevel[] } | null = null;
  before(async () => {
    const geometry = await meshFile(IFC);
    if (!geometry) return;
    const model = await openModel(new Uint8Array(readFileSync(IFC)));
    l = { geometry, model, levels: generateDefaultSet(model)?.levels ?? [] };
  });

  it('the south elevation: one heavy line at the ground storey, the same in both', async (t) => {
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view: ProjectView = { id: 'elev', name: 'south', kind: 'elevation', direction: 'south', createdAt: 0, planeOffset: l.model.extent!.max.z };
    const app = await viewDrawing(view, l.geometry, l.model.dataStore.spatialHierarchy, undefined, {}, l.model.dataStore, l.levels);
    const engine = (await generateViewDrawings([view], l.model.buildingMeshes, l.levels, l.model.extent!)).get(view.id);
    assert.ok(app && engine, 'both drew the elevation');
    const ground = (d: typeof app) => d.lines.filter((x) => x.entityId === -1 && x.ifcType === 'IfcSite');
    assert.equal(ground(app).length, 1);
    assert.equal(ground(engine).length, 1);
    const [a, b] = [ground(app)[0], ground(engine)[0]];
    assert.ok(Math.abs(a.line.start.y - groundLevelY(l.levels)!) <= MM, 'at the ground storey');
    for (const k of ['start', 'end'] as const) {
      assert.ok(Math.abs(a.line[k].x - b.line[k].x) <= MM && Math.abs(a.line[k].y - b.line[k].y) <= MM, `${k}: ${JSON.stringify(a.line[k])} against ${JSON.stringify(b.line[k])}`);
    }
  });
});
