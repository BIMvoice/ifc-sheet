/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A phone in Romanian: the "Hierarchy" and "Panels" buttons over the 3D view, the toolbar and its menu, the start card, the card
 * shown while a model opens, the view cube, and the Section and Measure bars were in English. The real components are mounted, and nothing they
 * show or name may be the English of a key whose Romanian is different.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import type { BimContext } from '@ifc-lite/sdk';
import { MobilePanelLauncher } from '@/components/viewer/MobilePanelLauncher';
import { MobileToolbar } from '@/components/viewer/MobileToolbar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ViewportLoadingCard } from '@/components/viewer/ViewportLoadingCard';
import { ViewportOverlays } from '@/components/viewer/ViewportOverlays';
import { ViewportWelcomeCard } from '@/components/viewer/ViewportWelcomeCard';
import { setEditionForTests } from '@/edition';
import { loadPhaseLabel } from '@/lib/load-phase-label';
import { SceneOverlayRoot } from '@/components/viewport-ui/scene';
import { ViewportHud } from '@/components/viewport-ui/hud/ViewportHud';
import { ToolOverlays } from '@/components/viewer/ToolOverlays';
import { BimReactContext } from '@/sdk/BimProvider';
import { useViewerStore } from '@/store';
import { advance, cleanup, click, press, render } from '@/test/render';
import { fixtureModel, fixtureModels } from '@/test/store-fixture';
import { checkCatalogue } from './catalogue-problems';
import { en } from './en';
import ro from './locales/ro';
import { registerLocale, resolve, setLocale } from './registry';
import type { TranslationValue } from './types';

const romanian = ro as Readonly<Record<string, TranslationValue>>;
/** Every English text without a figure in it whose Romanian is another text, or missing. */
const ENGLISH = new Set(Object.entries(en as Readonly<Record<string, TranslationValue>>)
  .flatMap(([key, value]) => (typeof value === 'string' && /[A-Za-z]{2}/.test(value) && !value.includes('{') && romanian[key] !== value ? [value.trim()] : [])));
/** A word that is the Romanian of some other key is not evidence of English ("Export", "Plan"). */
for (const value of Object.values(romanian)) if (typeof value === 'string') ENGLISH.delete(value.trim());

/** What a person reads or a screen reader says in `root`: each text, accessible name, title and image text. */
function said(root: ParentNode): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.tagName === 'STYLE') continue;
    for (const node of el.childNodes) if (node.nodeType === 3 && node.textContent?.trim()) out.push(node.textContent.trim());
    for (const name of ['aria-label', 'title', 'alt']) if (el.getAttribute(name)?.trim()) out.push(el.getAttribute(name)!.trim());
  }
  return out;
}
const englishIn = (root: ParentNode): string[] => said(root).filter((text) => ENGLISH.has(text));

const initial = useViewerStore.getState();
beforeEach(() => {
  setEditionForTests('docs');
  registerLocale('ro', checkCatalogue(ro).catalogue);
  act(() => setLocale('ro'));
});
afterEach(() => {
  cleanup();
  act(() => { setLocale('en'); useViewerStore.setState(initial); });
  setEditionForTests(null);
});

