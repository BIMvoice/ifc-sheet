/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The elevations of AC20-FZK-Haus, a model without terrain, stand on one ground line at the ground storey. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { generateDefaultSet, type DefaultSet } from './index.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { GROUND_OVERHANG_M, groundLevelY, isBelowGround } from './ground.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus ground line test: ${missing}`);

describe.skipIf(missing !== null)('the ground line of the FZK-Haus elevations', () => {
  let set: DefaultSet;
  let drawings: Map<string, Drawing2D>;

  beforeAll(async () => {
    const model: OpenedModel = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: Date.UTC(2026, 9, 21) });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent!);
  }, 300_000);

  it.each(['south', 'north', 'east', 'west'] as const)('%s elevation: one heavy line at the ground storey, past the building on both sides', (direction) => {
    const view = set.document.views.find((v) => v.kind === 'elevation' && v.direction === direction)!;
    const drawing = drawings.get(view.id)!;
    const ground = drawing.lines.filter((l) => l.ifcType === 'IfcSite' && l.entityId === -1);
    expect(ground).toHaveLength(1);
    expect(ground[0].category).toBe('silhouette');
    expect(ground[0].line.start.y).toBeCloseTo(groundLevelY(set.levels)!, 6);
    expect(ground[0].line.end.y).toBe(ground[0].line.start.y);
    const xs = drawing.lines.filter((l) => l !== ground[0]).flatMap((l) => [l.line.start.x, l.line.end.x]);
    const [a, b] = [ground[0].line.start.x, ground[0].line.end.x].sort((p, q) => p - q);
    expect(a).toBeCloseTo(Math.min(...xs) - GROUND_OVERHANG_M, 6);
    expect(b).toBeCloseTo(Math.max(...xs) + GROUND_OVERHANG_M, 6);
  });

  it.each(['south', 'north', 'east', 'west'] as const)('%s elevation: nothing seen below the ground line, what is below drawn hidden', (direction) => {
    const view = set.document.views.find((v) => v.kind === 'elevation' && v.direction === direction)!;
    const drawing = drawings.get(view.id)!;
    const groundY = groundLevelY(set.levels)!;
    const seen = drawing.lines.filter((l) => l.visibility !== 'hidden' && l.category !== 'hidden');
    expect(seen.filter((l) => Math.min(l.line.start.y, l.line.end.y) < groundY - 1e-6)).toEqual([]);
    // The view leaves hidden lines out, but not the part below the ground line (the slab and footings under the ground floor).
    const below = drawing.lines.filter(isBelowGround);
    expect(below.length).toBeGreaterThan(0);
    for (const l of below) expect(Math.max(l.line.start.y, l.line.end.y)).toBeLessThanOrEqual(groundY + 1e-6);
  });

  it('sections get no ground line without terrain', () => {
    for (const view of set.document.views.filter((v) => v.kind === 'section')) {
      expect(drawings.get(view.id)!.lines.filter((l) => l.ifcType === 'IfcSite'), view.name).toHaveLength(0);
    }
  });
});
