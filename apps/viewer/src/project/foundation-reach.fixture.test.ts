/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1031, the app's half: the set the Wall lays out when a model opens gives the lowest plan the depth the engine's
 * set gives it, down to the footings under the ground floor. The fixture is the engine's
 * (`packages/ifcsheet/src/__fixtures__/footings-under-ground-floor.ifc`: a strip and a pad footing from -0.8 to -0.2 m
 * under a ground floor at 0, a first floor at 3.0 m); `foundation-plan.test.ts` there draws the plan.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateDefaultSet, type DefaultSet } from '@bimvoice/ifcsheet';
import { openModel } from '@bimvoice/ifcsheet/headless';
import { loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { setExtent } from '@/draft-set/body';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { useViewerStore } from '@/store';
import { startDrawingSet } from './drawing-set-actions';
import { modelLevels } from './model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import type { ProjectView } from './types';

const FIXTURE = fileURLToPath(new URL('../../../../packages/ifcsheet/src/__fixtures__/footings-under-ground-floor.ifc', import.meta.url));

type Plan = Extract<ProjectView, { kind: 'plan' }>;
const planOf = (views: readonly ProjectView[], name: string): Plan => {
  const found = views.find((v): v is Plan => v.kind === 'plan' && v.name === name);
  assert.ok(found, `the set has a plan ${name}`);
  return found;
};

describe('the Wall\'s set sees the footings under the ground floor, as the engine\'s does (#1031)', { skip: planModelMissing(FIXTURE) }, () => {
  let app: ProjectView[];
  let engine: DefaultSet;

  before(async () => {
    await loadPlanModel(FIXTURE);
    // What the app does when the model opens on an empty project, then what the Wall does once the geometry is in.
    resetProject();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(extent, 'the app measures the building');
    assert.ok(startDrawingSet(meshes, extent), 'the Wall lays out a set');
    app = useProjectStore.getState().views;

    const made = generateDefaultSet(await openModel(new Uint8Array(readFileSync(FIXTURE))));
    assert.ok(made, 'the engine lays out a set');
    engine = made;
  });

  it('the ground plan sees a centimetre past the footings\' underside, 0.8 m below its floor', () => {
    assert.equal(planOf(app, 'Ground floor').cutHeight, 1.2);
    assert.equal(planOf(app, 'Ground floor').viewDepth, 2.01);
  });

  it('the first-floor plan keeps the default depth', () => {
    assert.equal(planOf(app, 'First floor').viewDepth, undefined);
  });

  it('the engine gives the same plans the same depths', () => {
    for (const name of ['Ground floor', 'First floor']) {
      assert.equal(planOf(engine.document.views, name).viewDepth, planOf(app, name).viewDepth, `${name} depth`);
    }
  });
});
