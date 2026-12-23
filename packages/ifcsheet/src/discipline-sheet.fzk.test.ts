/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A discipline plan on a sheet, as `ifcsheet build` and the MCP server print it (`sheetGraphics`), on AC20-FZK-Haus: the classes the
 * sheet has faces and lines of. Read from one model, and from the same model handed over as models joined at an offset, where no one
 * store knows the ids the drawing carries.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, type DefaultSet } from './default-set.js';
import type { DisciplineId, PlanProjectView } from './document.js';
import { joinModels, type JoinedModels } from './joined-models.js';
import { openModel, type OpenedModel } from './model.js';
import { sheetGraphics } from './set-sheets.js';

const FZK = fileURLToPath(new URL('../../../apps/viewer/src/test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const missing = !existsSync(FZK) ? 'AC20-FZK-Haus.ifc not found in apps/viewer/src/test/__fixtures__'
  : !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch` (or `bash scripts/build-wasm.sh`)' : null;
if (missing) console.warn(`[ifcsheet] skipping the FZK-Haus discipline sheet test: ${missing}`);

describe.skipIf(missing !== null)('the discipline plans of FZK-Haus on their sheets', () => {
  let model: OpenedModel;
  let joined: JoinedModels;
  beforeAll(async () => {
    model = await openModel(new Uint8Array(readFileSync(FZK)));
    joined = joinModels({ model, name: 'fzk.ifc', idOffset: 1_000_000 }, []);
  }, 120_000);

  /** The classes the sheet of the top storey's plan draws, the plan being of `discipline` (absent: the floor plan it is). */
  async function classesOn(discipline: DisciplineId | undefined, from: 'one model' | 'joined'): Promise<string[]> {
    const source = from === 'joined' ? joined.whole : model;
    const set = generateDefaultSet(source, { now: 0 }) as DefaultSet;
    const top = set.document.views.filter((v): v is PlanProjectView => v.kind === 'plan').sort((a, b) => b.level.elevation - a.level.elevation)[0];
    // As the app's starters set them up: doors and windows, which draw from their symbols, are off, and a roof plan is cut above the model.
    const view: PlanProjectView = {
      ...top,
      ...(discipline ? { discipline, graphics: { categories: { doors: { visible: false }, windows: { visible: false } } } } : {}),
      ...(discipline === 'roof' ? { cutHeight: 100, viewDepth: 100 } : {}),
    };
    const home = set.document.sheets.find((s) => s.viewports?.some((vp) => vp.viewId === top.id))!;
    const sheet = { ...home, viewports: home.viewports!.filter((vp) => vp.viewId === top.id) };
    const document = { ...set.document, views: [view], sheets: [sheet] };
    const [graphic] = await sheetGraphics({ ...set, document }, source, { dxf: { byElement: true }, ...(from === 'joined' ? { joined } : {}) });
    return [...new Set(graphic.pens.flatMap((p) => (p.ifcType ? [p.ifcType] : [])))].sort();
  }

  for (const from of ['one model', 'joined'] as const) {
    it(`the structural plan draws the rafters and slabs, the roof plan the roof (${from})`, async () => {
      expect(await classesOn(undefined, from)).toEqual(expect.arrayContaining(['IfcMember', 'IfcWallStandardCase', 'IfcWindow']));
      expect(await classesOn('structural', from)).toEqual(['IfcMember', 'IfcSlab']);
      expect(await classesOn('roof', from)).toEqual(['IfcSlab']);
    }, 120_000);
  }
});
