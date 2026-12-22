/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An elevation added by hand (the Wall's Add drawing, the navigator's New elevation) stands where the starting set
 * stands its own, square to a turned building. Since #1062 the set's four face the walls of a building whose walls
 * run off the world's axes; one added by hand still faced the world's axes, so on a sample model (turned 31.44°) it looked
 * at the building at an angle. The model is the one #1062's engine tests use: walls turned 30° in their geometry.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ElevationDirection } from '@/project/types';
import { useViewerStore } from '@/store';
import { bodyElevationDefaults, modelMeshes, setExtent } from './body';

const ROTATED = fileURLToPath(new URL('../../../../packages/ifcsheet/src/__fixtures__/rotated-walls.ifc', import.meta.url));
const DIRECTIONS: ElevationDirection[] = ['north', 'east', 'south', 'west'];

describe('an elevation added by hand faces a turned building as the set\'s do', { skip: planModelMissing(ROTATED) }, () => {
  before(async () => {
    await loadPlanModel(ROTATED);
    // The geometry the app's drawing host publishes: the building's turn is measured on its walls.
    const loaded = [...useViewerStore.getState().models.values()][0].geometryResult;
    // In front, as the app has it: the building's turn is read from the geometry in front (`buildingFraming`).
    useViewerStore.setState({ geometryResult: loaded });
    publishDrawingRuntime({ geometryResult: loaded, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
    resetProject();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const { extent } = setExtent(useProjectStore.getState().levels, modelMeshes(), mergedSectionBounds(models, geometryResult));
    assert.ok(startDrawingSet(modelMeshes(), extent), 'the starting set is laid out');
  });

  after(() => publishDrawingRuntime(null));

  for (const direction of DIRECTIONS) {
    it(`${direction}: the plane, its turn and its depth are the set's`, () => {
      const set = useProjectStore.getState().views.find((v) => v.kind === 'elevation' && v.direction === direction && !v.interior);
      assert.ok(set?.kind === 'elevation' && set.plane, `the set's ${direction} elevation stands on a plane square to the walls`);
      const added = bodyElevationDefaults(direction);
      assert.ok(added.plane, 'the one added by hand gets a plane of its own, not an offset on the world\'s axis');
      assert.equal(added.planeOffset, undefined);
      assert.deepEqual(added.plane, set.plane);
      assert.equal(added.viewDepth, set.viewDepth);
    });
  }
});
