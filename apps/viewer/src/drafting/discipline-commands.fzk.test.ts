/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The one-action commands on a discipline plan of AC20-FZK-Haus read what the plan draws (`disciplineDraws`). The drawing a view
 * stores holds every element the plane cuts, so on a structural plan TAGALL ("Annotate the set" too) tagged each door, window and
 * room of the floor, LABELALL and its presets labelled them, and DIMALL ran its strings round walls the plan does not show.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { GeometryResult } from '@ifc-lite/geometry';
import { contextForView, runCommandOnView, type AnnotatableView } from '@/annotate-set/run-view';
import { draftsOfView } from '@/drafting/draft-store';
import type { AnnotationType } from '@/catalogue/types';
import { labelElementByGlobalId } from '@/labels/label-element';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { defaultDisciplineLevel, DISCIPLINE_IDS, disciplineViewFor, type DisciplineId } from '@/project/discipline-views';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { planViewFor } from '@/project/view-defaults';
import { drawingShownBy } from '@/project/view-shown';
import { MutablePropertyView } from '@ifc-lite/mutations';
import { PropertyValueType } from '@ifc-lite/data';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, wallsStatedNotBearing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { labelAllCommand } from './commands/label';

const NAME_LABEL: AnnotationType = { id: 'at-name', name: 'Element name', tool: 'label', label: { template: '{Name}', missing: 'question' } };

