/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Annotate the set" makes room on the sheets, as `ifcsheet build --annotate` does: on the demo block the dimensions of the two plans of
 * a sheet ran into each other, and the level names of an elevation or a section into the building beside it. The drawings here are the
 * test fixture's, with no doors and the sections in another frame, so the papers and the plans are checked in the browser
 * (`tests/e2e/annotated-sheets-room.e2e.spec.ts`).
 */

import '@/test/setup-dom.js';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { placeViewports } from '@bimvoice/ifcsheet';
import { interiorElevationSheet, interiorElevationViews } from '@/project/interior-elevations';
import { roomGeometry } from '@/project/interior-room';
import { publishSetExtent } from '@/project/set-extent';
import { startSet } from '@/set-template/start';
import { cleanup } from '@/test/render.js';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { useViewerStore } from '@/store';
import { annotateSet, type AnnotateRun } from './annotate-set';
import { ALL_CHOICES } from './choices';

const BLOC = fileURLToPath(new URL('../../public/samples/bloc-p4.ifc', import.meta.url));

describe('room on the sheets for the annotation, on the demo block', { skip: planModelMissing(BLOC) }, () => {
  let model: LoadedPlanModel;
  const drawings = new Map<string, Drawing2D>();
  const sheets = () => useProjectStore.getState().sheets;
  const places = () => sheets().map((s) => `${s.number} ${s.paper} ${(s.viewports ?? []).map((vp) => Math.round(vp.x)).join(' ')}`);
  const annotate = (more: Partial<AnnotateRun> = {}) => annotateSet({
    choices: ALL_CHOICES, mode: 'undoable',
    drawingOf: async (view) => {
      const key = `${view.kind}:${view.name}`;
      const drawing = drawings.get(key) ?? await model.planOf(view);
      drawings.set(key, drawing);
      return { drawing };
    }, ...more,
  });

  before(async () => { model = await loadPlanModel(BLOC); });
  beforeEach(() => {
    resetProject();
    clearDraftHistory();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const { extent } = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult));
    publishSetExtent(extent);
    assert.ok(startSet(meshes, extent));
  });
  after(() => { publishSetExtent(null); cleanup(); });

  it('moves the elevations of a sheet apart, in the one undo step of the run', async () => {
    const laid = places(), drafts = useProjectStore.getState().drafts;
    await annotate();
    const gap = (number: string) => { const vps = sheets().find((s) => s.number === number)!.viewports!; return vps[1].x - vps[0].x; };
    const before = new Map(laid.map((l) => { const [number, , a, b] = l.split(' '); return [number, Number(b) - Number(a)]; }));
    for (const number of ['A-201', 'A-202']) assert.ok(gap(number) > before.get(number)! + 5, `${number}: its drawings stand ${gap(number)} mm apart, ${before.get(number)} mm before`);

    const annotated = places();
    await annotate();
    assert.deepEqual(places(), annotated, 'a second run moves nothing');
    assert.ok(undoDrafts());
    assert.deepEqual([useProjectStore.getState().drafts.length, places()], [drafts.length, laid], 'one Undo takes back the annotation and the room made for it');
  });

  it('takes the ends of its own sections out past the dimensions of the ground plan, and leaves a section a person drew', async () => {
    const state = useProjectStore.getState;
    const own = state().views.filter((v) => v.kind === 'section');
    const cutOf = (id: string) => state().drafts.find((d) => d.params.sectionOf === id && d.shape.type === 'line')!;
    const drawn = own[1].id;
    useProjectStore.setState((s) => ({ views: s.views.map((v) => { if (v.id !== drawn || v.kind !== 'section') return v; const { through: _, ...rest } = v; return rest; }) }));
    const kept = cutOf(drawn).shape;
    await annotate();

    const cut = cutOf(own[0].id);
    assert.equal(cut.params['o.lineType'], 'dashdot');
    assert.ok(cut.shape.type === 'line');
    const { a, b } = cut.shape;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const along = state().drafts.flatMap((d) => (d.viewId === cut.viewId && d.shape.type === 'dimension' ? [((d.shape.at.x - a.x) * (b.x - a.x) + (d.shape.at.y - a.y) * (b.y - a.y)) / len] : []));
    assert.ok(along.length > 0 && Math.min(...along) > 0 && Math.max(...along) < len, `the dimensions reach from ${Math.min(...along)} to ${Math.max(...along)} m along a line of ${len} m`);
    assert.deepEqual(cutOf(drawn).shape, kept);

    await annotate();
    assert.deepEqual(cutOf(own[0].id).shape, cut.shape, 'a second run moves nothing');
  });

  it('leaves a sheet a person arranged as it is', async () => {
    useProjectStore.setState((s) => ({ sheets: s.sheets.map((sheet) => (
      sheet.number === 'A-301' ? { ...sheet, viewports: sheet.viewports!.map((vp, i) => (i === 0 ? { ...vp, y: vp.y - 30 } : vp)) } : sheet)) }));
    const mine = places().find((p) => p.startsWith('A-301'));
    await annotate();
    assert.equal(places().find((p) => p.startsWith('A-301')), mine);
  });

  it('puts the interior elevations that do not fit the paper of their sheet on the next one, in the same undo step', async () => {
    const state = useProjectStore.getState;
    const meshes = [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
    const spaces = [...new Set(meshes.filter((m) => m.ifcType?.toUpperCase() === 'IFCSPACE').map((m) => m.expressId))];
    const room = spaces.map((id) => roomGeometry(meshes, id)).find((g) => g !== null);
    assert.ok(room, `a room of the model, of ${spaces.length}`);
    const views = interiorElevationViews({ guid: 'room', label: 'Room', ...room });
    const sheet = interiorElevationSheet('Room', views, state().sheets);
    useProjectStore.setState((s) => ({ views: [...s.views, ...views.map((v) => ({ ...v, createdAt: 0 }))], sheets: [...s.sheets, { ...sheet, paper: 'A3' }] }));
    useProjectStore.setState((s) => ({ sheets: s.sheets.map((o) => (o.id === sheet.id ? { ...o, viewports: placeViewports(views, views.map(({ interior: { crop } }) => ({ w: crop.max.x - crop.min.x, h: crop.max.y - crop.min.y })), 50, 'A3') } : o)) }));
    const laid = places();
    const { continued } = await annotate();
    const interiors = () => sheets().filter((s) => s.number.startsWith('A-4'));
    assert.ok(interiors().length > 1, places().join(' | '));
    assert.deepEqual(continued?.find((c) => c.sheet === 'A-401')?.on, interiors().slice(1).map((s) => s.number));
    assert.deepEqual(interiors().flatMap((s) => s.viewports!.map((vp) => vp.viewId)), views.map((v) => v.id), 'every wall once, in order');
    assert.deepEqual([...new Set(interiors().map((s) => `${s.paper} ${s.name}`))], [`A3 ${sheet.name}`]);
    assert.ok(undoDrafts());
    assert.deepEqual(places(), laid, 'one Undo takes the next sheets back too');
  });

  it('keeps the paper when only some views are annotated: the sheets of a group stay on one paper', async () => {
    const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
    const { papers } = await annotate({ viewIds: new Set([plan.id]) });
    assert.equal(papers, undefined);
    assert.equal(new Set(sheets().filter((s) => s.number.startsWith('A-1')).map((s) => s.paper)).size, 1);
  });
});
