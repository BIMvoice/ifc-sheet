/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The office part of a template (#987): files from before it read unchanged, a part that cannot be read is left out and
 * said, a project someone worked on keeps its own definitions, a colleague's file can be kept, and a hatch pattern's own
 * default in the project. `__fixtures__/before-987.bvset` was saved in the app as it was before #987; `before-987.bvlib` by the library
 * file's own code, which #987 does not touch.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSetTemplate, REFERENCE_LAYER, serializeSetTemplate, type SetTemplate } from '@bimvoice/ifcsheet';
import { cleanup, click, render } from '@/test/render.js';
import { parseCatalogue, serializeCatalogue } from '@/catalogue/catalogue-file';
import { clearDraftHistory, redoDrafts, undoDrafts } from '@/drafting/draft-store';
import { baseDraftSettings, patchDraftSettings } from '@/drafting/session';
import { defaultDraftSettings } from '@/drafting/session-settings';
import { HatchSettings } from '@/components/viewer/wall/HatchSettings';
import { MaterialRow } from '@/components/viewer/wall/MaterialRow';
import { MyTemplatePanel } from '@/components/viewer/wall/MyTemplate';
import { NewFromTemplate } from '@/components/viewer/wall/SetTemplate';
import { DOCUMENT_FIELDS } from '@/project/fields';
import type { ModelExtent } from '@/project/drawing-set';
import { materialGraphics } from '@/project/materials';
import { resetProject, useProjectStore } from '@/project/project-store';
import { defaultViews } from '@/project/view-defaults';
import { captureProjectTemplate } from './capture';
import { templateChanges } from './changes';
import { defaultTemplate, myTemplate, readMine, saveMine, startNewFromMine, useMine } from './mine';
import { applyOffice, isNewProject } from './office';
import { armTemplate, useSetTemplates } from './store';
import { startSet } from './start';

const fixture = (name: string): string => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
const HOUSE: ModelExtent = { min: { x: 0, y: 0, z: 0 }, max: { x: 10, y: 6, z: 7 } };
const LEVELS = [{ name: 'Ground', elevation: 0, storeyGlobalIds: ['L0'] }, { name: 'Upper', elevation: 3, storeyGlobalIds: ['L1'] }];
const state = () => useProjectStore.getState();
const button = (ui: HTMLElement, name: RegExp) => [...ui.querySelectorAll('button')].find((b) => name.test(b.textContent ?? ''));

function newProject(): void {
  resetProject();
  useProjectStore.setState({ levels: LEVELS, views: defaultViews(LEVELS) });
}

/** A template saved from a project with one layer of its own, as its file gives it. */
function office(): SetTemplate {
  newProject();
  startSet(null, HOUSE);
  useProjectStore.setState((s) => ({ draftLayers: [...s.draftLayers, { id: 'l', name: 'Office', color: '#000000', visible: true, locked: false }] }));
  return parseSetTemplate(serializeSetTemplate(captureProjectTemplate('Office')));
}

function choose(select: HTMLSelectElement, value: string): void {
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  assert.ok(set);
  act(() => {
    set.call(select, value);
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  useSetTemplates.setState({ pending: null, report: null, kept: [] });
  useMine.setState({ mine: null });
  patchDraftSettings(defaultDraftSettings());
  newProject();
  clearDraftHistory();
});
afterEach(cleanup);

describe('files from before the office part (#987)', () => {
  it('an old .bvset reads as it did and applies its sheet rules and title block, and leaves the drafting alone', () => {
    const { format: _f, version: _v, savedAt: _s, ...was } = JSON.parse(fixture('before-987.bvset')) as Record<string, unknown>;
    const old = parseSetTemplate(fixture('before-987.bvset'));
    assert.deepEqual(old, was, 'every key as saved');
    const before = { ...baseDraftSettings() };
    armTemplate(old);
    assert.ok(startSet(null, HOUSE));
    assert.equal(state().sheets[0].name, 'Office plans');
    assert.deepEqual(state().titleBlockParams, [{ name: 'Office', value: 'Atelier' }]);
    // The template brings no layer; the set's own section symbols go on REFERENCES, which laying it out adds (#1087).
    assert.deepEqual(state().draftLayers.map((l) => l.name), ['0', REFERENCE_LAYER.name]);
    assert.deepEqual({ ...baseDraftSettings() }, before);
    assert.deepEqual(useSetTemplates.getState().report?.arrived, []);
  });

  it('an old .bvlib reads and saves as it did', () => {
    const text = fixture('before-987.bvlib');
    const { name, catalogue } = parseCatalogue(text);
    assert.equal(name, 'Office library');
    assert.equal(serializeCatalogue(catalogue, name, new Date('2026-12-01T00:00:00Z')), text);
  });

  it('puts the office part under `carried`, which the reader of every build keeps unread: the rest of the file has no new key', () => {
    const file = JSON.parse(serializeSetTemplate(office())) as Record<string, unknown>;
    const known = ['format', 'version', 'savedAt', 'name', 'sheets', 'schedules', 'annotations', 'numbering', 'carried'];
    assert.deepEqual(Object.keys(file).filter((k) => !known.includes(k)), []);
    assert.equal(file.version, 1);
    assert.deepEqual(Object.keys(file.carried as object).sort(), ['drafting', 'library']);
  });
});

describe('applying the office part (#987)', () => {
  it('leaves out and says what it cannot read, and applies the rest', () => {
    const template = office();
    newProject();
    const { notes } = applyOffice({ ...template, carried: { library: { format: 'bvlib', version: 99 }, settings: { hatchDefaults: 'no', openingLines: 'hinge' }, drafting: { hatchPattern: 'STEEL', hatchScale: -1, textStyle: 'not here' } } }, true);
    assert.deepEqual(notes.map((n) => n.params.what), ['library', 'scale and angle of hatch patterns']);
    assert.equal(state().openingLines, 'hinge');
    assert.deepEqual([baseDraftSettings().hatchPattern, baseDraftSettings().hatchScale, baseDraftSettings().currentTextStyle], ['STEEL', 0.4, 'standard']);
  });

  it('chosen for a project someone worked on, keeps the project\'s own definitions and settings and adds what it lacks', () => {
    const template = office();
    const library = template.carried!.library as { textStyles: { height: number }[] };
    library.textStyles[0].height = 5;
    newProject();
    useProjectStore.setState((s) => ({ textStyles: s.textStyles!.map((t) => ({ ...t, height: 2 })), hatchDefaults: { STEEL: { scale: 2, angle: 0 } } }));
    assert.equal(isNewProject(), false);
    applyOffice({ ...template, carried: { ...template.carried, settings: { hatchDefaults: { STEEL: { scale: 9, angle: 0 } } } } }, isNewProject());
    assert.equal(state().textStyles![0].height, 2);
    assert.deepEqual(state().hatchDefaults, { STEEL: { scale: 2, angle: 0 } });
    assert.ok(state().draftLayers.some((l) => l.name === 'Office'));
  });

  it('a template armed for one model goes before mine; mine is not used while off or forgotten', () => {
    saveMine(office());
    newProject();
    assert.equal(defaultTemplate(), null, 'off until used for new projects');
    startNewFromMine(true);
    assert.equal(defaultTemplate()?.name, 'Office');
    armTemplate(parseSetTemplate(fixture('before-987.bvset')));
    startSet(null, HOUSE);
    assert.equal(useSetTemplates.getState().report?.template, 'My office');
    newProject();
    startSet(null, HOUSE);
    assert.equal(useSetTemplates.getState().report?.template, 'Office');
    useSetTemplates.setState({ kept: [] });
    assert.equal(myTemplate(), null);
  });

  it('says when the browser did not keep it', () => {
    const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: full });
    try {
      assert.equal(saveMine(office()), false);
      const ui = render(<MyTemplatePanel />);
      click(button(ui, /Update my template/)!);
      act(() => patchDraftSettings({ hatchScale: 2 }));
      click(button(ui, /Write these changes/)!);
      assert.match(ui.querySelector('output')?.textContent ?? '', /did not keep the template.*Save the file/);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', was);
    }
    assert.equal(readMine({ getItem: () => '{"name": 3}' }), null);
  });

  it('a colleague\'s file is kept as mine from the start page', () => {
    armTemplate(office());
    const ui = render(<NewFromTemplate />);
    click(button(ui, /Keep as my template/)!);
    assert.equal(myTemplate()?.name, 'Office');
    assert.equal(button(ui, /Keep as my template/), undefined);
  });

  it('tells the parts of two templates apart by name, and the same project as no change', () => {
    const old = office();
    assert.deepEqual(templateChanges(old, parseSetTemplate(serializeSetTemplate(captureProjectTemplate('Office')))), []);
    patchDraftSettings({ hatchScale: 3 });
    useProjectStore.setState((s) => ({ draftLayers: s.draftLayers.filter((l) => l.name !== 'Office') }));
    assert.deepEqual(templateChanges(old, captureProjectTemplate('Office')), [
      { part: 'drafting', added: [], removed: [], changed: ['hatchScale'] },
      { part: 'kind.layers', added: [], removed: ['Office'], changed: [] },
    ]);
    saveMine(old);
    const ui = render(<MyTemplatePanel />);
    click(button(ui, /Update my template/)!);
    assert.match(ui.querySelector('[data-testid="my-template-changes"]')?.textContent ?? '', /Drafting defaults: 1 changed \(hatch scale\).*1 removed \(Office\)/);
  });
});

