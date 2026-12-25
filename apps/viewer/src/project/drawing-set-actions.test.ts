/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Making the drawing set whole: the one planner behind the Wall's starting set
 * and the DRAFTSET command. It adds only what is missing, puts the elevation
 * planes at the building's facades, gives views a depth, and is one undo step.
 */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clearDraftHistory, newDraft, redoDrafts, undoDrafts } from '@/drafting/draft-store';
import { createProposedSection } from '@/drafting/section-create';
import { addProjectSheet, projectDocument, removeProjectItem, resetProject, syncProjectWithModels, updateProjectView, useProjectStore } from './project-store.js';
import { parseProjectFile, serializeProject } from './project-file.js';
import { ensureDrawingSet } from './drawing-set-actions.js';
import type { SectionProposal } from './section-proposals.js';

/** A 12 x 10 m building, 6 m tall, far from the origin: x 100..112, z 200..210. */
const bounds = { min: { x: 100, y: 0, z: 200 }, max: { x: 112, y: 6, z: 210 } };
const STOREYS = [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 3 }];

const state = () => useProjectStore.getState();
const run = () => ensureDrawingSet(null, bounds);
const sections = () => state().views.filter((v) => v.kind === 'section');
const hall: SectionProposal = { key: 'room-Hall', label: 'Through Hall', through: 'Hall', a: { x: 103, z: 201 }, b: { x: 103, z: 209 }, side: { x: 104, z: 205 } };

function makeHallSection(): string {
  const ground = state().views.find((v) => v.kind === 'plan' && v.level.elevation === 0);
  if (ground?.kind !== 'plan') throw new Error('ground plan');
  const id = createProposedSection(ground, state().levels, hall);
  if (!id) throw new Error('section');
  return id;
}

beforeEach(() => {
  resetProject();
  clearDraftHistory();
  // What the app does when a model loads: plans per level, four elevations, a 3D view.
  syncProjectWithModels([{ key: 'm', name: 'm' }], STOREYS);
});

