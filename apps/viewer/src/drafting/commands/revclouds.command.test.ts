/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** #970, #971: CLOUDS HIDE | SHOW | DELETE, typed at the command line, without Drafting standards. */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clearDraftHistory } from '../draft-store';
import { resolve } from '@/i18n/registry';
import { resetProject, useProjectStore } from '@/project/project-store';
import { REVISION_ID_PARAM } from '@/project/revisions';
import type { ProjectView } from '@/project/types';
import { cloudDraft } from '@/whatchanged/cloud';
import { DRAFT_COMMANDS } from './registry';
import type { DraftContext } from './types';

const view = (id: string): ProjectView => ({ id, name: id, kind: 'plan', createdAt: 0, level: { name: 'L', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 }) as ProjectView;
const BOX = { x0: 0, y0: 0, x1: 4, y1: 2 };
const auto = (viewId: string) => cloudDraft(viewId, BOX, 1, { revision: 'whatchanged', [REVISION_ID_PARAM]: 'r1' });
const hand = (viewId: string) => cloudDraft(viewId, BOX, 1, { [REVISION_ID_PARAM]: 'r1' });
const hidden = (id: string) => useProjectStore.getState().views.find((v) => v.id === id)?.hiddenLayers ?? [];

/** Runs `CLOUDS <args>` with `viewId` in front; the lines it says, in English. */
function type(args: string, viewId = 'v1'): string[] {
  const said: string[] = [];
  const command = DRAFT_COMMANDS.find((c) => c.aliases.includes('CLOUDS'));
  assert.ok(command?.run, 'CLOUDS is a registered command');
  const ctx: Pick<DraftContext, 'viewId' | 'say'> = { viewId, say: (key, params) => { said.push(resolve(key, params)); } };
  command.run(ctx as DraftContext, args);
  return said;
}

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  useProjectStore.setState({ views: [view('v1'), view('v2')], drafts: [auto('v1'), auto('v2'), hand('v1'), hand('v2')] });
});

describe('CLOUDS', () => {
  it('hides and shows the clouds of the drawing in front, and of all drawings with ALL', () => {
    assert.deepEqual(type('hide'), ['Revision clouds hidden in this drawing.']);
    assert.deepEqual([hidden('v1'), hidden('v2')], [['revisions'], []]);
    type('hide all');
    assert.deepEqual([hidden('v1'), hidden('v2')], [['revisions'], ['revisions']]);
    assert.deepEqual(type('show all'), ['Revision clouds shown in all drawings.']);
    assert.deepEqual([hidden('v1'), hidden('v2')], [[], []]);
  });

  it('deletes the automatic clouds, those of the drawing in front unless ALL, and says how many', () => {
    assert.deepEqual(type('delete'), ['1 revision cloud deleted from this drawing.']);
    assert.deepEqual(type('delete all'), ['1 revision cloud deleted from all drawings.']);
    assert.equal(useProjectStore.getState().drafts.length, 2, 'the hand-drawn ones stay');
  });

  it('asks before deleting every cloud with the hand-drawn ones, and does it only with CONFIRM', () => {
    assert.match(type('delete all hand')[0], /Type CLOUDS DELETE ALL HAND CONFIRM/);
    assert.equal(useProjectStore.getState().drafts.length, 4);
    assert.deepEqual(type('delete all hand confirm'), ['4 revision clouds deleted from all drawings.']);
    assert.equal(useProjectStore.getState().drafts.length, 0);
  });

  it('deletes the hand-drawn ones of one drawing without asking', () => {
    assert.deepEqual(type('delete hand'), ['2 revision clouds deleted from this drawing.']);
  });

  it('says its words for anything else', () => {
    assert.match(type('remove')[0], /CLOUDS takes HIDE, SHOW or DELETE/);
    assert.match(type('show hand')[0], /Not "show hand"/);
  });
});
