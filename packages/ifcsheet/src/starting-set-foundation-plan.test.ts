/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The foundation plan in the starting set (ROADMAP, Milestone 2): a model with footings or piles starts with a foundation
 * plan on its lowest level, the discipline starter "Add a drawing" makes (`discipline-plans.ts`), on a sheet of its own
 * after the last plans sheet. Every other view and sheet is the one the set has without it: same number, name, paper,
 * scale and place. A model with neither starts with the set it had before, and a set made by a set template, or saved
 * before, gains none.
 * Synthetic models first (no wasm), then IfcOpenHouse (one storey, one IfcFooting) and AC20-FZK-Haus (no footing), opened.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet, type SetModel } from './default-set.js';
import { isFootingOrPile } from './discipline-filter.js';
import { DISCIPLINES, hasFootingsOrPiles, startingFoundationPlan } from './discipline-plans.js';
import type { PlanProjectView, ProjectLevel } from './document.js';
import { groundPlan } from './ground-plan.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';
import { storeyFloorsOf } from './plan-projection.js';
import { readProjectFile } from './project-read.js';
import { projectSetOf } from './project-set.js';
import { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION } from './project-version.js';
import { captureSetTemplate, ruleOf } from './set-template.js';

const NOW = Date.UTC(2026, 11, 22);

/** A 12 x 8 m house: a ground floor at 0 and a first floor at 3 m, a basement at -3 m when asked. */
const house = (footingsOrPiles: boolean, basement = false): SetModel => ({
  storeys: [
    ...(basement ? [{ name: 'Basement', elevation: -3, globalId: 'gB' }] : []),
    { name: 'Ground', elevation: 0, globalId: 'g0' },
    { name: 'First', elevation: 3, globalId: 'g1' },
  ],
  extent: { min: { x: 0, y: basement ? -3 : -1, z: 0 }, max: { x: 12, y: 6, z: 8 } },
  ...(footingsOrPiles ? { footingsOrPiles: true } : {}),
  proposalInput: () => null,
});

const plansOf = (set: DefaultSet): PlanProjectView[] => set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan');
const foundationPlans = (set: DefaultSet): PlanProjectView[] => plansOf(set).filter((v) => v.discipline === 'foundation');
/** The plans' sheets: number, name and the names of the views they hang, in order. */
const planSheets = (set: DefaultSet) => set.document.sheets
  .filter((s) => s.number.startsWith('A-1'))
  .map((s) => [s.number, s.name, ...(s.viewports ?? []).map((vp) => set.document.views.find((v) => v.id === vp.viewId)?.name)]);
/** Every sheet as it prints (the ids are fresh on each run): number, name, paper, and each viewport's view, scale and place. */
const printed = (set: DefaultSet) => set.document.sheets.map((s) => ({
  number: s.number, name: s.name, paper: s.paper, orientation: s.orientation, templateId: s.templateId,
  viewports: (s.viewports ?? []).map((vp) => ({ view: set.document.views.find((v) => v.id === vp.viewId)?.name, scale: vp.scale, x: vp.x, y: vp.y, center: vp.center })),
}));
/** The views but the foundation plan, by what they are: kind, name, scale and, for a plan, its level and cut. */
const otherViews = (set: DefaultSet) => set.document.views.filter((v) => !(v.kind === 'plan' && v.discipline)).map((v) => ({
  kind: v.kind, name: v.name, scale: v.scale, ...(v.kind === 'plan' ? { level: v.level.name, cutHeight: v.cutHeight, viewDepth: v.viewDepth } : {}),
}));

