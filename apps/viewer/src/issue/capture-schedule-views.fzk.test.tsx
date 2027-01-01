/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The views on a door and window schedule's cards are cut from the model on the page. All the types of a sheet were cut in one
 * task (about 0.2 s at the demo project's first export), so the page now gets a turn before each view. They may then arrive
 * after the paper is up: an issue waits for them, and never prints a schedule with the generated symbols in their place.
 */
import '@/test/setup-dom.js';
import { afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FZK_HAUS, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { countingTurns } from '@/test/counting-turns';
import { resetProject, useProjectStore } from '@/project/project-store';
import { hangSchedule } from '@/project/drawing-set-actions';
import { useViewerStore } from '@/store';
import { addSchedule } from '@/joinery/schedules';
import { invalidateJoineryReads } from '@/joinery/element-spec';
import { scheduleData } from '@/joinery/schedule-data';
import { entryViews } from '@/joinery/element-views-source';
import { captureSheets } from './capture.js';

/** Forgets the views cut so far: the memo lives as long as the models are unedited. */
const edited = () => useViewerStore.setState({ mutationVersion: useViewerStore.getState().mutationVersion + 1 });
const realTimeout = globalThis.setTimeout;
const RealChannel = globalThis.MessageChannel;

describe('the views of a window schedule on AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  before(async () => { await loadPlanModel(FZK_HAUS); });
  beforeEach(() => { resetProject(); invalidateJoineryReads(); edited(); });
  afterEach(() => { globalThis.setTimeout = realTimeout; globalThis.MessageChannel = RealChannel; });

  it('are cut with a turn of the event loop before each', async () => {
    const data = scheduleData('window');
    const { result: views, turns } = await countingTurns(() => entryViews(data, 50));
    assert.ok(views.size >= 2, 'the house has two window types');
    assert.equal(turns, 3 * views.size, `${turns} turns while the front, the plan and the section of each were cut`);
  });

  it('are on the sheet an issue reads, also when they take longer than the sheet takes to settle', async () => {
    const id = addSchedule('window', 'Windows');
    assert.ok(hangSchedule(id), 'the schedule is on a sheet');
    const sheet = useProjectStore.getState().sheets.find((s) => (s.viewports ?? []).some((v) => v.viewId === id))!;
    const strokes = (svg: string | undefined) => (svg ?? '').split('<path').length + (svg ?? '').split('<line').length;

    // Each view comes a second late: after the paper is up and its 0.7 s settle is over. Without messages a turn is a 0 ms timer.
    Reflect.deleteProperty(globalThis, 'MessageChannel');
    globalThis.setTimeout = ((run: () => void, ms?: number, ...rest: []) => realTimeout(run, ms === 0 ? 1000 : ms, ...rest)) as typeof setTimeout;
    const late = await captureSheets([sheet]);
    globalThis.setTimeout = realTimeout;
    globalThis.MessageChannel = RealChannel;
    assert.deepEqual(late.failed, []);

    const ready = await captureSheets([sheet]);
    assert.equal(strokes(late.svgs.get(sheet.id)), strokes(ready.svgs.get(sheet.id)), 'the same drawing as with the views at hand');
    assert.doesNotMatch(late.svgs.get(sheet.id)!, /data-views-pending/);
  });
});