describe('the one-action commands on a discipline plan of FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const [loaded] = [...useViewerStore.getState().models.values()];
    publishDrawingRuntime({ geometryResult: loaded.geometryResult as GeometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => undefined, isRegenerating: false });
  });

  const viewOf = (id: string) => useProjectStore.getState().views.find((v) => v.id === id) as AnnotatableView;

  /** The view `id` and its drawing as its host stores it. */
  async function stored(id: string) {
    const view = viewOf(id);
    const drawing = drawingShownBy(view, await model.planOf(view, { omits: 'none', references: true }), model.levels);
    assert.ok(drawing);
    return { view, drawing };
  }
  async function tag(id: string) {
    const { view, drawing } = await stored(id);
    runCommandOnView(view, drawing, 'tagall');
  }

  function add(make: () => Parameters<typeof addProjectView>[0]) {
    resetProject();
    useProjectStore.setState({ levels: model.levels, annotationTypes: [NAME_LABEL] });
    return addProjectView(make());
  }
  /** The elements the view is painted with. */
  const painted = async (id: string) => model.drawnIds(await model.planOf(viewOf(id)));

  /** How many labels of a door, a window and a room the view carries. */
  function carried(id: string) {
    const classes = draftsOfView(id).filter((d) => d.params.labelOf).map((d) => labelElementByGlobalId(String(d.params.labelOf))?.className());
    const count = (name: string) => classes.filter((c) => c?.startsWith(name)).length; // IfcDoorStandardCase too
    return { door: count('IfcDoor'), window: count('IfcWindow'), room: count('IfcSpace') };
  }

  async function tagged(make: () => Parameters<typeof addProjectView>[0]) {
    const id = add(make);
    await tag(id);
    return { id, counts: carried(id) };
  }
  const ground = () => [...model.levels].sort((a, b) => a.elevation - b.elevation)[0];
  const floorPlan = () => ({ ...planViewFor(ground(), [], 0, model.levels), auto: false });

  it('TAGALL: a floor plan gets its doors, windows and rooms tagged', async () => {
    assert.deepEqual((await tagged(floorPlan)).counts, { door: 8, window: 10, room: 6 });
  });

  it('TAGALL: a structural and a foundation plan, which draw none of them, get no tag', async () => {
    for (const id of ['structural', 'foundation'] as const) {
      assert.deepEqual((await tagged(() => disciplineViewFor(id, ground(), []))).counts, { door: 0, window: 0, room: 0 }, id);
    }
  });

  it('TAGALL: each gets as many door and window tags as it is painted with', async () => {
    for (const discipline of DISCIPLINE_IDS as readonly DisciplineId[]) {
      const { id, counts } = await tagged(() => disciplineViewFor(discipline, defaultDisciplineLevel(discipline, model.levels) ?? ground(), []));
      const classes = [...await painted(id)].map(model.classOf);
      assert.deepEqual([counts.door, counts.window], ['IfcDoor', 'IfcWindow'].map((c) => classes.filter((p) => p.startsWith(c)).length), discipline);
    }
  });

  it('TAGALL: the tags a discipline plan already carries stay as they are', async () => {
    const { id } = await tagged(floorPlan);
    const placed = structuredClone(draftsOfView(id));
    assert.equal(placed.length, 24);
    useProjectStore.setState((s) => ({ views: s.views.map((v) => (v.id === id ? { ...v, discipline: 'structural' as const } : v)) as typeof s.views }));
    await tag(id);
    assert.deepEqual(draftsOfView(id), placed);
  });

  /** LABELALL on the view `id`: the classes it offers, and the elements it labels when `text` is typed. */
  async function labelAll(id: string, text: string) {
    const { view, drawing } = await stored(id);
    const base = contextForView(view, drawing, () => {});
    const command = labelAllCommand.create({ ...base, settings: { ...base.settings, annotationType: NAME_LABEL } });
    const prompt = command.prompt() as { choices?: { value: string }[] };
    command.onText?.(text);
    return { offered: (prompt.choices ?? []).map((c) => c.value), labelled: draftsOfView(id).filter((d) => d.params.atype === NAME_LABEL.id).map((d) => String(d.params.labelOf)) };
  }

  it('LABELALL: a floor plan offers its windows and labels them', async () => {
    const { offered, labelled } = await labelAll(add(floorPlan), 'IfcWindow');
    assert.ok(offered.includes('IfcWindow'));
    assert.equal(labelled.length, 9);
  });

  it('LABELALL: a structural plan offers only classes it draws, and labels no window', async () => {
    const id = add(() => disciplineViewFor('structural', ground(), []));
    const { offered, labelled } = await labelAll(id, 'IfcWindow');
    const classes = new Set([...await painted(id)].map(model.classOf));
    assert.ok(offered.length > 0);
    assert.deepEqual(offered.filter((c) => !classes.has(c)), []);
    assert.deepEqual(labelled, []);
  });

  it('LABELALL: a label preset labels only what the structural plan draws', async () => {
    const id = add(() => disciplineViewFor('structural', ground(), []));
    useProjectStore.setState({ labelPresets: [{ id: 'lp', name: 'All', groups: [{ labelType: NAME_LABEL.name, filters: [{ by: 'class', value: 'Ifc*' }] }] }] });
    const { labelled } = await labelAll(id, 'All');
    const drawn = await painted(id);
    assert.ok(labelled.length > 0);
    assert.deepEqual(labelled.filter((guid) => ![...drawn].some((e) => useViewerStore.getState().models.get('m')?.ifcDataStore?.entities.getGlobalId(e) === guid)), []);
  });

  const dimensions = (id: string) => draftsOfView(id).flatMap((d) => (d.shape.type === 'dimension' ? [{ a: d.shape.a, b: d.shape.b, overall: String(d.params.dimAll).startsWith('overall'), measures: d.params.measures }] : []));
  async function dimAll(id: string) {
    const { view, drawing } = await stored(id);
    runCommandOnView(view, drawing, 'dimall');
    return dimensions(id);
  }

  it('DIMALL: a floor plan is dimensioned round its walls, a structural plan that draws no wall is not', async () => {
    // 56 round the walls and 10 in the rooms: 9 until a room's name could step aside for a dimension (`room-labels.ts`). There were none in the rooms while a dashed line kept every figure out of one.
    assert.equal((await dimAll(add(floorPlan))).length, 66);
    const back = wallsStatedNotBearing(model);
    assert.equal((await dimAll(add(() => disciplineViewFor('structural', ground(), [])))).length, 0);
    back();
  });

  it('DIMALL: a structural plan of the house as it is, whose walls do not say whether they bear, is dimensioned round them', async () => {
    const overall = (await dimAll(add(() => disciplineViewFor('structural', ground(), [])))).filter((d) => d.overall);
    assert.deepEqual(overall.map((d) => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 100) / 100).sort((p, q) => p - q), [10, 10, 12, 12]);
  });

  it('DIMALL: a structural plan is dimensioned round the walls it draws and the gaps in them', async () => {
    const edits = new MutablePropertyView(null, 'm');
    // The house gives no wall a LoadBearing: the outer walls of the ground floor get it here.
    const bearing = [...model.idsByName].filter(([name]) => /^Wand-Ext-ERDG/.test(name)).map(([, wall]) => wall);
    assert.equal(bearing.length, 4);
    for (const wall of bearing) edits.setProperty(wall, 'Pset_WallCommon', 'LoadBearing', true, PropertyValueType.Boolean);
    useViewerStore.getState().registerMutationView('m', edits);
    const id = add(() => disciplineViewFor('structural', ground(), []));
    const shown = await model.planOf(viewOf(id));
    assert.deepEqual([...new Set(shown.cutPolygons.map((p) => p.entityId))].sort(), [...bearing].sort());
    const dims = await dimAll(id);
    const length = (d: (typeof dims)[number]) => Math.round(Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) * 100) / 100;
    assert.deepEqual(dims.filter((d) => d.overall).map(length).sort((p, q) => p - q), [10, 10, 12, 12]);
    // Every dimension starts and ends in line with a corner of a wall the plan draws, not with a partition it leaves out.
    const corners = shown.cutPolygons.flatMap((p) => p.polygon.outer);
    const onWall = (p: { x: number; y: number }, along: 'x' | 'y') => corners.some((c) => Math.abs(c[along] - p[along]) < 0.002);
    for (const d of dims) {
      const along = Math.abs(d.b.x - d.a.x) > Math.abs(d.b.y - d.a.y) ? 'x' : 'y';
      assert.ok(onWall(d.a, along) && onWall(d.b, along), JSON.stringify(d));
    }
  });
});
