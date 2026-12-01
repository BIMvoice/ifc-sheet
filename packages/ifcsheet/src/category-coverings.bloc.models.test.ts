/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #960 on the demo set (bloc-p4, 250 coverings): hiding Coverings in the Plans template takes them out of the plans and out of nothing
 * else; hiding "other elements" in a file saved after does not; a template from before that hid "other" still hides them.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateDefaultSet, readViewTemplate, withCoveringsMark, type DefaultSet, type ProjectDocument } from './index.js';
import { generateViewDrawings, openModel, sheetGraphic, type OpenedModel } from './headless.js';

const BLOC = fileURLToPath(new URL('../../../apps/viewer/public/samples/bloc-p4.ifc', import.meta.url));
const WASM = fileURLToPath(new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url));
const noWasm = !existsSync(WASM) ? 'wasm bundle not built: run `pnpm build:wasm:fetch`' : null;

type Categories = NonNullable<NonNullable<ProjectDocument['viewTemplates']>[number]['graphics']['categories']>;

describe.skipIf(noWasm !== null)('coverings as a category on bloc-p4 (#960)', () => {
  let set: DefaultSet;
  let drawings: Map<string, Drawing2D>;

  beforeAll(async () => {
    const model: OpenedModel = await openModel(new Uint8Array(readFileSync(BLOC)));
    const made = generateDefaultSet(model, { now: Date.UTC(2026, 9, 25) });
    if (!made || !model.extent) throw new Error('no set');
    set = made;
    drawings = await generateViewDrawings(set.document.views, model.buildingMeshes, set.levels, model.extent);
  }, 300_000);

  /** The Plans template of the starting set with `categories`, as the file says it. */
  const withPlans = (categories: Categories | undefined): ProjectDocument => ({
    ...set.document,
    viewTemplates: set.document.viewTemplates?.map((t) => (t.name === 'Plans' ? { ...t, graphics: categories ? { ...t.graphics, categories } : {} } : t)),
  });

  const count = (doc: ProjectDocument, kind: string): Map<string, number> => {
    const out = new Map<string, number>();
    for (const sheet of doc.sheets) {
      for (const vp of sheet.viewports ?? []) {
        const view = doc.views.find((v) => v.id === vp.viewId);
        if (view?.kind !== kind) continue;
        const g = sheetGraphic({ ...sheet, viewports: [vp] }, doc, drawings, null);
        out.set(view.id, g.cut.length + g.lines.length);
      }
    }
    return out;
  };

  it('hiding Coverings takes them out of the plans and nothing else out of any view', () => {
    const plain = withPlans(undefined);
    const hidden = withPlans({ coverings: { visible: false } });
    const before = count(plain, 'plan');
    const after = count(hidden, 'plan');
    expect(before.size).toBe(5);
    for (const [id, n] of before) expect(after.get(id), id).toBeLessThanOrEqual(n);
    expect([...before].some(([id, n]) => after.get(id)! < n)).toBe(true);
    for (const kind of ['section', 'elevation']) expect(count(hidden, kind)).toEqual(count(plain, kind));
  });

  it('a file saved after, hiding only Other elements, still draws the coverings', () => {
    const coveringsOut = count(withPlans({ coverings: { visible: false } }), 'plan');
    const bothOut = count(withPlans({ coverings: { visible: false }, other: { visible: false } }), 'plan');
    const saved = JSON.parse(JSON.stringify(withCoveringsMark({ other: { visible: false } }))) as Categories;
    const reopened = readViewTemplate({ id: 'x', name: 'Plans', kind: 'plan', graphics: { categories: saved } })!.graphics.categories;
    const otherOut = count(withPlans(reopened), 'plan');
    expect([...otherOut].some(([id, n]) => n > coveringsOut.get(id)!)).toBe(true);
    for (const [id, n] of otherOut) expect(n, id).toBeGreaterThanOrEqual(bothOut.get(id)!);
  });

  it('a file saved before, hiding Other elements, draws exactly what hiding both draws', () => {
    const old = readViewTemplate({ id: 'x', name: 'Plans', kind: 'plan', graphics: { categories: { other: { visible: false } } } })!.graphics.categories;
    expect(count(withPlans(old), 'plan')).toEqual(count(withPlans({ coverings: { visible: false }, other: { visible: false } }), 'plan'));
  });
});
