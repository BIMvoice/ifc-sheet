/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, render } from '@/test/render.js';
import { loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { disciplineViewFor, type DisciplineId } from '@/project/discipline-views';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectView } from '@/project/types';
import { DrawingStateNote } from './DrawingStateNote.js';

/**
 * A project saved before "Add a drawing" refused a blank plan still holds one. It opened with a general text that named nothing of
 * the model; it says what a new one is told. The sample house states LoadBearing FALSE on every wall and slab.
 */
const HOUSE = fileURLToPath(new URL('../../../../public/samples/building-architecture.ifc', import.meta.url));

describe('a blank discipline plan a project already holds', { skip: planModelMissing(HOUSE) }, () => {
  let model: LoadedPlanModel;
  before(async () => { model = await loadPlanModel(HOUSE); });
  afterEach(() => cleanup());

  const viewOf = (discipline: DisciplineId): ProjectView =>
    ({ ...disciplineViewFor(discipline, model.levels.find((l) => l.name === '00 groundfloor')!, []), id: 'old', createdAt: 0 }) as ProjectView;
  const said = (view: ProjectView, drawing: Drawing2D, short = false): string => {
    resetProject();
    useProjectStore.setState({ levels: model.levels, views: [view] });
    return render(<DrawingStateNote entry={{ status: 'ready', progress: 100, phase: '', error: null, drawing } as never} view={view} symbols={0} short={short} />).textContent ?? '';
  };
  const nothing = (d: Drawing2D): Drawing2D => ({ ...d, lines: [], cutPolygons: [], projectionPolygons: [] });
  const WHY = /^This plan is blank\. Nothing on this storey is marked as load-bearing \(LoadBearing is FALSE on all \d+ walls\)\.$/;

  it('says why, as a new one does, and points to it where it is small', async () => {
    const view = viewOf('structural'), drawing = await model.planOf(view, { references: true });
    assert.ok(drawing.lines.length > 0, 'the cut finds the walls the plan leaves out');
    assert.match(said(view, drawing), WHY);
    cleanup();
    assert.match(said(view, drawing, true), /^Nothing to draw here\./);
  });

  it('says it too when the cut itself finds nothing', async () => {
    const view = viewOf('structural');
    assert.match(said(view, nothing(await model.planOf(view, { references: true }))), WHY);
  });

  it('a plan whose elements are only out of the cut keeps that word, and one that draws says nothing', async () => {
    const roof = viewOf('roof'), drawing = await model.planOf(roof, { references: true });
    assert.equal(said(roof, drawing), '');
    cleanup();
    assert.match(said(roof, nothing(drawing)), /Nothing is cut at this height/);
  });
});
