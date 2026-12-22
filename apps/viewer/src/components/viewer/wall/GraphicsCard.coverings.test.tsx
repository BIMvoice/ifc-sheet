/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Coverings row of the Graphics list (#960): IfcCovering is a category of its own, listed before Other elements; hiding it hides
 * IfcCovering from that drawing and nothing else; it saves, undoes, resets to the template and goes into a saved template like the rows
 * around it; and hiding only Other elements does not hide the coverings after save and reopen.
 */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenClassesOf, readGraphics, resolveViewGraphics } from '@bimvoice/ifcsheet';
import { cleanup, click, render } from '@/test/render.js';
import { openSection } from '@/test/open-section.js';
import { clearDraftHistory, undoDrafts } from '@/drafting/draft-store';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { resetViewOverrides, saveViewAsTemplate } from '@/project/view-template-actions';
import { setLocale } from '@/i18n/registry';
import { resetSectionChoices } from './card-section-state';
import { GraphicsCard } from './GraphicsCard';

const bounds = { min: { x: 100, y: 0, z: 200 }, max: { x: 112, y: 6, z: 210 } };
const state = () => useProjectStore.getState();

beforeEach(() => {
  resetProject();
  resetSectionChoices();
  clearDraftHistory();
  syncProjectWithModels([{ key: 'm', name: 'm' }], [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 3 }]);
  startDrawingSet(null, bounds);
  clearDraftHistory();
});
afterEach(() => {
  cleanup();
  act(() => setLocale('en'));
});

function Card({ viewId }: { viewId: string }) {
  const view = useProjectStore((s) => s.views.find((v) => v.id === viewId))!;
  const sheet = useProjectStore((s) => s.sheets.find((x) => x.viewports?.some((vp) => vp.viewId === viewId)))!;
  return <GraphicsCard sheet={sheet} slot={sheet.viewports!.find((vp) => vp.viewId === viewId)!} view={view} />;
}
const plan = () => state().views.find((v) => v.kind === 'plan')!;
const mount = () => {
  const ui = render(<Card viewId={plan().id} />);
  openSection(ui, 'Graphics');
  return ui;
};
const checkbox = (ui: ParentNode, label: string) => ui.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const hiddenIn = (viewId: string): Set<string> => {
  const view = state().views.find((v) => v.id === viewId)!;
  return hiddenClassesOf(resolveViewGraphics(view, state().viewTemplates));
};

describe('Coverings in the Graphics list (#960)', () => {
  it('lists Coverings before Other elements, and hiding it hides IfcCovering from this drawing and from nothing else', () => {
    const ui = mount();
    const labels = [...ui.querySelectorAll('input[aria-label^="Show "]')].map((i) => i.getAttribute('aria-label'));
    assert.ok(labels.includes('Show Coverings'), labels.join());
    assert.ok(labels.indexOf('Show Coverings') < labels.indexOf('Show Other elements'));
    const others = state().views.filter((v) => v.id !== plan().id);
    const before = others.map((v) => [...hiddenIn(v.id)]);
    click(checkbox(ui, 'Show Coverings'));
    assert.deepEqual([...hiddenIn(plan().id)], ['IFCCOVERING']);
    assert.deepEqual(others.map((v) => [...hiddenIn(v.id)]), before);
  });

  it('hiding Other elements alone leaves the coverings drawn, after the project is saved and read again', () => {
    const ui = mount();
    click(checkbox(ui, 'Show Other elements'));
    const saved = JSON.parse(JSON.stringify(plan().graphics)) as Record<string, unknown>;
    const reopened = hiddenClassesOf(readGraphics(saved));
    assert.ok(reopened.has('IFCPLATE') && reopened.has('IFCBUILDINGELEMENTPROXY'));
    assert.ok(!reopened.has('IFCCOVERING'));
    // The empty mark is not an override the list shows.
    assert.equal(ui.querySelectorAll('[aria-label="Set on this drawing, not by its template"]').length, 1);
  });

  it('is one undo step, resets to the template, and goes into a saved template', () => {
    const ui = mount();
    click(checkbox(ui, 'Show Coverings'));
    assert.equal(hiddenIn(plan().id).has('IFCCOVERING'), true);
    act(() => { undoDrafts(); });
    assert.equal(hiddenIn(plan().id).has('IFCCOVERING'), false);
    click(checkbox(ui, 'Show Coverings'));
    const id = saveViewAsTemplate(plan().id, 'No coverings')!;
    assert.equal((state().viewTemplates ?? []).find((t) => t.id === id)?.graphics.categories?.coverings?.visible, false);
    assert.equal(hiddenIn(plan().id).has('IFCCOVERING'), true);
    resetViewOverrides(plan().id);
    assert.equal(hiddenIn(plan().id).has('IFCCOVERING'), true, 'the template still hides them');
  });
});

describe('foundations: a category and pen of their own, in the Graphics list', () => {
  it('lists Foundations before Other elements, and hiding it hides IfcFooting and IfcPile and nothing else', () => {
    const ui = mount();
    const labels = [...ui.querySelectorAll('input[aria-label^="Show "]')].map((i) => i.getAttribute('aria-label'));
    assert.ok(labels.includes('Show Foundations'), labels.join());
    assert.ok(labels.indexOf('Show Foundations') < labels.indexOf('Show Other elements'));
    click(checkbox(ui, 'Show Foundations'));
    assert.deepEqual([...hiddenIn(plan().id)].sort(), ['IFCFOOTING', 'IFCPILE']);
  });
});
