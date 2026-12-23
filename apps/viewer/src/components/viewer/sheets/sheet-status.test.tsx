/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The status printed on every sheet: chosen in the issue form (a usual one, or one's own words), taken back by one undo, in the
 * sheet's SVG and DXF where the engine's layout puts it, in the interface's language, and nothing on a sheet of a project without one.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { sheetStatusLayout } from '@bimvoice/ifcsheet';
import { blur, cleanup, render, type } from '@/test/render.js';
import { registerLocale, setLocale } from '@/i18n/registry';
import ro from '@/i18n/locales/ro';
import { redoDrafts, undoDrafts } from '@/drafting/draft-store';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { buildWallCommands } from '../commandPaletteCommandsWall';
import { setPanel, useWallNav } from '../wall/wall-nav';
import { IssueForm } from './IssueForm';
import { WALL_SKIN } from './set-skin';
import { sheetDxf } from './sheet-dxf';
import { sheetSvgText } from './sheet-export';
import { SheetPaper } from './SheetPaper';

const SHEETS: ProjectSheet[] = (['A-101', 'A-102'] as const).map((number, i) => ({ id: `s${i}`, number, autoNumber: false, name: number, createdAt: i, paper: 'A3', orientation: 'landscape', viewports: [] }));

/** The issue form over the project's two sheets, as the Wall shows them. */
function mount() {
  const ui = render(
    <div>
      {SHEETS.map((sheet) => <SheetPaper key={sheet.id} sheet={sheet} projectName="House" layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} content={() => ({ view: undefined, drawing: null, drafts: [] })} />)}
      <IssueForm skin={WALL_SKIN} />
    </div>,
  );
  const svgs = [...ui.querySelectorAll<SVGSVGElement>('svg[data-sheet-id]')];
  assert.equal(svgs.length, SHEETS.length);
  return {
    svgs,
    printed: () => svgs.map((svg) => svg.querySelector('[data-sheet-status]')?.textContent ?? null),
    select: ui.querySelector<HTMLSelectElement>('#sheet-status')!,
    own: () => ui.querySelector<HTMLInputElement>('input[aria-label="Status text"]'),
  };
}
const change = (select: HTMLSelectElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
});
const status = () => useProjectStore.getState().sheetStatus;

beforeEach(() => { registerLocale('ro', ro); resetProject(); useProjectStore.setState({ name: 'House', sheets: SHEETS }); });
afterEach(() => { cleanup(); act(() => setLocale('en')); resetProject(); });

describe('the status on every sheet', () => {
  it('is on no sheet until one is chosen; then on all of them, and one undo takes it back', () => {
    const ui = mount();
    assert.equal(ui.select.value, '');
    assert.deepEqual(ui.printed(), [null, null]);
    change(ui.select, 'tender');
    assert.equal(status(), 'For tender');
    assert.equal(useProjectStore.getState().dirty, true);
    assert.deepEqual(ui.printed(), ['For tender', 'For tender']);
    act(() => undoDrafts());
    assert.deepEqual([status(), ui.select.value, ...ui.printed()], [undefined, '', null, null]);
    act(() => redoDrafts());
    assert.deepEqual([ui.select.value, ...ui.printed()], ['tender', 'For tender', 'For tender']);
    change(ui.select, '');
    assert.equal('sheetStatus' in JSON.parse(JSON.stringify(useProjectStore.getState())), false, 'none is stored as absent');
  });

  it('takes one\'s own words when the field is left, and shows them again', () => {
    const ui = mount();
    assert.equal(ui.own(), null);
    change(ui.select, 'own');
    const input = ui.own()!;
    type(input, '  Issued for   costing ');
    assert.equal(status(), undefined, 'not while it is typed');
    blur(input);
    assert.equal(status(), 'Issued for costing');
    assert.deepEqual(ui.printed(), ['Issued for costing', 'Issued for costing']);
    assert.equal(ui.select.value, 'own');
    assert.equal(ui.own()!.value, 'Issued for costing');
    change(ui.select, '');
    assert.deepEqual([status(), ui.own()], [undefined, null]);
  });

  it('goes out in the SVG and the DXF of the sheet, where the engine puts it', () => {
    const ui = mount();
    change(ui.select, 'construction');
    const { box, lines } = sheetStatusLayout(SHEETS[0], 'For construction')!;
    const rect = ui.svgs[0].querySelector('[data-sheet-status] rect')!;
    assert.deepEqual(['x', 'y', 'width', 'height'].map((a) => Number(rect.getAttribute(a))), [box!.x, box!.y, box!.w, box!.h]);
    assert.equal(Number(ui.svgs[0].querySelector('[data-sheet-status] text')!.getAttribute('y')), lines[0].at.y);
    assert.match(sheetSvgText(ui.svgs[0], SHEETS[0]), /For construction/);
    assert.match(new TextDecoder().decode(sheetDxf(ui.svgs[0], SHEETS[0])), /For construction/);
  });

  it('is stored in the words the person chose, in Romanian too', () => {
    act(() => setLocale('ro'));
    const ui = mount();
    change(ui.select, 'tender');
    assert.equal(status(), 'Pentru licitație');
    assert.deepEqual(ui.printed(), ['Pentru licitație', 'Pentru licitație']);
  });

  it('has a palette row, found by the words of a status, that opens the issue panel', () => {
    const row = buildWallCommands(SHEETS).find((c) => c.label === 'Status on every sheet');
    assert.ok(row);
    assert.match(row.keywords, /tender/);
    act(() => row.action());
    assert.equal(useWallNav.getState().panel, 'issue');
    act(() => setPanel(null));
  });
});
