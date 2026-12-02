/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #985: HATCH fills the area clicked, all joined cut elements, or every cut face of a material, as ONE hatch, chosen by keyword or in
 * the tool card; #984: the hatches a change reaches, in one undo step; #988: a hatch made from cut elements follows a new drawing and
 * is listed when its elements are gone. Driven through the session, as a click and a typed word drive it.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CutFace, Pt } from '@bimvoice/ifcsheet/hatch';
import { resetProject, useProjectStore } from '@/project/project-store';
import { danglingAnnotations } from '@/check/findings';
import type { CheckInput } from '@/check/types';
import { annotationImpacts } from '@/whatchanged/impact';
import { clearDraftHistory, editDrafts, undoDrafts } from '../draft-store.js';
import { attachDraftingView, cancelCommand, clickDrawing, patchDraftSettings, pressEnter, setAnnotationProviders, startDraftCommand, submitCommandLine, useDraftingSession } from '../session.js';
import { setCutFacesProvider } from '../session-providers.js';
import { defaultDraftSettings } from '../session-settings.js';
import type { DraftEntity } from '../types.js';
import { followCutHatches } from './follow-cut-hatches.js';
import { hatchMaterialOf, hatchesInScope, type HatchEntity } from './hatch-scope.js';

const TOL = 0.05;
const ring = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const face = (guid: string, x0: number, y0: number, x1: number, y1: number, material: string | null = 'Brick', ifcType = 'IFCWALL'): CutFace =>
  ({ guid, ifcType, material, outer: ring(x0, y0, x1, y1), holes: [] });
/** Four walls round a room, a wall apart of concrete, a brick wall apart. */
const plan = (): CutFace[] => [
  face('S', 0, 0, 6, 0.3), face('N', 0, 3.7, 6, 4), face('W', 0, 0.3, 0.3, 3.7), face('E', 5.7, 0.3, 6, 3.7),
  face('C', 10, 0, 10.3, 4, 'Concrete'), face('B', 20, 0, 20.3, 4),
];
const hatches = (): HatchEntity[] => useProjectStore.getState().drafts.filter((d): d is HatchEntity => d.shape.type === 'hatch');

beforeEach(() => {
  cancelCommand();
  resetProject();
  clearDraftHistory();
  useDraftingSession.setState({ selection: new Set(), ortho: false, history: [], lastCommandId: null });
  attachDraftingView(null, 'down', () => []);
  attachDraftingView('view-1', 'down', () => []);
  patchDraftSettings({ hatchScope: defaultDraftSettings().hatchScope });
  const faces = plan();
  setAnnotationProviders(() => faces.flatMap((f) => [f.outer, ...f.holes]), () => 0);
  setCutFacesProvider(() => faces);
});

describe('HATCH fills joined cut elements or a material in one click (#985)', () => {
  it('starts on This area: a click on a wall fills that wall alone, and the hatch follows that wall', () => {
    startDraftCommand('hatch');
    clickDrawing({ x: 3, y: 0.15 }, TOL, false);
    pressEnter();
    const [h] = hatches();
    assert.equal(h.shape.loops.length, 1);
    assert.deepEqual([h.params.hatchFrom, h.params.hatchOf], ['element', 'S']);
  });

  it('JOINED: one click gives ONE hatch over the four joined walls with the room as a hole; the walls apart stay out', () => {
    startDraftCommand('hatch');
    submitCommandLine('BRICKCUT2', null);
    submitCommandLine('JOINED', null);
    clickDrawing({ x: 3, y: 0.15 }, TOL, false);
    pressEnter();
    assert.equal(hatches().length, 1);
    const [h] = hatches();
    assert.equal(h.shape.pattern, 'BRICKCUT2');
    assert.equal(h.shape.loops.length, 2);
    assert.deepEqual([h.params.hatchFrom, h.params.hatchOf], ['joined', 'E,N,S,W']);
    // One undo takes the one hatch away.
    undoDrafts();
    assert.equal(hatches().length, 0);
  });

  it('MATERIAL: every brick face of the drawing in one hatch, not the concrete wall; the choice in the card does the same', () => {
    startDraftCommand('hatch');
    submitCommandLine('MATERIAL', null);
    clickDrawing({ x: 20.1, y: 1 }, TOL, false);
    pressEnter();
    const [h] = hatches();
    assert.deepEqual([h.params.hatchFrom, h.params.hatchOf, h.params.hatchMaterial], ['material', 'B,E,N,S,W', 'Brick']);
    patchDraftSettings({ hatchScope: 'joined' });
    startDraftCommand('hatch');
    clickDrawing({ x: 10.1, y: 1 }, TOL, false);
    clickDrawing({ x: 50, y: 50 }, TOL, false);
    pressEnter();
    assert.equal(hatches().length, 2, 'a click on no cut element adds nothing');
    assert.equal(hatches()[1].params.hatchOf, 'C');
  });
});

