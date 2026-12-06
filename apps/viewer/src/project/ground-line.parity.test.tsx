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
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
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

  const south = (l: { model: OpenedModel }): Exclude<ProjectView, { kind: '3d' }> => ({ id: 'elev', name: 'south', kind: 'elevation', direction: 'south', createdAt: 0, planeOffset: l.model.extent!.max.z });
  /** The distinct heavy ground segments of a drawing (a site slab seen from the side leaves its edge twice, the far one reversed). */
  const ground = (d: Drawing2D, own: boolean) => {
    const seen = new Map<string, DrawingLine>();
    for (const x of d.lines) {
      if (x.ifcType !== 'IfcSite' || x.category !== 'silhouette' || (own && x.entityId !== -1)) continue;
      const [a, b] = [x.line.start, x.line.end].sort((p, q) => p.x - q.x || p.y - q.y);
      seen.set([a.x, a.y, b.x, b.y].map((n) => n.toFixed(3)).join(','), { ...x, line: { start: a, end: b } });
    }
    return [...seen.values()];
  };
  const sameLine = (a: DrawingLine, b: DrawingLine) => {
    for (const k of ['start', 'end'] as const) {
      assert.ok(Math.abs(a.line[k].x - b.line[k].x) <= MM && Math.abs(a.line[k].y - b.line[k].y) <= MM, `${k}: ${JSON.stringify(a.line[k])} against ${JSON.stringify(b.line[k])}`);
    }
  };

  it('the south elevation: one heavy line at the ground storey, the same in both', async (t) => {
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view = south(l);
    // The app meshes the whole file, so FZK's flat IfcSite slab (in no storey, so not in the engine's `buildingMeshes`) is in its drawing and is the ground line.
    const app = await viewDrawing(view, l.geometry, l.model.dataStore.spatialHierarchy, undefined, {}, l.model.dataStore, l.levels);
    const engine = (await generateViewDrawings([view], l.model.buildingMeshes, l.levels, l.model.extent!)).get(view.id);
    assert.ok(app && engine, 'both drew the elevation');
    assert.equal(ground(app, false).length, 1);
    assert.equal(ground(engine, true).length, 1);
    const [a, b] = [ground(app, false)[0], ground(engine, true)[0]];
    assert.ok(Math.abs(a.line.start.y - groundLevelY(l.levels)!) <= MM, 'at the ground storey');
    sameLine(a, b);
  });

  it('the south elevation of a file with no site geometry: the app draws the ground line at the ground storey, as the engine does', async (t) => {
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view = south(l);
    const bare = { ...l.geometry, meshes: l.geometry.meshes.filter((m) => m.ifcType !== 'IfcSite') };
    assert.ok(bare.meshes.length < l.geometry.meshes.length, 'the fixture has site geometry to leave out');
    const app = await viewDrawing(view, bare, l.model.dataStore.spatialHierarchy, undefined, {}, l.model.dataStore, l.levels);
    const engine = (await generateViewDrawings([view], l.model.buildingMeshes, l.levels, l.model.extent!)).get(view.id);
    assert.ok(app && engine, 'both drew the elevation');
    assert.equal(ground(app, true).length, 1);
    assert.equal(ground(engine, true).length, 1);
    assert.ok(Math.abs(ground(app, true)[0].line.start.y - groundLevelY(l.levels)!) <= MM, 'at the ground storey');
    sameLine(ground(app, true)[0], ground(engine, true)[0]);
  });
});
