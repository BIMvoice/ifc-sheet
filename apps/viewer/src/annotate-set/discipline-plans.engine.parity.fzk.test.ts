/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Annotate the set" on a structural, a foundation and a roof plan of AC20-FZK-Haus: what `ifcsheet build --annotate` and the MCP
 * server draft (`annotateSetHeadless`) against what the app drafts (`runCommandOnView`). The engine named rooms such a plan does not
 * show, and dimensioned a bearing wall as separate pieces, since the doors and windows in its gaps were gone from what it read.
 * The house gives no wall a LoadBearing, so a copy of the file gives it to the four outer walls of the ground floor.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateDefaultSet, type DefaultSet, type DraftEntity } from '@bimvoice/ifcsheet';
import { annotateSetHeadless, openModel, type OpenedModel } from '@bimvoice/ifcsheet/headless';
import type { GeometryResult } from '@ifc-lite/geometry';
import { ALL_CHOICES } from '@/annotate-set/choices';
import { runCommandOnView, type AnnotatableView } from '@/annotate-set/run-view';
import { draftsOfView } from '@/drafting/draft-store';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor } from '@/project/discipline-views';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { planViewFor } from '@/project/view-defaults';
import { drawingShownBy } from '@/project/view-shown';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { meshFile, viewDrawing } from '@/test/view-drawing-harness';

const OUTER = /^#(\d+)=\s*IFCWALL\w*\('[^']*',#\d+,'Wand-Ext-ERDG/gm;

describe('"Annotate the set" on the discipline plans of FZK-Haus, app against engine', { skip: planModelMissing(FZK_HAUS) }, () => {
  let app: LoadedPlanModel;
  let engine: OpenedModel;
  let engineDocument: DefaultSet['document'];
  let geometry: GeometryResult;
  let dir: string;
  before(async () => {
    const text = readFileSync(FZK_HAUS, 'latin1');
    const walls = [...text.matchAll(OUTER)].map((m) => `#${m[1]}`);
    assert.equal(walls.length, 4);
    const owner = /#(\d+)=\s*IFCOWNERHISTORY/.exec(text)![1];
    const bearing = [
      `#9000001= IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$);`,
      `#9000002= IFCPROPERTYSET('0bearingPropertySet001',#${owner},'Pset_WallCommon',$,(#9000001));`,
      `#9000003= IFCRELDEFINESBYPROPERTIES('0bearingPropertyRel001',#${owner},$,$,(${walls.join(',')}),#9000002);`,
    ].join('\n');
    const at = text.lastIndexOf('ENDSEC;');
    dir = mkdtempSync(join(tmpdir(), 'bearing-'));
    const path = join(dir, 'bearing.ifc');
    writeFileSync(path, `${text.slice(0, at)}${bearing}\n${text.slice(at)}`, 'latin1');
    app = await loadPlanModel(path);
    engine = await openModel(new Uint8Array(readFileSync(path)));
    engineDocument = generateDefaultSet(engine, { now: 0 })!.document;
    geometry = (await meshFile(pathToFileURL(path)))!;
    publishDrawingRuntime({ geometryResult: geometry, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });
  });
  after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

  const ground = () => [...app.levels].sort((a, b) => a.elevation - b.elevation)[0];
  const at = (p: { x: number; y: number }) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  /** What a draft prints and where, to the centimetre. */
  const printed = (d: DraftEntity) => (d.shape.type === 'dimension' ? `dimension ${[at(d.shape.a), at(d.shape.b)].sort().join(' ')}` : d.shape.type === 'text' ? `text ${d.shape.text}` : d.shape.type);

  async function both(make: () => Parameters<typeof addProjectView>[0]) {
    resetProject();
    useProjectStore.setState({ levels: app.levels });
    const id = addProjectView(make());
    const view = useProjectStore.getState().views.find((v) => v.id === id) as AnnotatableView;
    const document = { ...engineDocument, views: [structuredClone(view)], sheets: [] } as typeof engineDocument;
    const cut = await viewDrawing(view, geometry, undefined, undefined, {}, engine.dataStore, app.levels);
    assert.ok(cut, 'the app drew the plan');
    const drawing = drawingShownBy(view, cut, app.levels);
    assert.ok(drawing);
    runCommandOnView(view, drawing, 'tagall');
    runCommandOnView(view, drawing, 'dimall');
    const inApp = draftsOfView(id).map(printed).sort();
    const run = await annotateSetHeadless({ model: engine, set: { document, levels: app.levels }, choices: ALL_CHOICES });
    return { inApp, inEngine: run.all.map(printed).sort() };
  }

  it('a floor plan gets the same tags and dimensions', async () => {
    const { inApp, inEngine } = await both(() => ({ ...planViewFor(ground(), [], 0, app.levels), auto: false }));
    assert.ok(inApp.length > 50);
    assert.deepEqual(inEngine, inApp);
  });

  for (const discipline of DISCIPLINE_IDS) {
    it(`a ${discipline} plan gets the same tags and dimensions`, async () => {
      const { inApp, inEngine } = await both(() => disciplineViewFor(discipline, defaultDisciplineLevel(discipline, app.levels) ?? ground(), []));
      if (discipline === 'structural') assert.ok(inApp.filter((d) => d.startsWith('dimension')).length > 10, `${inApp.length} drafts round the bearing walls`);
      assert.deepEqual(inEngine, inApp);
    });
  }
});
