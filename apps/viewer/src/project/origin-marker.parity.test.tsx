/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The app against the engine on a model with an origin marker: a 6 m wall, a 1 m "ROOT nulpunt" proxy cube west of it (the
 * object a sample model carries at its zero point, printed as an empty square beside its ground plan's title) and a proxy
 * planter of the same size east of it. Neither the app nor the engine draws the marker; both draw the planter.
 */

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { GeometryResult } from '@ifc-lite/geometry';
import { generateViewDrawings, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import { generateDefaultSet } from '@bimvoice/ifcsheet';
import { boundsOf, meshFile, viewDrawing } from '@/test/view-drawing-harness';
import type { PlanProjectView, ProjectLevel, ProjectView } from './types';

const IFC = new URL('../../../../packages/ifcsheet/test-support/origin-marker.ifc', import.meta.url);
const MARKER = 57;
const PLANTER = 67;

const drawn = (d: Drawing2D): Set<number> => new Set([...d.cutPolygons.map((p) => p.entityId), ...d.lines.map((l) => l.entityId)]);

describe('an origin marker is drawn by neither the app nor the engine', () => {
  let l: { geometry: GeometryResult; model: OpenedModel; levels: readonly ProjectLevel[] } | null = null;
  before(async () => {
    const geometry = await meshFile(IFC);
    if (!geometry) return;
    const model = await openModel(new Uint8Array(readFileSync(IFC)));
    l = { geometry, model, levels: generateDefaultSet(model)?.levels ?? [] };
  });

  it('the ground plan', async (t) => {
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view: PlanProjectView = { id: 'plan', name: 'plan', createdAt: 0, kind: 'plan', level: l.levels[0], cutHeight: 1.2, viewDepth: 1.5 };
    const app = await viewDrawing(view, l.geometry, l.model.dataStore.spatialHierarchy, undefined, {}, l.model.dataStore);
    const engine = (await generateViewDrawings([view], l.model.buildingMeshes, l.levels, boundsOf(l.geometry)!)).get(view.id);
    assert.ok(app && engine, 'both drew the plan');
    for (const [who, d] of [['app', app], ['engine', engine]] as const) {
      assert.ok(drawn(d).has(PLANTER), `the ${who} draws the planter`);
      assert.ok(!drawn(d).has(MARKER), `the ${who} leaves the marker out`);
    }
  });

  it('a facade elevation', async (t) => {
    if (!l) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
    const view: ProjectView = { id: 'elev', name: 'south', kind: 'elevation', direction: 'south', createdAt: 0 };
    const app = await viewDrawing(view, l.geometry, l.model.dataStore.spatialHierarchy, undefined, {}, l.model.dataStore);
    assert.ok(app, 'the app drew the elevation');
    assert.ok(drawn(app).has(PLANTER), 'the planter is drawn');
    assert.ok(!drawn(app).has(MARKER), 'the marker is not');
  });
});
