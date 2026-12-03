/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import '@/test/setup-dom.js';
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { AfterReload } from '@/components/viewer/whatchanged/AfterReload';
import { TypedValueMarks } from '@/components/viewer/drafting/TypedValueMarks';
import { cleanup, click, render } from '@/test/render.js';
import { annotateSet, type AnnotateRun } from '@/annotate-set/annotate-set';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { withTagOverride, tagOverrideOf } from '@/drafting/tag-override';
import type { DraftEntity } from '@/drafting/types';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { useWhatChanged } from './baseline.js';
import { currentOffer, kindList } from './tag-new-say.js';
import { tagNewElements, tagNewOffer } from './tag-new.js';
import { reloadModel } from './reload.js';
import { keepTypedValue, takeModelValues, typedDifferences } from './typed-values.js';

/**
 * #991 and #992 on the FZK-Haus through the real reload (`reloadModel`, the comparison, `whenModelReady`): version 2 is the
 * same IFC text with one room, one door and one window added (copies of existing ones, new GlobalIds), the Schlafzimmer's
 * net floor area changed from 21.41 to 24.50 m² and the Bad's from 12.13 to 13.00 m².
 */

const dir = mkdtempSync(join(tmpdir(), 'after-reload-'));
const V2 = join(dir, 'fzk-v2.ifc');
const NEW_DOOR = '2NewDoorAAAAAAAAAAAAAA';
const NEW_ROOM = '2NewRoomAAAAAAAAAAAAAA';
const NEW_WINDOW = '2NewWindowAAAAAAAAAAAAA';
const BEDROOM = '347jFE2yX7IhCEIALmupEH';
const BATH = '0e_hbkIQ5DMQlIJ$2V3j_m';

function writeVersion2(): void {
  let text = readFileSync(FZK_HAUS, 'utf8');
  const swap = (from: string, to: string): void => {
    assert.ok(text.includes(from), `the fixture has ${from.slice(0, 40)}`);
    text = text.replace(from, to);
  };
  const line = (id: string): string => text.split('\n').find((l) => l.startsWith(`${id}= `))!;
  const door = line('#17468').replace('#17468=', '#90001=').replace('1Oms875aH3Wg$9l65H2ZGw', NEW_DOOR).replace("'Innentuer-1'", "'Innentuer-9'");
  const window = line('#23024').replace('#23024=', '#90002=').replace('1srAI$R4T8ihLXSNHmUSET', NEW_WINDOW).replace("'EG-Fenster-6'", "'EG-Fenster-9'");
  const room = line('#33774').replace('#33774=', '#90003=').replace('0Lt8gR_E9ESeGH5uY_g9e9', NEW_ROOM).replace("'Wohnen'", "'Neu'");
  swap('#33774,#34191', '#33774,#90003,#34191');
  swap('#17468,#18407', '#17468,#90001,#90002,#18407');
  swap('ENDSEC;\n\nEND-ISO', `${door}\n${window}\n${room}\nENDSEC;\n\nEND-ISO`);
  swap("#21093= IFCQUANTITYAREA('NetFloorArea',$,$,21.410325,$);", "#21093= IFCQUANTITYAREA('NetFloorArea',$,$,24.5,$);");
  swap("#21462= IFCQUANTITYAREA('NetFloorArea',$,$,12.127619,$);", "#21462= IFCQUANTITYAREA('NetFloorArea',$,$,13.,$);");
  writeFileSync(V2, text);
}

