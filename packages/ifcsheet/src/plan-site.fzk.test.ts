/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A plan from the command line draws the site's terrain (IfcSite), as the app's plans do, and the site changes no sheet's
 * layout: the same paper, scales and viewport boxes as the set made from the model without it. AC20-FZK-Haus, whose site
 * is a slab of ground reaching 3 m past the building.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSiteType, type Drawing2D } from '@ifc-lite/drawing-2d';
import { beforeAll, describe, expect, it } from 'vitest';
import { dxfLayers } from './__fixtures__/dxf-text.js';
import { EXIT, run } from './cli.js';
import { generateDefaultSet, storeyFloorsOf, type DefaultSet } from './index.js';
import { openModel, sheetGraphics, type OpenedModel, type SheetGraphic } from './headless.js';
import { drawnBoundsOf } from './plan-slots.js';
import { generateViewDrawings, siteMeshesOf } from './view-drawings.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus site plan test: ${missing}`);

describe('the room a plan slot is sized to', () => {
  it('is measured without the site, however far it reaches', () => {
    const line = (ifcType: string, x: number) => ({ ifcType, line: { start: { x: 0, y: 0 }, end: { x, y: 1 } } });
    const drawing = { lines: [line('IfcWall', 10), line('IfcSite', 50)], cutPolygons: [], projectionPolygons: [] };
    expect(drawnBoundsOf(drawing as unknown as Drawing2D)).toEqual({ min: { x: 0, y: 0 }, max: { x: 10, y: 1 } });
  });

  it('knows the site however its type is cased, as the plan that draws it and the meshes handed to it do', () => {
    // A mesh typed IFCSITE is handed to the plan (`siteMeshesOf`) and drawn as terrain (`isPlanTerrain`); read case-sensitively
    // here, its lines were measured and a wide plot made the plan's slot large.
    const line = (ifcType: string, x: number) => ({ ifcType, line: { start: { x: 0, y: 0 }, end: { x, y: 1 } } });
    const face = { ifcType: 'ifcsite', polygon: { outer: [{ x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 80 }], holes: [] } };
    const drawing = { lines: [line('IfcWall', 10), line('IFCSITE', 50)], cutPolygons: [face], projectionPolygons: [] };
    expect(drawnBoundsOf(drawing as unknown as Drawing2D)).toEqual({ min: { x: 0, y: 0 }, max: { x: 10, y: 1 } });
    const mesh = (ifcType: string) => ({ ifcType }) as unknown as OpenedModel['meshes'][number];
    expect(siteMeshesOf([mesh('IFCSITE'), mesh('IfcSite'), mesh('IfcWall')]).length).toBe(2);
  });
});

describe.skipIf(missing !== null)("the site on the command line's plans of AC20-FZK-Haus", () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let withSite: SheetGraphic[];
  let without: SheetGraphic[];

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: Date.UTC(2026, 9, 21) });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    const bare = { ...model, meshes: model.meshes.filter((m) => !isSiteType(m.ifcType)) };
    withSite = await sheetGraphics(set, model);
    without = await sheetGraphics(set, bare);
  }, 300_000);

  it('draws the site on the ground floor plan', async () => {
    const site = siteMeshesOf(model.meshes);
    expect(site.length).toBeGreaterThan(0);
    const ground = set.document.views.find((v) => v.kind === 'plan' && v.name === 'Erdgeschoss');
    if (!ground) throw new Error('no ground floor plan');
    const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore.spatialHierarchy);
    const drawings = await generateViewDrawings([ground], model.buildingMeshes, set.levels, model.extent!, undefined, undefined, floors, [], model.dataStore, undefined, site);
    expect(drawings.get(ground.id)!.lines.some((l) => l.ifcType === 'IfcSite')).toBe(true);
    // And `build` crops it to the plan's room: FZK's ground lies outside the room or under the walls, so A-101 has no C-TOPO.
    const dir = mkdtempSync(join(tmpdir(), 'ifcsheet-site-'));
    try {
      const code = await run(['build', FZK, '--out', join(dir, 'set.pdf'), '--dxf', join(dir, 'dxf'), '--dxf-layers', 'element'], { stdout: () => undefined, stderr: () => undefined });
      expect(code).toBe(EXIT.ok);
      const file = readdirSync(join(dir, 'dxf')).find((name) => name.startsWith('A-101'));
      expect(dxfLayers(readFileSync(join(dir, 'dxf', file!), 'latin1'))).not.toContain('C-TOPO');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 300_000);

  it('hands the site to the plans it draws: the ground hides what lies under it outside the house', () => {
    // What this pins: `sheetGraphics` passes the site's meshes to the plans' drawings (`siteMeshesOf` in `set-sheets.ts`).
    // FZK's ground is cropped out of A-101 or lies under its walls, so no C-TOPO is no proof: that holds as well when the
    // site never reaches the plan. But the ground is in the plan's depth buffer, and hides the lines of what lies below
    // the floor outside the house, so A-101's lines are not those of the same set made from the model without its site.
    // The cut is the same on both: the plan's plane is above the ground.
    const plans = (sheets: SheetGraphic[]) => sheets.find((s) => s.number === 'A-101')!;
    expect(plans(withSite).cut).toEqual(plans(without).cut);
    expect(plans(withSite).lines).not.toEqual(plans(without).lines);
  });

  it('keeps every sheet its paper and every viewport its box, so its extent and scale', () => {
    const layout = (sheets: SheetGraphic[]) => sheets.map((s) => ({ number: s.number, paper: s.paper, viewports: s.viewports }));
    expect(layout(withSite)).toEqual(layout(without));
  });
});
