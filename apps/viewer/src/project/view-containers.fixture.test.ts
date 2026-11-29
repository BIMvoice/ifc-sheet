/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A drawing limited to a spatial container (#933), on a real two-storey model through the real pipeline (parser, wasm geometry, the
 * section generator, the view's own filter): `__fixtures__/two-storeys.ifc` is hand-written IFC4. Ground floor: a wall with a door (the
 * door only fills an opening, it is in no storey) and a tall column that runs up through the Upper floor. Upper floor: a wall behind the
 * column, with a part aggregated into it. Attic: nothing.
 *
 * The filter is on the generator's INPUT, because hidden-line removal runs inside the generator: the column must not hide a line of the
 * Upper floor's wall in an elevation of the Upper floor alone.
 */

import '@/test/setup-dom.js';
import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { containerShows } from '@bimvoice/ifcsheet';
import { clearDraftHistory, undoDrafts, redoDrafts } from '@/drafting/draft-store';
import { useViewerStore } from '@/store';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { geometryOfView, withoutHiddenElementMeshes } from './view-element-filter';
import { renderIdGlobalId } from './element-guid';
import { containerCommand } from '@/drafting/commands/container.command';
import type { DraftContext } from '@/drafting/commands/types';
import { parseProjectFile, serializeProject } from './project-file';
import { projectDocument, resetProject, useProjectStore } from './project-store';
import { isolateViewContainer, missingContainers, newViewFromContainer, setViewContainerShown, showAllContainers } from './view-container-actions';
import { containerChainOfRenderId, containerHiddenIds, containerOfGlobalId, containerTree, knownContainers } from './view-containers';
import { planViewFor } from './view-defaults';
import type { ElevationProjectView, ProjectView } from './types';

const FIXTURE = fileURLToPath(new URL('./__fixtures__/two-storeys.ifc', import.meta.url));
const state = () => useProjectStore.getState();
const viewOf = (id: string) => state().views.find((v) => v.id === id)!;

