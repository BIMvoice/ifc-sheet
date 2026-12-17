/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1076 over the real FZK-Haus, read through the app's element reader: a type condition with a wildcard labels every
 * wall whose type name starts with the prefix, and a model condition takes the elements of the named model only.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup } from '@/test/render.js';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { previewElements } from '@/tagfields/preview-elements.js';
import { labelElementByGlobalId as readEl } from '@/labels/label-element.js';
import { resetProject } from '@/project/project-store.js';
import { planLabelPreset, type LabelFilter, type LabelPreset, type LabelTarget } from '@bimvoice/ifcsheet';
import type { AnnotationType } from '@/catalogue/types';

const typeMark: AnnotationType = { id: 'at-type', name: 'Type mark', tool: 'label', label: { template: '{Type.Name}', missing: 'question' } };
let walls: LabelTarget[] = [];

beforeEach(async () => {
  resetProject();
  const store = await parseStep(readFileSync(resolve(process.cwd(), 'src/test/__fixtures__/AC20-FZK-Haus.ifc')));
  // The harness names the model by its id: `fzk`.
  seedModel('fzk', 0, store, 1);
  walls = previewElements('wall').map((w, i) => ({ guid: w.guid, className: readEl(w.guid)!.className(), anchor: { x: i * 3, y: 0 }, renderId: i + 1, ring: [] }));
});
afterEach(() => cleanup());

const labelled = (filters: LabelFilter[]): string[] => {
  const preset: LabelPreset = { id: 'p', name: 'p', groups: [{ labelType: 'Type mark', filters }] };
  return planLabelPreset(preset, walls, [typeMark], [], (g) => readEl(g))[0].targets.map((t) => t.guid).sort();
};

describe('label presets with wildcards and a model condition on FZK-Haus (#1076)', () => {
  it('a type prefix with * labels the walls whose type starts with it, and no others', () => {
    const types = new Map(walls.map((w) => [w.guid, readEl(w.guid)!.typeName()]));
    const prefix = [...types.values()].find((t) => t.length > 3)?.slice(0, 3) ?? '';
    assert.ok(prefix, 'FZK walls have type names');
    const expected = [...types].filter(([, t]) => t.toLowerCase().startsWith(prefix.toLowerCase())).map(([g]) => g).sort();
    assert.ok(expected.length > 0);
    assert.deepEqual(labelled([{ by: 'type', value: `${prefix}*` }]), expected);
    // The prefix alone, without the wildcard, is an exact name no wall has.
    assert.deepEqual(labelled([{ by: 'type', value: prefix }]), [...types].filter(([, t]) => t.toLowerCase() === prefix.toLowerCase()).map(([g]) => g).sort());
  });

  it('the model condition reads the source model\'s name: fzk takes every wall, another model none', () => {
    assert.deepEqual(labelled([{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'fzk' }]), walls.map((w) => w.guid).sort());
    assert.deepEqual(labelled([{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'f*' }]), walls.map((w) => w.guid).sort());
    assert.deepEqual(labelled([{ by: 'class', value: 'IfcWall' }, { by: 'model', value: 'ARK' }]), []);
  });
});
