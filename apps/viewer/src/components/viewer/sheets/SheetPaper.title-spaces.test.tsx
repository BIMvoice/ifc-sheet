/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A view's title keeps the two spaces between its name and its scale. SVG runs spaces together unless the text says to keep
 * them, so "North 1  1:50" read "North 1 1:50" on screen and in the PDF made from it.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { SheetPaper } from './SheetPaper';
import { useSheetContent } from './useSheetContent';

const plan = { id: 'p', kind: 'plan', name: 'North 1', createdAt: 0, level: { name: 'L0', elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 } as ProjectView;
const sheet: ProjectSheet = {
  id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A3', orientation: 'landscape',
  viewports: [{ id: 'vp', viewId: 'p', x: 200, y: 140, scale: 50, width: 100, height: 80, center: { x: 0, y: 0 } }],
};

function Sheet() {
  const s = useProjectStore((st) => st.sheets[0]);
  const { content } = useSheetContent(s);
  return <SheetPaper sheet={s} projectName="P" content={content} layers={[]} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />;
}

beforeEach(() => {
  resetProject();
  useProjectStore.setState({ views: [plan], sheets: [sheet] });
});
afterEach(() => cleanup());

describe('the spaces of a view title on a sheet', () => {
  it('are kept, so the scale stands apart from the name', () => {
    const ui = render(<Sheet />);
    const title = [...ui.querySelectorAll('text[data-dxf-layer="VIEWPORT-LABELS"]')].find((t) => t.textContent?.includes('North 1'));
    assert.equal(title?.textContent, 'North 1  1:50');
    assert.equal(title?.getAttribute('xml:space'), 'preserve');
  });
});
