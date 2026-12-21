/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: the app's drawing check and `ifcsheet check-drawings` list the same faults for the same set. Both run the engine's one
 * `checkDrawings` on sheets drawn by the engine's one `drawForCheck`, so what this pins is that the two callers hand it the same
 * input: the app its own parsed and meshed model and the project it holds, the command line the model's file and the project
 * file the app saves. On AC20-FZK-Haus the Wall lays out its set, the app annotates all of it (`annotateSet`), and two texts are
 * drawn over each other on A-101, so the list is not empty. Then every fault (sheet, kind, place on the paper to a tenth of a
 * millimetre, the texts involved, whether it has a safe fix) is the same on both sides, in the same order.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DrawingFault } from '@bimvoice/ifcsheet';
import { EXIT, run } from '@bimvoice/ifcsheet/cli';
import { annotateSet, targetViews } from '@/annotate-set/annotate-set';
import { ALL_CHOICES } from '@/annotate-set/choices';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { serializeProject } from '@/project/project-file';
import { projectDocument, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { FZK_HAUS, planModelMissing } from '@/test/discipline-plan-fixture';
import { drawTextOverText, layOutHouseSet, loadHouse } from '@/test/drawing-check-fixture';
import { checkAppDrawings, forgetDrawnSheets } from './drawing-faults';

const WASM = new URL('../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);
const skip = planModelMissing(FZK_HAUS) || (existsSync(WASM) ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`');

/** A fault as both sides must list it. The ids of drafts are the project's own, so they are the same on both sides too. */
const row = (f: DrawingFault) => ({
  sheet: f.sheet, kind: f.kind, x: Math.round(f.at.x * 10) / 10, y: Math.round(f.at.y * 10) / 10, safeFix: f.safeFix,
  items: f.items.map((i) => `${i.what}:${i.text ?? ''}:${i.entity ?? ''}`),
});

describe('the app and ifcsheet check-drawings list the same drafting faults (#994)', { skip }, () => {
  const dir = skip ? '' : mkdtempSync(join(tmpdir(), 'drawing-faults-'));
  let overlapping: [string, string];

  before(async () => {
    const model = await loadHouse();
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    // The geometry the app's drawing host publishes: the rooms of a plan and the symbols a tag keeps clear of are read from it.
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
    layOutHouseSet();
    for (const view of targetViews(ALL_CHOICES)) {
      const drawing = await model.planOf(view);
      useViewDrawings.setState((s) => ({ byView: { ...s.byView, [view.id]: { ...EMPTY_VIEW_DRAWING, drawing, status: 'ready' } } }));
    }
    const summary = await annotateSet({ choices: ALL_CHOICES, mode: 'undoable' });
    assert.ok(useProjectStore.getState().drafts.length > 10, `the app annotates the set (${JSON.stringify(summary).slice(0, 200)})`);
    overlapping = drawTextOverText().ids;
    forgetDrawnSheets();
  });
  after(() => {
    publishDrawingRuntime(null);
    forgetDrawnSheets();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('every fault of the app is a fault of the command line, at the same place, and the other way round', { timeout: 900_000 }, async () => {
    const app = await checkAppDrawings();
    assert.ok(!('refused' in app), `the app checks its sheets (${JSON.stringify(app)})`);

    const file = join(dir, 'p.ifclite-project.json');
    writeFileSync(file, serializeProject(projectDocument()));
    const out: string[] = [], err: string[] = [];
    const code = await run(['check-drawings', FZK_HAUS, '--project', file, '--json'], { stdout: (t) => void out.push(t), stderr: (t) => void err.push(t) });
    assert.equal(code, EXIT.ok, err.join(''));
    const cli = JSON.parse(out.join('')) as { sheets: number; faults: DrawingFault[] };

    assert.equal(app.sheets, useProjectStore.getState().sheets.length, 'the app checks every sheet of the project');
    assert.equal(app.sheets, cli.sheets);
    assert.deepEqual(app.faults.map(row), cli.faults.map(row));
    // Not two empty lists: the two texts drawn over each other are listed, by both.
    const over = app.faults.filter((f) => f.kind === 'text-over-text' && overlapping.every((id) => f.items.some((i) => i.entity === id)));
    assert.equal(over.length, 1, `the texts drawn over each other are one fault (${JSON.stringify(app.faults.map(row))})`);
    assert.equal(over[0].sheet, 'A-101');
  });
});
