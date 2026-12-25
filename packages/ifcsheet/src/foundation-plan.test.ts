/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Foundations on the lowest plan (#1031). The fixture (`__fixtures__/footings-under-ground-floor.ifc`, hand-written): a
 * Ground floor at 0 and a First floor at 3.0 m; a 6 x 4 m ground slab from -0.2 to 0 m over x 0 to 6, y 0 to 4; a south
 * and a west wall; a strip footing under the south wall (x -0.5 to 6.5, y -0.2 to 0.4, from -0.8 to -0.2 m), 0.2 m of
 * which lies south of the slab; a pad footing wholly under the slab (x 3.5 to 4.5, y 2 to 3, the same heights).
 *
 * The ground plan cuts at 1.2 m and, with no depth of its own, sees down to its floor at 0: both footings lie below it
 * and none of their lines was drawn. The set now gives that plan a depth down to the footings' underside, and it draws
 * them as a plan draws what is below its cut: solid beside the slab, dashed under it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D, DrawingLine } from '@ifc-lite/drawing-2d';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { PlanProjectView, ProjectLevel, ProjectView } from './document.js';
import { penGroups } from './drawing-pens.js';
import { foundationBottomOf, foundationReach, stairRangesOf } from './foundation-plan.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { HIDDEN_DASH_MM, PEN_TABLE, viewStyler } from './view-style.js';

const level = (name: string, elevation: number, floorY?: number): ProjectLevel => ({ name, elevation, storeyGlobalIds: [], ...(floorY === undefined ? {} : { floorY }) });
const planOn = (id: string, on: ProjectLevel, more: Partial<PlanProjectView> = {}): PlanProjectView => ({ id, kind: 'plan', name: on.name, createdAt: 0, level: on, cutHeight: 1.2, ...more });

