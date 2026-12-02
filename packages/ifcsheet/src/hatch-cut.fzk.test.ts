/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #985, #988 on AC20-FZK-Haus: the ground floor plan's cut walls joined into one hatch with the rooms as holes, every cut face of
 * one material, and the joined hatch rebuilt from a changed copy of the model in which the interior wall Wand-Int-ERDG-4 stands
 * 0.5 m further along x. The plan is cut through the command line's own path (`openModel`, `generateViewDrawings`).
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { generateDefaultSet } from './default-set.js';
import type { PlanProjectView } from './document.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { cutFaceAt, cutFacesOf, cutHatchAt, rebuildCutHatch, sameLoops, type CutFace } from './hatch-cut.js';
import { headlessMaterialSource } from './material-colour.js';
import type { Pt } from './hatch-pt.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found: run `pnpm fixtures`' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the joined hatch test: ${missing}`);

/** Wand-Int-ERDG-4 is placed at (7.41, 4.25); the changed copy puts it at (7.91, 4.25). */
const MOVED_WALL = '2XPyKWY018sA1ygZKgQPtU';
/** A plan cut at 2.45 m passes above the doors and windows of the ground floor: its walls run round each room unbroken. */
const CUT = 2.45;
const area = (r: readonly Pt[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2);
const signed = (r: readonly Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
const box = (faces: readonly CutFace[]) => {
  const pts = faces.flatMap((f) => f.outer);
  return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
};

async function groundPlanFaces(bytes: Uint8Array): Promise<{ model: OpenedModel; faces: CutFace[]; drawing: Drawing2D }> {
  const model = await openModel(bytes);
  const set = generateDefaultSet(model, { now: 0 });
  if (!set || !model.extent) throw new Error('no set: the model has no extent');
  const plan: PlanProjectView = { id: 'p', kind: 'plan', name: 'p', createdAt: 0, level: set.levels.find((l) => l.name === 'Erdgeschoss')!, cutHeight: CUT, viewDepth: 0 };
  const drawing = (await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent)).get('p')!;
  const store = model.dataStore!;
  const names = headlessMaterialSource(store);
  const faces = cutFacesOf(drawing.cutPolygons, (id) => store.entities.getGlobalId(id) || null, (p) => names.nameOf(p, 'sole'));
  return { model, faces, drawing };
}

describe.skipIf(missing !== null)('joined cut walls of the FZK ground floor in one hatch', () => {
  let faces: CutFace[];
  let movedFaces: CutFace[];
  let wallGuids: Set<string>;

  beforeAll(async () => {
    const text = readFileSync(FZK, 'utf8');
    const original = await groundPlanFaces(new TextEncoder().encode(text));
    faces = original.faces;
    wallGuids = new Set(faces.filter((f) => /^IFCWALL/i.test(f.ifcType)).map((f) => f.guid));
    const changed = text.replace('#14980= IFCCARTESIANPOINT((7.41,4.25,0.));', '#14980= IFCCARTESIANPOINT((7.91,4.25,0.));');
    expect(changed).not.toBe(text);
    movedFaces = (await groundPlanFaces(new TextEncoder().encode(changed))).faces;
  }, 180_000);

  const onWall = (fs: readonly CutFace[], guid: string): Pt => {
    const f = fs.find((x) => x.guid === guid)!;
    const xs = f.outer.map((p) => p.x), ys = f.outer.map((p) => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };

  it('the plan cuts the nine walls of the ground floor', () => {
    expect(wallGuids.size).toBe(9);
    expect(faces.some((f) => f.guid === MOVED_WALL)).toBe(true);
  });

  it('one click on a wall gives ONE hatch over every wall joined to it, with the rooms as holes and nothing but walls', () => {
    const at = onWall(faces, MOVED_WALL);
    expect(faces[cutFaceAt(at, faces)].guid).toBe(MOVED_WALL);
    const hatch = cutHatchAt(at, faces, 'joined')!;
    expect(hatch.source.mode).toBe('joined');
    expect(hatch.source.guids.every((g) => wallGuids.has(g))).toBe(true);
    // The interior walls stand on the outer ones, so every wall of the floor is reached.
    expect(new Set(hatch.source.guids)).toEqual(wallGuids);
    const outers = hatch.loops.filter((l) => signed(l) > 0);
    const holes = hatch.loops.filter((l) => signed(l) < 0);
    // One continuous outline round the nine walls, and the four rooms as holes.
    expect(outers).toHaveLength(1);
    expect(holes).toHaveLength(4);
    const wallArea = faces.filter((f) => wallGuids.has(f.guid)).reduce((s, f) => s + area(f.outer) - f.holes.reduce((h, r) => h + area(r), 0), 0);
    const hatched = outers.reduce((s, l) => s + area(l), 0) - holes.reduce((s, l) => s + area(l), 0);
    expect(hatched).toBeGreaterThan(wallArea * 0.98);
    expect(hatched).toBeLessThan(wallArea * 1.02);
  });

  it('a click on a wall\'s material gives every cut face of that material, and only those', () => {
    const at = onWall(faces, MOVED_WALL);
    const material = faces[cutFaceAt(at, faces)].material;
    expect(material).toBeTruthy();
    const hatch = cutHatchAt(at, faces, 'material')!;
    expect(hatch.source.material).toBe(material);
    const ofMaterial = new Set(faces.filter((f) => f.material?.toLowerCase() === material!.toLowerCase()).map((f) => f.guid));
    expect(new Set(hatch.source.guids)).toEqual(ofMaterial);
    expect(ofMaterial.size).toBeLessThan(new Set(faces.map((f) => f.guid)).size);
  });

  it('after the wall moved 0.5 m the hatch is rebuilt over where it is now', () => {
    const hatch = cutHatchAt(onWall(faces, MOVED_WALL), faces, 'joined')!;
    const before = box(faces.filter((f) => f.guid === MOVED_WALL));
    const after = box(movedFaces.filter((f) => f.guid === MOVED_WALL));
    expect(after.x0 - before.x0).toBeCloseTo(0.5, 3);
    const rebuilt = rebuildCutHatch(hatch.source, movedFaces)!;
    expect(sameLoops(rebuilt.loops, hatch.loops)).toBe(false);
    expect(rebuilt.source.guids).toContain(MOVED_WALL);
    // The wall runs along x: where its west end stood is hatched no more, and its middle still is.
    const inside = (p: Pt, loops: Pt[][]) => loops.filter((l) => {
      let c = false;
      for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i].y > p.y) !== (l[j].y > p.y) && p.x < ((l[j].x - l[i].x) * (p.y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) c = !c;
      return c;
    }).length % 2 === 1;
    const y = (before.y0 + before.y1) / 2;
    const leftBehind = { x: before.x0 + 0.25, y };
    expect(inside(leftBehind, hatch.loops)).toBe(true);
    expect(inside(leftBehind, rebuilt.loops)).toBe(false);
    expect(inside(onWall(movedFaces, MOVED_WALL), rebuilt.loops)).toBe(true);
    // Unchanged faces rebuild to the same loops: a reload with nothing moved writes nothing.
    expect(sameLoops(rebuildCutHatch(hatch.source, faces)!.loops, hatch.loops)).toBe(true);
  });

  it('when every wall it was made from is gone it gives null: kept, and listed', () => {
    const hatch = cutHatchAt(onWall(faces, MOVED_WALL), faces, 'joined')!;
    expect(rebuildCutHatch(hatch.source, faces.filter((f) => !wallGuids.has(f.guid)))).toBeNull();
  });
});
