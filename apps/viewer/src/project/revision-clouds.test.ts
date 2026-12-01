/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #970, #971: hiding, showing and deleting revision clouds by sheet, by drawing and for the set. A hidden cloud is
 * still in the project, is saved, and is not picked; deleting says what it took and is one Undo step.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { visibleEntities } from '@/drafting/session-entities';
import { cloudDraft } from '@/whatchanged/cloud';
import { REVISION_STAMP, runWhatChanged } from '@/whatchanged/run';
import { loadProjectDocument, projectDocument, resetProject, useProjectStore } from './project-store';
import { parseProjectFile, serializeProject } from './project-file';
import { ALL_CLOUDS, cloudsHidden, cloudsIn, cloudScopeOf, deleteClouds, setCloudsHidden, sheetCloudScope } from './revision-clouds';
import { REVISION_ID_PARAM } from './revisions';
import type { ProjectSheet, ProjectView } from './types';

const view = (id: string): ProjectView => ({ id, name: id, kind: 'plan', createdAt: 0, level: { name: 'L', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 }) as ProjectView;
const sheet = (id: string, viewIds: string[]): ProjectSheet => ({ id, number: id, name: id, createdAt: 0, viewports: viewIds.map((v, i) => ({ id: `${id}-${i}`, viewId: v, x: 100, y: 100, scale: 100, width: 100, height: 100, center: null })) }) as ProjectSheet;
const BOX = { x0: 0, y0: 0, x1: 4, y1: 2 };
const auto = (viewId: string) => cloudDraft(viewId, BOX, 1, { revision: REVISION_STAMP, [REVISION_ID_PARAM]: 'r1' });
const hand = (viewId: string) => cloudDraft(viewId, BOX, 1, { [REVISION_ID_PARAM]: 'r1' });
const hiddenIn = (id: string) => useProjectStore.getState().views.find((v) => v.id === id)?.hiddenLayers ?? [];

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  useProjectStore.setState({
    views: [view('v1'), view('v2'), view('v3')],
    sheets: [sheet('s1', ['v1', 'v2']), sheet('s2', ['v3'])],
    draftLayers: [...useProjectStore.getState().draftLayers, { id: 'revisions', name: 'Revisions', color: '#dc2626', visible: true, locked: false }],
    drafts: [auto('v1'), auto('v2'), auto('v3'), hand('v1'), hand('v3')],
  });
});

