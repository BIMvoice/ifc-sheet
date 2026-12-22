/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1031 leaves a model without footings alone: AC20-FZK-Haus has no IfcFooting and no IfcPile, though its ground slab
 * reaches below its ground storey, so no plan of its set is given a depth and every plan sees to its floor as before.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { PlanProjectView } from './document.js';
import { openModel, type OpenedModel } from './headless.js';
import { levelFloorY } from './view-defaults.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus foundations test: ${missing}`);

describe.skipIf(missing !== null)('the plans of AC20-FZK-Haus, a model without footings, are unchanged (#1031)', () => {
  let model: OpenedModel;
  let set: DefaultSet;

  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    const made = generateDefaultSet(model, { now: 0 });
    if (!made) throw new Error('no set: the model has no extent');
    set = made;
  }, 300_000);

  it('the premise: the building reaches below its lowest floor, and none of that is a footing', () => {
    const lowest = Math.min(...set.levels.map(levelFloorY));
    expect(model.extent!.min.y).toBeLessThan(lowest - 0.01);
    expect(model.foundationBottom).toBeUndefined();
  });

  it('no plan is given a depth: each sees down to its floor', () => {
    const plans = set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan');
    expect(plans.length).toBeGreaterThan(0);
    expect(plans.filter((p) => p.viewDepth != null).map((p) => p.name)).toEqual([]);
  });
});
