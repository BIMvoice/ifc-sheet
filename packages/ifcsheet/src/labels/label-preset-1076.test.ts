/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1076: a label preset's condition may hold wildcards (`GE*` takes every type whose name starts with GE, whatever its
 * class) and may name the source model, for federated models. A value without a wildcard still matches exactly.
 */

import { describe, expect, it } from 'vitest';
import { matchesFilter, planLabelPreset, readLabelPresets, type LabelFilter, type LabelPreset } from './label-preset.js';
import type { LabelElement } from './label-resolve.js';
import type { AnnotationType } from '../annotation-type.js';

interface Fake { className: string; typeName: string; model?: string; material?: string; mark?: string }

const element = (f: Fake): LabelElement => ({
  attribute: () => '',
  className: () => f.className,
  typeName: () => f.typeName,
  propertySets: () => (f.mark === undefined ? [] : [{ name: 'Pset_Prefab', properties: [{ name: 'Mark', value: f.mark }] }]),
  quantitySets: () => [],
  typePropertySets: () => [],
  typeQuantitySets: () => [],
  materials: () => (f.material ? [f.material] : []),
  storey: () => '',
  lengthUnitScale: () => 1,
  ...(f.model === undefined ? {} : { modelName: () => f.model! }),
});

const prefab: Record<string, Fake> = {
  a: { className: 'IfcSlab', typeName: 'GE10-5', model: 'PREFAB.ifc' },
  b: { className: 'IfcColumn', typeName: 'GE12-101', model: 'PREFAB.ifc' },
  c: { className: 'IfcBuildingElementProxy', typeName: 'ge14-18A', model: 'PREFAB.ifc' },
  d: { className: 'IfcSlab', typeName: 'HE10-5', model: 'PREFAB.ifc' },
  e: { className: 'IfcWall', typeName: 'GE15-4A', model: 'ARK.ifc' },
  f: { className: 'IfcBeam', typeName: '', model: 'PREFAB.ifc' },
};

const matching = (filter: LabelFilter, set: Record<string, Fake> = prefab) => Object.entries(set).filter(([, f]) => matchesFilter(element(f), filter)).map(([k]) => k);

describe('label preset wildcards (#1076)', () => {
  it('GE* takes every type that starts with GE, whatever its class or case', () => {
    expect(matching({ by: 'type', value: 'GE*' })).toEqual(['a', 'b', 'c', 'e']);
  });

  it('? stands for one character, * for any run, and the rest is literal', () => {
    expect(matching({ by: 'type', value: 'GE1?-5' })).toEqual(['a']);
    expect(matching({ by: 'type', value: '*-1*' })).toEqual(['b', 'c']);
    // The dot is a dot, not any character.
    expect(matching({ by: 'type', value: 'GE10.5' })).toEqual([]);
    expect(matching({ by: 'type', value: 'GE10.*' }, { x: { className: 'IfcSlab', typeName: 'GE10.5' }, y: { className: 'IfcSlab', typeName: 'GE10-5' } })).toEqual(['x']);
  });

  it('a value without a wildcard matches exactly, as before', () => {
    expect(matching({ by: 'type', value: 'GE10' })).toEqual([]);
    expect(matching({ by: 'type', value: 'ge10-5' })).toEqual(['a']);
  });

  it('a wildcard does not take an element that has no value: * on the type leaves out the untyped beam', () => {
    expect(matching({ by: 'type', value: '*' })).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('works on the class, the material and a property too', () => {
    expect(matching({ by: 'class', value: 'IfcS*' })).toEqual(['a', 'd']);
    expect(matching({ by: 'class', value: 'Col*' })).toEqual(['b']);
    expect(matching({ by: 'class', value: 'Wall' })).toEqual(['e']);
    const set = { m: { className: 'IfcSlab', typeName: '', material: 'Concrete C30/37', mark: 'P-12' }, n: { className: 'IfcSlab', typeName: '', material: 'Steel', mark: 'Q-1' } };
    expect(matching({ by: 'material', value: 'concrete*' }, set)).toEqual(['m']);
    expect(matching({ by: 'property', set: 'Pset_Prefab', name: 'Mark', value: 'P-*' }, set)).toEqual(['m']);
    expect(matching({ by: 'property', set: 'Pset_Prefab', name: 'Mark', value: '' }, set)).toEqual(['m', 'n']);
  });
});

describe('label preset model condition (#1076)', () => {
  it('names the source model, with or without its extension, and takes wildcards', () => {
    expect(matching({ by: 'model', value: 'PREFAB' })).toEqual(['a', 'b', 'c', 'd', 'f']);
    expect(matching({ by: 'model', value: 'ark.ifc' })).toEqual(['e']);
    expect(matching({ by: 'model', value: 'PRE*' })).toEqual(['a', 'b', 'c', 'd', 'f']);
  });

  it('matches nothing where the reader does not know the model', () => {
    expect(matching({ by: 'model', value: '*' }, { x: { className: 'IfcSlab', typeName: 'GE1' } })).toEqual([]);
  });

  it('GE* in the prefab model only, run twice, labels each element once', () => {
    const type: AnnotationType = { id: 'at', name: 'Type mark', tool: 'label', label: { template: '{Type.Name}', missing: 'question' } };
    const preset: LabelPreset = { id: 'p', name: 'Prefab', groups: [{ labelType: 'Type mark', filters: [{ by: 'type', value: 'GE*' }, { by: 'model', value: 'PREFAB' }] }] };
    const targets = Object.entries(prefab).map(([guid, f], i) => ({ guid, className: f.className, anchor: { x: i, y: 0 }, renderId: i + 1, ring: [] }));
    const read = (g: string) => (prefab[g] ? element(prefab[g]) : null);
    const first = planLabelPreset(preset, targets, [type], [], read)[0].targets.map((t) => t.guid);
    expect(first).toEqual(['a', 'b', 'c']);
    const drafts = first.map((g, i) => ({ id: `d${i}`, kind: 'text', params: { atype: 'at', labelOf: g } }) as unknown as Parameters<typeof planLabelPreset>[3][number]);
    expect(planLabelPreset(preset, targets, [type], drafts, read)[0].targets).toEqual([]);
  });

  it('a saved model condition reads back; one with no value is dropped', () => {
    const saved = [{ id: 'p', name: 'Prefab', groups: [{ labelType: 'Type mark', filters: [{ by: 'type', value: 'GE*' }, { by: 'model', value: 'PREFAB' }] }] }];
    expect(readLabelPresets(saved)[0].groups[0].filters).toEqual([{ by: 'type', value: 'GE*' }, { by: 'model', value: 'PREFAB' }]);
    expect(readLabelPresets([{ ...saved[0], groups: [{ labelType: 'Type mark', filters: [{ by: 'model', value: ' ' }] }] }])).toEqual([]);
  });
});
