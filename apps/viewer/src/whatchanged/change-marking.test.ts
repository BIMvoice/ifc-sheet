/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #972: after a reload or a WHATCHANGED run the project shows what changed as clouds (as always), as a highlight on screen
 * only, or not at all; the choice is saved with the project, and the highlight can be shown, hidden and cleared.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resetProject, projectDocument, useProjectStore } from '@/project/project-store';
import { parseProjectFile, serializeProject } from '@/project/project-file';
import { defaultViews } from '@/project/view-defaults';
import { startDrawingSet } from '@/project/drawing-set-actions';
import type { ModelExtent } from '@/project/drawing-set';
import type { ProjectLevel } from '@/project/types';
import { useWhatChanged } from './baseline.js';
import { changeMarkingOf, setChangeMarking } from './marking.js';
import { parseMode, REVISION_STAMP, runWhatChanged } from './run.js';
import { snapshotFromElements, type ModelSnapshot, type SnapElement } from './snapshot.js';

const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const LEVELS: ProjectLevel[] = [{ name: 'Ground Floor', elevation: 0, storeyGlobalIds: ['L0'] }];
const wall = (over: Partial<SnapElement> = {}): SnapElement => ({ k: 'W1', t: 'IfcWall', n: 'Wall 1', d: 'd1', g: 'g1', a: [0, 0, 0, 4, 0.9, 0.3], ...over });
const state = (...e: SnapElement[]): ModelSnapshot => snapshotFromElements(e, 1);
const v1 = state(wall(), { k: 'D1', t: 'IfcDoor', n: 'Door 1', d: 'd2', g: 'g2', a: [6, 0, 0, 7, 0.9, 0.3] });
const v2 = state(wall({ g: 'g1b', a: [0.5, 0, 0, 4.5, 0.9, 0.3] }));
const run = async (mode: Parameters<typeof runWhatChanged>[0]): Promise<string[]> => {
  const said: string[] = [];
  await runWhatChanged(mode, (l) => said.push(l), async () => v2);
  return said;
};
const clouds = () => useProjectStore.getState().drafts.filter((d) => d.params.revision === REVISION_STAMP);
const marked = () => [...useWhatChanged.getState().highlightGuids].sort();

beforeEach(() => {
  resetProject();
  useWhatChanged.setState({ result: null, running: false, message: null, highlightGuids: new Set<string>(), highlightShown: true });
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS), modelState: v1 });
  startDrawingSet(null, HOUSE);
});

describe('how a run shows what changed (#972)', () => {
  it('draws clouds and highlights nothing while the project has not chosen', async () => {
    assert.equal(changeMarkingOf(), 'clouds');
    await run('compare');
    assert.ok(clouds().length > 0);
    assert.deepEqual(marked(), []);
  });

  it('with highlight only, draws no cloud and keeps the changed elements to show in red', async () => {
    setChangeMarking('highlight');
    const said = await run('compare');
    assert.equal(clouds().length, 0, 'nothing is added to the drawing, so nothing has to be deleted before printing');
    assert.deepEqual(marked(), ['D1', 'W1'], 'the moved wall and the removed door, by GlobalId');
    assert.equal(useWhatChanged.getState().result?.clouds, 0);
    assert.ok(said.some((l) => /highlighted in red on screen: 2\. They are not printed/.test(l)), said.join('\n'));
    assert.equal(useProjectStore.getState().drafts.filter((d) => d.layerId === 'revisions').length, 0);
  });

  it('with nothing, draws and highlights nothing, and still lists what changed', async () => {
    setChangeMarking('none');
    const said = await run('compare');
    assert.deepEqual([clouds().length, marked().length], [0, 0]);
    assert.equal(useWhatChanged.getState().result?.changed, 2);
    assert.ok(said.some((l) => /not marked/.test(l)));
  });

  it('replaces the last run\'s clouds when the project now highlights, and the last highlight when it draws clouds', async () => {
    await run('compare');
    assert.ok(clouds().length > 0);
    setChangeMarking('highlight');
    await run('compare');
    assert.deepEqual([clouds().length, marked().length], [0, 2]);
    setChangeMarking('clouds');
    await run('compare');
    assert.deepEqual([clouds().length > 0, marked().length], [true, 0]);
  });

  it('is chosen by a word after WHATCHANGED, which also compares', async () => {
    assert.equal(parseMode('highlight'), 'highlight');
    assert.equal(parseMode(' Clouds '), 'clouds');
    assert.equal(parseMode('none'), 'none');
    assert.equal(parseMode('show'), 'show');
    await run('highlight');
    assert.equal(changeMarkingOf(), 'highlight');
    assert.deepEqual(marked(), ['D1', 'W1']);
  });

  it('can be shown, hidden and cleared, hiding keeping what it marks', async () => {
    await run('highlight');
    await run('hide');
    assert.deepEqual([useWhatChanged.getState().highlightShown, marked().length], [false, 2]);
    await run('show');
    assert.equal(useWhatChanged.getState().highlightShown, true);
    await run('clear');
    assert.deepEqual(marked(), []);
  });
});

describe('the choice is saved with the project (#972)', () => {
  it('is written when it is not clouds and comes back on open', () => {
    setChangeMarking('highlight');
    const text = serializeProject(projectDocument());
    assert.equal((JSON.parse(text) as { changeMarking?: string }).changeMarking, 'highlight');
    assert.equal(parseProjectFile(text).changeMarking, 'highlight');
  });

  it('is not written for clouds, so a project nobody changed reads as before', () => {
    setChangeMarking('highlight');
    setChangeMarking('clouds');
    assert.equal('changeMarking' in (JSON.parse(serializeProject(projectDocument())) as object), false);
    assert.equal(parseProjectFile(serializeProject(projectDocument())).changeMarking, undefined);
  });

  it('loads a value that is none of the three as the default', () => {
    const doc = JSON.parse(serializeProject(projectDocument())) as Record<string, unknown>;
    assert.equal(parseProjectFile(JSON.stringify({ ...doc, changeMarking: 'confetti' })).changeMarking, undefined);
  });
});
