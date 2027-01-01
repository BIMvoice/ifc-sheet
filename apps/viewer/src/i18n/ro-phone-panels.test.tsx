/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The panels of a phone, in Romanian: the model tree, Measurements, Properties, Changes, Lists, Presentation, Document and Drawing were in
 * English inside. The real panels are mounted on the committed FZK house, and nothing they show or name may be the English of a key that is in scope
 * (`ro-scope/phone-panels.ts`).
 */

import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();

import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { IfcParser, type IfcDataStore } from '@ifc-lite/parser';
import { PropertyValueType } from '@ifc-lite/data';
import { CsvConnector, MutablePropertyView } from '@ifc-lite/mutations';
import { ChangesPanel } from '@/components/viewer/ChangesPanel';
import { HierarchyPanel } from '@/components/viewer/HierarchyPanel';
import { ListPanel } from '@/components/viewer/lists/ListPanel';
import { MeasurementsPanel } from '@/components/viewer/MeasurementsPanel';
import { PresentationPanel } from '@/components/viewer/presentation/PresentationPanel';
import { PropertiesPanel } from '@/components/viewer/PropertiesPanel';
import { Rule } from '@ifc-lite/rules';
import { DocumentPanel } from '@/components/viewer/document/DocumentPanel';
import { DrawingPanel } from '@/components/viewer/drawing/DrawingPanel';
import { LIST_PRESETS } from '@/lib/lists';
import { SourceHostProvider } from '@/services/sources/SourceHostProvider';
import { useViewerStore } from '@/store';
import { documentPreviewReady } from '@/test/document-preview';
import { advance, cleanup, click, render } from '@/test/render';
import { checkCatalogue } from './catalogue-problems';
import { en } from './en';
import ro from './locales/ro';
import { registerLocale, setLocale } from './registry';
import { prefixes } from './ro-scope/phone-panels';
import type { TranslationValue } from './types';

const english = en as Readonly<Record<string, TranslationValue>>;
const words = (catalogue: Readonly<Record<string, TranslationValue>>, key: string): string => (typeof catalogue[key] === 'string' ? (catalogue[key] as string).trim() : '');
/** The Romanian the app speaks: a word that is the Romanian of some key ("Material", "Zone") is not evidence of English. */
const SPOKEN = new Set(Object.values(ro as Readonly<Record<string, TranslationValue>>).filter((v): v is string => typeof v === 'string').map((v) => v.trim()));
const ENGLISH = new Set(Object.keys(english)
  .filter((key) => prefixes.some((p) => key.startsWith(p)))
  .map((key) => words(english, key))
  .filter((text) => /[A-Za-z]{2}/.test(text) && !text.includes('{') && !SPOKEN.has(text)));

/** The names of quantities of the house's walls, shown as the file writes them. */
for (const quantity of ['Length', 'Width']) ENGLISH.delete(quantity);
/** Attributes an element has in the IFC, shown by their name there. */
for (const attribute of ['Name', 'Description', 'Tag', 'GlobalId', 'ObjectType']) ENGLISH.delete(attribute);

/** What `root` shows, names or explains that is the English of a key in scope. */
function englishIn(root: ParentNode): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    for (const node of el.childNodes) if (node.nodeType === 3) out.push(node.textContent?.trim() ?? '');
    for (const name of ['aria-label', 'title', 'placeholder']) out.push(el.getAttribute(name)?.trim() ?? '');
  }
  return [...new Set(out.filter((text) => ENGLISH.has(text)))];
}

const tab = (root: ParentNode, name: string): Element => {
  const found = [...root.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.trim() === name);
  assert.ok(found, `no tab "${name}": ${[...root.querySelectorAll('[role="tab"]')].map((t) => t.textContent).join(' | ')}`);
  return found;
};

const buttonOf = (root: ParentNode, text: string): HTMLElement => {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  assert.ok(found, `no button "${text}": ${[...root.querySelectorAll('button')].map((b) => b.textContent).join(' | ')}`);
  return found;
};

function openMenu(trigger: HTMLElement): void {
  act(() => trigger.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true })));
  act(() => trigger.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })));
}

