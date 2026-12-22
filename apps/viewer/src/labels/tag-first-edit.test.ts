/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1028, the rule that opening a saved project never changes the person's work. A project saved before a tag type could
 * say when its leader shows holds tags drawn as leaders, some with an elbow, though their type now says `never` or
 * `displaced`. Opened and saved with nothing edited, the file is the one that was opened, byte for byte (the save date
 * held: it is the one thing the clock writes). A tag takes the text form its type asks for only when the person edits
 * it, in that edit's undo step: one Undo gives back the leader, the tags not edited are the same objects throughout, and
 * a tag with an elbow, which a text cannot hold, stays a leader when edited.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setAnnotationScreenUp } from '@/drafting/annotation';
import { clearDraftHistory, editDrafts, newDraft, undoDrafts } from '@/drafting/draft-store';
import { applyGripMove } from '@/drafting/grip-edit';
import type { AnnotationType } from '@/catalogue/types';
import type { DraftEntity, Pt } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';
import { loadProjectDocument, projectDocument, resetProject, useProjectStore } from '@/project/project-store.js';
import { parseProjectFile, serializeProject } from '@/project/project-file.js';
import { refreshElementTags } from '@/project/useElementTagSync.js';
import type { ProjectView } from '@/project/types.js';
import { refreshParametricLabels } from './label-sync.js';

const planView: ProjectView = { id: 'plan-1', name: 'L0', createdAt: 0, kind: 'plan', level: { name: 'L0', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 };
const NEVER: AnnotationType = { id: 'at-never', name: 'Door tag', tool: 'tag', tagField: 'name', tagLeader: 'never' };
const DISPLACED: AnnotationType = { id: 'at-displaced', name: 'Window tag', tool: 'tag', tagField: 'name', tagLeader: 'displaced' };
const SAVED_AT = new Date('2026-01-01T00:00:00.000Z');
const HEIGHT = 0.25;

const leader = (guid: string, type: AnnotationType, pts: Pt[]): DraftEntity =>
  newDraft('plan-1', '0', { type: 'leader', pts, text: guid, height: HEIGHT }, { textStyle: 'standard', tagOf: guid, tagField: 'name', atype: type.id });

/** What the file of the project in the store holds now. */
const save = (): string => serializeProject(projectDocument(), SAVED_AT);

/** Open the file `text` as the app does: the real reader, then the syncs that run once a project is in the store. */
function open(text: string): void {
  resetProject();
  clearDraftHistory();
  loadProjectDocument(parseProjectFile(text));
  refreshParametricLabels('en');
  refreshElementTags();
}

/** A project file as an earlier build wrote it: four typed tags drawn as leaders, two of them with an elbow. */
function oldFile(): string {
  resetProject();
  useProjectStore.setState({
    views: [planView], annotationTypes: [NEVER, DISPLACED],
    drafts: [
      leader('elbow-never', NEVER, [{ x: 1, y: 1 }, { x: 2, y: 3 }, { x: 4, y: 3 }]),
      leader('straight-never', NEVER, [{ x: 1, y: 5 }, { x: 3, y: 7 }]),
      leader('straight-displaced', DISPLACED, [{ x: 10, y: 1 }, { x: 13, y: 4 }]),
      leader('elbow-displaced', DISPLACED, [{ x: 10, y: 5 }, { x: 9, y: 7 }, { x: 7, y: 7 }]),
    ],
  });
  // Through the reader once, so the file has the defaults the reader fills in, as any file the app wrote has.
  const first = serializeProject(projectDocument(), SAVED_AT);
  resetProject();
  loadProjectDocument(parseProjectFile(first));
  return save();
}

const drafts = () => useProjectStore.getState().drafts;
const tag = (guid: string): DraftEntity => {
  const d = drafts().find((e) => e.params.tagOf === guid);
  assert.ok(d, `the tag of ${guid}`);
  return d;
};
const GUIDS = ['elbow-never', 'straight-never', 'straight-displaced', 'elbow-displaced'] as const;

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  setAnnotationScreenUp(-1);
});

