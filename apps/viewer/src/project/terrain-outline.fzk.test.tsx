/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The terrain of AC20-FZK-Haus on its ground plan, drawn as the app draws it: by its outline, not by the four slabs it is
 * made of. The file's IfcSite is an 18 x 16 m plot with a 12 x 10 m hole for the house, 3 m in from every side, in four
 * mitred pieces whose seams run from the plot's corners to the house's.
 */

import '@/test/setup-dom.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateDefaultSet } from '@bimvoice/ifcsheet';
import { openModel } from '@bimvoice/ifcsheet/headless';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';
import type { PlanProjectView } from '@/project/types';

const FZK = new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url);
const NEAR = 2e-3;

interface Point { x: number; y: number }
interface Box { x0: number; y0: number; x1: number; y1: number }

/** The side of `box` both points lie on, as `0..3`, or -1. A seam from corner to corner lies on none. */
function side(a: Point, b: Point, box: Box): number {
  const within = (p: Point) => p.x > box.x0 - NEAR && p.x < box.x1 + NEAR && p.y > box.y0 - NEAR && p.y < box.y1 + NEAR;
  if (!within(a) || !within(b)) return -1;
  return [
    Math.abs(a.x - box.x0) < NEAR && Math.abs(b.x - box.x0) < NEAR,
    Math.abs(a.x - box.x1) < NEAR && Math.abs(b.x - box.x1) < NEAR,
    Math.abs(a.y - box.y0) < NEAR && Math.abs(b.y - box.y0) < NEAR,
    Math.abs(a.y - box.y1) < NEAR && Math.abs(b.y - box.y1) < NEAR,
  ].indexOf(true);
}

it('FZK Erdgeschoss: the terrain draws its outline, not its triangles', async (t) => {
  const geometry = await meshFile(FZK);
  if (!geometry) { t.skip('wasm bundle not built: run `pnpm build:wasm:fetch` first'); return; }
  const model = await openModel(new Uint8Array(readFileSync(FZK)));
  const set = generateDefaultSet(model);
  assert.ok(set, 'a default set');
  const view = set.document.views.find((v): v is PlanProjectView => v.kind === 'plan' && /Erdgeschoss/.test(v.name));
  assert.ok(view, 'the ground plan');

  // The plot as the meshes have it: a plan's x, y are the viewer's x, z.
  const plot: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { ifcType, positions, origin = [0, 0, 0] } of geometry.meshes) {
    if (ifcType !== 'IfcSite') continue;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + origin[0], y = positions[i + 2] + origin[2];
      plot.x0 = Math.min(plot.x0, x); plot.x1 = Math.max(plot.x1, x);
      plot.y0 = Math.min(plot.y0, y); plot.y1 = Math.max(plot.y1, y);
    }
  }
  assert.ok(Math.abs(plot.x1 - plot.x0 - 18) < NEAR && Math.abs(plot.y1 - plot.y0 - 16) < NEAR, 'the site is the 18 x 16 m plot');
  const house: Box = { x0: plot.x0 + 3, y0: plot.y0 + 3, x1: plot.x1 - 3, y1: plot.y1 - 3 };

  const drawing = await viewDrawing(view, geometry, model.dataStore.spatialHierarchy);
  assert.ok(drawing, 'the app drew nothing');
  const terrain = drawing.lines.filter((l) => l.ifcType === 'IfcSite');
  // Every line runs along a side of the plot or of the hole (the terrain lies below the 1.2 m cut, so it has no cut line),
  // which rules out any stroke from a house corner into the ground between the two.
  for (const { line } of terrain) {
    assert.ok(side(line.start, line.end, plot) >= 0 || side(line.start, line.end, house) >= 0,
      `a terrain line off the outline: ${JSON.stringify(line)}`);
  }
  // And the plot's edge is there: an empty terrain would pass the rule above.
  const rim = terrain.filter(({ line }) => side(line.start, line.end, plot) >= 0)
    .reduce((sum, { line }) => sum + Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y), 0);
  assert.ok(rim > 68 - 0.05, `the plot's outline is drawn (${rim.toFixed(2)} m of 68)`);
});