const initial = useViewerStore.getState();
let house: IfcDataStore;
before(async () => {
  registerLocale('ro', checkCatalogue(ro).catalogue);
  const bytes = new Uint8Array(readFileSync(new URL('../test/__fixtures__/AC20-FZK-Haus.ifc', import.meta.url)));
  house = await new IfcParser().parseColumnar(bytes.slice().buffer);
});
beforeEach(() => act(() => {
  setLocale('ro');
  const model = { id: 'm', name: 'Casa', ifcDataStore: house, geometryResult: null, visible: true, idOffset: 0, maxExpressId: 1_000_000, loadedAt: 1 };
  useViewerStore.setState({ models: new Map([['m', model]]) as never, activeModelId: 'm', ifcDataStore: house });
}));
afterEach(() => { cleanup(); act(() => useViewerStore.setState(initial, true)); });
after(() => act(() => setLocale('en')));

describe('the panels of a phone in Romanian', () => {
  it('the model tree, in each of its groupings', () => {
    const ui = render(<SourceHostProvider><HierarchyPanel /></SourceHostProvider>);
    assert.ok(ui.querySelector('input[placeholder="Căutare…"]'), 'the search field');
    assert.deepEqual(englishIn(document.body), []);
    for (const mode of ['ifc-type', 'type', 'material', 'groups'] as const) {
      act(() => useViewerStore.setState({ hierarchyMode: mode } as never));
      assert.deepEqual(englishIn(document.body), [], mode);
    }
  });

  it('Properties: the model with its place on the map, a wall, two elements, and no model', () => {
    const walls = house.entityIndex.byType.get('IFCWALLSTANDARDCASE') ?? [];
    assert.ok(walls.length > 1, 'the house has walls');
    const ui = render(<PropertiesPanel />);
    // With one model open and nothing selected the panel shows the model itself: what a phone sees first.
    assert.match(ui.textContent ?? '', /Nivelurile clădirii.*Sistemul de coordonate proiectat.*Loc/);
    assert.deepEqual(englishIn(ui), [], 'the model');

    act(() => useViewerStore.setState({ selectedEntity: { modelId: 'm', expressId: walls[0] }, selectedEntityId: walls[0] }));
    assert.match(ui.textContent ?? '', /Proprietățile elementului:|Atribute/);
    assert.deepEqual(englishIn(ui), []);
    assert.match(ui.textContent ?? '', /Relațiile din fișier \(\d+\)/);
    act(() => useViewerStore.setState({ propertiesActiveTab: 'quantities' } as never));
    assert.deepEqual(englishIn(ui), [], 'quantities');

    act(() => useViewerStore.setState({ propertiesActiveTab: 'raw-step' } as never));
    assert.match(ui.textContent ?? '', /Valori STEP: numere/);
    assert.deepEqual(englishIn(ui), [], 'raw STEP');

    act(() => useViewerStore.setState({ selectedEntitiesSet: new Set(walls.slice(0, 2).map((id) => `m:${id}`)), selectedEntityIds: new Set(walls.slice(0, 2)) }));
    assert.match(ui.textContent ?? '', /2 elemente/);
    assert.deepEqual(englishIn(ui), [], 'two elements');

    act(() => useViewerStore.setState({ selectedEntity: null, selectedEntityId: null, selectedEntities: [], selectedEntitiesSet: new Set(), selectedEntityIds: new Set(), models: new Map(), ifcDataStore: null }));
    assert.match(ui.textContent ?? '', /Nimic selectat/);
    assert.deepEqual(englishIn(ui), [], 'no model');
  });

  it('Measurements: the list, the point and the quantities', () => {
    const at = (x: number, y: number, z: number) => ({ x, y, z, screenX: x, screenY: y });
    act(() => useViewerStore.setState({ activeTool: 'measure', measurements: [1, 2].map((n) => ({ id: `m${n}`, start: at(0, 0, 0), end: at(n, 0, 0), distance: n })) } as never));
    const ui = render(<MeasurementsPanel />);
    assert.match(ui.textContent ?? '', /Total \(acum\)/);
    assert.deepEqual(englishIn(ui), []);
    for (const name of ['Punct', 'Cant.', 'Sursă']) {
      click(tab(ui, name));
      assert.deepEqual(englishIn(ui), [], name);
    }
  });

  it('Changes: no edits, and an edit that can be reverted', () => {
    const wall = house.entityIndex.byType.get('IFCWALLSTANDARDCASE')![0];
    const ui = render(<ChangesPanel onClose={() => {}} />);
    assert.match(ui.textContent ?? '', /Nicio modificare înregistrată/);
    assert.deepEqual(englishIn(ui), []);
    act(() => {
      useViewerStore.setState({ mutationViews: new Map([['m', new MutablePropertyView(house.properties, 'm')]]), undoStacks: new Map(), editEnabled: true, collabRoomId: null } as never);
      useViewerStore.getState().setProperty('m', wall, 'Pset_WallCommon', 'Status', 'nou', PropertyValueType.Label);
    });
    assert.match(ui.textContent ?? '', /1 modificare/);
    assert.match(ui.textContent ?? '', /Retrage/);
    assert.deepEqual(englishIn(ui), []);
  });

  it('Lists: the library, the builder and the results of a list', async () => {
    const ui = render(<ListPanel />);
    assert.match(ui.textContent ?? '', /Liste/);
    assert.deepEqual(englishIn(ui), [], 'the library');
    // The lists the app brings along are named in code, so each is asked for by what the package calls it.
    for (const { name, description } of LIST_PRESETS) {
      assert.ok(Object.values(english).includes(name) && Object.values(english).includes(description ?? ''), `${name} has its words in the catalogue`);
      assert.ok(!ui.textContent?.includes(name), `${name} is in Romanian`);
    }
    const walls = LIST_PRESETS.find((d) => d.name === 'Wall Schedule');
    assert.ok(walls, 'the wall template');
    act(() => useViewerStore.getState().setPendingListDraft({
      ...walls, id: 'pereti', name: 'Pereți', groups: [{ combinator: 'AND', rules: [Rule.name('contains', 'Wand'), Rule.storey([], 'in'), Rule.property('Pset_WallCommon', 'IsExternal', 'isSet', ''), Rule.material('contains', '')] }],
    }));
    await advance(0);
    assert.match(ui.textContent ?? '', /Coloane/);
    assert.deepEqual(englishIn(ui), [], 'the builder');
    const run = [...ui.querySelectorAll('button')].find((b) => b.textContent?.trim() === words(ro, 'lists.builder.run'));
    assert.ok(run, `a run button: ${[...ui.querySelectorAll('button')].map((b) => b.textContent).join(' | ')}`);
    click(run);
    for (let i = 0; i < 50 && !useViewerStore.getState().listResult; i++) await advance(20);
    assert.ok(useViewerStore.getState().listResult, 'the list ran');
    assert.match(ui.textContent ?? '', /Rezultate/);
    assert.deepEqual(englishIn(ui), [], 'the results');
  });

  it('Presentation: no saved views, and one that is active', () => {
    const ui = render(<PresentationPanel />);
    assert.match(ui.textContent ?? '', /Salvați aici vederi ale colecției/);
    assert.deepEqual(englishIn(ui), []);
    const view = { id: 'v', name: 'Parter', entityRefs: ['m:1', 'm:2'], thumbnailDataUrl: null, transitionMs: 800, viewpoint: null, section: null, source: 'manual', createdAt: 1, updatedAt: 1 };
    act(() => useViewerStore.setState({ basketViews: [view], activeBasketViewId: 'v', pinboardEntities: new Set(['m:1', 'm:2']) } as never));
    assert.match(ui.textContent ?? '', /2 obiecte/);
    assert.match(ui.textContent ?? '', /Activă/);
    assert.deepEqual(englishIn(ui), []);
  });

  it('Document: its menu of blocks and a table, with the lists of the app by their Romanian names', async () => {
    const ui = render(<DocumentPanel />);
    await documentPreviewReady();
    assert.deepEqual(englishIn(ui), [], 'an empty page');
    assert.equal(useViewerStore.getState().documents.at(-1)?.name, words(ro, 'documentStart.untitled'));
    const fields = [...ui.querySelectorAll(`[aria-label="${words(ro, 'document.block.insertFieldLabel')}"] option`)].map((o) => o.textContent);
    assert.ok(fields.includes(words(ro, 'documentStart.field.siteName')), fields.join(' | '));
    openMenu(buttonOf(ui, words(ro, 'document.addBlock.button')));
    assert.deepEqual(englishIn(document.body), [], 'the blocks');
    const table = [...document.body.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.trim() === words(ro, 'document.addBlock.table'));
    assert.ok(table, 'a table can be added');
    click(table);
    await documentPreviewReady();
    const names = [...ui.querySelectorAll('[data-table-block-editor] option')].map((o) => o.textContent);
    assert.ok(names.includes(words(ro, 'lists.preset.doorSchedule.name')), names.join(' | '));
    for (let i = 0; i < 50 && !ui.textContent?.includes(words(ro, 'lists.column.class')); i++) await advance(20);
    assert.ok(ui.textContent?.includes(words(ro, 'lists.column.class')), 'the table is filled');
    assert.deepEqual(englishIn(ui), [], 'a table');
  });

  it('Drawing: its tools, before a drawing is made', () => {
    act(() => useViewerStore.setState({ drawing2DPanelVisible: true, drawing2DStatus: 'idle', drawing2D: null, drawing2DError: null } as never));
    const ui = render(<DrawingPanel />);
    assert.ok(ui.querySelector(`[aria-label="${words(ro, 'section2d.zoom.fit')}"]`));
    assert.deepEqual(englishIn(ui), []);
  });

  it('a list exports the column names it shows, and the data import reads the file as it reads the English one', async () => {
    const files: Blob[] = [];
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = ((blob: Blob) => { files.push(blob); return 'blob:list'; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    const exported = async (): Promise<string[][]> => {
      const ui = render(<ListPanel />);
      act(() => useViewerStore.getState().setPendingListDraft({
        ...LIST_PRESETS.find((d) => d.name === 'Wall Schedule')!, id: 'pereti', name: 'Export', grouping: undefined,
        columns: [
          { id: 'g', source: 'attribute', propertyName: 'GlobalId' }, { id: 'c', source: 'attribute', propertyName: 'Class' },
          { id: 's', source: 'spatial', propertyName: 'Storey' }, { id: 'x', source: 'property', psetName: 'Pset_WallCommon', propertyName: 'IsExternal' },
        ],
      } as never));
      await advance(0);
      const locale = ui.textContent?.includes(words(ro, 'lists.builder.run')) ? ro as Readonly<Record<string, TranslationValue>> : english;
      click(buttonOf(ui, words(locale, 'lists.builder.run')));
      for (let i = 0; i < 50 && !useViewerStore.getState().listResult; i++) await advance(20);
      // The house has no geometry here, so nothing of it is visible in 3D: list every object.
      const all = ui.querySelector(`[aria-label="${words(locale, 'lists.resultsTable.showingVisibleOnly')}"]`);
      assert.ok(all, 'the switch between visible and all');
      click(all);
      const trigger = ui.querySelector<HTMLElement>(`[aria-label="${words(locale, 'lists.resultsTable.exportAriaLabel')}"]`);
      assert.ok(trigger, 'the export button');
      openMenu(trigger);
      const csv = [...document.body.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.includes('CSV'));
      assert.ok(csv, 'CSV');
      files.length = 0;
      click(csv);
      await advance(0);
      assert.equal(files.length, 1, 'one file');
      const text = await files[0].text();
      cleanup();
      act(() => useViewerStore.setState({ listResult: null } as never));
      const reader = new CsvConnector(house.entities, new MutablePropertyView(house.properties, 'm'), house.strings);
      const rows = reader.parse(text);
      // What the import finds by itself: the column that names the element, and the properties it knows.
      const known = reader.autoDetectMappings(Object.keys(rows[0])).filter((m) => m.targetPset !== 'Pset_Custom').map((m) => `${m.targetPset}.${m.targetProperty}`);
      return [Object.keys(rows[0]), known, rows.map((row) => row.GlobalId)];
    };
    try {
      const [romanian, romanianKnown, romanianIds] = await exported();
      act(() => setLocale('en'));
      const [inEnglish, englishKnown, englishIds] = await exported();
      assert.deepEqual(inEnglish, ['GlobalId', 'Class', 'Storey', 'IsExternal']);
      assert.deepEqual(romanian, ['GlobalId', words(ro, 'lists.column.class'), words(ro, 'lists.builder.spatial.storey'), 'IsExternal']);
      assert.deepEqual(englishKnown, ['Pset_WallCommon.IsExternal']);
      assert.deepEqual(romanianKnown, englishKnown);
      assert.ok(romanianIds.length > 1 && romanianIds.every(Boolean));
      assert.deepEqual(romanianIds, englishIds);
    } finally {
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });
});