describe('the lowest plan sees down to the foundations (#1031)', () => {
  const ground = level('Ground floor', 0);
  const first = level('First floor', 3);
  const levels = [first, ground];
  const views: ProjectView[] = [planOn('g', ground), planOn('f', first)];

  it('reaches from its cut to a centimetre past the underside of the footings below its floor', () => {
    expect(foundationReach(views, levels, -0.8)).toEqual([{ viewId: 'g', viewDepth: 2.01 }]);
    // The underside as 32-bit mesh positions hold it.
    expect(foundationReach(views, levels, Math.fround(-0.8))).toEqual([{ viewId: 'g', viewDepth: 2.01 }]);
    expect(foundationReach(views, levels, -0.83)).toEqual([{ viewId: 'g', viewDepth: 2.04 }]);
    // A cut of its own: the reach is measured from that cut.
    expect(foundationReach([planOn('g', ground, { cutHeight: 0.9 }), planOn('f', first)], levels, -1.5)).toEqual([{ viewId: 'g', viewDepth: 2.41 }]);
  });

  it('is the plans of the lowest level only, whichever order the views are in', () => {
    expect(foundationReach([...views].reverse(), levels, -0.8).map((r) => r.viewId)).toEqual(['g']);
    const basement = level('Basement', -3);
    expect(foundationReach([...views, planOn('b', basement, { cutHeight: 1 })], [...levels, basement], -3.5)).toEqual([{ viewId: 'b', viewDepth: 1.51 }]);
  });

  it('every storey plan of the lowest level gets the depth, each from its own cut, and one with a depth of its own keeps it', () => {
    const two: ProjectView[] = [planOn('g', ground), planOn('f', first), planOn('g2', ground, { name: 'Ground floor (2)', cutHeight: 0.9 })];
    expect(foundationReach(two, levels, -0.8)).toEqual([{ viewId: 'g', viewDepth: 2.01 }, { viewId: 'g2', viewDepth: 1.71 }]);
    const oneSet: ProjectView[] = [planOn('g', ground, { viewDepth: 1.2 }), planOn('f', first), planOn('g2', ground)];
    expect(foundationReach(oneSet, levels, -0.8)).toEqual([{ viewId: 'g2', viewDepth: 2.01 }]);
  });

  it('is measured from the floor in the drawing frame, not the nominal elevation', () => {
    const raised = level('Ground floor', 0, 131.2);
    expect(foundationReach([planOn('g', raised)], [raised], 130.2)).toEqual([{ viewId: 'g', viewDepth: 2.21 }]);
  });

  it('leaves a model without foundations, and one whose footings stand on the lowest floor, as it is', () => {
    expect(foundationReach(views, levels, undefined)).toEqual([]);
    expect(foundationReach(views, levels, 0)).toEqual([]);
    expect(foundationReach(views, levels, 0.4)).toEqual([]);
    expect(foundationReach(views, levels, -0.005)).toEqual([]);
    expect(foundationReach([], levels, -0.8)).toEqual([]);
  });

  it('leaves a plan that decides its own depth, and never takes a site, reflected, detail or discipline plan', () => {
    expect(foundationReach([planOn('g', ground, { viewDepth: 1.2 }), planOn('f', first)], levels, -0.8)).toEqual([]);
    expect(foundationReach([planOn('g', ground, { viewDepth: 0 })], levels, -0.8)).toEqual([]);
    const others: ProjectView[] = [
      planOn('site', ground, { site: true }), planOn('rcp', ground, { reflected: true }), planOn('fdn', ground, { discipline: 'foundation', viewDepth: 6 }),
      planOn('detail', ground, { detail: { of: 'g', min: { x: 0, y: 0 }, max: { x: 1, y: 1 }, number: 1 } }),
    ];
    expect(foundationReach(others, levels, -0.8)).toEqual([]);
    expect(foundationReach([...others, ...views], levels, -0.8).map((r) => r.viewId)).toEqual(['g']);
  });

  const mesh = (expressId: number, ifcType: string | undefined, ys: number[], origin?: [number, number, number]) => ({ expressId, ifcType, positions: new Float32Array(ys.flatMap((y) => [0, y, 0])), ...(origin ? { origin } : {}) });

  it('reads the lowest underside of the footings among the meshes, by their origin, and of nothing else', () => {
    expect(foundationBottomOf([mesh(1, 'IfcWall', [-5, 3]), mesh(2, 'IfcSlab', [-0.25, 0])])).toBeUndefined();
    expect(foundationBottomOf([])).toBeUndefined();
    expect(foundationBottomOf(null)).toBeUndefined();
    expect(foundationBottomOf([mesh(1, 'IfcWall', [-5, 3]), mesh(2, 'IfcFooting', [-0.5, -1]), mesh(3, 'IFCFOOTING', [-0.5, -1.5])])).toBe(-1.5);
    expect(foundationBottomOf([mesh(1, 'IfcFooting', [0, 0.5], [10, -2, 10]), mesh(2, undefined, [-9])])).toBe(-2);
  });

  it('reaches a pile at its head, not its toe: a 20 m pile under a pile cap gives the plan the cap\'s depth, not 20 m', () => {
    // A pile cap (an IfcFooting) from -1.0 to -0.4 m, and a pile from -20.9 m up into it, to -0.9 m.
    const cap = mesh(1, 'IfcFooting', [-1, -0.4]);
    const pile = mesh(2, 'IfcPile', [-20.9, -0.9]);
    expect(foundationBottomOf([cap, pile])).toBe(-1);
    expect(foundationReach(views, levels, foundationBottomOf([cap, pile]))).toEqual([{ viewId: 'g', viewDepth: 2.21 }]);
    // Piles with no cap: the lowest head. One pile is one element whatever meshes it is made of (a shaft below its head).
    const head = mesh(3, 'IfcPile', [-1.5, -0.6]);
    const shaft = mesh(3, 'IfcPile', [-18, -1.5]);
    expect(foundationBottomOf([shaft, head])).toBeCloseTo(-0.6, 6);
    expect(foundationBottomOf([shaft, head, mesh(4, 'IFCPILE', [-12, -0.75])])).toBe(-0.75);
    // The IFC4.3 deep foundations are read the same way.
    expect(foundationBottomOf([mesh(5, 'IfcCaissonFoundation', [-9, -0.5]), mesh(6, 'IfcDeepFoundation', [-30, -0.25])])).toBe(-0.5);
    // A pile whose head stands above the floor takes no plan down.
    expect(foundationReach(views, levels, foundationBottomOf([mesh(7, 'IfcPile', [-15, 0.3])]))).toEqual([]);
  });

  it('sees down to the steps outside, by whole stairs, and not down a stair inside or a flight to a cellar', () => {
    const reach = (...meshes: Parameters<typeof mesh>[]) => foundationReach(views, levels, undefined, stairRangesOf(meshes.map((m) => mesh(...m))));
    // Two steps up to the door, each its own stair: to the underside of the lower.
    expect(reach([1, 'IfcStair', [-0.45, -0.15]], [2, 'IfcStair', [-0.45, -0.3]])).toEqual([{ viewId: 'g', viewDepth: 1.66 }]);
    expect(reach([1, 'IFCRAMP', [-0.3, 0]])).toEqual([{ viewId: 'g', viewDepth: 1.51 }]);
    // A stair to the next floor whose first riser is cast into the slab, in two meshes.
    expect(reach([1, 'IfcStairFlight', [-0.2, 0]], [1, 'IfcStairFlight', [0, 2.8]])).toEqual([]);
    expect(reach([1, 'IfcStair', [-2.6, 0]])).toEqual([]);
    expect(reach([1, 'IfcSlab', [-0.45, -0.1]])).toEqual([]);
    // Footings and steps: the lower of the two.
    expect(foundationReach(views, levels, -0.8, [{ bottom: -0.45, top: -0.15 }])).toEqual([{ viewId: 'g', viewDepth: 2.01 }]);
  });
});