describe('a phone in Romanian', () => {
  it('the floating buttons and the panel list', () => {
    const ui = render(<MobilePanelLauncher bottomInset={0} />);
    const buttons = [...ui.querySelectorAll('button')];
    assert.deepEqual(buttons.map((b) => b.textContent?.trim()), ['Ierarhie', 'Proprietăți', 'Panouri']);
    assert.deepEqual(buttons.map((b) => b.getAttribute('aria-label')), ['Deschide panoul Ierarhie', 'Deschide panoul Proprietăți', 'Panouri: deschide lista de panouri']);
    click(buttons[2]);
    assert.ok(ui.querySelectorAll('li').length > 3, 'the list of panels is open');
    assert.deepEqual(englishIn(ui), []);
  });

  it('the toolbar and its menu', async () => {
    act(() => useViewerStore.setState({ ...fixtureModels(fixtureModel('model', { idOffset: 0 })), loading: false, selectedEntityId: 1 }));
    const ui = render(<BimReactContext.Provider value={{} as BimContext}><MobileToolbar /></BimReactContext.Provider>);
    const more = ui.querySelector<HTMLElement>('[data-command-disclosure="mobile:more"]')!;
    assert.equal(more.getAttribute('aria-label'), 'Mai multe acțiuni');
    press(more, 'ArrowDown');
    await advance(10);
    const menu = document.querySelector('[data-mobile-command-menu]');
    assert.ok(menu, 'the menu is open');
    assert.ok(said(menu).includes('Încadrează selecția'), said(menu).join(' | '));
    assert.deepEqual(englishIn(document.body), []);
  });

  for (const supported of [true, false]) {
    it(`the start card, ${supported ? 'with' : 'without'} WebGPU`, () => {
      const ui = render(
        <ViewportWelcomeCard webgpu={{ supported, checking: false }} onOpenClick={() => undefined} onStartBlank={() => undefined} recentFiles={[]} loadFile={() => Promise.resolve()} />,
      );
      assert.ok(said(ui).includes('Încarcă proiectul demonstrativ'));
      assert.deepEqual(englishIn(ui), []);
    });
  }

  it('the view cube, the zoom buttons and the storey count over the model', () => {
    act(() => useViewerStore.setState({ ...fixtureModels(fixtureModel('model', { idOffset: 0 })), isMobile: true, loading: false }));
    const ui = render(<TooltipProvider><ViewportOverlays /></TooltipProvider>);
    for (const word of ['FAȚĂ', 'SPATE', 'SUS', 'JOS', 'DREAPTA', 'STÂNGA', 'Mărește']) assert.ok(said(ui).includes(word), `${word}: ${said(ui).join(' | ')}`);
    assert.deepEqual(englishIn(ui), []);
  });

  for (const [tool, word] of [['section', 'Secționează'], ['measure', 'Polilinie']] as const) {
    it(`the bar and the hint of the ${tool} tool`, () => {
      act(() => useViewerStore.setState({ ...fixtureModels(fixtureModel('model', { idOffset: 0 })), activeTool: tool }));
      const ui = render(<><ViewportHud /><SceneOverlayRoot><ToolOverlays /></SceneOverlayRoot></>);
      assert.ok(said(ui).includes(word), said(ui).join(' | '));
      assert.deepEqual(englishIn(ui), []);
    });
  }

  it('the card shown while a model opens says what it does, counted as Romanian counts', () => {
    const phase = (name: string): string => {
      act(() => useViewerStore.setState({ loading: true, loadingFileName: 'casa.ifc', progress: { phase: name, percent: 40 }, metadataProgress: null, geometryProgress: null, activeLoadCanceller: () => undefined }));
      cleanup();
      const ui = render(<ViewportLoadingCard />);
      assert.deepEqual(englishIn(ui), []);
      return ui.textContent ?? '';
    };
    assert.match(phase('Loading file'), /Se încarcă casa\.ifc.*Se citește fișierul · 40%.*Anulează/);
    assert.match(phase('Processing geometry (1 meshes)'), /\(1 corp\)/);
    assert.match(phase('Processing geometry (12 meshes)'), /\(12 corpuri\)/);
    assert.match(phase('Rendering geometry (120 meshes)'), /Se afișează geometria \(120 de corpuri\)/);
  });
});

describe('the loader\'s own words', () => {
  it('read in English as they did, and unknown ones are left as they are', () => {
    act(() => setLocale('en'));
    for (const phase of ['Loading file', 'Checking cache', 'Starting geometry streaming', 'Processing geometry', 'Processing geometry (12 meshes)', 'Rendering geometry (12 meshes)', 'Streaming LAS', 'Parsing GLB', 'Complete', 'Something new']) {
      assert.equal(loadPhaseLabel(phase, resolve), phase);
    }
  });
});
