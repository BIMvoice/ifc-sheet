/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Milestone 1 review (#557): FZK's ground floor plan drew dashed lines through its cut walls, beside the entrance door and the
 * windows. Measured: they were overhead lines, the ring beam (IfcBeam) and the edge of the floor slab above, which lie within
 * the walls' thickness. #751 leaves out a line inside a cut face, never dashed over the cut fill, but it kept every line in
 * front of the plane, and a plan's overhead lines are in front of it. Now they are left out inside a cut face the view shows
 * (`withoutOverheadInCutFaces`, which the engine's sheets and the app's `styledDrawing` call after the view's filter), and kept
 * across an opening, where the wall is not cut, and under a wall the view hides. The windows: `window-hidden.fzk.test.ts`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withoutOverheadInCutFaces, type Drawing2D, type DrawingLine } from '@ifc-lite/drawing-2d';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet } from './index.js';
import { generateViewDrawings, openModel } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus plan cut face test: ${missing}`);

type P = { x: number; y: number };
const MARGIN = 0.002; // metres: a point this close to a face's outline is on it, not inside

/** Whether `p` lies inside `ring` and more than MARGIN from its edge. */
function wellInside(ring: readonly P[], p: P): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u, v] = [ring[i], ring[j]];
    if ((u.y > p.y) !== (v.y > p.y) && p.x < ((v.x - u.x) * (p.y - u.y)) / (v.y - u.y) + u.x) inside = !inside;
    const dx = v.x - u.x, dy = v.y - u.y, len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / len2));
    if (Math.hypot(p.x - (u.x + dx * t), p.y - (u.y + dy * t)) <= MARGIN) return false;
  }
  return inside;
}

const points = (l: DrawingLine): P[] => [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => ({
  x: l.line.start.x + (l.line.end.x - l.line.start.x) * t, y: l.line.start.y + (l.line.end.y - l.line.start.y) * t,
}));
const dashed = (lines: readonly DrawingLine[]) => lines.filter((l) => l.visibility === 'hidden' && l.category !== 'cut');

describe.skipIf(missing !== null)('FZK-Haus ground floor plan: dashed lines and cut walls (#557)', () => {
  let plan: Drawing2D;
  let drawn: DrawingLine[];
  const walls = () => plan.cutPolygons.filter((p) => /^IfcWall/i.test(p.ifcType ?? ''));

  beforeAll(async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    const set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 16) });
    if (!set) throw new Error('no set: the model has no extent');
    const views = set.document.views.filter((v) => v.kind === 'plan' && v.name === 'Erdgeschoss');
    expect(views).toHaveLength(1);
    if (!model.extent) throw new Error('no extent');
    plan = (await generateViewDrawings(views, model.buildingMeshes, set.levels, model.extent)).get(views[0].id)!;
    drawn = withoutOverheadInCutFaces(plan.lines, plan.cutPolygons);
  }, 300_000);

  it('draws no dashed line inside a cut wall, from above the cut or below it', () => {
    const outlines = walls().map((p) => p.polygon.outer);
    expect(outlines.length).toBeGreaterThan(4);
    expect(dashed(drawn).some((l) => Math.max(l.depth, l.depthEnd ?? l.depth) <= 0), 'the plan still draws overhead lines').toBe(true);
    const inside = dashed(drawn).filter((l) => points(l).some((p) => outlines.some((w) => wellInside(w, p))))
      .map((l) => `${l.ifcType} ${l.entityId} depth ${l.depth.toFixed(2)}`);
    expect(inside).toEqual([]);
  });

  it('still draws the ring beam above across the entrance door, where the wall is not cut', () => {
    // The entrance door's opening in the north wall: 5 m to 7 m along it, the wall 0.3 m thick.
    const inDoor = dashed(drawn).filter((l) => l.ifcType === 'IfcBeam' && points(l).every((p) => p.x > 5 && p.x < 7 && p.y > -0.3 && p.y < 0));
    expect(inDoor.length).toBeGreaterThan(0);
  });

  it('keeps the ring beam inside the walls when the view hides the walls, as the structural plan does', () => {
    const outlines = walls().map((p) => p.polygon.outer);
    const shown = plan.cutPolygons.filter((p) => !/^IfcWall/i.test(p.ifcType ?? ''));
    const beams = dashed(withoutOverheadInCutFaces(plan.lines, shown)).filter((l) => l.ifcType === 'IfcBeam' && points(l).some((p) => outlines.some((w) => wellInside(w, p))));
    expect(beams.length).toBeGreaterThan(0);
  });
});
