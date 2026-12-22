/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: the drawing check with several models open. The models are the hand-written federated pair (`test/fixtures/federated/`):
 * an architecture model (walls, a door) and a structure model whose column stands in the walls' inner corner, loaded the way the
 * viewer federates two models (the structure's ids moved onto the federation's id space), with the set the Wall lays out for both.
 *
 * A short text is drawn across the free edge of the structure's column on the Level 0 plan. Only the structure model has a cut
 * face there, so the check finds a text over a cut outline only if it cuts the views from both models:
 * - with both shown, the list names both models and shows the fault under the sheet that prints the Level 0 plan;
 * - with the structure hidden the views show the architecture alone, the check reads it alone, and the fault is not there;
 * - the structure alone, still at its federation offset, is checked as `ifcsheet check-drawings` checks its file: the same faults
 *   at the same places, so a model whose meshes carry federation ids is brought home right.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DrawingFault } from '@bimvoice/ifcsheet';
import { EXIT, run } from '@bimvoice/ifcsheet/cli';
import { checkAppDrawings, faultPlace, faultsBySheet, forgetDrawnSheets } from '@/check/drawing-faults';
import { modelLevels } from '@/project/model-levels';
import { serializeProject } from '@/project/project-file';
import { projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { modelRef } from '@/project/project-sync';
import { useViewerStore } from '@/store';
import { toGlobalIdFromModels } from '@/store/globalId';
import { serveWasmFromDisk } from '@/test/discipline-plan-fixture';
import { drawTextOverCutEdge, layOutLoadedSet } from '@/test/drawing-check-fixture';
import { STR, WASM_BUILT, drawView, loadFederatedPair, planOf } from '@/test/federated-pair';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { DrawingFaultList } from './DrawingFaultList';
import { PANEL_SKIN } from './set-skin';

const skip = WASM_BUILT ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`';
const STR_FILE = fileURLToPath(new URL('../../../test/fixtures/federated/str.ifc', import.meta.url));
const DRAWN_MS = 600_000;
const NOTE = 'COL 01';

/** The box of an element's cut face on a drawing, metres. */
function cutBox(drawing: Drawing2D, entityId: number): { minX: number; minY: number; maxX: number; maxY: number } {
  const pts = drawing.cutPolygons.filter((p) => p.entityId === entityId).flatMap((p) => p.polygon.outer);
  assert.ok(pts.length > 0, `element ${entityId} is cut on the plan`);
  return { minX: Math.min(...pts.map((p) => p.x)), minY: Math.min(...pts.map((p) => p.y)), maxX: Math.max(...pts.map((p) => p.x)), maxY: Math.max(...pts.map((p) => p.y)) };
}

/** The sheet that prints `viewId`. */
function sheetOf(viewId: string) {
  const sheet = useProjectStore.getState().sheets.find((s) => s.viewports?.some((vp) => vp.viewId === viewId));
  assert.ok(sheet, 'a sheet prints the plan');
  return sheet;
}

const overCut = (faults: readonly DrawingFault[], noteId: string): DrawingFault[] => faults.filter((f) => f.kind === 'text-over-cut' && f.items.some((i) => i.entity === noteId));

function button(root: Element, label: RegExp): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''));
  assert.ok(found, `a button ${label}`);
  return found as HTMLButtonElement;
}

/** The models of the store with `id` shown or hidden. */
function show(id: string, visible: boolean): void {
  useViewerStore.setState((s) => ({ models: new Map([...s.models].map(([key, m]) => [key, key === id ? { ...m, visible } : m])) }));
}

describe('the drawing check with two models open (#994)', { skip }, () => {
  let planId: string;
  let noteId: string;

  before(async () => {
    const pair = await loadFederatedPair();
    layOutLoadedSet();
    const plan = planOf('Level 0');
    planId = plan.id;
    // Where the app itself draws the structure's column on that plan.
    const column = cutBox(await drawView(plan), pair.strId(STR.column));
    noteId = drawTextOverCutEdge(plan.id, column, NOTE);
    forgetDrawnSheets();
  });
  afterEach(() => {
    cleanup();
    show('str', true);
  });
  after(() => forgetDrawnSheets());

  it('lists a text over the linked model\'s column under the sheet that prints its plan, and names the models drawn', { timeout: 2 * DRAWN_MS }, async () => {
    const sheet = sheetOf(planId);
    const ui = render(<DrawingFaultList nav={{ open: () => false }} skin={PANEL_SKIN} />);
    click(button(ui, /^Check the drawings$/));
    await waitFor(() => ui.querySelector('[data-fault-models]') !== null || ui.querySelector('[role="alert"]') !== null, 'the check ends', DRAWN_MS);
    assert.equal(ui.querySelector('[role="alert"]'), null, ui.textContent ?? '');
    assert.match(ui.querySelector('[data-fault-models]')?.textContent ?? '', /arch\.ifc, str\.ifc/, 'both models were drawn, the host first');

    const lines = [...ui.querySelectorAll('[data-fault-kind="text-over-cut"]')].filter((li) => (li.textContent ?? '').includes(NOTE));
    assert.equal(lines.length, 1, `the text over the column is one fault (${ui.textContent})`);
    assert.equal(lines[0].closest('[data-fault-sheet]')?.getAttribute('data-fault-sheet'), `${sheet.number} ${sheet.name}`.trim(), 'under the sheet that prints the Level 0 plan');

    // The same check, read as data: every sheet of the project, the fault on that sheet, and the place a click goes to.
    const done = await checkAppDrawings();
    assert.ok(!('refused' in done), JSON.stringify(done));
    assert.equal(done.sheets, useProjectStore.getState().sheets.length, 'every sheet of the project is checked');
    assert.deepEqual(done.models, ['arch.ifc', 'str.ifc']);
    const found = overCut(done.faults, noteId);
    assert.equal(found.length, 1);
    assert.equal(found[0].sheetId, sheet.id);
    assert.deepEqual(faultsBySheet(found).map((g) => g.sheetId), [sheet.id]);
    const place = faultPlace(found[0]);
    assert.deepEqual({ sheetId: place.sheetId, viewId: place.viewId, draftId: place.draftId }, { sheetId: sheet.id, viewId: planId, draftId: noteId });
  });

  it('with the linked model hidden the text is over nothing the views draw, and no such fault is listed', { timeout: DRAWN_MS }, async () => {
    show('str', false);
    const done = await checkAppDrawings();
    assert.ok(!('refused' in done), JSON.stringify(done));
    assert.deepEqual(done.models, ['arch.ifc'], 'the model shown is read alone');
    assert.equal(done.sheets, useProjectStore.getState().sheets.length);
    assert.deepEqual(overCut(done.faults, noteId), [], 'the column is the structure\'s: the architecture has no cut face under the text');
  });
});

/** A fault as the app and the command line must both list it. */
const row = (f: DrawingFault) => ({
  sheet: f.sheet, kind: f.kind, x: Math.round(f.at.x * 10) / 10, y: Math.round(f.at.y * 10) / 10, safeFix: f.safeFix,
  items: f.items.map((i) => `${i.what}:${i.text ?? ''}:${i.entity ?? ''}`),
});

describe('one model left at a federation offset is checked as its file is (#994)', { skip }, () => {
  const dir = skip ? '' : mkdtempSync(join(tmpdir(), 'drawing-faults-federated-'));
  let noteId: string;

  before(async () => {
    serveWasmFromDisk();
    // Each model in the frame it was meshed in, as the command line meshes the file.
    const { str } = await loadFederatedPair({ converge: false });
    assert.ok(str.idOffset > 0, 'the structure\'s ids are moved onto the federation\'s id space');
    // The architecture is closed: the structure stays, at its offset.
    useViewerStore.setState({ models: new Map([['str', str]]), activeModelId: 'str' });
    resetProject();
    syncProjectWithModels([modelRef(str)], modelLevels('str'));
    layOutLoadedSet();
    const plan = planOf('Structure L0');
    noteId = drawTextOverCutEdge(plan.id, cutBox(await drawView(plan), toGlobalIdFromModels(useViewerStore.getState().models, 'str', STR.column)), NOTE);
    forgetDrawnSheets();
  });
  after(() => {
    forgetDrawnSheets();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('every fault of the app is a fault of ifcsheet check-drawings on the file, at the same place', { timeout: 2 * DRAWN_MS }, async () => {
    const app = await checkAppDrawings();
    assert.ok(!('refused' in app), `a model at an offset is read, not refused (${JSON.stringify(app)})`);
    assert.deepEqual(app.models, ['str.ifc']);

    const file = join(dir, 'p.ifclite-project.json');
    writeFileSync(file, serializeProject(projectDocument()));
    const out: string[] = [], err: string[] = [];
    const code = await run(['check-drawings', STR_FILE, '--project', file, '--json'], { stdout: (t) => void out.push(t), stderr: (t) => void err.push(t) });
    assert.equal(code, EXIT.ok, err.join(''));
    const cli = JSON.parse(out.join('')) as { sheets: number; faults: DrawingFault[] };

    assert.equal(app.sheets, cli.sheets);
    assert.deepEqual(app.faults.map(row), cli.faults.map(row));
    // Not two empty lists: the text over the column is listed, by both.
    assert.equal(overCut(app.faults, noteId).length, 1, JSON.stringify(app.faults.map(row)));
  });
});