describe('ensureDrawingSet', () => {
  it('stands the elevation planes at the building, and keeps one the person placed', () => {
    const south = state().views.find((v) => v.kind === 'elevation' && v.direction === 'south');
    assert.ok(south);
    updateProjectView(south.id, { planeOffset: 150 });
    run();
    const offset = (d: string) => (state().views.find((v) => v.kind === 'elevation' && v.direction === d) as { planeOffset: number }).planeOffset;
    assert.ok(Math.abs(offset('north') - 199.5) < 1e-9);
    assert.ok(Math.abs(offset('east') - 112.5) < 1e-9);
    assert.equal(offset('south'), 150);
  });

  it('adds the missing sections and the sheets, reusing the plans and elevations that exist', () => {
    const before = state().views.length;
    const report = run();
    assert.deepEqual({ ...report, notes: [] }, { viewsAdded: 2, viewsExisting: 6, sheetsAdded: 4, sheetsExisting: 0, addedSheetNumbers: ['A-101', 'A-201', 'A-202', 'A-301'], notes: [] });
    assert.equal(state().views.length, before + 2);
    assert.deepEqual(state().sheets.map((s) => s.number), ['A-101', 'A-201', 'A-202', 'A-301']);
    // Every drawing is on exactly one sheet, except the 3D view.
    const placed = state().sheets.flatMap((s) => (s.viewports ?? []).map((v) => v.viewId));
    assert.equal(new Set(placed).size, placed.length);
    assert.equal(placed.length, state().views.filter((v) => v.kind !== '3d').length);
  });

  it('makes each group on the smallest paper that gives it 1:100, each sheet at the most detailed scale it fits', () => {
    run();
    const papers = state().sheets.map((s) => [s.number, s.paper, s.viewports?.map((v) => v.scale)]);
    assert.deepEqual(papers, [['A-101', 'A3', [100, 100]], ['A-201', 'A3', [100, 100]], ['A-202', 'A3', [100, 100]], ['A-301', 'A3', [100, 100]]]);
  });

  it('cuts the proposed section through the middle and draws its symbol on the ground plan', () => {
    run();
    const [s] = sections();
    if (s?.kind !== 'section') throw new Error('section');
    assert.equal(s.through, 'Through the middle');
    assert.deepEqual(s.plane.custom?.normal.map((n) => Math.abs(n)), [1, 0, 0]);
    assert.ok(Math.abs(Math.abs(s.plane.custom?.distance ?? 0) - 106) < 1e-9);
    const ground = state().views.find((v) => v.kind === 'plan' && v.level.elevation === 0);
    const marks = state().drafts.filter((d) => d.params.sectionOf === s.id);
    assert.ok(marks.length > 0 && marks.every((d) => d.viewId === ground?.id));
  });

  it('cuts the second section the other way, lengthwise through the middle, so the two look in different directions (#665)', () => {
    run();
    const [across, lengthwise] = sections();
    if (across?.kind !== 'section' || lengthwise?.kind !== 'section') throw new Error('two sections');
    assert.equal(lengthwise.through, 'Through the middle, lengthwise');
    assert.deepEqual(lengthwise.plane.custom?.normal.map((n) => Math.abs(n)), [0, 0, 1]);
    assert.ok(Math.abs(Math.abs(lengthwise.plane.custom?.distance ?? 0) - 205) < 1e-9);
  });

  it('gives views a default depth, and a plan the scale of its sheet', () => {
    run();
    const depth = (name: string) => state().views.find((v) => v.name === name)?.viewDepth;
    // The section looks +x from the middle of 12 m: 6 m to the far wall + 1 m. North / south see through 10 m, east / west through 12 m, each + 1 m, and 0.5 m more from the plane outside the facade.
    assert.equal(sections()[0].viewDepth, 7);
    assert.equal(depth('North Elevation'), 11.5);
    assert.equal(depth('East Elevation'), 13.5);
    assert.equal(state().views.find((v) => v.kind === 'plan')?.scale, 100);
  });

  it('fills the project title block once, keeps what the project already says, and gives the sheets none of their own', () => {
    useProjectStore.setState({ titleBlock: { drawnBy: 'PC' } });
    run();
    assert.equal(state().titleBlock?.drawnBy, 'PC');
    assert.match(state().titleBlock?.date ?? '', /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(state().sheets.length > 0);
    assert.ok(state().sheets.every((s) => s.titleBlock === undefined));
  });

  it('keeps a depth the person set, and recognises a section by what it passes through, not its name', () => {
    run();
    const [s] = sections();
    updateProjectView(s.id, { viewDepth: 2.5 });
    useProjectStore.setState((st) => ({ views: st.views.map((v) => (v.id === s.id ? { ...v, name: 'Long section' } : v)) }));
    const report = run();
    assert.equal(report.viewsAdded, 0);
    assert.equal(state().views.find((v) => v.id === s.id)?.viewDepth, 2.5);
  });

  it('is one undo step: Undo removes the whole set and Redo brings it back', () => {
    const { views, sheets, drafts } = state();
    run();
    const after = projectDocument();
    assert.equal(undoDrafts(), true);
    assert.deepEqual(state().views, views);
    assert.deepEqual(state().sheets, sheets);
    assert.deepEqual(state().drafts, drafts);
    assert.equal(undoDrafts(), false, 'nothing else on the stack');
    assert.equal(redoDrafts(), true);
    assert.deepEqual(projectDocument(), after);
  });

  it('undoing the set removes only what it added; a section made after it is a step of its own (view and symbol together), and what came after stays', () => {
    run();
    const fromSet = sections().map((v) => v.id);
    const mine = makeHallSection();
    // Added outside the history (addProjectSheet is a step of its own since #51), as anything that is not an undo step is.
    const sheet = 'later-sheet';
    useProjectStore.setState((s) => ({ sheets: [...s.sheets, { id: sheet, number: 'Z-1', series: 'other', name: 'Details', createdAt: 1 } as never] }));
    assert.equal(undoDrafts(), true, 'the section');
    assert.deepEqual(sections().map((v) => v.id), fromSet, 'one undo takes the person\'s section view and its symbol, and only that');
    assert.equal(state().drafts.some((d) => d.params.sectionOf === mine), false, 'its symbol is gone with it');
    assert.equal(undoDrafts(), true, 'the set');
    assert.deepEqual(sections().map((v) => v.id), [], 'the set\'s section is gone');
    assert.ok(state().sheets.some((s) => s.id === sheet), 'the sheet added later is still there');
    assert.equal(redoDrafts(), true);
    assert.equal(sections().length, 2);
    assert.equal(redoDrafts(), true);
    assert.deepEqual(sections().map((v) => v.id).sort(), [...fromSet, mine].sort());
    assert.ok(state().sheets.some((s) => s.id === sheet));
  });

  it('running it again adds nothing and changes nothing, and leaves no undo step', () => {
    run();
    const doc = JSON.stringify(projectDocument());
    const report = run();
    assert.deepEqual({ ...report, notes: [] }, { viewsAdded: 0, viewsExisting: 8, sheetsAdded: 0, sheetsExisting: 4, addedSheetNumbers: [], notes: [] });
    assert.equal(JSON.stringify(projectDocument()), doc);
    assert.equal(undoDrafts(), true);
    assert.equal(sections().length, 0, 'the second run left no step of its own');
  });

  it('hangs a section the person made on the sheet of its series, then adds nothing more', () => {
    run();
    const id = makeHallSection();
    const report = run();
    // A-301 holds the set's two sections; a third goes on a sheet of the series of its own.
    assert.deepEqual([report.viewsAdded, report.sheetsAdded], [0, 1]);
    assert.equal(state().sheets.find((s) => s.number === 'A-302')?.viewports?.some((v) => v.viewId === id), true);
    const doc = JSON.stringify(projectDocument());
    run();
    assert.equal(JSON.stringify(projectDocument()), doc);
  });

  it('an extra sheet takes a number that does not clash with the set', () => {
    run();
    const id = addProjectSheet('Details');
    assert.equal(state().sheets.find((s) => s.id === id)?.number, 'A-102');
  });

  it('adds back only what the person deleted, and does not duplicate the rest', () => {
    run();
    removeProjectItem(state().sheets.find((s) => s.number === 'A-301')?.id ?? '');
    removeProjectItem(sections()[0].id);
    const report = run();
    assert.deepEqual([report.viewsAdded, report.sheetsAdded], [1, 1]);
    assert.equal(sections().length, 2);
    assert.equal(state().sheets.length, 4);
  });

  it('does not give a project that already has sections proposed ones when it opens', () => {
    makeHallSection();
    const report = ensureDrawingSet(null, bounds, { onOpen: true });
    assert.equal(sections().length, 1);
    assert.equal(report.sheetsAdded, 4);
  });

  it('a model with no storeys gets one plan cut at mid-height, and says so', () => {
    resetProject();
    syncProjectWithModels([{ key: 'm', name: 'm' }], []);
    useProjectStore.setState({ views: state().views.filter((v) => v.kind !== 'plan') });
    const report = run();
    const plan = state().views.find((v) => v.kind === 'plan');
    assert.equal(plan?.kind === 'plan' && plan.cutHeight, 3);
    assert.ok(report.notes.some((n) => n.key === 'draftSet.note.noStoreys' && n.params.height === 3));
  });

  it('says so when a group is larger than the largest paper at the smallest scale', () => {
    // 25 km: larger than A0 even at 1:10000, the coarsest scale the set goes to (#927).
    const report = ensureDrawingSet(null, { min: { x: 0, y: 0, z: 0 }, max: { x: 25000, y: 20, z: 20000 } });
    assert.ok(report.notes.some((n) => n.key === 'draftSet.note.noFit' && n.params.kind === 'plans'));
    assert.deepEqual(new Set(state().sheets.filter((s) => s.number.startsWith('A-1')).map((s) => s.paper)), new Set(['A0']));
  });

  it('gives the sections and elevations the scale of their sheet, but not one somebody has drawn on', () => {
    const south = state().views.find((v) => v.kind === 'elevation' && v.direction === 'south');
    assert.ok(south);
    useProjectStore.setState({ drafts: [newDraft(south.id, 'layer', { type: 'text', p: { x: 1, y: 1 }, text: 'Render', height: 0.25, rotation: 0 })] });
    ensureDrawingSet(null, { min: { x: 0, y: 0, z: 0 }, max: { x: 150, y: 8, z: 40 } });
    const drawn = state().sheets.flatMap((s) => s.viewports ?? []).map((vp) => ({ view: state().views.find((v) => v.id === vp.viewId)!, scale: vp.scale })).filter((d) => d.view.kind !== 'plan');
    assert.ok(drawn.length >= 4 && drawn.every((d) => d.scale === 200));
    for (const { view } of drawn) assert.equal(view.scale, view.id === south.id ? undefined : 200, view.name);
  });

  it('fits a site too large for A0 at 1:200 at a coarser scale, with no note that it does not fit (#927)', () => {
    const report = ensureDrawingSet(null, { min: { x: 0, y: 0, z: 0 }, max: { x: 2500, y: 20, z: 2000 } });
    assert.ok(!report.notes.some((n) => n.key === 'draftSet.note.noFit'));
  });

  it('everything it made survives save and open', () => {
    run();
    const doc = projectDocument();
    const back = parseProjectFile(serializeProject(doc));
    assert.deepEqual(back.sheets, doc.sheets);
    assert.deepEqual(back.views.map((v) => [v.kind, v.name, v.viewDepth ?? null, v.scale ?? null]), doc.views.map((v) => [v.kind, v.name, v.viewDepth ?? null, v.scale ?? null]));
    assert.equal(back.drafts.length, doc.drafts.length);
    // Opening it again changes nothing, and the set is still complete: running it adds nothing.
    assert.deepEqual(parseProjectFile(serializeProject(back)), back);
    useProjectStore.setState({ ...back, dirty: false });
    const report = run();
    assert.equal(report.viewsAdded + report.sheetsAdded, 0);
  });
});
