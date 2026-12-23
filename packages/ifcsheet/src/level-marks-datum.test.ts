/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Level marks read heights relative to the project's ±0.00, on plans as on sections and elevations, through the engine
 * (`annotateSetHeadless`, what `ifcsheet build --annotate` runs) and on its sheets (`sheetGraphics`, which the PDF and the DXF are
 * written from).
 *
 * The fixture is the #226 one (`plan-cut-above-top.ifc`, Nivel 1 with four walls 3.0 m high at Elevation 0.0, Nivel 2 with one slab
 * 0.3 m thick at Elevation 3.0) with its site, and the building and storeys on it, placed at E 500000, N 6000000 and 131.2 m up: a
 * georeferenced model that keeps its altitude in its placement. The storeys' floors are 131.2 and 134.2 m as heights of the model
 * (`floorZ`); the ground storey is Nivel 1 (its Elevation nearest 0), so the datum is 131.2 - 0 = 131.2 (`projectDatum`).
 *
 * A plan's mark at Nivel 1 read its Elevation, ±0.00, and an elevation's or a section's at the same floor read the model height,
 * +131.20 (and +134.20, +134.50). Now both read ±0.00: the `toEqual`s on mark values and the figures below break without the datum.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import { annotateSetHeadless, annotationsOf, openModel, sheetGraphics, type HeadlessAnnotateResult, type OpenedModel } from './headless.js';
import type { AnnotateChoices } from './annotate/choices.js';
import { levelMarkFloor, projectDatum } from './level-datum.js';
import { storeyNameOf } from './level-names.js';

const FIXTURE = fileURLToPath(new URL('../../../apps/viewer/src/project/__fixtures__/plan-cut-above-top.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FIXTURE) ? 'plan-cut-above-top.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the level marks datum test: ${missing}`);

/** The site's placement, which the building and both storeys are placed on (`#103`). */
const SITE: [from: string, to: string] = ['#101=IFCCARTESIANPOINT((0.,0.,0.));', '#101=IFCCARTESIANPOINT((500000.,6000000.,131.2));'];

const LEVELS_ONLY: AnnotateChoices = { plan: [], elevation: ['levelall'], section: ['levelall'] };
const round = (v: number): number => Math.round(v * 100) / 100;

describe.skipIf(missing !== null)('level marks of a model that keeps its altitude in its placement', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let done: HeadlessAnnotateResult;

  beforeAll(async () => {
    const text = readFileSync(FIXTURE, 'utf8');
    if (!text.includes(SITE[0])) throw new Error(`the fixture no longer has ${SITE[0]}`);
    model = await openModel(new TextEncoder().encode(text.replace(SITE[0], SITE[1])));
    set = generateDefaultSet(model, { now: Date.UTC(2026, 11, 22) })!;
    let n = 0;
    done = await annotateSetHeadless({ model, set, choices: LEVELS_ONLY, existing: [], newId: () => `d${++n}` });
  }, 120_000);

  const marksOn = (kind: 'elevation' | 'section') => {
    const views = new Set(set.document.views.filter((v) => v.kind === kind).map((v) => v.id));
    return done.all.flatMap((d) => (views.has(d.viewId) && d.shape.type === 'level' ? [d.shape] : []));
  };
  const valuesOf = (marks: { value: number }[]) => [...new Set(marks.map((m) => round(m.value)))].sort((a, b) => a - b);

  it('the fixture is what the test needs: storeys at Elevation 0 and 3, floors at 131.2 and 134.2 m, the datum 131.2', () => {
    // If this fails the fixture, not the datum, needs another look.
    expect(model.storeys.map((s) => s.elevation).sort((a, b) => a - b)).toEqual([0, 3]);
    expect(set.levels.map((l) => round(l.floorZ!)).sort((a, b) => a - b)).toEqual([131.2, 134.2]);
    expect(projectDatum(set.levels)).toBeCloseTo(131.2, 9);
  });

  it('the plan\'s mark at the ground storey reads ±0.00, and the upper storey +3.00', () => {
    const level = (name: string) => set.levels.find((l) => l.name === name)!;
    expect(levelMarkFloor(level('Nivel 1'), set.levels)).toBe(0);
    expect(levelMarkFloor(level('Nivel 2'), set.levels)).toBe(3);
  });

  it('an elevation\'s marks read ±0.00 and +3.00 at the floors and +3.30 at the slab\'s top, and name their storeys', () => {
    const marks = marksOn('elevation');
    expect(marks.length).toBeGreaterThan(0);
    // Before: [131.2, 134.2, 134.5].
    expect(valuesOf(marks)).toEqual([0, 3, 3.3]);
    for (const m of marks.filter((x) => round(x.value) === 0)) expect(storeyNameOf(m, set.levels)).toBe('Nivel 1');
    for (const m of marks.filter((x) => round(x.value) === 3)) expect(storeyNameOf(m, set.levels)).toBe('Nivel 2');
  });

  it('a section\'s marks read ±0.00 and +3.00 at the floors, as the plan does', () => {
    expect(set.document.views.some((v) => v.kind === 'section')).toBe(true);
    const values = valuesOf(marksOn('section'));
    expect(values).toEqual(expect.arrayContaining([0, 3]));
    // No mark reads a height of the model.
    for (const v of values) expect(Math.abs(v)).toBeLessThan(10);
  });

  it('the sheets print those figures', async () => {
    const sheets = await sheetGraphics({ ...set, document: { ...set.document, sheets: done.sheets } }, model, { annotations: annotationsOf(done.all, 'en') });
    // A level mark's figure leads its text (`levelLabel`); the engine writes a level's minus as U+2212 (`formatLevel`).
    const figures = new Set(sheets.flatMap((s) => s.texts.map((t) => t.text.split(' ')[0])).filter((t) => /^[+±\u2212]\d+\.\d\d$/.test(t)));
    expect(figures.has('±0.00')).toBe(true);
    expect(figures.has('+3.00')).toBe(true);
    // Before: +131.20, +134.20 and +134.50.
    for (const f of figures) expect(Number(f.slice(1))).toBeLessThan(10);
  }, 120_000);
});