const FIXTURE = fileURLToPath(new URL('./__fixtures__/footings-under-ground-floor.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the foundations-on-plans fixture test: ${missing}`);

type P = { x: number; y: number };
/** A point of the model's plan (IFC x, y) on the drawing, which looks down with IFC y running down the sheet. */
const at = (x: number, y: number): P => ({ x, y: -y });

/** How much of the segment `a`-`b` (0 to 1) the `lines` lying along it cover, within 1 cm. */
function coverage(lines: readonly DrawingLine[], a: P, b: P): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  const off = (p: P) => Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux);
  const along = (p: P) => (p.x - a.x) * ux + (p.y - a.y) * uy;
  const spans = lines.filter((l) => off(l.line.start) < 0.01 && off(l.line.end) < 0.01)
    .map((l) => [along(l.line.start), along(l.line.end)].sort((m, n) => m - n))
    .map(([s, e]) => [Math.max(0, s), Math.min(len, e)]).filter(([s, e]) => e > s).sort((m, n) => m[0] - n[0]);
  let covered = 0, reach = 0;
  for (const [s, e] of spans) { if (e > reach) { covered += e - Math.max(s, reach); reach = e; } }
  return covered / len;
}

/** The strip footing's edges south of the slab and past its ends, which nothing covers. */
const STRIP_BESIDE_SLAB: Array<[P, P]> = [[at(-0.5, -0.2), at(6.5, -0.2)], [at(-0.5, -0.2), at(-0.5, 0.4)], [at(6.5, -0.2), at(6.5, 0.4)]];
/** Its north edge where the slab lies over it (clear of the west wall). */
const STRIP_UNDER_SLAB: [P, P] = [at(0.5, 0.4), at(6, 0.4)];
/** The pad footing's four edges, all under the slab. */
const PAD: Array<[P, P]> = [[at(3.5, 2), at(4.5, 2)], [at(4.5, 2), at(4.5, 3)], [at(4.5, 3), at(3.5, 3)], [at(3.5, 3), at(3.5, 2)]];
/** The two footprints, drawing metres: x from, x to, y from, y to. */
const FOOTPRINTS: Array<[number, number, number, number]> = [[-0.5, 6.5, -0.4, 0.2], [3.5, 4.5, -3, -2]];

