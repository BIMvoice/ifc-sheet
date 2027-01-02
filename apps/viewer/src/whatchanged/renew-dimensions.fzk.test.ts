/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GeometryResult } from '@ifc-lite/geometry';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { annotateSet } from '@/annotate-set/annotate-set';
import { useDrawingDemand, waitForDrawing } from '@/annotate-set/drawing-demand';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, newDraft, redoDrafts, undoDrafts } from '@/drafting/draft-store';
import type { DraftEntity } from '@/drafting/types';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { loadProjectDocument, projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { holdsUnvouchedDimensions } from '@/project/unvouched-dimensions';
import { settleDimensions } from '@/issue/dimensions';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { viewDrawing } from '@/test/view-drawing-harness';
import { useWhatChanged } from './baseline.js';
import { reloadModel } from './reload.js';
import { renewDimensions } from './renew-dimensions.js';
import { runWhatChanged } from './run.js';
import { dimensionLines } from './say.js';
import type { ModelSnapshot } from './snapshot.js';
import { readSnapshot } from './snapshot-file.js';

/**
 * A plan dimensioned on the FZK-Haus, then the model reloaded with the inner wall `Wand-Int-ERDG-1` 30 cm further along, through the
 * real reload and comparison. The plan used to keep 3.50, 3.37, 3.92 and 3.61 over the moved wall. The view's drawing of the version
 * before still stands when the comparison runs, as it does in the app until the view's host has made the new one.
 */

const dir = mkdtempSync(join(tmpdir(), 'renew-dimensions-'));
const V2 = join(dir, 'fzk-v2.ifc');

describe('automatic dimensions on a new version of the model', { skip: planModelMissing(FZK_HAUS) }, () => {
  let before1: DraftEntity[], planId: string, fresh: string[];
  const figures = (drafts: readonly DraftEntity[]): string[] => drafts.flatMap((d) => (d.viewId === planId && d.shape.type === 'dimension' ? [Math.hypot(d.shape.b.x - d.shape.a.x, d.shape.b.y - d.shape.a.y).toFixed(2)] : [])).sort();
  const geometry = (): GeometryResult | null => [...useViewerStore.getState().models.values()][0].geometryResult;
  const publish = (): void => publishDrawingRuntime({ geometryResult: geometry(), sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  /** What `DocumentWorkspace`'s hosts do: the drawing of every view asked for, made from the geometry published now. */
  const host = async (): Promise<void> => {
    const from = geometry()!, { ifcDataStore } = [...useViewerStore.getState().models.values()][0];
    for (const view of useProjectStore.getState().views) if (view.kind === 'plan') patchViewDrawing(view.id, { drawing: await viewDrawing(view, from, undefined, undefined, {}, ifcDataStore ?? undefined, useProjectStore.getState().levels), madeFrom: from, status: 'ready' });
  };

  before(async () => {
    const text = readFileSync(FZK_HAUS, 'latin1');
    const line = text.split('\n').find((l) => l.startsWith('#18415= IFCCARTESIANPOINT'))!;
    assert.ok(line.includes('(3.8,'), 'the fixture has the wall where this test moves it from');
    writeFileSync(V2, text.replace(line, line.replace('(3.8,', '(4.1,')), 'latin1');

    await loadPlanModel(FZK_HAUS, { geometryHashes: true });
    resetProject();
    clearDraftHistory();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((x) => x.geometryResult?.meshes ?? []);
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(extent && startDrawingSet(meshes, extent));
    publish();
    await host();
    await annotateSet({ choices: { plan: ['dimall'], elevation: [], section: [] }, mode: 'undoable' });
    clearDraftHistory();
    planId = useProjectStore.getState().views.find((v) => v.kind === 'plan' && v.name === 'Erdgeschoss')!.id;
    before1 = useProjectStore.getState().drafts;

    await reloadModel(new File([readFileSync(V2)], 'fzk.ifc'), async () => {
      await loadPlanModel(V2, { geometryHashes: true });
      publish();
      // The hosts take their time: until they are done the old drawing is the one that stands.
      setTimeout(() => { void host(); }, 200);
    });
  });
  after(() => { publishDrawingRuntime(null); useViewDrawings.setState({ byView: {} }); rmSync(dir, { recursive: true, force: true }); });

  it('reads the figures a plan dimensioned afresh on the new version reads', async () => {
    const now = figures(useProjectStore.getState().drafts);
    for (const old of ['3.37', '3.92', '3.61']) assert.ok(figures(before1).includes(old) && !now.includes(old), `${old} is out of date`);
    const drafts = useProjectStore.getState().drafts;
    useProjectStore.setState({ drafts: drafts.filter((d) => typeof d.params.dimAll !== 'string') });
    await annotateSet({ choices: { plan: ['dimall'], elevation: [], section: [] }, mode: 'starting' });
    fresh = figures(useProjectStore.getState().drafts);
    useProjectStore.setState({ drafts });
    assert.deepEqual(now, fresh);
  });

  it('says how many were measured again, and where', () => {
    const { dimensions } = useWhatChanged.getState().result!;
    assert.ok(dimensions && dimensions.removed > 0);
    assert.deepEqual(dimensions.unread, []);
    assert.match(dimensionLines(dimensions)[0], new RegExp(`^${dimensions.removed} automatic dimensions no longer matched the model; ${dimensions.added} measured on it now take their place, on: Erdgeschoss\\.$`));
  });

  it('leaves the other dimensions as they were', () => {
    const now = new Set(useProjectStore.getState().drafts.map((d) => d.id));
    assert.equal(before1.filter((d) => !now.has(d.id)).length, useWhatChanged.getState().result!.dimensions!.removed);
  });

  it('is taken back whole by one undo, after the one of the clouds', () => {
    const dimensions = (): string[] => useProjectStore.getState().drafts.filter((d) => d.shape.type === 'dimension').map((d) => d.id).sort();
    const after = dimensions();
    undoDrafts();
    assert.deepEqual(dimensions(), after, 'the clouds went first');
    undoDrafts();
    assert.deepEqual(dimensions(), before1.filter((d) => d.shape.type === 'dimension').map((d) => d.id).sort());
    redoDrafts();
    redoDrafts();
    assert.deepEqual(dimensions(), after);
  });

  it('measures every view again when nobody knows what changed, and counts the dimensions made by hand', async () => {
    const now = useProjectStore.getState().drafts;
    const byHand = newDraft(planId, '0', { type: 'dimension', variant: 'aligned', a: { x: 30, y: 0 }, b: { x: 33.5, y: 0 }, at: { x: 31, y: 1 }, height: 0.25 });
    // One of the strings' own, its words typed over: it still measures its span, so that span is not drawn a second time.
    const typed = before1.find((d) => d.viewId === planId && d.shape.type === 'dimension')!;
    useProjectStore.setState({ drafts: [...before1.map((d) => (d === typed ? ({ ...d, shape: { ...d.shape, text: 'see detail' } } as DraftEntity) : d)), byHand] });
    const result = await renewDimensions(null, []);
    const ours = new Set([byHand.id, typed.id]);
    const after = useProjectStore.getState().drafts;
    useProjectStore.setState({ drafts: now });
    assert.deepEqual(figures(after.filter((d) => d.id !== byHand.id)), fresh);
    assert.ok([...ours].every((id) => after.some((d) => d.id === id)), 'what the person made stays');
    assert.deepEqual(result.byHand, [{ viewId: planId, name: 'Erdgeschoss', ids: [typed.id, byHand.id] }]);
    assert.match(dimensionLines(result).join(' '), /2 dimensions drawn, moved or typed over by hand were not checked against the new model, on: Erdgeschoss\./);
  });

  /** The project as a file holds it that was carried to this model with the figures of the one before, and no state. */
  const carriedOver = (modelState?: ModelSnapshot) => loadProjectDocument({ ...projectDocument(), drafts: before1, modelState });

  it('the first What changed run of a project that came without a state measures before it is the reference', async () => {
    carriedOver();
    assert.ok(figures(useProjectStore.getState().drafts).includes('3.92'));
    await runWhatChanged('compare', () => {});
    assert.deepEqual(figures(useProjectStore.getState().drafts), fresh);
    assert.ok(useProjectStore.getState().modelState);
    assert.equal(holdsUnvouchedDimensions(useProjectStore.getState().drafts), false);
  });

  it('a state recorded before they were measured says so, and a comparison that finds no change measures them all the same', async () => {
    const { unmeasured: _none, ...state } = useProjectStore.getState().modelState!;
    carriedOver(readSnapshot(JSON.parse(JSON.stringify({ ...state, unmeasured: true })), '/modelState'));
    await runWhatChanged('compare', () => {});
    assert.equal(useWhatChanged.getState().result?.changed, 0);
    assert.deepEqual(figures(useProjectStore.getState().drafts), fresh);
  });

  it('issuing changes no figure by itself: it asks, and measures only when that is the answer', async () => {
    carriedOver();
    const old = useProjectStore.getState().drafts;
    let asked = 0;
    const answer = (choice: 'asIs' | 'measuredAgain' | null) => settleDimensions(async (off) => { asked = off.removed; return choice; });
    assert.deepEqual(await answer(null), { go: false, unread: [] });
    assert.ok(asked > 0);
    assert.deepEqual(await answer('asIs'), { go: true, dimensions: 'asIs', unread: [] });
    assert.equal(useProjectStore.getState().drafts, old);
    assert.equal(holdsUnvouchedDimensions(old), true, 'issued as they were, and still nobody vouches for them');
    assert.deepEqual(await answer('measuredAgain'), { go: true, dimensions: 'measuredAgain', unread: [] });
    assert.deepEqual(figures(useProjectStore.getState().drafts), fresh);
    asked = 0;
    assert.deepEqual(await answer(null), { go: true, unread: [] }, 'measured: nothing to ask');
    assert.equal(asked, 0);
  });

  it('gives back the drawings it asked for', () => assert.deepEqual(useDrawingDemand.getState().counts, {}));

  it('waits past a drawing of the model before', async () => {
    patchViewDrawing(planId, { madeFrom: null });
    const { drawing, timedOutMs } = await waitForDrawing(planId, { waitMs: 50, ofLoadedModel: true });
    assert.ok(drawing === null, 'the drawing of the model before is not taken');
    assert.equal(timedOutMs, 50);
    assert.ok((await waitForDrawing(planId)).drawing, 'without the option the drawing that stands is taken');
  });
});
