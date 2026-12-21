/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sliding door's symbol runs along its wall (`door-axis.ts`). FZK-Haus's terrace door (Terrassentuer, DOUBLE_DOOR_SLIDING) has its
 * two panels at the wall's two faces; its footprint's tightest rectangle turned its leaves 1.11 degrees against the south wall. The
 * 841 house's sliding doors (IFC2x3, Revit) stand square and stay so; two of its doors the model itself places 0.168 degrees off
 * square, and they are drawn as placed.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDefaultSet } from './default-set.js';
import { generateViewDrawings, openModel } from './headless.js';
import { DEFAULT_JOINERY_MAPPING } from './joinery-mapping.js';
import { planOpeningSymbols } from './plan-openings.js';
import { resolveViewGraphics } from './view-templates.js';
import type { OpeningSymbol } from './opening-symbols.js';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FZK = here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const HOUSE_841 = here('../../../tests/models/issues/841_house_stack_overflow.ifc');
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');
const missing = (file: string) => (!existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : !existsSync(file) ? `${file} not found: run \`pnpm fixtures\`` : null);
for (const f of [FZK, HOUSE_841]) if (missing(f)) console.warn(`[ifcsheet] skipping the door axis test: ${missing(f)}`);

/** Every plan's door symbols of a model, by the door's express id. */
async function doorSymbols(file: string): Promise<Map<number, OpeningSymbol>> {
  const model = await openModel(new Uint8Array(readFileSync(file)));
  const set = generateDefaultSet(model)!;
  const plans = set.document.views.filter((v) => v.kind === 'plan');
  const drawings = await generateViewDrawings(plans, model.buildingMeshes, set.levels, model.extent!);
  const sources = { live: { dataStore: model.dataStore, view: null }, project: { joineryTypes: [], joineryMapping: DEFAULT_JOINERY_MAPPING }, frame: model.coordinateInfo };
  const out = new Map<number, OpeningSymbol>();
  for (const plan of plans) {
    const plane = drawings.get(plan.id)?.config.plane;
    if (!plane) continue;
    for (const s of planOpeningSymbols(model.buildingMeshes, plane, sources, resolveViewGraphics(plan, set.document.viewTemplates), plan.level)) if (s.kind === 'door') out.set(s.id, s);
  }
  return out;
}

/** How far (degrees) the longest side of each of a symbol's heavy outlines is off the drawing's axes. */
function barTurns(s: OpeningSymbol): number[] {
  return (s.heavy ?? []).flatMap((shape) => {
    if (shape.type !== 'polyline') return [];
    let best = { len: 0, deg: 0 };
    for (let i = 1; i < shape.pts.length; i++) {
      const dx = shape.pts[i].x - shape.pts[i - 1].x, dy = shape.pts[i].y - shape.pts[i - 1].y, len = Math.hypot(dx, dy);
      const a = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
      if (len > best.len) best = { len, deg: Math.min(a, 90 - a) };
    }
    return [best.deg];
  });
}

describe.skipIf(missing(FZK) !== null)('FZK-Haus\'s sliding terrace door', () => {
  it('draws its two leaves along the south wall, not turned 1.11 degrees by its staggered panels', async () => {
    const terrace = (await doorSymbols(FZK)).get(31079);
    expect(terrace, 'the terrace door\'s symbol').toBeDefined();
    const turns = barTurns(terrace!);
    expect(turns).toHaveLength(2);
    for (const t of turns) expect(t).toBeLessThan(1e-6);
  }, 300_000);
});

describe.skipIf(missing(HOUSE_841) !== null)('the 841 house\'s doors', () => {
  it('draws its sliding doors square, and the two doors the model places 0.168 degrees off square as placed', async () => {
    const doors = await doorSymbols(HOUSE_841);
    for (const id of [7460, 8375]) {
      const turns = barTurns(doors.get(id)!);
      expect(turns.length, `sliding door #${id}`).toBeGreaterThan(0);
      for (const t of turns) expect(t, `sliding door #${id}`).toBeLessThan(1e-6);
    }
    for (const id of [8179, 8277]) for (const t of barTurns(doors.get(id)!)) expect(t, `door #${id}`).toBeCloseTo(0.168, 2);
  }, 300_000);
});
