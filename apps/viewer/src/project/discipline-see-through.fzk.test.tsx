/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The foundation plan of AC20-FZK-Haus as a drawing tab draws it (the real `ViewDrawingHost`, through `drawView`): the ground
 * slab's edge is solid, though the walls the plan leaves out stand on it. The model is loaded as the second of two, so its
 * renderer ids are not its express ids.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { FZK_HAUS } from '@/test/discipline-plan-fixture';
import { drawView, loadFederated, WASM_BUILT } from '@/test/federated-pair';
import { defaultDisciplineLevel, disciplineViewFor } from './discipline-views';
import { useProjectStore } from './project-store';
import type { PlanProjectView } from './types';

const skip = WASM_BUILT ? false : 'wasm runtime not built (pnpm build:wasm or pnpm build:wasm:fetch)';
const SMALL = new URL('../test/fixtures/federated/arch.ifc', import.meta.url);

describe('the foundation plan in a drawing tab', { skip }, () => {
  let plan: Drawing2D;
  let plain: Drawing2D;
  let slab: number;
  before(async () => {
    const [, fzk] = await loadFederated([
      { id: 'small', name: 'arch.ifc', bytes: new Uint8Array(readFileSync(SMALL)) },
      { id: 'fzk', name: 'AC20-FZK-Haus.ifc', bytes: new Uint8Array(readFileSync(FZK_HAUS)) },
    ]);
    const mesh = fzk.geometryResult?.meshes.find((m) => fzk.ifcDataStore?.entities.getName(m.expressId - fzk.idOffset) === 'Bodenplatte');
    assert.ok(mesh && fzk.idOffset > 0, 'the slab, in the second model');
    slab = mesh.expressId;
    const { levels } = useProjectStore.getState();
    const level = defaultDisciplineLevel('foundation', levels);
    assert.ok(level, 'a level for the foundation plan');
    const view = { ...disciplineViewFor('foundation', level, []), createdAt: 0 } as PlanProjectView;
    plan = await drawView(view);
    const { discipline: _discipline, ...rest } = view;
    plain = await drawView({ ...rest, id: 'plain' });
  });

  const dashed = (d: Drawing2D) => d.lines.filter((l) => l.entityId === slab && l.visibility === 'hidden').length;

  it('draws the slab edge solid where a wall it leaves out stands on it', () => {
    assert.ok(plan.lines.some((l) => l.entityId === slab), 'the slab is drawn');
    assert.equal(dashed(plan), 0);
  });

  it('keeps it dashed in the same plan without the discipline, whose walls are drawn', () => {
    assert.ok(dashed(plain) > 0);
  });
});