describe('the foundation plan in the starting set, of a model with footings or piles', () => {
  it('is exactly one plan, on the lowest level, set up as the foundation starter of "Add a drawing"', () => {
    const set = generateDefaultSet(house(true), { now: NOW })!;
    const found = foundationPlans(set);
    expect(found).toHaveLength(1);
    const [plan] = found;
    expect(plan).toMatchObject({
      kind: 'plan', name: 'Foundation Plan - Ground', discipline: 'foundation', orientation: 'building', auto: false, createdAt: NOW,
      cutHeight: DISCIPLINES.foundation.cutHeight, viewDepth: DISCIPLINES.foundation.viewDepth,
    });
    expect(plan.level).toEqual({ name: 'Ground', elevation: 0, storeyGlobalIds: ['g0'] });
    expect(plan.graphics?.presetId).toBe(DISCIPLINES.foundation.presetId);
    expect(plan.graphics?.categories).toEqual(DISCIPLINES.foundation.categories);
    expect(plan.graphics?.categories, 'its own copy, not the preset').not.toBe(DISCIPLINES.foundation.categories);
  });

  it('hangs on a sheet of its own, numbered after the last plans sheet; the storeys keep their sheets', () => {
    expect(planSheets(generateDefaultSet(house(true), { now: NOW })!)).toEqual([
      ['A-101', 'Floor plans', 'Ground', 'First'],
      ['A-102', 'Foundation Plan - Ground', 'Foundation Plan - Ground'],
    ]);
    const basement = generateDefaultSet(house(true, true), { now: NOW })!;
    expect(foundationPlans(basement).map((v) => v.level.name)).toEqual(['Basement']);
    expect(planSheets(basement)).toEqual([
      ['A-101', 'Floor plans 1', 'Basement', 'Ground'],
      ['A-102', 'Floor plans 2', 'First'],
      ['A-103', 'Foundation Plan - Basement', 'Foundation Plan - Basement'],
    ]);
  });

  it('changes no other view or sheet: each keeps the number, name, paper, scale and place it has in the set of the model without footings', () => {
    for (const basement of [false, true]) {
      const set = generateDefaultSet(house(true, basement), { now: NOW })!;
      const without = generateDefaultSet(house(false, basement), { now: NOW })!;
      const [plan] = foundationPlans(set);
      const own = printed(set).filter((s) => s.viewports.some((vp) => vp.view === plan.name));
      expect(own, 'one sheet holds the foundation plan, and only it').toHaveLength(1);
      expect(own[0].viewports).toHaveLength(1);
      expect(printed(set).filter((s) => s.number !== own[0].number)).toEqual(printed(without));
      expect(otherViews(set)).toEqual(otherViews(without));
      expect(groundPlan(set.document.views)?.name).toBe('Ground');
    }
  });

  it('is at its own scale: the storeys print two to an A3 at 1:100, the foundation plan alone fits one at 1:50', () => {
    const set = generateDefaultSet(house(true), { now: NOW })!;
    const sheets = printed(set).filter((s) => s.number.startsWith('A-1'));
    expect(sheets.map((s) => [s.number, s.paper, ...s.viewports.map((vp) => vp.scale)])).toEqual([['A-101', 'A3', 100, 100], ['A-102', 'A3', 50]]);
    expect(foundationPlans(set)[0].scale, 'the plan takes the scale it is drawn at').toBe(50);
  });

  it('is named in the language the set is named in', () => {
    expect(foundationPlans(generateDefaultSet(house(true), { now: NOW, language: 'ro' })!).map((v) => v.name)).toEqual(['Plan de fundații - Ground']);
  });
});

describe('no foundation plan in the starting set', () => {
  it('of a model with neither footings nor piles: no discipline plan and no sheet for one, the plans paired as before', () => {
    const set = generateDefaultSet(house(false), { now: NOW })!;
    expect(plansOf(set).filter((v) => v.discipline)).toEqual([]);
    expect(planSheets(set)).toEqual([['A-101', 'Floor plans', 'Ground', 'First']]);
  });

  it('made by a set template: the template says what the set holds', () => {
    const auto = generateDefaultSet(house(false), { now: NOW })!;
    const template = captureSetTemplate({ name: 'Office', views: auto.document.views, sheets: auto.document.sheets });
    const ruled = generateDefaultSet(house(true), { now: NOW, setTemplate: template })!;
    expect(foundationPlans(ruled)).toEqual([]);
  });
});

describe('a set template saved from a starting set with a foundation plan in it', () => {
  it('is the template saved without it: the storeys named alike, no rule for the foundation plan nor a sheet for it', () => {
    const set = generateDefaultSet(house(true, true), { now: NOW })!;
    const template = captureSetTemplate({ name: 'Office', views: set.document.views, sheets: set.document.sheets });
    expect(template.sheets.filter((s) => s.series === 'plans').map((s) => s.slots.map((slot) => slot.view))).toEqual([
      [{ kind: 'plan', storey: -1 }, { kind: 'plan', storey: 0 }],
      [{ kind: 'plan', storey: 1 }],
    ]);
    const without = generateDefaultSet(house(false, true), { now: NOW })!;
    expect(template.sheets).toEqual(captureSetTemplate({ name: 'Office', views: without.document.views, sheets: without.document.sheets }).sheets);
    expect(ruleOf(foundationPlans(set)[0], set.document.views)).toBeNull();
  });
});