const footing = (d: Drawing2D): DrawingLine[] => d.lines.filter((l) => l.ifcType === 'IfcFooting');
const dashed = (l: DrawingLine): boolean => l.visibility === 'hidden' || l.category === 'hidden';
const solid = (lines: readonly DrawingLine[]): DrawingLine[] => lines.filter((l) => !dashed(l));
const hidden = (lines: readonly DrawingLine[]): DrawingLine[] => lines.filter(dashed);

describe.skipIf(missing !== null)('the default set draws the footings under the ground floor on its lowest plan (#1031)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let floors: number[] | null;
  const plan = (name: string): PlanProjectView => {
    const v = set.document.views.find((x): x is PlanProjectView => x.kind === 'plan' && x.name === name);
    if (!v) throw new Error(`no plan ${name}`);
    return v;
  };
  const draw = async (view: PlanProjectView): Promise<Drawing2D> => {
    const out = await generateViewDrawings([view], model.buildingMeshes, set.levels, model.extent!, (_v, e) => { throw e; }, () => {}, floors, [], model.dataStore);
    const d = out.get(view.id);
    if (!d) throw new Error(`no drawing for ${view.name}`);
    return d;
  };

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FIXTURE)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set');
    set = made;
    floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
  }, 120_000);

  it('the premise: two footings among the building\'s meshes, their underside 0.8 m below the ground floor', () => {
    expect(new Set(model.buildingMeshes.filter((m) => m.ifcType === 'IfcFooting').map((m) => m.expressId)).size).toBe(2);
    expect(model.foundationBottom).toBeCloseTo(-0.8, 5);
    expect(plan('Ground floor').cutHeight).toBe(1.2);
  });

  it('the ground plan sees 0.8 m below its floor; the first-floor plan keeps the default depth', () => {
    expect(plan('Ground floor').viewDepth).toBe(2.01);
    expect(plan('First floor').viewDepth).toBeUndefined();
  });

  it('the cause: the same plan with no depth of its own stops at its floor and draws neither footing', async () => {
    const d = await draw({ ...plan('Ground floor'), id: 'to-the-floor', viewDepth: undefined });
    expect(footing(d)).toEqual([]);
    // It is the plan it was: the walls are cut.
    expect(d.lines.some((l) => l.ifcType === 'IfcWall' && l.category === 'cut')).toBe(true);
  });

  it('the ground plan draws both footings: solid beside the slab, dashed under it, never cut, and only inside their footprints', async () => {
    const d = await draw(plan('Ground floor'));
    const lines = footing(d);
    expect(new Set(lines.map((l) => l.entityId)).size, 'both footings have lines').toBe(2);
    for (const [a, b] of STRIP_BESIDE_SLAB) expect(coverage(solid(lines), a, b), `strip edge beside the slab ${JSON.stringify([a, b])}, solid`).toBeGreaterThan(0.95);
    expect(coverage(hidden(lines), ...STRIP_UNDER_SLAB), 'the strip\'s edge under the slab, dashed').toBeGreaterThan(0.9);
    expect(coverage(solid(lines), ...STRIP_UNDER_SLAB), 'no solid line on the strip\'s edge under the slab').toBeLessThan(0.05);
    for (const [a, b] of PAD) {
      expect(coverage(hidden(lines), a, b), `pad edge ${JSON.stringify([a, b])}, dashed`).toBeGreaterThan(0.95);
      expect(coverage(solid(lines), a, b), `no solid line on pad edge ${JSON.stringify([a, b])}`).toBe(0);
    }
    expect(lines.filter((l) => l.category === 'cut'), 'the cut at 1.2 m passes above the footings').toEqual([]);
    const inside = (p: P) => FOOTPRINTS.some(([x0, x1, y0, y1]) => p.x > x0 - 0.01 && p.x < x1 + 0.01 && p.y > y0 - 0.01 && p.y < y1 + 0.01);
    expect(lines.filter((l) => !inside(l.line.start) || !inside(l.line.end)).map((l) => l.line), 'no footing line outside the footprints').toEqual([]);
    // The rest of the plan is as it was: the walls are cut, and no wall line is drawn below the floor.
    expect(d.lines.some((l) => l.ifcType === 'IfcWall' && l.category === 'cut')).toBe(true);
  });

  it('the footings take the plan\'s pens: the seen pen where they show, the hidden pen and its dash under the slab', async () => {
    const d = await draw(plan('Ground floor'));
    const pens = penGroups<DrawingLine, DrawingLine>([], d.lines, viewStyler({ graphics: undefined })).filter((g) => g.lines.some((l) => l.ifcType === 'IfcFooting'));
    expect(new Set(pens.map((g) => g.layer))).toEqual(new Set(['SEEN', 'HIDDEN']));
    for (const pen of pens) {
      expect(pen.fill).toBeNull();
      // A line seen below the cut: the seen pen (the outline pen for a silhouette), solid. One the slab hides: the hidden pen, dashed.
      if (pen.layer === 'SEEN') {
        expect([PEN_TABLE.pens.seen, PEN_TABLE.pens.outline]).toContain(pen.width);
        expect(pen.dash).toBeUndefined();
      } else {
        expect(pen.width).toBe(PEN_TABLE.pens.hidden);
        expect(pen.dash).toBe(HIDDEN_DASH_MM.join(' '));
      }
    }
  });

  it('a plan that leaves the floor below out drops the footings under the slab and keeps the ones beside it', async () => {
    const d = await draw({ ...plan('Ground floor'), id: 'no-lower-floor', showLowerFloor: false });
    const lines = footing(d);
    expect(hidden(lines)).toEqual([]);
    expect(coverage(solid(lines), ...STRIP_BESIDE_SLAB[0])).toBeGreaterThan(0.95);
  });

  it('the first-floor plan draws no footing', async () => {
    expect(footing(await draw(plan('First floor')))).toEqual([]);
  });
});