describe('after a reload: tag what is new, and look again at typed values (#991, #992)', { skip: planModelMissing(FZK_HAUS) }, () => {
  let v1: LoadedPlanModel;
  let v2: LoadedPlanModel | null = null;
  const labels = (): DraftEntity[] => useProjectStore.getState().drafts.filter((d) => typeof d.params.labelOf === 'string');
  const labelOf = (guid: string): DraftEntity => labels().find((d) => d.params.labelOf === guid)!;
  const textOf = (d: DraftEntity): string => (d.shape.type === 'text' ? d.shape.text : '');
  const drawingsOf = (model: () => LoadedPlanModel): NonNullable<AnnotateRun['drawingOf']> => async (view) => ({ drawing: await model().planOf(view, { omits: 'none' }) });

  /** The geometry the app's drawing host publishes: the rooms of a plan and the symbols a tag keeps clear of are read from it. */
  const publishRuntime = (): void => publishDrawingRuntime({ geometryResult: [...useViewerStore.getState().models.values()][0].geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });

  let changedGuids: ReadonlySet<string>;
  let labelsBefore: number;

  before(async () => {
    writeVersion2();
    v1 = await loadPlanModel(FZK_HAUS, { geometryHashes: true });
    resetProject();
    clearDraftHistory();
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    const { models, geometryResult } = useViewerStore.getState();
    const meshes = [...models.values()].flatMap((x) => x.geometryResult?.meshes ?? []);
    const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
    assert.ok(extent && startDrawingSet(meshes, extent), 'the Wall lays out a set');
    // Version 1: every plan tagged by TAGALL, as the office did.
    publishRuntime();
    await annotateSet({ choices: { plan: ['tagall'], elevation: [], section: [] }, mode: 'undoable', drawingOf: drawingsOf(() => v1) });
    clearDraftHistory();
    assert.ok(labels().length > 10, `the plans are tagged (${labels().length} labels)`);
    // Two texts typed over the model's: the Schlafzimmer's area, and the Bad's with the area version 2 will give it.
    const bedroom = labelOf(BEDROOM);
    const bath = labelOf(BATH);
    const bathNow = textOf(bath).replace(/\d+[.,]\d\d m²/, '13.00 m²');
    useProjectStore.setState({ drafts: useProjectStore.getState().drafts.map((d) => (d.id === bedroom.id ? withTagOverride(d, textOf(d).replace(/\d+[.,]\d\d m²/, '15 m²')) : d.id === bath.id ? withTagOverride(d, bathNow) : d)) });
    assert.match(tagOverrideOf(labelOf(BEDROOM)) ?? '', /15 m²/);
    labelsBefore = labels().length;

    // Reload with version 2, the way "Reload the IFC model" does: the loader is the only thing swapped.
    await reloadModel(new File([readFileSync(V2)], 'fzk.ifc'), async () => { v2 = await loadPlanModel(V2, { geometryHashes: true }); publishRuntime(); });
    changedGuids = new Set(useWhatChanged.getState().result?.changedGuids ?? []);
  });
  afterEach(() => cleanup());
  after(() => { publishDrawingRuntime(null); rmSync(dir, { recursive: true, force: true }); });

  it('offers to tag the one new room, door and window, with the counts', () => {
    const fresh = useWhatChanged.getState().fresh;
    assert.deepEqual(fresh.map((e) => e.guid).sort(), [NEW_DOOR, NEW_ROOM, NEW_WINDOW].sort());
    const offer = tagNewOffer(fresh);
    assert.ok(offer, 'a plan already tags doors and windows');
    assert.deepEqual(offer.counts, { room: 1, door: 1, window: 1 });
    assert.equal(kindList(offer.counts), '1 room, 1 door, 1 window');
    assert.match(currentOffer()?.text ?? '', /New in this version: 1 room, 1 door, 1 window\./);
  });

  it('offers nothing when nothing new came, or when no drawing tags the kind', () => {
    assert.equal(tagNewOffer([]), null);
    const saved = useProjectStore.getState().drafts;
    useProjectStore.setState({ drafts: saved.filter((d) => typeof d.params.labelOf !== 'string') });
    assert.equal(tagNewOffer(useWhatChanged.getState().fresh), null, 'no drawing has a tag');
    useProjectStore.setState({ drafts: saved });
  });

  it('one click tags only the new room, door and window, on the plans that tag them, and one undo takes them back', async () => {
    const fresh = useWhatChanged.getState().fresh;
    const offer = tagNewOffer(fresh)!;
    const existing = new Set(useProjectStore.getState().drafts.map((d) => d.id));
    const { placed } = await tagNewElements(fresh, offer, (run) => annotateSet({ ...run, drawingOf: drawingsOf(() => v2!) }));
    assert.deepEqual(placed, { room: 1, door: 1, window: 1 });
    const added = useProjectStore.getState().drafts.filter((d) => !existing.has(d.id));
    assert.ok(added.length >= 2, `labels were added (${added.length})`);
    assert.deepEqual([...new Set(added.map((d) => d.params.labelOf))].sort(), [NEW_DOOR, NEW_ROOM, NEW_WINDOW].sort(), 'only the new elements are tagged: no other room, door or window got a label');
    assert.equal(labels().length, labelsBefore + added.length);
    assert.ok(undoDrafts(), 'one undo');
    assert.equal(useProjectStore.getState().drafts.length, existing.size, 'one undo step took every one of them back');
  });

  it('lists the typed area that now differs, with both values, and not the one equal to the model', () => {
    assert.ok(changedGuids.has(BEDROOM) && changedGuids.has(BATH), 'both rooms changed');
    const diffs = typedDifferences(useProjectStore.getState().drafts, changedGuids);
    assert.equal(diffs.length, 1, 'the Bad, typed as the model now says, is not listed');
    assert.equal(diffs[0].guid, BEDROOM);
    assert.match(diffs[0].typed, /15 m²/);
    assert.match(diffs[0].model, /24[.,]50 m²/);
  });

  it('"Keep typed" leaves the text and ends the listing; "Use model value" takes the model\'s text, each one undo step', () => {
    const [d] = typedDifferences(useProjectStore.getState().drafts, changedGuids);
    keepTypedValue(d.draftId);
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changedGuids).length, 0, 'kept: no longer listed');
    assert.match(textOf(labelOf(BEDROOM)), /15 m²/, 'the typed text stays');
    assert.ok(undoDrafts());
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changedGuids).length, 1, 'undone: listed again');

    takeModelValues(new Set([d.draftId]));
    assert.equal(tagOverrideOf(labelOf(BEDROOM)), null, 'the override is gone');
    assert.match(textOf(labelOf(BEDROOM)), /24[.,]50 m²/, 'the label reads the model');
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changedGuids).length, 0);
    assert.ok(undoDrafts());
    assert.match(tagOverrideOf(labelOf(BEDROOM)) ?? '', /15 m²/, 'one undo puts the typed text back');
  });

  it('"Use model value for all" is one undo step', () => {
    // A second typed text, on a tag of a door, over what its mark is now.
    const door = labels().find((l) => l.params.atype === 'tagall-mark')!;
    const guid = String(door.params.labelOf);
    const changed = new Set([...changedGuids, guid]);
    useProjectStore.setState({ drafts: useProjectStore.getState().drafts.map((d) => (d.id === door.id ? withTagOverride(d, 'XX') : d)) });
    const diffs = typedDifferences(useProjectStore.getState().drafts, changed);
    assert.equal(diffs.length, 2);
    clearDraftHistory();
    takeModelValues(new Set(diffs.map((d) => d.draftId)));
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changed).length, 0);
    assert.ok(undoDrafts());
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changed).length, 2, 'both come back with one undo');
    assert.equal(undoDrafts(), false, 'nothing else was a step');
  });

  it('the panel lists the typed area with both values and its buttons work; the mark on the tag says the same', () => {
    const button = (root: ParentNode, name: string): HTMLButtonElement => [...root.querySelectorAll('button')].find((b) => b.textContent === name) as HTMLButtonElement;
    const panel = render(<AfterReload busy={false} />);
    assert.match(panel.textContent ?? '', /typed 15 m², model now 24[.,]50 m²/);
    assert.ok(!/13[.,]00 m²/.test(panel.textContent ?? ''), 'the Bad, typed as the model says, is not listed');
    const bedroom = labelOf(BEDROOM);
    const marks = render(<TypedValueMarks viewId={bedroom.viewId} entities={useProjectStore.getState().drafts} transform={{ x: 0, y: 0, scale: 10 }} axis="down" />);
    const mark = marks.querySelector('button[aria-label]') as HTMLButtonElement;
    assert.match(mark.getAttribute('aria-label') ?? '', /typed 15 m², model now 24[.,]50 m²/);
    click(mark);
    click(button(marks, 'Use model value'));
    assert.equal(tagOverrideOf(labelOf(BEDROOM)), null, 'the mark\'s button took the model value');
    assert.equal(marks.querySelector('button[aria-label]'), null, 'the mark is gone');
    act(() => { undoDrafts(); });
    click(button(panel, 'Keep typed'));
    assert.equal(typedDifferences(useProjectStore.getState().drafts, changedGuids).length, 0);
    act(() => { undoDrafts(); });
  });
});
