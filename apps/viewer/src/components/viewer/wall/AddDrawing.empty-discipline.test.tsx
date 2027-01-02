/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { cleanup, click, render } from '@/test/render.js';
import { loadPlanModel, planModelMissing, FZK_HAUS, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { disciplineViewFor } from '@/project/discipline-views';
import { nothingToDraw } from '@/project/discipline-empty';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import { useViewerStore } from '@/store';
import { AddDrawing } from './AddDrawing.js';

/**
 * A discipline plan that would draw nothing is not made, and the person is told why. The sample house states LoadBearing FALSE on
 * every wall and slab, so its structural plan was an empty sheet with a title.
 */

const HOUSE = fileURLToPath(new URL('../../../../public/samples/building-architecture.ifc', import.meta.url));
const button = (ui: HTMLElement, text: string): HTMLButtonElement => {
  const b = [...ui.querySelectorAll('button')].find((x) => x.textContent === text || x.textContent?.startsWith(`${text}A plan`));
  assert.ok(b, `a button ${text}`);
  return b;
};
const plans = () => useProjectStore.getState().views.filter((v) => v.kind === 'plan' && v.discipline);

function ask(...clicks: string[]): { said: string | undefined; made: string[] } {
  const made: string[] = [];
  const ui = render(<AddDrawing onView={(id) => made.push(id)} onSection={() => {}} onDetail={() => {}} onSheet={() => {}} onClose={() => {}} />);
  for (const text of ['Structure, foundations, roof', ...clicks]) click(button(ui, text));
  return { said: ui.querySelector('output')?.textContent ?? undefined, made };
}

describe('a structural plan of a house whose walls are all stated not load-bearing', { skip: planModelMissing(HOUSE) }, () => {
  let model: LoadedPlanModel;
  before(async () => { model = await loadPlanModel(HOUSE); });
  beforeEach(() => { resetProject(); useProjectStore.setState({ levels: model.levels }); });
  afterEach(() => cleanup());
  const ground = () => model.levels.find((l) => l.name === '00 groundfloor')!;

  it('would draw nothing, which is what is said of it', async () => {
    const drawing = await model.planOf({ ...disciplineViewFor('structural', ground(), []), id: 's', createdAt: 0 } as ProjectView);
    assert.equal(model.drawnIds(drawing).size, 0);
    const walls = new Set(useViewerStore.getState().models.get('m')!.geometryResult!.meshes.map((m) => m.expressId).filter((id) => model.classOf(id).startsWith('IfcWall'))).size;
    assert.ok(walls > 0);
    assert.deepEqual(nothingToDraw('structural', ground(), model.levels), { discipline: 'structural', of: 'walls', total: walls, silent: 0 });
  });

  it('is not made, and the panel says why', () => {
    const { said, made } = ask('Structural plan', ground().name);
    assert.match(said ?? '', /^No structural plan was made\. Nothing on this storey is marked as load-bearing \(LoadBearing is FALSE on all \d+ walls\)\.$/);
    assert.deepEqual([made.length, plans().length], [0, 0]);
  });

  it('a plan that has something to draw is made without a word', () => {
    const { said, made } = ask('Roof plan');
    assert.equal(said, undefined);
    assert.deepEqual(made, plans().map((v) => v.id));
    assert.equal(made.length, 1);
  });
});

describe('the discipline plans of AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  it('are judged as they draw, each on every storey', async () => {
    const model = await loadPlanModel(FZK_HAUS);
    for (const discipline of ['structural', 'foundation', 'roof'] as const) for (const level of model.levels) {
      const drawing = await model.planOf({ ...disciplineViewFor(discipline, level, []), id: 's', createdAt: 0 } as ProjectView);
      if (nothingToDraw(discipline, level, model.levels)) assert.equal(model.drawnIds(drawing).size, 0, `${discipline} ${level.name}`);
    }
    assert.equal(nothingToDraw('structural', model.levels.at(-1)!, model.levels), null);
  });
});
