/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a detail at 1:20 of an exterior corner with a window, on AC20-FZK-Haus: one chain across the wall's thickness read
 * against the IFC's own material layer set, the reveal of the window, every string inside the crop and clear of the others; and the
 * 1:100 plans of the same model dimensioned exactly as before the detail rule existed.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ALL_CHOICES } from '../annotate/choices.js';
import { annotateSetHeadless, type HeadlessAnnotateResult } from '../annotate/headless.js';
import { generateDefaultSet, type DefaultSet } from '../default-set.js';
import type { PlanProjectView, ProjectView } from '../document.js';
import type { DraftEntity, Pt } from '../draft-types.js';
import { storeyFloorsOf } from '../plan-projection.js';
import { generateViewDrawings, openModel, type OpenedModel } from '../headless.js';
import { dimensionLayout } from '../dimension-figure.js';
import { terrainMeshesOf } from '../view-drawings.js';
import { textBoxOf } from '../text-leader.js';
import { tableMeasure } from './measure.js';
import { planParts } from './parts.js';

const FZK = fileURLToPath(new URL('../../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus detail dimensioning test: ${missing}`);

/** The thicknesses of the material layers the IFC gives element `#id`, read from the file's text: its layer set usage, the set, the layers. */
export function layerThicknesses(step: string, id: number): number[] {
  const rel = step.split('\n').find((l) => l.includes('IFCRELASSOCIATESMATERIAL') && new RegExp(`[(,]#${id}[,)]`).test(l.slice(l.indexOf('(', l.indexOf('IFCRELASSOCIATESMATERIAL')))));
  const usage = rel?.match(/,#(\d+)\);?\s*$/)?.[1];
  const set = usage && step.match(new RegExp(`#${usage}\\s*=\\s*IFCMATERIALLAYERSETUSAGE\\(#(\\d+)`))?.[1];
  const layers = set && step.match(new RegExp(`#${set}\\s*=\\s*IFCMATERIALLAYERSET\\(\\(([^)]*)\\)`))?.[1];
  if (!layers) return [];
  return layers.split(',').map((l) => Number(step.match(new RegExp(`${l.trim()}\\s*=\\s*IFCMATERIALLAYER\\(#\\d+,([0-9.]+)`))?.[1]));
}

/** The height of element `#id` above the model's origin, read from the file's text: the z of its placement and of the placements it is relative to (rotations here turn about the vertical only, so heights just add). */
export function placementZ(step: string, id: number): number {
  const line = (n: string) => step.split('\n').find((l) => l.startsWith(`#${n}=`) || l.startsWith(`#${n} =`)) ?? '';
  const element = line(String(id)).match(/IFC\w+\((?:'[^']*'|[^,]*),#\d+,(?:'[^']*'|\$),(?:'[^']*'|\$),(?:'[^']*'|\$),#(\d+)/);
  let at = element?.[1], z = 0;
  while (at) {
    const placement = line(at).match(/IFCLOCALPLACEMENT\((#\d+|\$),#(\d+)\)/);
    if (!placement) break;
    const axes = line(placement[2]).match(/IFCAXIS2PLACEMENT3D\(#(\d+)/);
    const point = axes && line(axes[1]).match(/IFCCARTESIANPOINT\(\(([^)]*)\)\)/);
    z += Number(point?.[1].split(',')[2] ?? 0);
    at = placement[1] === '$' ? undefined : placement[1].slice(1);
  }
  return z;
}

type Dim = Extract<DraftEntity['shape'], { type: 'dimension' }>;
const dimsOf = (r: HeadlessAnnotateResult, viewId: string) => r.all.filter((d): d is DraftEntity & { shape: Dim } => d.viewId === viewId && d.shape.type === 'dimension');
const length = (d: Dim) => Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y);
const stampKey = (d: DraftEntity) => String(d.params.dimAll).split('|')[0];

describe.skipIf(missing !== null)('DIMALL on a 1:20 detail of AC20-FZK-Haus', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let plan: PlanProjectView;
  let step: string;
  let wallId: number;
  const crop = { min: { x: -0.9, y: -1.2 }, max: { x: 2.6, y: 0.9 } };
  const detailOf = (scale: number): PlanProjectView => ({ ...plan, id: `detail-${scale}`, name: 'Detail 1', scale, detail: { of: plan.id, ...crop, number: 1 } });
  const run = (views: ProjectView[], id: string) => annotateSetHeadless({ model, set: { ...set, document: { ...set.document, views } }, choices: ALL_CHOICES, viewIds: new Set([id]), newId: (() => { let n = 0; return () => `d${++n}`; })() });

  beforeAll(async () => {
    step = readFileSync(FZK, 'latin1');
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    plan = set.document.views.find((v): v is PlanProjectView => v.kind === 'plan' && v.name.includes('Erd'))!;
    const drawing = (await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent!)).get(plan.id)!;
    // The exterior wall that meets the south-west corner and runs along the window: the one a ring of which holds the point 0.9 m along it.
    const wall = planParts(drawing, model.buildingMeshes).find((p) => p.kind === 'wall' && p.rings.some((r) => r.some((q) => Math.abs(q.x) < 1e-3) && r.some((q) => q.x > 1.5 && q.x < 2) && r.some((q) => q.y > -0.35 && q.y < -0.25)));
    if (!wall) throw new Error('the plan has no exterior wall at its south-west corner');
    wallId = wall.id;
  }, 300_000);

  it('chains the wall across its thickness with the IFC\'s own layer thicknesses, and every string stays in the crop', async () => {
    const layers = layerThicknesses(step, wallId);
    expect(layers.length, 'the wall has a material layer set in the file').toBeGreaterThan(0);
    const detail = detailOf(20);
    const result = await run([...set.document.views, detail], detail.id);
    const dims = dimsOf(result, detail.id);
    const ofWall = (kind: string) => dims.filter((d) => stampKey(d).startsWith(`${kind}:`) && stampKey(d).endsWith(`@${wallId}`));
    // One layer is its own overall thickness: a chain of it would say it twice, so the overall string stands alone.
    const chain = ofWall('layers').length > 0 ? ofWall('layers') : ofWall('thickness');
    const overall = ofWall('thickness');
    const values = chain.map((d) => length(d.shape)).sort();
    console.log(`measure: wall #${wallId} layers ${JSON.stringify(layers)}, chain ${JSON.stringify(values.map((v) => +v.toFixed(3)))}, overall ${overall.map((d) => +length(d.shape).toFixed(3))}, ${dims.length} dimensions in the detail`);
    expect(values.map((v) => +v.toFixed(3))).toEqual([...layers].sort().map((v) => +v.toFixed(3)));
    expect(overall).toHaveLength(1);
    expect(length(overall[0].shape)).toBeCloseTo(layers.reduce((a, b) => a + b, 0), 3);
    // The window the detail cuts has its reveals: from each face of the wall to the frame, which the plan cuts at 0.12 and 0.195 m from the wall's outer face (0.3 m thick).
    const reveals = dims.filter((d) => stampKey(d).startsWith('reveal:')).map((d) => +length(d.shape).toFixed(3)).sort();
    expect(reveals).toEqual([0.075, 0.105, 0.12]);
    // Everything stands inside the crop, the figures included.
    const inside = (p: { x: number; y: number }) => p.x >= crop.min.x && p.x <= crop.max.x && p.y >= crop.min.y && p.y <= crop.max.y;
    for (const d of dims) {
      expect([d.shape.a, d.shape.b, d.shape.at, ...(d.shape.textAt ? [d.shape.textAt] : [])].every(inside), `${d.params.dimAll} stands in the crop`).toBe(true);
    }
    // No string stands over another: the boxes of the strings (their points and their line) of different strings do not overlap.
    const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
    for (const d of dims) {
      const k = stampKey(d), s = d.shape;
      const off = { x: s.at.x - (s.a.x + s.b.x) / 2, y: s.at.y - (s.a.y + s.b.y) / 2 };
      const along = { x: s.b.x - s.a.x, y: s.b.y - s.a.y };
      const l = Math.hypot(along.x, along.y);
      const across = (off.x * -along.y + off.y * along.x) / l;
      const line = [s.a, s.b].flatMap((p) => [p, { x: p.x - (along.y / l) * across, y: p.y + (along.x / l) * across }]);
      const b = boxes.get(k) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      boxes.set(k, { x0: Math.min(b.x0, ...line.map((p) => p.x)), y0: Math.min(b.y0, ...line.map((p) => p.y)), x1: Math.max(b.x1, ...line.map((p) => p.x)), y1: Math.max(b.y1, ...line.map((p) => p.y)) });
    }
    const all = [...boxes.entries()];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i][1], all[j][1]];
        const over = a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.y0 < b.y1 - 1e-6 && b.y0 < a.y1 - 1e-6;
        // The overall string of a chain stands beside its layers on purpose: strings of one chain share a place and differ by their kind.
        const sameChain = all[i][0].split(':')[1] === all[j][0].split(':')[1];
        expect(over && !sameChain, `${all[i][0]} and ${all[j][0]} overlap`).toBe(false);
      }
    }
  }, 300_000);

  it('measures the sill and head of a window a 1:20 detail of a section cuts, from the finished floor of its level', async () => {
    const sections = set.document.views.filter((v) => v.kind === 'section');
    const drawings = await generateViewDrawings(sections, model.buildingMeshes, set.levels, model.extent!);
    const parts = (v: ProjectView) => planParts(drawings.get(v.id), model.buildingMeshes, { detail: true });
    const cut = sections.map((v) => ({ v, win: parts(v).find((p) => p.kind === 'window') })).find((c) => c.win);
    expect(cut, 'a section of the house cuts a window').toBeDefined();
    const ys = cut!.win!.rings.flat().map((p) => p.y), xs = cut!.win!.rings.flat().map((p) => p.x);
    const [sill, head] = [Math.min(...ys), Math.max(...ys)];
    // The ground floor stands where its walls start in the section (the drawing's y is not the height), and the level says it is at 0.
    const floor = Math.min(...parts(cut!.v).filter((p) => p.kind === 'wall').flatMap((p) => p.rings.flat().map((q) => q.y)));
    expect(set.levels.some((l) => l.elevation === 0)).toBe(true);
    const view = { ...cut!.v, id: 'detail-section', name: 'Detail 2', scale: 20, detail: { of: cut!.v.id, min: { x: Math.min(...xs) - 1, y: Math.min(...ys) - 1 }, max: { x: Math.max(...xs) + 1, y: Math.max(...ys) + 1 }, number: 2 } } as ProjectView;
    const dims = dimsOf(await run([...set.document.views, view], view.id), view.id);
    const of = (kind: string) => dims.filter((d) => stampKey(d).startsWith(`${kind}:`)).map((d) => +length(d.shape).toFixed(3));
    console.log(`measure: section window sill ${(sill - floor).toFixed(3)} head ${(head - floor).toFixed(3)} from floor ${floor}; dimensions ${JSON.stringify({ heights: of('heights'), head: of('head') })}`);
    expect(of('heights').sort()).toEqual([+(sill - floor).toFixed(3), +(head - sill).toFixed(3)].sort());
    expect(of('head')).toEqual([+(head - floor).toFixed(3)]);
  }, 300_000);

  it('measures the sill, opening and head of a window a 1:20 detail of an elevation shows, from the finished floor, as the IFC gives them', async () => {
    const elevation = set.document.views.find((v) => v.kind === 'elevation' && v.name.startsWith('South'))!;
    const drawings = await generateViewDrawings([elevation], model.buildingMeshes, set.levels, model.extent!);
    // The ground floor window of the south front (EG-Fenster-4, #27833), where the elevation's own drawing (nothing cut) has no polygon of it.
    const win = planParts(drawings.get(elevation.id), model.buildingMeshes, { detail: true }).find((p) => p.id === 27833);
    expect(win, 'the elevation shows the window').toBeDefined();
    const xs = win!.rings.flat().map((p) => p.x), ys = win!.rings.flat().map((p) => p.y);
    const view = { ...elevation, id: 'detail-elevation', name: 'Detail 3', scale: 20, detail: { of: elevation.id, min: { x: Math.min(...xs) - 1, y: Math.min(...ys) - 1 }, max: { x: Math.max(...xs) + 1, y: Math.max(...ys) + 1 }, number: 3 } } as ProjectView;
    const dims = dimsOf(await run([...set.document.views, view], view.id), view.id);
    const of = (kind: string) => dims.filter((d) => stampKey(d).startsWith(`${kind}:`) && stampKey(d).endsWith('@27833')).map((d) => +length(d.shape).toFixed(3));
    // What the IFC says: the window's height (OverallHeight, its ninth attribute) and where its placement stands above the ground floor's elevation.
    const row = step.split('\n').find((l) => l.startsWith('#27833='))!;
    const overall = Number(row.split(',')[8]);
    const storey = Number(step.split('\n').find((l) => l.includes("'Erdgeschoss'") && l.includes('IFCBUILDINGSTOREY'))!.match(/,([0-9.]+)\);\s*$/)![1]);
    const sill = +(placementZ(step, 27833) - storey).toFixed(3);
    console.log(`measure: elevation window #27833 IFC sill ${sill} height ${overall}; dimensions ${JSON.stringify({ heights: of('heights'), head: of('head') })}`);
    expect(overall).toBeCloseTo(1.2, 6);
    expect(sill).toBeGreaterThan(0.5);
    expect(of('heights').sort()).toEqual([sill, overall].sort());
    expect(of('head')).toEqual([+(sill + overall).toFixed(3)]);
  }, 300_000);

  it('puts no figure of a reveal over a drawing line or a tag', async () => {
    const detail = detailOf(20);
    const result = await run([...set.document.views, detail], detail.id);
    const mine = result.all.filter((d) => d.viewId === detail.id);
    // The lines the detail itself draws (its own drawing, not the plan's at 1:100).
    const drawn = (await generateViewDrawings([detail], model.buildingMeshes, set.levels, model.extent!, undefined, undefined, storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy), terrainMeshesOf(model.meshes, model.dataStore), model.dataStore)).get(detail.id)!;
    const lines = drawn.lines.map((l) => ({ a: { x: l.line.start.x, y: l.line.start.y }, b: { x: l.line.end.x, y: l.line.end.y } }));
    const box = (pts: { x: number; y: number }[]) => ({ x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) });
    const tags = mine.flatMap((d) => (d.shape.type === 'text' ? [box(textBoxOf(d.shape.p, d.shape.text, d.shape.height, d.shape.rotation, d.shape.frame, tableMeasure.frame.up, tableMeasure.widthOf, d.shape.align))] : []));
    const figures = dimsOf(result, detail.id).filter((d) => stampKey(d).startsWith('reveal:')).map((d) => {
      const l = dimensionLayout(d.shape, {}, tableMeasure.frame, tableMeasure.widthOf);
      return { label: l.label, leaders: l.lines.slice(3), a: d.shape.a, b: d.shape.b, angle: l.textAngle, box: box(textBoxOf(l.textAt, l.label, d.shape.height, l.textAngle, undefined, tableMeasure.frame.up, tableMeasure.widthOf, l.textAlign ?? 'center')) };
    });
    expect(figures.length, 'the window has reveal figures').toBeGreaterThan(0);
    // A segment crosses the box (shrunk a hair, so touching is not crossing) by the slab method.
    const crosses = (b: ReturnType<typeof box>, a: { x: number; y: number }, c: { x: number; y: number }) => {
      let [t0, t1] = [0, 1];
      for (const [p, q, lo, hi] of [[a.x, c.x, b.x0 + 1e-4, b.x1 - 1e-4], [a.y, c.y, b.y0 + 1e-4, b.y1 - 1e-4]] as const) {
        const dp = q - p;
        if (Math.abs(dp) < 1e-12) { if (p < lo || p > hi) return false; continue; }
        const [u, v] = [(lo - p) / dp, (hi - p) / dp];
        [t0, t1] = [Math.max(t0, Math.min(u, v)), Math.min(t1, Math.max(u, v))];
      }
      return t0 <= t1;
    };
    for (const f of figures) {
      expect(lines.filter((l) => crosses(f.box, l.a, l.b)).length, `"${f.label}" stands over a drawing line`).toBe(0);
      expect(tags.filter((t) => t.x0 < f.box.x1 && f.box.x0 < t.x1 && t.y0 < f.box.y1 && f.box.y0 < t.y1).length, `"${f.label}" stands over a tag`).toBe(0);
    }
    // The leaders cross no other leader, and a figure stands at the middle of its own span (beside the line, upright) or has its leader.
    const meet = (p: { a: Pt; b: Pt }, q: { a: Pt; b: Pt }) => {
      const side = (o: Pt, u: Pt, v: Pt) => (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x);
      return side(p.a, p.b, q.a) * side(p.a, p.b, q.b) < 0 && side(q.a, q.b, p.a) * side(q.a, q.b, p.b) < 0;
    };
    const leaders = figures.flatMap((f, i) => f.leaders.map((l) => ({ i, l })));
    for (const x of leaders) for (const y of leaders) if (x.i < y.i) expect(meet(x.l, y.l), `the leaders of "${figures[x.i].label}" and "${figures[y.i].label}" cross`).toBe(false);
    for (const f of figures) {
      if (f.leaders.length > 0) continue;
      const [lo, hi] = [Math.min(f.a.y, f.b.y), Math.max(f.a.y, f.b.y)], at = (f.box.y0 + f.box.y1) / 2;
      expect(at >= lo && at <= hi, `"${f.label}" stands at ${at.toFixed(3)}, outside its span ${lo.toFixed(3)} to ${hi.toFixed(3)}`).toBe(true);
      expect(f.angle, `"${f.label}" is written upright`).toBe(0);
    }
  }, 300_000);

  it('adds no strings through the thickness to a detail at 1:100, which keeps its refusal', async () => {
    const detail = detailOf(100);
    const result = await run([...set.document.views, detail], detail.id);
    expect(dimsOf(result, detail.id)).toEqual([]);
  }, 300_000);

  it('dimensions the 1:100 plans exactly as before the detail rule (byte for byte)', async () => {
    // Hashes of every draft the whole set's annotation drafts on the plan, taken on main before the detail rule was written, with the view's own (random) id left out.
    // Erdgeschoss was 060df7e38c76b1ff until the names of rooms 5 and 6 moved off section B's cut line (`moveOffLines`); its 66 dimensions are the same.
    // Both changed again when the run gave DIMALL the drawing's lines: the attic's 11.40 left the roof wall and the room figures stand off the wall faces; as many dimensions as before.
    // Both changed again when a window's tag came to stand beside the middle of the window instead of one jamb: compared draft by draft, only those tags moved, and one depth of a room that had kept off one stands elsewhere.
    // Erdgeschoss was 3b5ce47c64710f76 until a room's line stood 3.5 mm off the wall beside it where it can: compared draft by draft, three room dimensions stand elsewhere with the same figures, nothing else moved.
    // And 660377a78023a493 until a figure on a section's cut line got paper behind it (`over-lines.ts`): five did, nothing moved.
    // And f0078831d3d667f8 until a moved figure kept out of the column of its neighbours and its leader off theirs: only short figures on the outer strings stand elsewhere, 0.30 past the ends of its strings among them.
    // Dachgeschoss was 9 dimensions, 0ac88c9f578dcbb0, until an attic was measured to the ends of its gables and not to where the roof cuts them off (`cut-short.ts`): 7.58 became 10.00, and the sides under the eaves got their 12.00.
    const before: Record<string, [number, string]> = { Dachgeschoss: [11, '1949893baf727491'], Erdgeschoss: [66, '7188a9f8e90e9dac'] };
    for (const v of set.document.views.filter((x): x is PlanProjectView => x.kind === 'plan')) {
      const result = await run(set.document.views, v.id);
      const dims = dimsOf(result, v.id).length;
      const hash = createHash('sha256').update(JSON.stringify(result.all).split(v.id).join('VIEW')).digest('hex').slice(0, 16);
      console.log(`measure: ${v.name} ${dims} dimensions, ${hash}`);
      expect([dims, hash]).toEqual(before[v.name]);
    }
  }, 300_000);

  it('annotates the 1:100 elevations exactly as before elevation details were dimensioned (byte for byte)', async () => {
    // Hashes of every draft the whole set's annotation drafts on each elevation, taken on main before this rule was written, with the view's own (random) id left out.
    // Since elevations carry door and window tags (#1028) the hash leaves out those marks and every draft's id (the marks come first and move the ids);
    // the same values were taken with the sources before #1028, which draw no marks, so what this rule must not change is still pinned.
    const before: Record<string, string> = { 'North Elevation': '7650ccd24f55d273', 'East Elevation': '62987e8208af5371', 'South Elevation': '934754fde857f3ac', 'West Elevation': '36931458b6a140e8' };
    const now: Record<string, string> = {};
    for (const v of set.document.views.filter((x) => x.kind === 'elevation')) {
      const result = await run(set.document.views, v.id);
      const kept = result.all.filter((d) => d.params?.atype !== 'tagall-mark').map(({ id: _id, ...rest }) => rest);
      const hash = createHash('sha256').update(JSON.stringify(kept).split(v.id).join('VIEW')).digest('hex').slice(0, 16);
      console.log(`measure: ${v.name} ${hash}`);
      now[v.name] = hash;
    }
    expect(now).toEqual(before);
  }, 300_000);
});