describe('hiding the clouds (#970)', () => {
  it('hides those of one sheet\'s drawings and leaves the others', () => {
    setCloudsHidden(sheetCloudScope('s1'), true);
    assert.deepEqual([hiddenIn('v1'), hiddenIn('v2'), hiddenIn('v3')], [['revisions'], ['revisions'], []]);
    assert.equal(cloudsHidden(sheetCloudScope('s1')), true);
    assert.equal(cloudsHidden(sheetCloudScope('s2')), false);
    assert.equal(cloudsHidden(ALL_CLOUDS), false, 'not every drawing hides them');
  });

  it('hides and shows those of every drawing, and keeps the clouds in the project', () => {
    setCloudsHidden(ALL_CLOUDS, true);
    assert.equal(cloudsHidden(ALL_CLOUDS), true);
    assert.equal(useProjectStore.getState().drafts.length, 5);
    setCloudsHidden(ALL_CLOUDS, false);
    assert.equal(cloudsHidden(ALL_CLOUDS), false);
  });

  it('is one Undo step', () => {
    setCloudsHidden(ALL_CLOUDS, true);
    assert.ok(undoDrafts());
    assert.deepEqual(['v1', 'v2', 'v3'].map(hiddenIn), [[], [], []]);
  });

  it('is saved with the project and still there when it is opened', () => {
    setCloudsHidden(sheetCloudScope('s2'), true);
    const reread = parseProjectFile(serializeProject(projectDocument()));
    resetProject();
    loadProjectDocument(reread);
    assert.equal(cloudsHidden(sheetCloudScope('s2')), true);
    assert.equal(cloudsHidden(sheetCloudScope('s1')), false);
    assert.equal(useProjectStore.getState().drafts.length, 5);
    setCloudsHidden(sheetCloudScope('s1'), true);
    const saved = serializeProject(projectDocument());
    resetProject();
    loadProjectDocument(parseProjectFile(saved));
    assert.deepEqual(useProjectStore.getState().sheets.find((s) => s.id === 's1')?.hiddenLayers, ['revisions'], 'the sheet\'s own switch is saved');
  });

  it('hides a cloud drawn on the sheet itself with its sheet, and keeps it from being picked (#970 review)', () => {
    useProjectStore.setState({ drafts: [...useProjectStore.getState().drafts, hand('s1'), hand('s2')] });
    const onSheet = (id: string) => useProjectStore.getState().sheets.find((s) => s.id === id)?.hiddenLayers;
    assert.equal(visibleEntities('s1').length, 1);
    setCloudsHidden(sheetCloudScope('s1'), true);
    assert.deepEqual([onSheet('s1'), onSheet('s2')], [['revisions'], undefined]);
    assert.equal(visibleEntities('s1').length, 0);
    assert.equal(visibleEntities('s2').length, 1);
    assert.equal(cloudsHidden(sheetCloudScope('s1')), true);
    assert.equal(cloudsHidden(ALL_CLOUDS), false);
    setCloudsHidden(ALL_CLOUDS, true);
    assert.deepEqual([onSheet('s1'), onSheet('s2')], [['revisions'], ['revisions']]);
    assert.ok(undoDrafts());
    assert.deepEqual([onSheet('s1'), onSheet('s2')], [['revisions'], undefined]);
    setCloudsHidden(sheetCloudScope('s1'), false);
    assert.equal(onSheet('s1'), undefined);
  });

  it('keeps a hidden cloud from being picked, and a shown one pickable', () => {
    assert.equal(visibleEntities('v1').length, 2);
    setCloudsHidden(cloudScopeOf('v1'), true);
    assert.equal(visibleEntities('v1').length, 0);
    assert.equal(visibleEntities('v2').length, 1);
  });

  it('stays hidden when WHATCHANGED draws its next clouds: the drawing, not the cloud, hides them', async () => {
    setCloudsHidden(ALL_CLOUDS, true);
    await runWhatChanged('clear', () => {});
    assert.equal(cloudsHidden(ALL_CLOUDS), true);
  });
});

describe('deleting the clouds (#971)', () => {
  it('takes those WHATCHANGED drew and leaves the hand-drawn ones by default', () => {
    assert.equal(deleteClouds(ALL_CLOUDS, false), 3);
    assert.deepEqual(useProjectStore.getState().drafts.map((d) => d.viewId), ['v1', 'v3']);
    assert.equal(cloudsIn(ALL_CLOUDS, true).length, 2);
  });

  it('takes the hand-drawn ones too when asked', () => {
    assert.equal(deleteClouds(ALL_CLOUDS, true), 5);
    assert.equal(useProjectStore.getState().drafts.length, 0);
  });

  it('takes only the clouds of one sheet\'s drawings', () => {
    assert.equal(deleteClouds(sheetCloudScope('s1'), true), 3);
    assert.deepEqual(useProjectStore.getState().drafts.map((d) => d.viewId), ['v3', 'v3']);
  });

  it('leaves what else is drawn on the layer alone, and is one Undo step', () => {
    const note = { ...hand('v1'), id: 'note', params: {} };
    useProjectStore.setState({ drafts: [...useProjectStore.getState().drafts, note] });
    assert.equal(deleteClouds(ALL_CLOUDS, true), 5);
    assert.deepEqual(useProjectStore.getState().drafts.map((d) => d.id), ['note']);
    assert.ok(undoDrafts());
    assert.equal(useProjectStore.getState().drafts.length, 6);
  });

  it('WHATCHANGED CLEAR is the same delete: automatic clouds only', async () => {
    await runWhatChanged('clear', () => {});
    assert.equal(useProjectStore.getState().drafts.length, 2);
  });
});