describe('what makes a foundation plan in the starting set', () => {
  it('is an IfcFooting or an IfcPile, written in any case; no other class', () => {
    for (const c of ['IfcFooting', 'IFCFOOTING', 'IfcPile', 'IFCPILE']) expect(isFootingOrPile(c), c).toBe(true);
    for (const c of ['IfcWall', 'IfcSlab', 'IfcBuildingElementProxy', 'IfcDeepFoundation', 'IfcCaissonFoundation', '']) expect(isFootingOrPile(c), c).toBe(false);
    expect(hasFootingsOrPiles([{ ifcType: 'IfcWall' }, { ifcType: 'IfcPile' }])).toBe(true);
    expect(hasFootingsOrPiles([{ ifcType: 'IfcWall' }, {}])).toBe(false);
    expect(hasFootingsOrPiles(null)).toBe(false);
  });

  it('is asked once: none without footings or piles, none without levels, none when the views hold a foundation plan already', () => {
    const levels: ProjectLevel[] = [{ name: 'Ground', elevation: 0, storeyGlobalIds: ['g0'] }, { name: 'Basement', elevation: -3, storeyGlobalIds: ['gB'] }];
    expect(startingFoundationPlan(false, [], levels)).toBeNull();
    expect(startingFoundationPlan(true, [], [])).toBeNull();
    const plan = startingFoundationPlan(true, [], levels);
    expect(plan?.level.name).toBe('Basement');
    expect(startingFoundationPlan(true, [{ ...plan!, createdAt: 0 }], levels)).toBeNull();
  });
});

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const OPEN_HOUSE = here('../../../apps/viewer/src/test/__fixtures__/IfcOpenHouse_IFC4.ifc');
const FZK = here('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc');
const WASM = here('../../wasm/pkg/ifc-lite_bg.wasm');
const noWasm = existsSync(WASM) ? null : 'wasm bundle not built: run `pnpm build:wasm:fetch`';
if (noWasm) console.warn(`[ifcsheet] skipping the foundation plan in the starting set of the opened models: ${noWasm}`);