describe('opening a project with tags saved as leaders changes nothing (#1028)', () => {
  for (const up of [1, -1] as const) {
    it(`opened on a page whose screen-up is ${up} and saved unedited, the file is the same bytes`, () => {
      const old = oldFile();
      const held = (JSON.parse(old) as { drafts: DraftEntity[] }).drafts;
      assert.equal(held.filter((d) => d.shape.type === 'leader').length, 4, 'the file holds four leader tags');
      assert.equal(held.filter((d) => d.shape.type === 'leader' && d.shape.pts.length === 3).length, 2, 'two of them with an elbow');
      setAnnotationScreenUp(up);
      open(old);
      assert.equal(useProjectStore.getState().dirty, false, 'the open leaves the project unchanged, so not dirty');
      const saved = save();
      assert.deepEqual(JSON.parse(saved), JSON.parse(old));
      assert.equal(saved, old, 'byte for byte');
    });
  }
});

describe('a tag saved as a leader takes its type\'s form when it is edited, in that edit\'s undo step (#1028)', () => {
  it('never: the edited tag becomes a text where the leader\'s text stood, the others are the same objects, and one Undo restores it', () => {
    const old = oldFile();
    open(old);
    const before = drafts();
    const to = { x: 6, y: 9 };
    applyGripMove(tag('straight-never'), 'pt1', to);

    const edited = tag('straight-never');
    assert.equal(edited.shape.type, 'text', 'a text now: its type says never');
    if (edited.shape.type !== 'text') return;
    assert.equal(edited.shape.leader, undefined, 'with no leader');
    assert.equal(edited.shape.text, 'straight-never', 'saying what it said');
    assert.equal(typeof edited.params.labelRef, 'string', 'and keeping the point its arrow touched');
    assert.equal(edited.params.atype, NEVER.id);
    assert.equal(edited.params.textStyle, 'standard');
    // A leader's text starts 0.75 mm of paper beyond its end, its baseline 0.35 of its height under it (down the screen: +y on a plan).
    assert.ok(Math.abs(edited.shape.p.x - (to.x + 0.75 * paperUnitOf('plan-1'))) < 1e-9, `the text starts where it started: x ${edited.shape.p.x}`);
    assert.ok(Math.abs(edited.shape.p.y - (to.y + 0.35 * HEIGHT)) < 1e-9, `on the line it stood on: y ${edited.shape.p.y}`);
    for (const guid of GUIDS.filter((g) => g !== 'straight-never')) assert.equal(tag(guid), before.find((d) => d.params.tagOf === guid), `${guid} is untouched`);

    assert.equal(undoDrafts(), true);
    assert.equal(drafts(), before, 'one Undo: the drafts as they were opened');
    assert.equal(save(), old, 'and the file it would save is the one that was opened');
    assert.equal(undoDrafts(), false, 'the edit and the conversion were one step');
  });

  it('displaced: the edited tag, moved away, is a text with a leader back to the point its arrow touched', () => {
    open(oldFile());
    applyGripMove(tag('straight-displaced'), 'pt1', { x: 16, y: 8 });
    const edited = tag('straight-displaced');
    assert.equal(edited.shape.type, 'text');
    const tip = edited.shape.type === 'text' ? edited.shape.leader : undefined;
    assert.ok(tip, 'away from its element: a leader');
    assert.ok(Math.hypot(tip.x - 10, tip.y - 1) < 0.01, `ending where the arrow touched: ${JSON.stringify(tip)}`);
  });

  it('a tag with an elbow, which a text cannot hold, stays the leader it is when edited, elbow kept', () => {
    open(oldFile());
    const before = drafts();
    for (const guid of ['elbow-never', 'elbow-displaced'] as const) applyGripMove(tag(guid), 'pt2', { x: 5, y: 12 });
    for (const guid of ['elbow-never', 'elbow-displaced'] as const) {
      const was = before.find((d) => d.params.tagOf === guid)!;
      const now = tag(guid);
      assert.equal(now.shape.type, 'leader', `${guid} is still a leader`);
      if (now.shape.type !== 'leader' || was.shape.type !== 'leader') continue;
      assert.deepEqual(now.shape.pts, [was.shape.pts[0], was.shape.pts[1], { x: 5, y: 12 }], 'its arrow point and its elbow where they were, its end where it was dragged');
      assert.deepEqual(now.params, was.params);
    }
  });

  it('an edit of something else converts no tag', () => {
    open(oldFile());
    const before = drafts();
    editDrafts({ add: [newDraft('plan-1', '0', { type: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } })] });
    for (const guid of GUIDS) assert.equal(tag(guid), before.find((d) => d.params.tagOf === guid), `${guid} is untouched`);
  });
});