const FAR = fileURLToPath(new URL('./__fixtures__/footings-and-a-far-one.ifc', import.meta.url));

/**
 * The same house with four walls and a stray 0.5 m footing 60 m below it, contained in the ground storey: small and far
 * from the building, so the framing leaves it out of the extent (`framing.ts`), and it must not decide the plan's depth.
 */
describe.skipIf(missing !== null)('a stray footing far from the building does not set the lowest plan\'s depth (#1031)', () => {
  const bytes = () => new Uint8Array(readFileSync(FAR));
  const groundDepth = (model: OpenedModel): number | null | undefined => {
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set');
    return made.document.views.find((v): v is PlanProjectView => v.kind === 'plan' && v.name === 'Ground floor')?.viewDepth;
  };

  it('the framing leaves the stray footing out, and the depth is the building\'s footings\': 0.8 m below the floor, not 60 m', async () => {
    const model = await openModel(bytes());
    expect(model.farElements.map((f) => f.label)).toEqual(['Stray footing']);
    expect(new Set(model.buildingMeshes.filter((m) => m.ifcType === 'IfcFooting').map((m) => m.expressId)).size, 'the stray footing is one of the building\'s elements').toBe(3);
    expect(model.extent!.min.y).toBeCloseTo(-0.8, 5);
    expect(model.foundationBottom).toBeCloseTo(-0.8, 5);
    expect(groundDepth(model)).toBe(2.01);
  }, 120_000);

  it('framed on everything (`includeFarElements`), the extent and the depth both reach it', async () => {
    const model = await openModel(bytes(), { includeFarElements: true });
    expect(model.farElements).toEqual([]);
    expect(model.extent!.min.y).toBeCloseTo(-60, 4);
    expect(model.foundationBottom).toBeCloseTo(-60, 4);
    expect(groundDepth(model)).toBe(61.21);
  }, 120_000);
});
