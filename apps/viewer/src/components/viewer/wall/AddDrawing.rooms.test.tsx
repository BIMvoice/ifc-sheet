/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rooms offered for interior elevations: a block of flats has the same
 * room names on every floor, and its meshes arrive in a different order each
 * time, so the list goes level by level, and by name on each.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IfcTypeEnum } from '@ifc-lite/data';
import { cleanup, click, render } from '@/test/render.js';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { resetProject, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { AddDrawing } from './AddDrawing.js';

const STOREYS: Record<number, string> = { 1: 'Ground', 2: 'First', 3: 'Attic' };
/** Room id: its name and the storey it is on (none for the last). */
const ROOMS: Record<number, [string, number | null]> = {
  10: ['Kitchen 10', 1], 11: ['Kitchen 2', 1], 12: ['Bath', 1], 20: ['Bath', 2], 21: ['Kitchen 2', 2], 30: ['Store', 3], 40: ['Shaft', null],
};

const before = useViewerStore.getState();
function open(meshOrder: number[]): HTMLElement {
  publishDrawingRuntime({
    geometryResult: { meshes: meshOrder.map((expressId) => ({ expressId, ifcType: 'IfcSpace' })) } as never,
    sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false,
  });
  const ui = render(<AddDrawing onView={() => {}} onSection={() => {}} onDetail={() => {}} onSheet={() => {}} onClose={() => {}} />);
  const interior = [...ui.querySelectorAll('button')].find((b) => /^Interior elevations/.test(b.textContent ?? ''));
  assert.ok(interior, 'the interior elevations choice');
  click(interior);
  return ui;
}
const listed = (ui: HTMLElement) => [...ui.querySelectorAll('section:not(:has(section))')]
  .map((g) => [g.getAttribute('aria-label'), ...[...g.querySelectorAll('button')].map((b) => b.textContent)]);

beforeEach(() => {
  resetProject();
  // The project lists its levels from the top; the attic is a storey it does not have.
  useProjectStore.setState({ levels: [{ name: 'First', elevation: 3, storeyGlobalIds: ['S2'] }, { name: 'Ground', elevation: 0, storeyGlobalIds: ['S1'] }] });
  const elementToStorey = new Map(Object.entries(ROOMS).flatMap(([id, [, storey]]) => (storey === null ? [] : [[Number(id), storey] as const])));
  const children = Object.entries(ROOMS).map(([id, [name]]) => ({ expressId: Number(id), type: IfcTypeEnum.IfcSpace, name, children: [] }));
  const ifcDataStore = {
    entities: { getGlobalId: (id: number) => `S${id}`, getName: (id: number) => STOREYS[id] ?? '' },
    spatialHierarchy: { project: { expressId: 0, type: IfcTypeEnum.IfcProject, name: '', children }, elementToStorey },
  };
  useViewerStore.setState({
    models: new Map([['m', { id: 'm', name: 'm', visible: true, idOffset: 0, ifcDataStore } as never]]),
    resolveGlobalIdFromModels: (id: number) => ({ modelId: 'm', expressId: id }),
  });
});
afterEach(() => {
  cleanup();
  publishDrawingRuntime(null);
  resetProject();
  useViewerStore.setState({ models: before.models, resolveGlobalIdFromModels: before.resolveGlobalIdFromModels });
});

describe('the rooms offered for interior elevations', () => {
  const EXPECTED = [
    ['First', 'Bath', 'Kitchen 2'],
    ['Ground', 'Bath', 'Kitchen 2', 'Kitchen 10'],
    ['Attic', 'Store'],
    [null, 'Shaft'],
  ];

  it('stand under the name of their level, by name on each', () => {
    assert.deepEqual(listed(open([10, 11, 12, 20, 21, 30, 40])), EXPECTED);
  });

  it('keep that order whatever order the meshes arrive in', () => {
    assert.deepEqual(listed(open([40, 21, 12, 30, 10, 20, 11])), EXPECTED);
  });
});
