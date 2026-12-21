/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #1028: a door tag placed with the Tag tool on an elevation or a section kept its arrow whatever the style said, and kept it
 * when the tag was moved. A tag type now says when its leader shows (never, when displaced, always), as a label type does:
 * over the real FZK-Haus door, `never` leaves none (placed and moved), `displaced` has one only once the tag is away from the
 * door, and a type that says nothing is the leader every tag had.
 *
 * What that left: the type decided only for tags placed after it said so. A tag already drawn as a leader kept its arrow
 * when its type came to say `never`, placed and moved; and a tag of an element with no outline in the view (a room on a
 * section) was drawn as a leader whatever its type said. Both now follow their type.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup } from '@/test/render.js';
import { parseStep, seedModel } from '@/test/properties-panel-harness.js';
import { useViewerStore } from '@/store';
import { iterateEffectiveEntityIds, MutablePropertyView } from '@ifc-lite/mutations';
import { configureMutationView } from '@/utils/configureMutationView';
import { resetProject, useProjectStore } from '@/project/project-store.js';
import { withAnnotationScreenUp } from '@/drafting/annotation';
import { tagCommand } from '@/drafting/commands/tag';
import type { DraftContext } from '@/drafting/commands/types';
import type { AnnotationType } from '@/catalogue/types';
import type { DraftEntity, Pt } from '@/drafting/types';
import { settleTagLeaders } from './tag-leader.js';

const DOOR: Pt[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2.1 }, { x: 0, y: 2.1 }];
const paperUnit = () => 0.1;
let doorId = 0;

beforeEach(async () => {
  resetProject();
  const store = await parseStep(readFileSync(resolve(process.cwd(), 'src/test/__fixtures__/AC20-FZK-Haus.ifc')));
  seedModel('fzk', 0, store, 1);
  const view = new MutablePropertyView(store.properties ?? null, 'fzk');
  configureMutationView(view, store);
  useViewerStore.setState({ mutationViews: new Map([['fzk', view]]) });
  doorId = [...iterateEffectiveEntityIds(store, view, ['IFCDOOR', 'IFCDOORSTANDARDCASE'])][0]!.expressId;
});
afterEach(() => cleanup());

const tagType = (tagLeader?: AnnotationType['tagLeader']): AnnotationType => ({ id: 'at-tag', name: 'Door tag', tool: 'tag', tagField: 'name', ...(tagLeader ? { tagLeader } : {}) });

/** Place a door tag with the Tag tool in an elevation (screen up is +1): click the door, then where the tag goes. */
function place(type: AnnotationType, at: Pt, outline: Pt[] | null = DOOR): DraftEntity {
  useProjectStore.setState({ annotationTypes: [type] });
  const ctx = {
    viewId: 'elevation', layerId: '0', entities: () => [], say: () => undefined,
    elementAt: () => doorId, viewElements: () => (outline ? [{ renderId: doorId, anchor: { x: 0.5, y: 1 }, ring: outline }] : []),
    settings: { textHeight: 0.25, currentTextStyle: 'standard', currentDimStyle: 'standard', tagField: 'name', annotationType: { id: type.id, tool: 'tag' } },
  } as unknown as DraftContext;
  const before = useProjectStore.getState().drafts.length;
  const step = withAnnotationScreenUp(1, () => tagCommand.create(ctx));
  withAnnotationScreenUp(1, () => { step.onPoint?.({ x: 0.5, y: 1 }); step.onPoint?.(at); });
  const drafts = useProjectStore.getState().drafts;
  assert.equal(drafts.length, before + 1, 'one tag placed');
  return drafts[drafts.length - 1]!;
}

const settle = (d: DraftEntity, type: AnnotationType, to: Pt): DraftEntity => {
  assert.equal(d.shape.type, 'text');
  const moved = { ...d, shape: { ...(d.shape as Extract<DraftEntity['shape'], { type: 'text' }>), p: to } };
  return settleTagLeaders([moved], [type], paperUnit, () => 1, withAnnotationScreenUp)[0]!;
};
const leaderOf = (d: DraftEntity) => (d.shape.type === 'text' ? d.shape.leader : undefined);