describe('a hatch pattern\'s own default in the project (#987)', () => {
  const tool = () => [baseDraftSettings().hatchPattern, baseDraftSettings().hatchScale, baseDraftSettings().hatchAngle];

  it('is made from the tool\'s card, and is what the pattern takes from then on, in the tool and in a material; one undo takes it back', () => {
    const ui = render(<HatchSettings />);
    const select = ui.querySelector('select')!;
    choose(select, 'CONCRETE2');
    assert.equal(button(ui, /Make this the default/), undefined, 'already its default');
    act(() => patchDraftSettings({ hatchScale: 0.35 }));
    click(button(ui, /Make this the default for CONCRETE2/)!);
    assert.deepEqual(state().hatchDefaults, { CONCRETE2: { scale: 0.35, angle: 20 } });
    choose(select, 'EARTH');
    assert.deepEqual(tool(), ['EARTH', 0.5, 0], 'leaving it, its default is not a value the user typed');
    choose(select, 'CONCRETE2');
    assert.deepEqual(tool(), ['CONCRETE2', 0.35, 20]);
    const row = render(<ul><MaterialRow material={materialGraphics('Mystery', [])} patterns={[]} hatchNames={['CONCRETE2']} /></ul>);
    choose(row.querySelector('select')!, 'CONCRETE2');
    assert.equal(state().materials?.find((m) => m.name === 'Mystery')?.hatchScale, 0.35);
    undoDrafts();
    assert.ok(undoDrafts());
    assert.equal(state().hatchDefaults, undefined);
    redoDrafts();
    assert.ok(state().hatchDefaults);
    act(() => useProjectStore.setState({ hatchDefaults: { CONCRETE2: { scale: 0.35, angle: 20 } } }));
    click(button(ui, /Back to the built-in/)!);
    assert.equal(state().hatchDefaults, undefined);
  });

  it('a pattern still at the built-in scale when the project gives it another goes to the next pattern\'s default', () => {
    useProjectStore.setState({ hatchDefaults: { LINES45: { scale: 0.6, angle: 0 } } });
    const ui = render(<HatchSettings />);
    choose(ui.querySelector('select')!, 'CONCRETE2');
    assert.deepEqual(tool(), ['CONCRETE2', 0.2, 20]);
  });

  it('reads only usable entries from a project file', () => {
    const read = DOCUMENT_FIELDS.find((f) => f.key === 'hatchDefaults')!.read;
    assert.deepEqual(read({ hatchDefaults: { concrete2: { scale: 0.3, angle: 0 }, STEEL: { scale: 0, angle: 0 }, X: 3 } }), { hatchDefaults: { CONCRETE2: { scale: 0.3, angle: 0 } } });
    assert.deepEqual(read({ hatchDefaults: [] }), {});
  });
});