describe.skipIf(noWasm !== null || !existsSync(OPEN_HOUSE))('the foundation plan in the starting set of IfcOpenHouse (one storey, one IfcFooting)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  let plan: PlanProjectView;

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(OPEN_HOUSE)));
    const made = generateDefaultSet(model, { now: NOW });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
    [plan] = foundationPlans(set);
  }, 300_000);

  it('the premise: the footing is among the meshes the set is framed on', () => {
    expect(model.footingsOrPiles).toBe(true);
    expect(model.buildingMeshes.some((m) => m.ifcType === 'IfcFooting')).toBe(true);
  });

  it('is exactly one plan, on the lowest level', () => {
    expect(foundationPlans(set)).toHaveLength(1);
    const lowest = [...set.levels].sort((a, b) => a.elevation - b.elevation)[0]!;
    expect(plan.level).toEqual({ name: lowest.name, elevation: lowest.elevation, storeyGlobalIds: lowest.storeyGlobalIds });
    expect(plan.name).toBe(`Foundation Plan - ${lowest.name}`);
  });

  it('hangs alone on A-102, after the plan of the storey, which stays the ground plan the sections are cut on', () => {
    const storey = plansOf(set).find((v) => !v.discipline && !v.site)!;
    expect(planSheets(set)).toEqual([['A-101', 'Floor plans', storey.name], ['A-102', plan.name, plan.name]]);
    expect(set.document.sheets.map((s) => s.number)).toEqual(['A-101', 'A-102', 'A-201', 'A-202', 'A-301']);
    expect(groundPlan(set.document.views)?.id).toBe(storey.id);
  });

  it('changes no other sheet or view: the set without it, one sheet less, every other at the same number, paper, scale and place', () => {
    const without = generateDefaultSet({ ...model, footingsOrPiles: false }, { now: NOW })!;
    expect(printed(set).filter((s) => s.number !== 'A-102')).toEqual(printed(without));
    expect(otherViews(set)).toEqual(otherViews(without));
    const [own] = printed(set).filter((s) => s.number === 'A-102');
    // One plan of the storey's size on the A3 the storey's plan is on: the scale that plan is at, 1:50.
    expect([own.paper, ...own.viewports.map((vp) => vp.scale)]).toEqual(['A3', 50]);
  });

  it('draws the footing below its cut, never cut, as wide as the footing is, and nothing else: the walls it cuts are no foundation', async () => {
    const floors = storeyFloorsOf(model.buildingMeshes, model.dataStore?.spatialHierarchy);
    const out = await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent!, (_v, e) => { throw e; }, () => {}, floors, [], model.dataStore);
    const drawn = out.get(plan.id)!;
    // The discipline's filter, as the app's (`discipline-filter.ts`): the walls on a storey at ±0.00 are cut at 1 m, and left out.
    const names = new Set([...drawn.cutPolygons, ...drawn.lines].map((item) => model.dataStore!.entities.getName(item.entityId)));
    expect([...names]).toEqual(['Footing']);
    const lines = drawn.lines.filter((l) => l.ifcType === 'IfcFooting');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => l.category === 'cut')).toEqual([]);
    const xs = lines.flatMap((l) => [l.line.start.x, l.line.end.x]);
    const ys = lines.flatMap((l) => [l.line.start.y, l.line.end.y]);
    const spans = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].sort((a, b) => a - b);
    expect(spans[0]).toBeCloseTo(5.46, 1);
    expect(spans[1]).toBeCloseTo(10.1, 1);
  });

  it('is not added to a set saved before it: printed with the model again, the saved set keeps every sheet number and id', () => {
    const saved = generateDefaultSet({ ...model, footingsOrPiles: false }, { now: NOW })!;
    expect(foundationPlans(saved), 'the saved set has none').toEqual([]);
    const doc = saved.document;
    const facts = readProjectFile(JSON.stringify({ format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, name: 'Saved', views: doc.views, viewTemplates: doc.viewTemplates, titleBlock: doc.titleBlock, sheets: doc.sheets }));
    const reopened = projectSetOf({ name: facts.name, set: facts.set }, model)!;
    const rows = (s: DefaultSet) => s.document.sheets.map((sheet) => [sheet.id, sheet.number, sheet.name, ...(sheet.viewports ?? []).map((vp) => vp.viewId)]);
    expect(rows(reopened)).toEqual(rows(saved));
    expect(reopened.document.views.map((v) => v.id)).toEqual(doc.views.map((v) => v.id));
    expect(foundationPlans(reopened)).toEqual([]);
  });
});

describe.skipIf(noWasm !== null || !existsSync(FZK))('no foundation plan in the starting set of AC20-FZK-Haus, which has no footing or pile', () => {
  it('makes the views and sheets it made before', async () => {
    const model = await openModel(new Uint8Array(readFileSync(FZK)));
    expect(model.footingsOrPiles).toBeUndefined();
    const set = generateDefaultSet(model, { now: NOW })!;
    expect(plansOf(set).filter((v) => v.discipline)).toEqual([]);
    expect(set.document.views.map((v) => `${v.kind} ${v.name}`).sort()).toEqual([
      '3d {3D}', 'elevation East Elevation', 'elevation North Elevation', 'elevation South Elevation', 'elevation West Elevation',
      'plan Dachgeschoss', 'plan Erdgeschoss', 'section Section A-A', 'section Section B-B',
    ]);
    expect(set.document.sheets.map((s) => [s.number, s.name, ...(s.viewports ?? []).map((vp) => set.document.views.find((v) => v.id === vp.viewId)?.name).sort()])).toEqual([
      ['A-101', 'Floor plans', 'Dachgeschoss', 'Erdgeschoss'],
      ['A-201', 'Elevations, south and north', 'North Elevation', 'South Elevation'],
      ['A-202', 'Elevations, east and west', 'East Elevation', 'West Elevation'],
      ['A-301', 'Sections', 'Section A-A', 'Section B-B'],
    ]);
  }, 300_000);
});
