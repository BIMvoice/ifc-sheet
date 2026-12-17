/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One office template, end to end (#987), on two real models through the Wall's own start: AC20-FZK-Haus is set up (layers
 * with a pen, text and dimension styles, a hatch pattern's own scale, the current settings, a view template, a title
 * block, the sheets), saved as my template and used for new projects; IfcOpenHouse, opened after it in what a new page
 * has, gets all of it and nothing of the first project's drawings. Red before: only the sheet rules and the title block
 * arrived.
 */

import '@/test/setup-dom.js';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { REFERENCE_LAYER, type SetTemplate } from '@bimvoice/ifcsheet';
import { cleanup, click, render, type } from '@/test/render.js';
import { FZK_HAUS, OPEN_HOUSE, loadPlanModel, planModelMissing } from '@/test/discipline-plan-fixture';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, newDraft, undoDrafts } from '@/drafting/draft-store';
import { baseDraftSettings, currentLayerId, patchDraftSettings, setCurrentLayer, setCurrentStyles } from '@/drafting/session';
import { defaultDraftSettings } from '@/drafting/session-settings';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { addLayer, commitStandards, updateLayer } from '@/project/drafting-standards';
import { setHatchDefault } from '@/project/hatch-defaults';
import { modelLevels } from '@/project/model-levels';
import { loadProjectDocument, projectDocument, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { MyTemplatePanel, MyTemplateStart } from '@/components/viewer/wall/MyTemplate';
import { TemplateReport } from '@/components/viewer/wall/SetTemplate';
import { myTemplate, readMine, useMine } from './mine';
import { readKept, useSetTemplates } from './store';
import { startSet } from './start';

const state = () => useProjectStore.getState();
const button = (ui: HTMLElement, name: string) => [...ui.querySelectorAll('button')].find((b) => b.textContent === name)!;
const checkbox = (ui: HTMLElement, label: RegExp) => [...ui.querySelectorAll('label')].find((l) => label.test(l.textContent ?? ''))!.querySelector('input')!;

/** What a page opened again has: the session's own settings, and the templates out of the browser's storage. */
function newPage(): void {
  cleanup();
  patchDraftSettings(defaultDraftSettings());
  setCurrentLayer('0');
  useSetTemplates.setState({ pending: null, report: null, kept: readKept(window.localStorage) });
  useMine.setState({ mine: readMine(window.localStorage) });
}

/** What the project sync and the Wall do when a model opens that has no project of its own. */
async function openNewProject(path: string, name: string): Promise<void> {
  await loadPlanModel(path);
  resetProject();
  clearDraftHistory();
  syncProjectWithModels([{ key: name, name }], modelLevels('m'));
  layOut();
}

function layOut(): boolean {
  const { models, geometryResult } = useViewerStore.getState();
  const meshes = [...models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  return startSet(meshes, setExtent(state().levels, meshes, mergedSectionBounds(models, geometryResult)).extent);
}

describe('my template carries an office setup from one model to another (#987)', { skip: planModelMissing(FZK_HAUS) || planModelMissing(OPEN_HOUSE) }, () => {
  let saved: SetTemplate;

  before(async () => {
    window.localStorage.clear();
    newPage();
    await openNewProject(FZK_HAUS, 'FZK');
    const walls = addLayer('OFFICE-WALLS');
    updateLayer(walls, { lineWeight: 0.5 });
    const s = state();
    commitStandards({
      textStyles: [{ ...s.textStyles![0], height: 3 }, { ...s.textStyles![0], id: 'office-text', name: 'Office 3.5', height: 3.5 }],
      dimStyles: [...s.dimStyles!, { ...s.dimStyles![0], id: 'office-dim', name: 'Office dims', textStyle: 'office-text' }],
      materials: [{ id: 'mat', name: 'Office concrete', hatch: 'CONCRETE2', hatchScale: 0.35 }],
    });
    setHatchDefault('CONCRETE2', { scale: 0.35, angle: 10 });
    setCurrentStyles({ textStyle: 'office-text', dimStyle: 'office-dim', textHeightMm: 3.5 });
    setCurrentLayer(walls);
    patchDraftSettings({ hatchPattern: 'CONCRETE2', hatchScale: 0.35, hatchAngle: 10, dimContinuous: false });
    useProjectStore.setState({
      titleBlockParams: [{ name: 'Office', value: 'Atelier' }],
      viewTemplates: state().viewTemplates!.map((v) => (v.kind === 'plan' ? { ...v, name: 'Office plans' } : v)),
      sheets: state().sheets.map((sh) => (sh.series === 'plans' ? { ...sh, name: 'Office plan sheet', paper: 'A1' as const } : sh)),
      drafts: [newDraft(state().views[0].id, walls, { type: 'text', p: { x: 0, y: 0 }, text: 'of the first project', height: 0.35, rotation: 0 })],
    });
    const ui = render(<MyTemplatePanel />);
    type(ui.querySelector('input:not([type=checkbox])') as HTMLInputElement, 'My office');
    click(button(ui, 'Save as my template'));
    assert.match(ui.querySelector('output')?.textContent ?? '', /Saved as my template: My office/);
    assert.equal(useMine.getState().mine?.on, false, 'saving alone does not start new projects from it');
    click(checkbox(ui, /Use for new projects/));
    assert.deepEqual(useMine.getState().mine, { name: 'My office', on: true });
    newPage();
    saved = myTemplate()!;
  });

  it('holds nothing of the project: no model, sheet, view or draft', () => {
    const text = JSON.stringify(saved);
    assert.equal(text.includes('of the first project'), false);
    for (const key of ['drafts', 'views', 'models', 'viewports']) assert.equal(text.includes(`"${key}"`), false, key);
  });

  it('a new project on another model starts from it: sheets, layers, styles, hatches, drafting settings, title block, view templates', async () => {
    await openNewProject(OPEN_HOUSE, 'Open house');
    const s = state();
    assert.equal(s.sheets[0].name, 'Office plan sheet');
    assert.equal(s.sheets[0].paper, 'A1');
    // The REFERENCES layer came with the template: the first project laid out a set, whose section symbols go on it (#1087).
    assert.deepEqual(s.draftLayers.map((l) => [l.name, l.lineWeight]), [['0', undefined], [REFERENCE_LAYER.name, undefined], ['OFFICE-WALLS', 0.5]]);
    assert.deepEqual(s.textStyles!.map((t) => [t.name, t.height]), [['Standard', 3], ['Office 3.5', 3.5]], 'the office\'s Standard, not the app\'s');
    assert.deepEqual(s.dimStyles!.map((d) => d.name), ['Standard', 'Office dims']);
    assert.equal(s.textStyles!.find((t) => t.id === s.dimStyles![1].textStyle)?.name, 'Office 3.5');
    assert.deepEqual(s.hatchDefaults, { CONCRETE2: { scale: 0.35, angle: 10 } });
    assert.deepEqual(s.materials!.map((m) => [m.name, m.hatchScale]), [['Office concrete', 0.35]]);
    assert.deepEqual(s.titleBlockParams, [{ name: 'Office', value: 'Atelier' }]);
    const planTemplate = s.viewTemplates!.filter((v) => v.kind === 'plan');
    assert.deepEqual(planTemplate.map((v) => v.name), ['Office plans']);
    assert.ok(s.views.filter((v) => v.kind === 'plan').every((v) => v.templateId === planTemplate[0].id), 'the new plans follow the office\'s view template');
    const d = baseDraftSettings();
    assert.deepEqual([d.hatchPattern, d.hatchScale, d.hatchAngle, d.textHeight, d.dimContinuous], ['CONCRETE2', 0.35, 10, 0.35, false]);
    assert.equal(s.textStyles!.find((t) => t.id === d.currentTextStyle)?.name, 'Office 3.5');
    assert.equal(s.dimStyles!.find((t) => t.id === d.currentDimStyle)?.name, 'Office dims');
    assert.equal(s.draftLayers.find((l) => l.id === currentLayerId())?.name, 'OFFICE-WALLS');
    assert.ok(s.drafts.every((x) => x.params.sectionOf), 'only the section marks the set draws itself');
    assert.deepEqual(s.models.map((m) => m.name), ['Open house']);
    assert.equal(undoDrafts(), false, 'the start is no undo step');
    const said = render(<TemplateReport />).textContent ?? '';
    assert.match(said, /Made from the template My office/);
    // Two layers: OFFICE-WALLS and REFERENCES, which the first project's set added for its section symbols (#1087).
    assert.match(said, /From the template's library: Layers and layer groups 2, Text styles 2, Dimension styles 1/);
    assert.match(said, /Settings from the template: .*scale and angle of hatch patterns/);
    assert.match(said, /hatch CONCRETE2 \(scale 0\.35, angle 10\), text style Office 3\.5, dimension style Office dims, layer OFFICE-WALLS/);
    cleanup();
  });

  it('Update my template says what changes and writes it; the sheet rules of a larger set can be kept', async () => {
    addLayer('OFFICE-NEW');
    const ui = render(<MyTemplatePanel />);
    click(button(ui, 'Update my template'));
    const changes = () => ui.querySelector('[data-testid="my-template-changes"]')?.textContent ?? '';
    assert.match(changes(), /Layers and layer groups: 1 added \(OFFICE-NEW\)/);
    assert.match(changes(), /Sheet rules/, 'this smaller house has fewer plans');
    assert.equal(JSON.stringify(myTemplate()).includes('OFFICE-NEW'), false, 'nothing is written before the go');
    click(checkbox(ui, /Update the sheets/));
    assert.doesNotMatch(changes(), /Sheet rules/);
    click(button(ui, 'Write these changes into My office'));
    newPage();
    assert.deepEqual(myTemplate()!.sheets, saved.sheets);
    assert.deepEqual(useMine.getState().mine, { name: 'My office', on: true }, 'still used for new projects');
    await openNewProject(FZK_HAUS, 'FZK again');
    assert.ok(state().draftLayers.some((l) => l.name === 'OFFICE-NEW'));
  });

  it('is not put over a project that was saved, nor again over one whose sheets were deleted', async () => {
    useProjectStore.setState({ sheets: [], textStyles: state().textStyles!.map((t) => ({ ...t, height: 9 })) });
    layOut();
    assert.ok(state().textStyles!.every((t) => t.height === 9), 'sheets deleted');
    resetProject();
    loadProjectDocument(JSON.parse(JSON.stringify({ ...projectDocument(), name: 'Saved' })) as ReturnType<typeof projectDocument>);
    syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
    layOut();
    // The set laid out again draws its section symbols on REFERENCES, which it adds (#1087).
    assert.deepEqual(state().draftLayers.map((l) => l.name), ['0', REFERENCE_LAYER.name], 'restored');
  });

  it('switched off on the start page, a new project is the automatic one; the page says nothing when no template is mine', async () => {
    newPage();
    const page = render(<MyTemplateStart />);
    const on = checkbox(page, /New projects start from my template, My office/);
    assert.equal(on.checked, true);
    click(on);
    newPage();
    await openNewProject(OPEN_HOUSE, 'Open house');
    assert.deepEqual(state().draftLayers.map((l) => l.name), ['0', REFERENCE_LAYER.name], 'the automatic set adds the layer its section symbols go on (#1087)');
    assert.equal(useSetTemplates.getState().report, null);
    useMine.setState({ mine: null });
    assert.equal(render(<MyTemplateStart />).textContent, '');
  });
});
