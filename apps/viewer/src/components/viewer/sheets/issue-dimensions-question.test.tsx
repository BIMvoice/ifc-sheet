/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Issuing waits for an answer when dimensions no longer match the model (#1250): in the issue form and on the intro, by the real issue on
 * the FZK house. One dimension of its ground floor ends 17 cm off the wall, in a project that came without a model state.
 */
import '@/test/setup-dom.js';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import { annotateSet } from '@/annotate-set/annotate-set';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import type { DraftEntity } from '@/drafting/types';
import { modelLevels } from '@/project/model-levels';
import { loadProjectDocument, projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { loadedModels } from '@/project/project-sync';
import type { PlanProjectView, ProjectDocument, ProjectSheet } from '@/project/types';
import { EMPTY_VIEW_DRAWING, patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { clearDownloads, downloadedNames } from '@/test/download-capture';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { viewDrawing } from '@/test/view-drawing-harness';
import { useWhatChanged } from '@/whatchanged/baseline';
import { WallIntro } from '../wall/WallIntro';
import { IssueForm } from './IssueForm';
import { WALL_SKIN } from './set-skin';

declare global { interface Window { jspdf?: unknown } }

/** `d` with its end `b` 17 cm further along, and its stamp with it: as DIMALL placed it on a model whose wall stood there. */
function measuredElsewhere(d: DraftEntity): DraftEntity | null {
  if (d.shape.type !== 'dimension' || typeof d.params.dimAll !== 'string' || d.params.dimAll.startsWith('room:')) return null;
  const { a, b } = d.shape, [key, from, to] = d.params.dimAll.split('|');
  const len = Math.hypot(b.x - a.x, b.y - a.y), end = { x: b.x + (b.x - a.x) / len * 0.17, y: b.y + (b.y - a.y) / len * 0.17 };
  const near = (text: string) => { const [x, y] = text.split(',').map((v) => Number(v) / 100); return Math.hypot(x - b.x, y - b.y) < 0.02; };
  const stamp = `${Math.round(end.x * 100)},${Math.round(end.y * 100)}`;
  return { ...d, shape: { ...d.shape, b: end }, params: { ...d.params, dimAll: near(to) ? [key, from, stamp].join('|') : [key, stamp, to].join('|') } };
}

const extent = { min: { x: 0, y: 0, z: 0 }, max: { x: 12, y: 3, z: 10 } };
const PLACES = [
  { name: 'the issue form', ui: () => <IssueForm skin={WALL_SKIN} /> },
  { name: 'the intro', ui: () => <WallIntro modelName="House.ifc" extent={extent} onHang={() => undefined} /> },
];
const ISSUE = 'Issue as PDF';
const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text);
const question = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-issue-dimensions]');
const issues = () => useProjectStore.getState().issues ?? [];

describe('the question before an issue', { skip: planModelMissing(FZK_HAUS) }, () => {
  let saved: ProjectDocument, planId: string, moved: DraftEntity;
  const realFetch = globalThis.fetch;

  before(async () => {
    await loadPlanModel(FZK_HAUS, { geometryHashes: true });
    resetProject();
    syncProjectWithModels(loadedModels().refs, modelLevels('m'));
    const [model] = useViewerStore.getState().models.values();
    const plan = useProjectStore.getState().views.find((v): v is PlanProjectView => v.kind === 'plan' && v.name === 'Erdgeschoss')!;
    planId = plan.id;
    publishDrawingRuntime({ geometryResult: model.geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
    const drawing = await viewDrawing(plan, model.geometryResult!, undefined, undefined, {}, model.ifcDataStore ?? undefined, useProjectStore.getState().levels);
    patchViewDrawing(planId, { ...EMPTY_VIEW_DRAWING, drawing, madeFrom: model.geometryResult!, status: 'ready' });
    const sheet = { id: 's1', number: 'A-101', name: 'Ground', createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [{ id: 'p1', viewId: planId, x: 150, y: 120, scale: 100, width: 200, height: 160, center: null }] } as unknown as ProjectSheet;
    useProjectStore.setState((s) => ({ name: 'House', views: s.views.filter((v) => v.id === planId), sheets: [sheet] }));
    await annotateSet({ choices: { plan: ['dimall'], elevation: [], section: [] }, mode: 'starting' });
    const { drafts } = useProjectStore.getState();
    const at = drafts.findIndex((d) => measuredElsewhere(d));
    moved = measuredElsewhere(drafts[at])!;
    saved = { ...projectDocument(), drafts: drafts.map((d, i) => (i === at ? moved : d)), issues: [], modelState: undefined };
    window.jspdf = jspdf;
    globalThis.fetch = (async (url: unknown) => new Response(readFileSync(new URL(`../../../../public${String(url)}`, import.meta.url)) as unknown as BodyInit, { status: 200 })) as typeof fetch;
  });
  beforeEach(() => {
    clearDownloads();
    useWhatChanged.setState({ result: null, continued: null, running: false });
    loadProjectDocument(saved);
  });
  afterEach(() => cleanup());
  after(() => { globalThis.fetch = realFetch; publishDrawingRuntime(null); useViewDrawings.setState({ byView: {} }); });

  const stillThere = () => useProjectStore.getState().drafts.some((d) => d.id === moved.id);
  const asked = async (root: HTMLElement) => {
    click(button(root, ISSUE)!);
    await waitFor(() => question(root) !== null, 'the question shows');
    assert.match(question(root)!.textContent!, /automatic dimensions? do(es)? not match the model, on: Erdgeschoss/);
    assert.equal(button(root, ISSUE)!.disabled, true, 'the issue waits');
    assert.equal(issues().length, 0);
    return question(root)!;
  };
  const ended = (root: HTMLElement) => waitFor(() => button(root, ISSUE)!.disabled === false, 'the form is usable again');

  for (const { name, ui } of PLACES) {
    it(`${name}: "Measure again" measures them, then issues`, async () => {
      const root = render(ui());
      click(button(await asked(root), 'Measure again')!);
      await ended(root);
      assert.deepEqual(issues().map((i) => i.dimensions), ['measuredAgain']);
      assert.equal(stillThere(), false);
      assert.equal(question(root), null);
    });

    it(`${name}: "Issue as it is" issues and changes no dimension`, async () => {
      const root = render(ui());
      click(button(await asked(root), 'Issue as it is')!);
      await ended(root);
      assert.deepEqual(issues().map((i) => i.dimensions), ['asIs']);
      assert.equal(stillThere(), true);
    });

    it(`${name}: "Cancel" issues nothing, and the next one asks again`, async () => {
      const root = render(ui());
      click(button(await asked(root), 'Cancel')!);
      await ended(root);
      assert.equal(issues().length, 0);
      assert.deepEqual([...downloadedNames()], []);
      assert.match(root.textContent!, /The issue was cancelled/);
      click(button(await asked(root), 'Cancel')!);
      await ended(root);
    });

    it(`${name}: closed while it asks, it issues nothing and the next one is not stuck`, async () => {
      await asked(render(ui()));
      cleanup();
      const root = render(ui());
      assert.equal(button(root, ISSUE)!.disabled, false);
      click(button(await asked(root), 'Issue as it is')!);
      await ended(root);
      assert.equal(issues().length, 1, 'only the one that was answered');
    });
  }

  it('a drawing that does not come is said by name, with no question', async () => {
    const { byView } = useViewDrawings.getState();
    // The view's drawing failed: nothing to look at its dimensions on.
    patchViewDrawing(planId, { drawing: null, status: 'error', error: 'no drawing' } as never);
    try {
      const { settleDimensions } = await import('@/issue/dimensions');
      const settled = await settleDimensions(async () => { throw new Error('nothing to ask'); });
      assert.deepEqual(settled, { go: true, unread: ['Erdgeschoss'] });
      useViewDrawings.setState({ byView });
      const { runIssue } = await import('@/issue/run');
      const result = await runIssue({ format: 'svg', listFirst: false, dimensions: settled });
      assert.deepEqual(result.lines.filter((l) => l.key === 'renewedDimensions.issuedUnread').map((l) => l.params), [{ views: 'Erdgeschoss' }]);
      assert.equal(issues()[0].dimensions, undefined);
    } finally {
      useViewDrawings.setState({ byView });
    }
  });
});