describe('a drawing limited to a spatial container (#933)', { skip: planModelMissing(FIXTURE) }, () => {
  let m: LoadedPlanModel;
  const byName = (name: string) => [...containerTree().byId.values()].find((c) => c.name === name)!;
  const idOf = (name: string) => m.idsByName.get(name)!;
  const ground = () => byName('Ground floor').globalId;
  const upper = () => byName('Upper floor').globalId;

  before(async () => { m = await loadPlanModel(FIXTURE); });
  beforeEach(() => {
    resetProject();
    clearDraftHistory();
  });

  const planAt = (levelName: string): ProjectView => {
    const level = m.levels.find((l) => l.name === levelName)!;
    const view = planViewFor(level, [], 0, m.levels);
    useProjectStore.setState({ views: [view] });
    clearDraftHistory();
    return view;
  };
  const elevation = (direction: ElevationProjectView['direction']): ElevationProjectView => {
    const view: ElevationProjectView = { id: `e-${direction}`, kind: 'elevation', name: direction, direction, createdAt: 0 } as ElevationProjectView;
    useProjectStore.setState({ views: [view] });
    clearDraftHistory();
    return view;
  };
  /** The view as it is after the card limited it to `name`. */
  const limited = (view: ProjectView, name: string): ProjectView => {
    isolateViewContainer(view.id, byName(name).globalId);
    return viewOf(view.id);
  };

  it('lists the model\'s containers as it names them, without the empty branch, and knows the empty one is not gone', () => {
    const tree = containerTree();
    assert.deepEqual(tree.roots.map((id) => tree.byId.get(id)!.name), ['Site']);
    assert.deepEqual(byName('Building').children.map((id) => tree.byId.get(id)!.name), ['Ground floor', 'Upper floor']);
    assert.equal(byName('Ground floor').type, 'IfcBuildingStorey');
    assert.equal([...tree.byId.values()].some((c) => c.name === 'Attic'), false, 'a storey nothing is in is not offered');
    assert.ok(knownContainers().size > tree.byId.size, 'the Attic still exists in the model');
  });

  it('puts the parts and the fillings of an element in its container, and a column in the storey it stands on', () => {
    const chain = (name: string) => containerChainOfRenderId(idOf(name)).map((id) => [...containerTree().byId.values()].find((c) => c.globalId === id)!.name);
    assert.deepEqual(chain('Door'), ['Ground floor', 'Building', 'Site'], 'a door that only fills an opening is in the wall\'s storey');
    assert.deepEqual(chain('Door opening'), ['Ground floor', 'Building', 'Site']);
    assert.deepEqual(chain('Wall layer'), ['Upper floor', 'Building', 'Site'], 'a part is in the storey of the element it belongs to');
    assert.deepEqual(chain('Tall column'), ['Ground floor', 'Building', 'Site']);
    const wallGlobalId = useViewerStore.getState().models.get('m')!.ifcDataStore!.entities.getGlobalId(idOf('Upper wall'));
    assert.equal(containerOfGlobalId(wallGlobalId)?.name, 'Upper floor', 'the command finds the container of a picked element');
  });

  it('draws only the Upper floor in a plan of it: not the column that stands on the Ground floor, nor its wall', async () => {
    const plan = planAt('Upper floor');
    const all = m.drawnNames(await m.planOf(plan, { containers: 'ignore' }));
    assert.ok(all.has('Tall column') && all.has('Upper wall'), `the whole model draws both (drawn: ${[...all].join(', ')})`);
    const only = m.drawnNames(await m.planOf(limited(plan, 'Upper floor')));
    assert.ok(only.has('Upper wall'), `the Upper wall is drawn (drawn: ${[...only].join(', ')})`);
    for (const name of ['Tall column', 'Ground wall', 'Door']) assert.ok(!only.has(name), `${name} is not drawn`);
  });

  it('draws only the Ground floor in a plan of it, with its door (a filling) and its column', async () => {
    const plan = planAt('Ground floor');
    const only = m.drawnNames(await m.planOf(limited(plan, 'Ground floor')));
    for (const name of ['Ground wall', 'Tall column']) assert.ok(only.has(name), `${name} is drawn (drawn: ${[...only].join(', ')})`);
    assert.ok(!only.has('Upper wall'));
  });

  it('draws an element behind the excluded ones whole in an elevation: nothing outside the container hides a line of what is in it', async () => {
    let strictlyMore = 0;
    for (const direction of ['north', 'south', 'east', 'west'] as const) {
      const view = elevation(direction);
      const wall = idOf('Upper wall');
      const visible = (d: Drawing2D) => d.lines.filter((l) => l.entityId === wall && l.visibility === 'visible').reduce((n, l) => n + Math.hypot(l.line.end.x - l.line.start.x, l.line.end.y - l.line.start.y), 0);
      const whole = await m.planOf(view, { containers: 'ignore', omits: 'none' });
      // What the drawing of the whole model keeps of the wall, once the others are taken out AFTER generation: the column's shadow stays.
      const after = visible(whole);
      const drawing = await m.planOf(limited(view, 'Upper floor'), { omits: 'none' });
      const before = visible(drawing);
      assert.ok(before >= after - 1e-6, `${direction}: leaving the others out first never draws less of the wall`);
      if (before > after + 1e-3) strictlyMore += 1;
      for (const id of m.drawnIds(drawing)) assert.ok(['Upper wall', 'Wall layer'].includes(m.nameOf(id)), `${direction}: only the Upper floor is drawn, not ${m.nameOf(id)}`);
      assert.ok(m.drawnNames(drawing).has('Upper wall'), `${direction}: the wall is drawn`);
    }
    assert.ok(strictlyMore >= 1, 'seen from the column\'s side, the column hid part of the wall until it was left out before generation');
  });

  it('shows what is ticked: hiding a storey leaves it out, and ticking it again brings it back', async () => {
    const plan = planAt('Ground floor');
    setViewContainerShown(plan.id, ground(), false);
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { hidden: [ground()] });
    const drawn = m.drawnNames(await m.planOf(viewOf(plan.id)));
    assert.ok(!drawn.has('Ground wall') && !drawn.has('Tall column'));
    setViewContainerShown(plan.id, ground(), true);
    assert.equal(viewOf(plan.id).graphics, undefined, 'nothing is left of the limit');
  });

  it('keeps the container by GlobalId through save and load, and says so when the model no longer has it', () => {
    const plan = planAt('Upper floor');
    isolateViewContainer(plan.id, upper());
    const reopened = parseProjectFile(serializeProject(projectDocument())).views.find((v) => v.id === plan.id)!;
    assert.deepEqual(reopened.graphics?.containers, { only: [upper()] });
    assert.deepEqual(missingContainers(plan.id), []);
    // An edited IFC that lost the storey: the view keeps the GlobalId and lists it.
    useProjectStore.setState({ views: state().views.map((v) => (v.id === plan.id ? { ...v, graphics: { containers: { only: ['0LostStoreyGlobalId0000'] } } } : v)) as ProjectView[] });
    assert.deepEqual(missingContainers(plan.id), ['0LostStoreyGlobalId0000']);
    const back = parseProjectFile(serializeProject(projectDocument())).views.find((v) => v.id === plan.id)!;
    assert.deepEqual(back.graphics?.containers, { only: ['0LostStoreyGlobalId0000'] });
  });

  it('is one undo step, and one redo', () => {
    const plan = planAt('Upper floor');
    isolateViewContainer(plan.id, upper());
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [upper()] });
    assert.equal(undoDrafts(), true);
    assert.equal(viewOf(plan.id).graphics, undefined);
    assert.equal(redoDrafts(), true);
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [upper()] });
    showAllContainers(plan.id);
    assert.equal(viewOf(plan.id).graphics, undefined);
    assert.equal(undoDrafts(), true);
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [upper()] });
  });

  it('makes a new drawing of the same kind from one container, in one undo step', () => {
    const plan = planAt('Ground floor');
    const made = newViewFromContainer(plan.id, upper())!;
    assert.ok(made);
    const copy = viewOf(made);
    assert.equal(copy.kind, 'plan');
    assert.equal(copy.name, 'Ground floor - Upper floor');
    assert.deepEqual(copy.graphics?.containers, { only: [upper()] });
    assert.equal(viewOf(plan.id).graphics, undefined, 'the drawing it came from is untouched');
    assert.equal(undoDrafts(), true);
    assert.equal(state().views.length, 1, 'one undo takes the new drawing back');
  });

  it('leaves the symbols, rooms, obstacles and contours of the excluded containers out too: everything read from the model rather than the drawing', () => {
    const plan = limited(planAt('Upper floor'), 'Upper floor');
    const geometry = useViewerStore.getState().models.get('m')!.geometryResult!;
    const names = (meshes: readonly { expressId: number }[] | undefined) => new Set((meshes ?? []).map((x) => m.nameOf(x.expressId)));
    assert.ok(names(geometry.meshes).has('Door'), 'the model has the door of the Ground floor');
    // The door and window symbols (OpeningSymbolsLayer, planOverlays, the sheet) read this.
    const symbols = names(withoutHiddenElementMeshes(geometry.meshes, plan.graphics, renderIdGlobalId));
    assert.ok(!symbols.has('Door') && !symbols.has('Door opening'), 'no swing for a door outside the container');
    assert.ok(symbols.has('Upper wall'));
    // Rooms, obstacles and contours read this.
    assert.deepEqual([...names(geometryOfView(geometry, plan.graphics)?.meshes)].sort(), ['Upper wall', 'Wall layer']);
    assert.equal(geometryOfView(geometry, undefined), geometry, 'a view that limits nothing reads the model as it is');
  });

  it('CONTAINER limits the view to the container of a clicked element (a door that only fills an opening too), one undo step', () => {
    const plan = planAt('Ground floor');
    const said: string[] = [];
    const command = containerCommand.create({ viewId: plan.id, layerId: 'x', say: (key: string) => said.push(key) } as unknown as DraftContext);
    const gid = (name: string) => useViewerStore.getState().models.get('m')!.ifcDataStore!.entities.getGlobalId(idOf(name));
    const pick = (name: string) => ({ globalId: gid(name), a: { x: 0, y: 0 }, b: { x: 1, y: 0 } });
    assert.equal(command.onPickModelLine?.(pick('Wall layer'), { x: 0, y: 0 }), 'continue');
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [upper()] });
    command.onPickModelLine?.(pick('Door'), { x: 0, y: 0 });
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [ground()] });
    assert.deepEqual(said, ['drafting.msg.containerDone', 'drafting.msg.containerDone']);
    assert.equal(undoDrafts(), true);
    assert.deepEqual(viewOf(plan.id).graphics?.containers, { only: [upper()] });
    command.onPickModelLine?.({ globalId: 'not-in-the-model', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, { x: 0, y: 0 });
    assert.equal(said.at(-1), 'drafting.msg.containerNone');
  });

  it('draws the whole model, as before, when the view limits nothing', async () => {
    const plan = planAt('Ground floor');
    assert.equal(containerHiddenIds([{ expressId: idOf('Door') }], plan.graphics), null);
    const a = await m.planOf(plan);
    const b = await m.planOf(plan, { containers: 'ignore' });
    assert.deepEqual([...m.drawnIds(a)].sort(), [...m.drawnIds(b)].sort());
    assert.equal(a.lines.length, b.lines.length);
    assert.equal(a.cutPolygons.length, b.cutPolygons.length);
    assert.ok(a.lines.length > 0, 'the plan draws something');
    assert.ok(containerShows(undefined, []), 'an element in no container is drawn when nothing limits the view');
  });
});