describe('a change reaches this hatch, all joined, the material or the pattern (#984)', () => {
  const draw = (x0: number, y0: number, x1: number, y1: number, pattern = 'LINES45'): void => {
    patchDraftSettings({ hatchScope: 'area', hatchPattern: pattern });
    setAnnotationProviders(() => [ring(x0, y0, x1, y1)], () => 0);
    startDraftCommand('hatch');
    clickDrawing({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, TOL, false);
    pressEnter();
  };

  it('finds the hatches drawn wall by wall that meet, those of the same material and pattern, and changes them all in one undo step', () => {
    setCutFacesProvider(() => []);
    draw(0, 0, 6, 0.3);
    draw(0, 3.7, 6, 4);
    draw(0, 0.3, 0.3, 3.7);
    draw(20, 0, 20.3, 4);
    draw(30, 0, 30.3, 4, 'CROSS');
    const all = hatches();
    const chosen = [all[0]];
    const ids = (hs: HatchEntity[]) => hs.map((h) => h.id);
    const drafts = useProjectStore.getState().drafts;
    const faces = plan();
    const materialOf = (h: HatchEntity) => hatchMaterialOf(h, [...faces, face('X', 30, 0, 30.3, 4, 'Glass')]);
    assert.deepEqual(ids(hatchesInScope(chosen, drafts, 'this', materialOf)), ids([all[0]]));
    assert.deepEqual(ids(hatchesInScope(chosen, drafts, 'joined', materialOf)), ids(all.slice(0, 3)));
    assert.deepEqual(ids(hatchesInScope(chosen, drafts, 'material', materialOf)), ids(all.slice(0, 4)));
    assert.deepEqual(ids(hatchesInScope(chosen, drafts, 'pattern', materialOf)), ids(all.slice(0, 4)));
    // The card's change: one editDrafts over all joined, one undo puts every one back.
    const joined = hatchesInScope(chosen, drafts, 'joined', materialOf);
    editDrafts({ update: new Map(joined.map((h) => [h.id, { ...h.shape, pattern: 'CONCRETE2' }])) });
    assert.deepEqual(hatches().map((h) => h.shape.pattern), ['CONCRETE2', 'CONCRETE2', 'CONCRETE2', 'LINES45', 'CROSS']);
    undoDrafts();
    assert.deepEqual(hatches().map((h) => h.shape.pattern), ['LINES45', 'LINES45', 'LINES45', 'LINES45', 'CROSS']);
  });
});

describe('a hatch made from cut elements follows the model (#988)', () => {
  const joinedHatch = (): HatchEntity => {
    startDraftCommand('hatch');
    submitCommandLine('JOINED', null);
    clickDrawing({ x: 3, y: 0.15 }, TOL, false);
    pressEnter();
    return hatches()[0];
  };

  it('takes its loops from where the walls are cut now, keeps them when nothing moved, and leaves a hatch drawn in a closed area alone', () => {
    const made = joinedHatch();
    const drafted = { ...made, id: 'drafted', params: {} } satisfies DraftEntity;
    const drafts: readonly DraftEntity[] = [made, drafted];
    assert.equal(followCutHatches(drafts, 'view-1', plan()), drafts, 'nothing moved: the same drafts');
    const moved = plan().map((f) => (f.guid === 'E' ? face('E', 6.7, 0.3, 7, 3.7) : f.guid === 'S' || f.guid === 'N' ? face(f.guid, 0, f.outer[0].y, 7, f.outer[2].y) : f));
    const next = followCutHatches(drafts, 'view-1', moved);
    const followed = next.find((d) => d.id === made.id)!;
    assert.ok(followed.shape.type === 'hatch');
    const xs = followed.shape.type === 'hatch' ? followed.shape.loops.flat().map((p) => p.x) : [];
    assert.equal(Math.max(...xs), 7);
    assert.equal(next.find((d) => d.id === 'drafted'), drafted);
    // Another view's drawing does not touch it.
    assert.equal(followCutHatches(drafts, 'view-2', moved), drafts);
  });

  it('is kept where it was when its walls are gone, listed in What is missing and counted as lost by the comparison', () => {
    const made = joinedHatch();
    assert.equal(followCutHatches([made], 'view-1', [face('OTHER', 50, 50, 51, 51)])[0], made);
    const input = { drafts: [made], views: [{ id: 'view-1', name: 'Plan', kind: 'plan' }], sheets: [], elementExists: () => false } as unknown as CheckInput;
    const found = danglingAnnotations(input);
    assert.equal(found.length, 1);
    assert.deepEqual([found[0].params.what, found[0].remedies], ['hatch', ['delete']]);
    // One of its walls gone is not a lost hatch.
    assert.equal(danglingAnnotations({ ...input, elementExists: (g: string) => g !== 'W' }).length, 0);
    const removed = (guid: string) => ({ guid, kinds: ['removed' as const] });
    assert.deepEqual(annotationImpacts([made], ['E', 'N', 'S', 'W'].map(removed) as never).map((i) => i.how), ['lost']);
    assert.deepEqual(annotationImpacts([made], [removed('W')] as never).map((i) => i.how), []);
  });
});
