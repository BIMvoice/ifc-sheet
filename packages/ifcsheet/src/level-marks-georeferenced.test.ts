/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The level marks LEVELALL puts on the elevations of a model far from the origin print the storeys' Elevation, through the engine
 * (`annotateSetHeadless`, what `ifcsheet build --annotate` runs) and on its sheets (`sheetGraphics`, which the PDF and the DXF are
 * written from).
 *
 * The fixture is the #226 one (`plan-cut-above-top.ifc`) with its site placed at E 500000, N 6000000 and its storeys lowered by
 * 3 m: Nivel 1 (four walls, 3.0 m high) at Elevation -3.0, Nivel 2 (one slab, 0.3 m) at 0.0.
 *
 * The RTC offset the wasm pass takes off, by `rtc_offset_from_translations` (`rust/geometry/src/router/rtc_offset.rs`): it samples,
 * in file order, every element with a Representation (the site, the building and the storeys carry none), each voting its
 * placement's translation when that is already past 1 km. The four walls stand on Nivel 1's placement, (500000, 6000000, -3); the
 * slab on Nivel 2's, (500000, 6000000, 0). The median per axis is element `len / 2` = 2 of the sorted values: Z [-3, -3, -3, -3, 0]
 * gives -3, and the centroid is past 1 km, so the offset is (500000, 6000000, -3). The meshes are then 3 m higher than the model:
 * Nivel 1's floor at y = 0, Nivel 2's at 3, the slab's top at 3.3.
 *
 * Nivel 2 is the ground storey (its Elevation is nearest 0), so the facade elevations stand on a ground line at its floor and
 * Nivel 1 is a basement: its walls are drawn hidden below that line and give LEVELALL no element (see the second test). The marks
 * are Nivel 2's floor and the slab's top. Before the fix they read the drawing's y (`drawingToWorld(plane, p).y`): +3.00 and +3.30,
 * where the building says 0.00 and +0.30; the `toEqual` of the second test and the figures of the third break.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { annotateSetHeadless, annotationsOf, openModel, sheetGraphics, type HeadlessAnnotateResult, type OpenedModel } from './headless.js';
import type { AnnotateChoices } from './annotate/choices.js';
import { storeyNameOf } from './level-names.js';

const FIXTURE = fileURLToPath(new URL('../../../apps/viewer/src/project/__fixtures__/plan-cut-above-top.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FIXTURE) ? 'plan-cut-above-top.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the georeferenced level marks test: ${missing}`);

const CHANGES: [from: string, to: string][] = [
  ['#101=IFCCARTESIANPOINT((0.,0.,0.));', '#101=IFCCARTESIANPOINT((500000.,6000000.,0.));'],
  ['#111=IFCCARTESIANPOINT((0.,0.,0.0));', '#111=IFCCARTESIANPOINT((0.,0.,-3.0));'],
  ["'Nivel 1',$,$,#113,$,$,.ELEMENT.,0.0);", "'Nivel 1',$,$,#113,$,$,.ELEMENT.,-3.0);"],
  ['#115=IFCCARTESIANPOINT((0.,0.,3.0));', '#115=IFCCARTESIANPOINT((0.,0.,0.0));'],
  ["'Nivel 2',$,$,#117,$,$,.ELEMENT.,3.0);", "'Nivel 2',$,$,#117,$,$,.ELEMENT.,0.0);"],
];

const LEVELS_ONLY: AnnotateChoices = { plan: [], elevation: ['levelall'], section: [] };
const round = (v: number): number => Math.round(v * 100) / 100;

describe.skipIf(missing !== null)('level marks on the elevations of a model far from the origin', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let done: HeadlessAnnotateResult;

  beforeAll(async () => {
    let text = readFileSync(FIXTURE, 'utf8');
    for (const [from, to] of CHANGES) {
      if (!text.includes(from)) throw new Error(`the fixture no longer has ${from}`);
      text = text.replace(from, to);
    }
    model = await openModel(new TextEncoder().encode(text));
    set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 22) })!;
    let n = 0;
    done = await annotateSetHeadless({ model, set, choices: LEVELS_ONLY, existing: [], newId: () => `d${++n}` });
  }, 120_000);

  it('the fixture is what the test needs: rebased by an offset whose Z is -3, storeys at -3 and 0', () => {
    // If this fails the fixture, not the fix, needs another look: the case needs an RTC offset whose Z is not 0.
    expect(model.coordinateInfo?.wasmRtcOffset?.z).toBeCloseTo(-3, 6);
    expect(model.storeys.map((s) => s.elevation).sort((a, b) => a - b)).toEqual([-3, 0]);
    // The floors: in the meshes' frame, and as heights of the model.
    expect(set.levels.map((l) => round(l.floorY!)).sort((a, b) => a - b)).toEqual([0, 3]);
    expect(set.levels.map((l) => round(l.floorZ!)).sort((a, b) => a - b)).toEqual([-3, 0]);
  });

  it('a mark at a storey reads the storey\'s Elevation, and the top the slab\'s top, and names its storey', () => {
    const elevations = new Set(set.document.views.filter((v) => v.kind === 'elevation').map((v) => v.id));
    const marks = done.all.flatMap((d) => (elevations.has(d.viewId) && d.shape.type === 'level' ? [d.shape] : []));
    expect(marks.length).toBeGreaterThan(0);
    // Nivel 2's floor and the top of the slab. Before the fix: [3, 3.3].
    // Nivel 1 (-3) has no mark, on main as here, and rightly: a facade elevation stands on a ground line at the ground storey's floor
    // (`groundY: groundLevelY(levels)`, view-drawings.ts:202, the storey whose Elevation is nearest 0: Nivel 2), what lies below it is
    // drawn hidden (`splitAtGround`, ground.ts:310), a hidden line is no element of the view (`viewElements`, labels/view-elements.ts:87),
    // and LEVELALL marks only the levels within the height of the elements it sees (levelall/plan.ts:96). The basement's floor is
    // below all of them.
    expect([...new Set(marks.map((m) => round(m.value)))].sort((a, b) => a - b)).toEqual([0, 0.3]);
    const ground = marks.filter((m) => round(m.value) === 0);
    expect(ground.length).toBeGreaterThan(0);
    for (const m of ground) expect(storeyNameOf(m, set.levels)).toBe('Nivel 2');
  });

  it('the sheets print those figures', async () => {
    const sheets = await sheetGraphics({ ...set, document: { ...set.document, sheets: done.sheets } }, model, { annotations: annotationsOf(done.all, 'en') });
    // A level mark's figure leads its text (`levelLabel`); the engine writes a level's minus as U+2212 (`formatLevel`).
    const figures = new Set(sheets.flatMap((s) => s.texts.map((t) => t.text.split(' ')[0])).filter((t) => /^[+±\u2212]\d+\.\d\d$/.test(t)));
    // Before the fix: +3.00 and +3.30.
    expect(figures).toEqual(new Set(['±0.00', '+0.30']));
  }, 120_000);
});
