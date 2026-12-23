/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The engine and the app make the same set of a model with no storey, as `engine-default-set.fzk.test.ts` pins them on a building
 * with storeys: the app falls back to the model's main body (`setExtent`) and cuts one plan at mid-height, and the command line
 * refused such a model as having no geometry. Two walls; the same with a small one 500 m away; the same on their side of an
 * empty storey. The note is one sentence in both.
 */

import '@/test/setup-dom.js';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDefaultSet, setStartNotes } from '@bimvoice/ifcsheet';
import { openModel } from '@bimvoice/ifcsheet/headless';
import { loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { setExtent } from '@/draft-set/body';
import { draftSetEn } from '@/i18n/catalogues/draft-set.en';
import { sheetContentRo } from '@/i18n/catalogues/sheet-content.ro';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { useViewerStore } from '@/store';
import { startDrawingSet } from './drawing-set-actions';
import { modelLevels } from './model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import type { ProjectSheet, ProjectView } from './types';

const WALLS = fileURLToPath(new URL('../../../../packages/ifcsheet/src/__fixtures__/walls-no-storey.ifc', import.meta.url));
const text = readFileSync(WALLS, 'utf8');
const added = (lines: string) => text.replace(/ENDSEC;\nEND-ISO/, `${lines}ENDSEC;\nEND-ISO`);
const MODELS: Record<string, string> = {
  'two walls and no storey': text,
  'the same as a piece 0.6 m long, drawn at 1:5 and 1:10': text.replace('.LENGTHUNIT.,$,', '.LENGTHUNIT.,.DECI.,'),
  'the same and a small wall 500 m away': added(`#100=IFCCARTESIANPOINT((500.,0.,0.));
#101=IFCAXIS2PLACEMENT3D(#100,#11,#12);
#102=IFCLOCALPLACEMENT(#23,#101);
#107=IFCWALL('3wallsNoStoreyWallC001',$,'Far wall',$,$,#102,#46,$,.STANDARD.);
`),
  'the same beside a storey that holds nothing': added(`#32=IFCBUILDINGSTOREY('3wallsNoStoreyStorey01',$,'Ground floor',$,$,#23,$,$,.ELEMENT.,0.);
#36=IFCRELAGGREGATES('3wallsNoStoreyAggBldg1',$,$,$,#31,(#32));
`),
};

const dir = mkdtempSync(join(tmpdir(), 'viewer-storeyless-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const sheetRows = (sheets: readonly ProjectSheet[], views: readonly ProjectView[]) => sheets.map((s) => ({
  number: s.number, name: s.name, paper: s.paper, orientation: s.orientation,
  viewports: (s.viewports ?? []).map((vp) => ({ view: views.find((v) => v.id === vp.viewId)?.name, scale: vp.scale, x: vp.x.toFixed(4), y: vp.y.toFixed(4) })),
}));
const viewRows = (views: readonly ProjectView[]) => views.map((v) => ({
  kind: v.kind, name: v.name, scale: v.scale, depth: v.viewDepth?.toFixed(4),
  ...(v.kind === 'plan' ? { cut: v.cutHeight, level: v.level.name, at: v.level.elevation.toFixed(4) } : {}),
  ...(v.kind === 'elevation' ? { plane: v.planeOffset?.toFixed(4) } : {}),
  ...(v.kind === 'section' ? { plane: v.plane.custom?.distance.toFixed(4), normal: v.plane.custom?.normal.map((n) => n.toFixed(4)) } : {}),
}));

describe('the engine and the app lay out the same set of a model no storey of which holds anything', { skip: planModelMissing(WALLS) }, () => {
  for (const [name, ifc] of Object.entries(MODELS)) {
    it(name, async () => {
      const file = join(dir, 'model.ifc');
      writeFileSync(file, ifc);
      await loadPlanModel(file);
      resetProject();
      syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
      const { models, geometryResult } = useViewerStore.getState();
      const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
      const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
      assert.ok(extent, 'the app measures the model');
      assert.ok(startDrawingSet(meshes, extent), 'the app lays out a set');
      const app = useProjectStore.getState();

      const model = await openModel(new TextEncoder().encode(ifc));
      assert.deepEqual(model.extent, extent);
      assert.ok(extent.max.x - extent.min.x < 7, 'the far wall does not stretch the frame');
      const engine = generateDefaultSet(model);
      assert.ok(engine, 'the engine lays out a set');
      assert.equal(app.views.filter((v) => v.kind === 'plan').length, 1);
      assert.deepEqual(viewRows(engine.document.views), viewRows(app.views));
      assert.deepEqual(sheetRows(engine.document.sheets, engine.document.views), sheetRows(app.sheets, app.views));
    });
  }

  it('the command line says it in the app\'s own sentence, in both languages', () => {
    const model = { storeys: [], farElements: [] };
    const notes = [{ key: 'draftSet.note.noStoreys' as const, params: { height: 1.5 } }];
    assert.deepEqual(setStartNotes(model, notes, 'en'), [draftSetEn['draftSet.note.noStoreys'].replace('{height}', '1.5')]);
    assert.deepEqual(setStartNotes(model, notes, 'ro'), [String(sheetContentRo['draftSet.note.noStoreys']).replace('{height}', '1.5')]);
  });
});
