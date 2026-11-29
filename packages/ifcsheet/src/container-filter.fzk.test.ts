/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The headless engine does not apply a view's spatial containers (#933): it says so in plain words for such a view instead of drawing
 * the whole model silently, and says nothing for a view that limits nothing. AC20-FZK-Haus.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { containerFilterWarning, generateDefaultSet, type DefaultSet, type ProjectView } from './index.js';
import { generateViewDrawings, openModel, type OpenedModel } from './headless.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found' : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus container warning test: ${missing}`);

describe.skipIf(missing)('a view limited to containers, drawn by the engine (#933)', () => {
  let model: OpenedModel;
  let set: DefaultSet;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    set = generateDefaultSet(model, { now: 0 })!;
  });

  it('warns for the view, and draws it, rather than silently drawing the whole model as if it were limited', async () => {
    const plan = set.document.views.find((v) => v.name === 'Erdgeschoss')!;
    const limited = { ...plan, graphics: { containers: { only: ['2eyxpyOx95m90jmsXLOuR0'] } } } as ProjectView;
    const warnings: string[] = [];
    const drawings = await generateViewDrawings([limited, set.document.views.find((v) => v.kind === 'elevation')!], model.buildingMeshes, set.levels, model.extent!, undefined, undefined, null, [], (view, message) => warnings.push(`${view.name}: ${message}`));
    expect(warnings).toEqual([`Erdgeschoss: ${containerFilterWarning('Erdgeschoss')}`]);
    expect(drawings.get(limited.id)!.lines.length).toBeGreaterThan(0);
  });

  it('says nothing for a view that limits nothing', async () => {
    const plan = set.document.views.find((v) => v.name === 'Erdgeschoss')!;
    const warnings: string[] = [];
    await generateViewDrawings([plan], model.buildingMeshes, set.levels, model.extent!, undefined, undefined, null, [], (_v, m) => warnings.push(m));
    expect(warnings).toEqual([]);
  });
});
