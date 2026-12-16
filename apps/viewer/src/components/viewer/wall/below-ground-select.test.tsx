/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What an elevation draws below its ground line, chosen on the drawing's Graphics section and on a view template. */

import '@/test/setup-dom.js';
import { act } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBelowGround, resolveViewGraphics } from '@bimvoice/ifcsheet';
import { cleanup, render } from '@/test/render.js';
import { openSection } from '@/test/open-section.js';
import { clearDraftHistory } from '@/drafting/draft-store';
import { resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import { startDrawingSet } from '@/project/drawing-set-actions';
import { saveViewAsTemplate, setTemplateBelowGround } from '@/project/view-template-actions';
import { resetSectionChoices } from './card-section-state';
import { GraphicsCard } from './GraphicsCard';

const bounds = { min: { x: 100, y: 0, z: 200 }, max: { x: 112, y: 6, z: 210 } };
const state = () => useProjectStore.getState();
const elevation = () => state().views.find((v) => v.kind === 'elevation' && state().sheets.some((s) => s.viewports?.some((vp) => vp.viewId === v.id)))!;
const own = (id: string) => state().views.find((v) => v.id === id)!.graphics?.belowGround;
const effective = (id: string) => resolveBelowGround(resolveViewGraphics(state().views.find((v) => v.id === id), state().viewTemplates));

function Card({ viewId }: { viewId: string }) {
  const view = useProjectStore((s) => s.views.find((v) => v.id === viewId))!;
  const sheet = useProjectStore((s) => s.sheets.find((x) => x.viewports?.some((vp) => vp.viewId === viewId)))!;
  return <GraphicsCard sheet={sheet} slot={sheet.viewports!.find((vp) => vp.viewId === viewId)!} view={view} />;
}
function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!;
  act(() => { setter.call(select, value); select.dispatchEvent(new window.Event('change', { bubbles: true })); });
}
const select = (ui: ParentNode) => {
  const found = ui.querySelector<HTMLSelectElement>('select[aria-label="Below the ground"]');
  assert.ok(found, 'a select labelled "Below the ground"');
  return found;
};

let viewId = '';
beforeEach(() => {
  resetProject();
  resetSectionChoices();
  clearDraftHistory();
  syncProjectWithModels([{ key: 'm', name: 'm' }], [{ name: 'Ground Floor', elevation: 0 }, { name: 'Level 1', elevation: 3 }]);
  startDrawingSet(null, bounds);
  viewId = elevation().id;
  clearDraftHistory();
});
afterEach(cleanup);

describe('the below-ground choice of an elevation', () => {
  it('starts on the outline; Nothing is kept on the view, the outline again takes it away', () => {
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    assert.equal(select(ui).value, 'outline');
    choose(select(ui), 'none');
    assert.equal(own(viewId), 'none');
    assert.equal(select(ui).value, 'none');
    choose(select(ui), 'outline');
    assert.equal(own(viewId), undefined);
    assert.equal(state().views.find((v) => v.id === viewId)!.graphics, undefined, 'back to the default: nothing is kept');
  });

  it('follows a template that says every hidden line, and a view choosing the outline then keeps that as its own word', () => {
    const id = saveViewAsTemplate(viewId, 'Facades')!;
    setTemplateBelowGround(id, 'all');
    assert.equal(effective(viewId), 'all');
    const ui = render(<Card viewId={viewId} />);
    openSection(ui, 'Graphics');
    assert.equal(select(ui).value, 'all');
    choose(select(ui), 'outline');
    assert.equal(own(viewId), 'outline');
    assert.equal(effective(viewId), 'outline');
    choose(select(ui), 'all');
    assert.equal(own(viewId), undefined, 'equal to the template: no override');
    setTemplateBelowGround(id, 'outline');
    assert.equal('belowGround' in state().viewTemplates!.find((t) => t.id === id)!.graphics, false, 'the default is not stored in a template');
  });
});
