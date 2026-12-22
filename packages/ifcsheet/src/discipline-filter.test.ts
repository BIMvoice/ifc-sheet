/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The facts a discipline plan's filter reads, the one reading the app and `ifcsheet build` share (`discipline-filter.ts`):
 * LoadBearing is read the way the labels read a property (own sets first, then the type's), and a part of a wall is its
 * host, a window in a roof knows its host, a slab in a roof knows what aggregates it. Moved from the app's
 * `discipline-facts.test.ts` when the reading moved to the engine for the foundation plan in the starting set.
 */

import { RelationshipType } from '@ifc-lite/data';
import { describe, expect, it } from 'vitest';
import { factsOf, loadBearingOf, readElementFacts, type FactsElement, type FactsSource } from './discipline-filter.js';
import type { PropertySetLike } from './labels/label-resolve.js';

const sets = (name: string, value: unknown): PropertySetLike[] => [{ name, properties: [{ name: 'LoadBearing', value }] }];
const element = (own: PropertySetLike[], type: PropertySetLike[] = [], cls = 'IfcWall', predefined = ''): FactsElement => ({
  className: () => cls,
  attribute: (name) => (name === 'PredefinedType' ? predefined : ''),
  propertySets: () => own,
  typePropertySets: () => type,
});

describe('loadBearingOf', () => {
  it('reads the common property set of the element', () => {
    expect(loadBearingOf(element(sets('Pset_WallCommon', true)))).toBe(true);
    expect(loadBearingOf(element(sets('Pset_BeamCommon', false)))).toBe(false);
    expect(loadBearingOf(element(sets('Pset_SlabCommon', 'TRUE')))).toBe(true);
    expect(loadBearingOf(element(sets('Pset_ColumnCommon', '.F.')))).toBe(false);
  });

  it('is null without the property, with an unreadable value, or in a set that is not a common one', () => {
    expect(loadBearingOf(element([]))).toBeNull();
    expect(loadBearingOf(element(sets('Pset_WallCommon', undefined)))).toBeNull();
    expect(loadBearingOf(element(sets('Pset_WallCommon', 'maybe')))).toBeNull();
    expect(loadBearingOf(element(sets('Custom_Structure', true)))).toBeNull();
  });

  it('falls back to the type\'s property, and the element\'s own wins over it', () => {
    expect(loadBearingOf(element([], sets('Pset_WallCommon', true)))).toBe(true);
    expect(loadBearingOf(element(sets('Pset_WallCommon', false), sets('Pset_WallCommon', true)))).toBe(false);
  });
});

describe('factsOf', () => {
  it('upper-cases the class and the predefined type and carries the relations given', () => {
    expect(factsOf(element(sets('Pset_SlabCommon', true), [], 'IfcSlab', 'Roof'), 2.7, 'IfcRoof', { className: 'IfcSlab', predefinedType: 'Roof' })).toEqual({
      className: 'IFCSLAB', predefinedType: 'ROOF', loadBearing: true, storeyElevation: 2.7, aggregateClass: 'IFCROOF', hostClass: 'IFCSLAB', hostPredefinedType: 'ROOF',
    });
  });

  it('has no host and no aggregate by default', () => {
    const f = factsOf(element([]), null, '', null);
    expect([f.aggregateClass, f.hostClass, f.storeyElevation]).toEqual(['', '', null]);
  });
});

describe('readElementFacts, the one reading of the app and the engine', () => {
  // A tiny model: a load-bearing wall on the storey at -3 with a layer part, a roof slab aggregated into a roof with a window in its opening.
  const elements = new Map<number, FactsElement>([
    [1, element(sets('Pset_WallCommon', true), [], 'IfcWall', 'STANDARD')],
    [2, element([], [], 'IfcBuildingElementPart', 'NOTDEFINED')],
    [3, element([], [], 'IfcRoof', 'GABLE_ROOF')],
    [4, element([], [], 'IfcSlab', 'ROOF')],
    [5, element([], [], 'IfcOpeningElement', 'OPENING')],
    [6, element([], [], 'IfcWindow', 'WINDOW')],
  ]);
  const inverse = new Map<string, number>([
    [`2:${RelationshipType.Aggregates}`, 1], [`4:${RelationshipType.Aggregates}`, 3],
    [`6:${RelationshipType.FillsElement}`, 5], [`5:${RelationshipType.VoidsElement}`, 4],
  ]);
  const storeys = new Map<number, number>([[1, -3], [2, 0], [3, 6], [4, 6], [6, 6]]);
  const source: FactsSource<number> = {
    element: (id) => elements.get(id) ?? null,
    related: (id, type) => inverse.get(`${id}:${type}`) ?? null,
    storeyElevation: (id) => storeys.get(id) ?? null,
  };

  it('reads a layer part as its host: the host\'s class, LoadBearing and storey', () => {
    expect(readElementFacts(source, 2)).toEqual(readElementFacts(source, 1));
    expect(readElementFacts(source, 2)).toMatchObject({ className: 'IFCWALL', loadBearing: true, storeyElevation: -3, aggregateClass: '' });
  });

  it('reads what a slab is aggregated into, and the element a window\'s opening cuts', () => {
    expect(readElementFacts(source, 4)).toMatchObject({ className: 'IFCSLAB', predefinedType: 'ROOF', aggregateClass: 'IFCROOF' });
    expect(readElementFacts(source, 6)).toMatchObject({ className: 'IFCWINDOW', hostClass: 'IFCSLAB', hostPredefinedType: 'ROOF' });
  });

  it('is null for no element', () => {
    expect(readElementFacts(source, 99)).toBeNull();
  });
});
