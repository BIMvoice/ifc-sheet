/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, expect, it } from 'vitest';
import { hasStructuralPlan, wallBearingOf, type WallSource } from './wall-bearing.js';
import { disciplineOmits, type FactsElement } from './discipline-plan.js';
import type { PlanProjectView } from './document.js';
import { describeReadiness, structuralReadiness } from './readiness.js';

/** A model of walls by express id, each with the LoadBearing it states; `null`: none. */
const model = (walls: Record<number, boolean | null>): WallSource => ({
  store: { entityIndex: { byType: new Map([['IFCWALL', Object.keys(walls).map(Number)]]), byId: new Map() } } as unknown as WallSource['store'],
  element: (id): FactsElement => ({
    className: () => 'IfcWall', attribute: () => '', typePropertySets: () => [],
    propertySets: () => (walls[id] === null ? [] : [{ name: 'Pset_WallCommon', properties: [{ name: 'LoadBearing', value: walls[id] }] }]),
  }),
});

describe('what the walls say of LoadBearing', () => {
  it('counts the models drawn together as one', () => {
    expect(wallBearingOf([model({ 1: null, 2: null, 3: false }), model({ 1: true })])).toEqual({ walls: 4, bearing: 1, silent: 2 });
  });

  it('is said once a structural plan depends on it, and not when one wall is stated load-bearing', () => {
    const said = (walls: Record<number, boolean | null>) => structuralReadiness(wallBearingOf([model(walls)])).map((f) => describeReadiness(f).missing);
    expect(said({ 1: null, 2: null, 3: false })).toEqual(['No wall is stated load-bearing: 2 of 3 walls have no LoadBearing (Pset_WallCommon).']);
    expect(said({ 1: false, 2: false })).toEqual(['Walls: 2, every one stated not load-bearing (LoadBearing FALSE in Pset_WallCommon).']);
    expect(said({ 1: true, 2: null })).toEqual([]);
    expect(said({})).toEqual([]);
  });

  it('matters to a structural plan only', () => {
    const plan = { kind: 'plan' } as PlanProjectView;
    expect(hasStructuralPlan([plan, { ...plan, discipline: 'roof' }])).toBe(false);
    expect(hasStructuralPlan([plan, { ...plan, discipline: 'structural' }])).toBe(true);
    expect(hasStructuralPlan(undefined)).toBe(false);
  });

  it('is asked at most once for a plan, and only when a wall says nothing', () => {
    const view = { kind: 'plan', discipline: 'structural', level: { name: 'Ground', elevation: 0, storeyGlobalIds: [] } } as unknown as PlanProjectView;
    const wall = (loadBearing: boolean | null) => ({ className: 'IFCWALL', predefinedType: '', loadBearing, storeyElevation: 0, aggregateClass: '', hostClass: '', hostPredefinedType: '' });
    let asked = 0;
    const omits = disciplineOmits(view, [], (id) => wall(id === 1 ? true : id === 2 ? false : null), () => { asked++; return true; })!;
    expect([omits(1), omits(2), asked]).toEqual([false, true, 0]);
    expect([omits(3), omits(4), asked]).toEqual([false, false, 1]);
  });
});
