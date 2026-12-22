/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The FZK house's four elevations draw the same door and window symbols, with the same panes, whether what lies in front of them is found
 * through the grids of `occluder-grid.ts` or by reading every triangle, as the code did before: the code before is copied here and put in
 * the grids' place for the second drawing of each view. With and without panes, and with the windows given a type (their panes then come
 * from the symbol's lights) and without one (from the model's glass).
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultWindowSpec, type JoinerySpec } from '@ifc-lite/create';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { ElevationProjectView } from './document.js';
import { generateDefaultSet } from './default-set.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { GRID_FROM } from './occluder-grid.js';
import type { OpeningSymbol } from './opening-symbols.js';
import type { Box, Occluders } from './pane-regions.js';
import { viewOpeningSymbols } from './plan-openings.js';
import type { ViewGraphics } from './view-graphics-types.js';

const before = vi.hoisted(() => {
  /** Whether the code before answers, and what the grids answered: questions, triangles found, the largest `Occluders` asked. */
  const state = { on: false, asked: 0, found: 0, largest: 0 };
  /** `nearTriangles` before the grid (`pane-regions.ts`): every triangle read. */
  const near = (occ: Occluders, box: Box, self: number, limit: number, stride: number): number[] => {
    const out: number[] = [];
    for (let t = 0; t < occ.count; t++) {
      const o = t * stride;
      if (occ.owner[t] === self || occ.tri[o + 9] > box.x1 || occ.tri[o + 11] < box.x0 || occ.tri[o + 10] > box.y1 || occ.tri[o + 12] < box.y0) continue;
      if (Math.min(occ.tri[o + 6], occ.tri[o + 7], occ.tri[o + 8]) < limit) out.push(o);
    }
    return out;
  };
  /** `coveredAt` before the grid (`pane-regions.ts`): every near triangle read. */
  const covered = (occ: Occluders, list: readonly number[], x: number, y: number, limit: number): boolean => {
    const T = occ.tri;
    for (const o of list) {
      if (x < T[o + 9] || x > T[o + 11] || y < T[o + 10] || y > T[o + 12]) continue;
      const ax = T[o], ay = T[o + 1], bx = T[o + 2], by = T[o + 3], cx = T[o + 4], cy = T[o + 5];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const d = u * T[o + 6] + v * T[o + 7] + w * T[o + 8];
      if (d >= 0 && d < limit) return true;
    }
    return false;
  };
  return { state, near, covered };
});

vi.mock('./occluder-grid.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./occluder-grid.js')>();
  return {
    ...real,
    nearTriangles: (occ: Occluders, box: Box, self: number, limit: number): number[] => {
      if (before.state.on) return before.near(occ, box, self, limit, real.STRIDE);
      const found = real.nearTriangles(occ, box, self, limit);
      before.state.asked++;
      before.state.found += found.length;
      before.state.largest = Math.max(before.state.largest, occ.count);
      return found;
    },
    coverTest: (occ: Occluders, near: readonly number[], box: Box, limit: number): ((x: number, y: number) => boolean) =>
      before.state.on ? (x, y) => before.covered(occ, near, x, y, limit) : real.coverTest(occ, near, box, limit),
  };
});

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) && !process.env.CI ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK test of the occluder grids: ${missing}`);

const PANES: ViewGraphics = { categories: { windows: { paneHatch: 'LINES45' } } };
const ONE_LIGHT: JoinerySpec = { ...defaultWindowSpec('One light'), id: 'one', width: 1, height: 1.2, columns: [1], rows: [1], panels: [{ col: 0, row: 0, operation: 'side-left' }] };

describe.skipIf(missing !== null)('the FZK house\'s elevations, through the occluder grids and reading every triangle', () => {
  let model: OpenedModel;
  let elevations: ElevationProjectView[];
  let drawings: Map<string, Drawing2D>;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { now: 0 })!;
    elevations = set.document.views.filter((v): v is ElevationProjectView => v.kind === 'elevation');
    drawings = await generateViewDrawings(elevations, model.buildingMeshes, set.levels, model.extent!);
  }, 120_000);

  const symbols = (drawing: Drawing2D, graphics: ViewGraphics | undefined, typed: JoinerySpec | null): OpeningSymbol[] => {
    // @source-text-assertion-ok the read file is the FZK model, the subject; this picks its windows by IFC type
    const elements = typed ? Object.fromEntries(model.buildingMeshes.filter((m) => (m.ifcType ?? '').toUpperCase().startsWith('IFCWINDOW')).map((m) => [model.dataStore.entities.getGlobalId(m.expressId), typed.id!])) : {};
    const project = { joineryTypes: typed ? [typed] : [], joineryMapping: { ...DEFAULT_JOINERY_MAPPING, elements } };
    return viewOpeningSymbols(model.buildingMeshes, drawing.config.plane, drawing, { live: { dataStore: model.dataStore, view: null }, project }, graphics);
  };

  it('draws the same symbols and panes either way', () => {
    expect(elevations).toHaveLength(4);
    let panes = 0;
    for (const view of elevations) {
      const drawing = drawings.get(view.id);
      expect(drawing, view.direction).toBeDefined();
      for (const [graphics, typed] of [[undefined, null], [PANES, null], [PANES, ONE_LIGHT]] as const) {
        before.state.on = false;
        const grid = symbols(drawing!, graphics, typed);
        before.state.on = true;
        const read = symbols(drawing!, graphics, typed);
        before.state.on = false;
        expect(grid, `${view.direction}, ${graphics ? 'panes' : 'no panes'}, ${typed ? 'typed' : 'untyped'}`).toEqual(read);
        panes += grid.reduce((n, s) => n + (s.panes?.length ?? 0), 0);
      }
    }
    // A real comparison: the grids were asked, found triangles in front, were large enough to be grids, and the windows have panes.
    expect(before.state.asked).toBeGreaterThan(0);
    expect(before.state.found).toBeGreaterThan(0);
    expect(before.state.largest).toBeGreaterThanOrEqual(GRID_FROM);
    expect(panes).toBeGreaterThan(0);
  });
});