describe('a tag whose type says when its leader shows (#1028), on an elevation over the FZK-Haus door', () => {
  it('never: no leader when placed away from the door, and none after it is moved', () => {
    const type = tagType('never');
    const d = place(type, { x: 4, y: 3 });
    assert.equal(d.shape.type, 'text', 'a text, not a leader that always draws its arrow');
    assert.equal(leaderOf(d), undefined);
    assert.equal(leaderOf(settle(d, type, { x: 7, y: 5 })), undefined);
  });
  it('displaced: a leader only while the tag is away from the door, gone once it is moved back', () => {
    const type = tagType('displaced');
    const d = place(type, { x: 4, y: 3 });
    assert.ok(leaderOf(d), 'far from the door: a leader');
    assert.equal(leaderOf(settle(d, type, { x: 1.05, y: 1 })), undefined, 'beside the door again: none');
  });
  it('no mode: the leader every tag had', () => {
    const d = place(tagType(), { x: 4, y: 3 });
    assert.equal(d.shape.type, 'leader');
  });
});

/** The tag `d` dragged to `to` (a leader's text end, or a text), then settled as the label sync settles it. */
const moved = (d: DraftEntity, type: AnnotationType, to: Pt): DraftEntity => {
  const shape = d.shape.type === 'leader' ? { ...d.shape, pts: [d.shape.pts[0]!, to] } : d.shape.type === 'text' ? { ...d.shape, p: to } : d.shape;
  return settleTagLeaders([{ ...d, shape } as DraftEntity], [type], paperUnit, () => 1, withAnnotationScreenUp)[0]!;
};

describe('a tag follows its type however it was drawn (#1028), on an elevation over the FZK-Haus door', () => {
  it('a tag placed as a leader loses its arrow when its type comes to say never, and has none after it is moved', () => {
    const d = place(tagType(), { x: 4, y: 3 });
    assert.equal(d.shape.type, 'leader', 'placed with a type that says nothing: the leader every tag had');
    const never = tagType('never');
    const settled = settleTagLeaders([d], [never], paperUnit, () => 1, withAnnotationScreenUp)[0]!;
    assert.equal(settled.shape.type, 'text', 'a text now, not a leader that always draws its arrow');
    assert.equal(leaderOf(settled), undefined);
    assert.equal(settled.shape.type === 'text' ? settled.shape.text : '', d.shape.type === 'leader' ? d.shape.text : '', 'it says what it said');
    assert.equal(settled.params.tagOf, d.params.tagOf, 'and is still the tag of its door');
    assert.equal(leaderOf(moved(settled, never, { x: 7, y: 5 })), undefined, 'moved: still none');
    assert.equal(leaderOf(moved(d, never, { x: 7, y: 5 })), undefined, 'moved while it was still a leader: none either');
  });

  it('a tag placed as a leader, its type then saying displaced, has a leader to the point it pointed at only while it is away from it', () => {
    const d = place(tagType(), { x: 4, y: 3 });
    const displaced = tagType('displaced');
    const far = settleTagLeaders([d], [displaced], paperUnit, () => 1, withAnnotationScreenUp)[0]!;
    const tip = leaderOf(far);
    assert.ok(tip, 'far from the door: a leader');
    assert.ok(Math.hypot(tip.x - 0.5, tip.y - 1) < 0.01, `the leader ends where the arrow touched the door: ${JSON.stringify(tip)}`);
    assert.equal(leaderOf(moved(far, displaced, { x: 0.55, y: 1 })), undefined, 'beside that point again: none');
  });

  it('a tag whose type says always, or nothing, keeps the leader it was drawn as', () => {
    const d = place(tagType(), { x: 4, y: 3 });
    assert.equal(settleTagLeaders([d], [tagType()], paperUnit, () => 1, withAnnotationScreenUp)[0], d);
    assert.equal(settleTagLeaders([d], [tagType('always')], paperUnit, () => 1, withAnnotationScreenUp)[0], d);
  });

  it('a tag text whose type goes back to saying nothing has its leader again', () => {
    const d = place(tagType('never'), { x: 4, y: 3 });
    assert.equal(leaderOf(d), undefined);
    assert.ok(leaderOf(settleTagLeaders([d], [tagType()], paperUnit, () => 1, withAnnotationScreenUp)[0]!), 'always: a leader to the door');
  });

  it('never: no leader on a tag of an element the view gives no outline for, placed or moved', () => {
    const type = tagType('never');
    const d = place(type, { x: 4, y: 3 }, null);
    assert.equal(d.shape.type, 'text', 'a text, not a leader that always draws its arrow');
    assert.equal(leaderOf(d), undefined);
    assert.equal(leaderOf(settle(d, type, { x: 7, y: 5 })), undefined);
  });
});
