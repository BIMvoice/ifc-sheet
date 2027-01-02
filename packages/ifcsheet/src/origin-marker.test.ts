/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An origin marker is neither framed nor drawn. A sample model's "ROOT nulpunt", a 1 m cube against the corner of its ground
 * floor, printed as an empty square beside the plan's title on A-101. A hand-written model: a 6 m wall along x, the marker
 * cube west of its start (x -1..0) and a planter of the same size and class east of its end (x 6..7), named otherwise.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PlanProjectView } from './document.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { isOriginMarker } from './origin-marker.js';
import { levelsFromStoreys } from './view-defaults.js';

const IFC = readFileSync(new URL('../test-support/origin-marker.ifc', import.meta.url));
const WALL = 47;
const MARKER = 57;
const PLANTER = 67;

describe('isOriginMarker', () => {
  it('takes the proxies the models we hold mark their zero point with', () => {
    for (const name of ['ROOT nulpunt', '00_EAU_nulpunt marker EAU', 'Projektnullpunkt_LSBG:Projektnullpunkt_LSBG:3602633', 'origin', 'Origin', 'geo-reference']) {
      expect(isOriginMarker('IfcBuildingElementProxy', name)).toBe(true);
      expect(isOriginMarker('IFCBUILDINGELEMENTPROXY', name)).toBe(true);
    }
  });

  it('leaves a proxy named otherwise, another class named so, and an element with no name', () => {
    expect(isOriginMarker('IfcBuildingElementProxy', 'Planter')).toBe(false);
    expect(isOriginMarker('IfcColumn', 'nulpunt')).toBe(false);
    expect(isOriginMarker('IfcColumn', 'origin')).toBe(false);
    // The English words are a marker's only as the whole name.
    for (const name of ['Original door', 'origin of supply', 'Georeferenced bench']) expect(isOriginMarker('IfcBuildingElementProxy', name)).toBe(false);
    expect(isOriginMarker('IfcBuildingElementProxy', null)).toBe(false);
  });
});

const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = existsSync(WASM) || process.env.CI ? null : 'wasm bundle not built: run `pnpm build:wasm:fetch`';
if (missing) console.warn(`[ifcsheet] skipping the origin-marker model test: ${missing}`);

describe.skipIf(missing !== null)('an origin marker is neither framed nor drawn', () => {
  let model: OpenedModel;
  beforeAll(async () => { model = await openModel(new Uint8Array(IFC)); }, 120_000);

  it('the marker is no mesh of the building; the planter beside it is', () => {
    const drawn = new Set(model.buildingMeshes.map((m) => m.expressId));
    expect(drawn.has(WALL) && drawn.has(PLANTER)).toBe(true);
    expect(drawn.has(MARKER)).toBe(false);
  });

  it('the frame runs from the wall to the planter, 7 m, not on to the marker, 8 m', () => {
    const e = model.extent!;
    expect(e.min.x).toBeCloseTo(0, 2);
    expect(e.max.x - e.min.x).toBeCloseTo(7, 2);
  });

  it('the ground plan draws the planter and not the marker', async () => {
    const levels = levelsFromStoreys(model.storeys);
    const plan: PlanProjectView = { id: 'p', kind: 'plan', name: 'Ground Floor', createdAt: 0, level: levels[0], cutHeight: 1.2, viewDepth: 1.5 };
    const drawing = (await generateViewDrawings([plan], model.buildingMeshes, levels, model.extent!)).get('p')!;
    const ids = new Set([...drawing.cutPolygons.map((p) => p.entityId), ...drawing.lines.map((l) => l.entityId)]);
    expect(ids.has(PLANTER)).toBe(true);
    expect(ids.has(MARKER)).toBe(false);
  });
});
