/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #994: the drawing check gives the page its turn and can be stopped, and a fix is not put on a project that changed while it was
 * proved. The model is the real AC20-FZK-Haus with the set the Wall lays out for it and two texts drawn over each other; the
 * drawing is the engine's. Nothing here reads a clock: the turn the check is given is counted, and what happens during the wait
 * (a signal aborted, the last list leaving, a draft edited) is done from inside a turn.
 */

import '@/test/setup-dom.js';
import { before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { commitDrafts, undoDrafts } from '@/drafting/draft-store';
import { useProjectStore } from '@/project/project-store';
import { FZK_HAUS, planModelMissing } from '@/test/discipline-plan-fixture';
import { drawTextOverText, layOutHouseSet, loadHouse } from '@/test/drawing-check-fixture';
import { checkAppDrawings, fixAppDrawings, forgetDrawnSheets, holdDrawnSheets, type DrawingCheckProgress } from './drawing-faults';

const WASM = new URL('../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);
const skip = planModelMissing(FZK_HAUS) || (existsSync(WASM) ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`');

/** The engine draws every sheet of the set for a check, and again to prove a fix. */
const DRAWN_MS = 600_000;

/** A run that counts its turns and keeps what it was told of its progress; `during` runs inside each turn, with the turn's number. */
function counted(during: (turn: number) => void = () => {}) {
  const seen: DrawingCheckProgress[] = [];
  const run = {
    turns: 0,
    seen,
    turn: async () => {
      run.turns += 1;
      during(run.turns);
    },
    onProgress: (at: DrawingCheckProgress) => void seen.push({ ...at }),
    of: (phase: DrawingCheckProgress['phase']) => seen.filter((p) => p.phase === phase),
  };
  return run;
}

/** Whether a check asked for now draws the set (it cuts views) or reads sheets it still holds. */
async function drawsAgain(): Promise<boolean> {
  const run = counted();
  const done = await checkAppDrawings(run);
  assert.ok(!('refused' in done), JSON.stringify(done));
  return run.of('views').length > 0;
}

describe('the drawing check gives the page its turn, stops when told, and fixes only the project it proved (#994)', { skip }, () => {
  let ids: [string, string];
  before(async () => { await loadHouse(); });
  beforeEach(() => {
    layOutHouseSet();
    ({ ids } = drawTextOverText());
    forgetDrawnSheets();
  });

  it('takes a turn before each view, each sheet laid out and each sheet read, and says how far it is', { timeout: 2 * DRAWN_MS }, async () => {
    const run = counted();
    const done = await checkAppDrawings(run);
    assert.ok(!('refused' in done), JSON.stringify(done));
    assert.ok(done.sheets > 1, 'the set has several sheets');
    const views = run.of('views');
    assert.ok(views.length > 1, 'several views are drawn');
    assert.deepEqual(views.map((p) => p.done), views.map((_, i) => i), 'one step before each view, in order');
    assert.ok(views.every((p) => p.total === views.length));
    for (const phase of ['sheets', 'faults'] as const) {
      assert.deepEqual(run.of(phase).map((p) => p.done), Array.from({ length: done.sheets }, (_, i) => i), `one step before each sheet (${phase})`);
      assert.ok(run.of(phase).every((p) => p.total === done.sheets));
    }
    // One turn per step said, and the one before the work starts.
    assert.equal(run.turns, run.seen.length + 1);

    // Asked again on the same project, it reads the sheets it holds: a turn per sheet read, and no view is drawn.
    const again = counted();
    const same = await checkAppDrawings(again);
    assert.ok(!('refused' in same));
    assert.deepEqual(same.faults, done.faults);
    assert.equal(again.of('views').length, 0);
    assert.equal(again.turns, done.sheets);
  });

  it('does nothing for a signal already aborted', async () => {
    const run = counted();
    const stop = new AbortController();
    stop.abort();
    await assert.rejects(checkAppDrawings({ ...run, signal: stop.signal }), { name: 'AbortError' });
    assert.equal(run.turns, 0);
    assert.equal(run.seen.length, 0);
  });

  it('stops at the turn its signal is aborted in, and keeps nothing of the drawing it left', { timeout: 2 * DRAWN_MS }, async () => {
    const stop = new AbortController();
    const run = counted((turn) => { if (turn === 3) stop.abort(); });
    await assert.rejects(checkAppDrawings({ ...run, signal: stop.signal }), { name: 'AbortError' });
    assert.equal(run.turns, 3, 'no turn is taken after the one it was stopped in');
    assert.ok(run.of('sheets').length === 0, 'no sheet was laid out');
    assert.equal(await drawsAgain(), true);
  });

  it('does not keep a drawing that ends after it was forgotten, and keeps one while any list holds it', { timeout: 4 * DRAWN_MS }, async () => {
    // The last list leaves while the check draws: the check ends, and what it drew is not kept.
    const leaving = counted((turn) => { if (turn === 2) forgetDrawnSheets(); });
    const done = await checkAppDrawings(leaving);
    assert.ok(!('refused' in done), JSON.stringify(done));
    assert.equal(await drawsAgain(), true, 'the drawing that ended after it was forgotten was not kept');

    // Two lists shown: one leaving does not forget the drawing for the other; the last one leaving does.
    const [wall, panel] = [holdDrawnSheets(), holdDrawnSheets()];
    assert.equal(await drawsAgain(), false, 'the check before this one kept its drawing');
    wall();
    wall();
    assert.equal(await drawsAgain(), false, 'the other list still holds it');
    panel();
    assert.equal(await drawsAgain(), true, 'the last list left');
  });

  it('applies no fix when a draft is edited while the fixes are proved, and says the drawings changed', { timeout: 3 * DRAWN_MS }, async () => {
    const first = await checkAppDrawings(counted());
    assert.ok(!('refused' in first) && first.faults.some((f) => f.safeFix), 'the two texts have a safe fix');
    const drawn = useProjectStore.getState().drafts;
    // The sheets are held, so the only turns of the fix are those of the drawing that proves it: the edit lands in that wait.
    const edit: { drafts: typeof drawn | null } = { drafts: null };
    const run = counted(() => {
      if (edit.drafts) return;
      edit.drafts = drawn.map((d) => (ids.includes(d.id) && d.shape.type === 'text' ? { ...d, shape: { ...d.shape, text: `${d.shape.text} EDITED` } } : d));
      commitDrafts(edit.drafts);
    });
    const result = await fixAppDrawings(run);
    assert.ok(edit.drafts, 'the fix was proved on a new drawing, with turns');
    assert.deepEqual(result, { refused: 'changed' });
    assert.equal(useProjectStore.getState().drafts, edit.drafts, 'the edited drafts are left as they are');
    assert.equal(undoDrafts(), true);
    assert.equal(useProjectStore.getState().drafts, drawn, 'the one step to undo is the edit');
    assert.equal(undoDrafts(), false, 'the fix added no step');
  });

  it('puts nothing on the project when stopped while the fixes are proved', { timeout: 3 * DRAWN_MS }, async () => {
    const first = await checkAppDrawings(counted());
    assert.ok(!('refused' in first) && first.faults.some((f) => f.safeFix));
    const drawn = useProjectStore.getState().drafts;
    const stop = new AbortController();
    const run = counted((turn) => { if (turn === 2) stop.abort(); });
    await assert.rejects(fixAppDrawings({ ...run, signal: stop.signal }), { name: 'AbortError' });
    assert.equal(run.turns, 2);
    assert.equal(useProjectStore.getState().drafts, drawn);
    assert.equal(undoDrafts(), false, 'no step was added');
  });
});
