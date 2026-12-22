/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Cancel in the issue form while the PDF is being written. The form runs the real issue; the PDF step is held at its
 * font fetch, the person presses Cancel, and the fetch is let go. Nothing is downloaded, no issue is recorded, the
 * progress line goes, the buttons are back, and what is said is that the issue was cancelled.
 */
import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jspdf from 'jspdf';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { cleanup, click, render, waitFor } from '@/test/render.js';
import { clearDownloads, downloadedNames } from '@/test/download-capture';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { IssueForm } from './IssueForm';
import { WALL_SKIN } from './set-skin';

declare global { interface Window { jspdf?: unknown } }

const vp = (id: string, viewId: string) => ({ id, viewId, x: 100, y: 100, scale: 100, width: 150, height: 60, center: null });
const sheet = (id: string, number: string, name: string, viewId: string): ProjectSheet =>
  ({ id, number, name, createdAt: 0, paper: 'A3', orientation: 'landscape', viewports: [vp(`p-${id}`, viewId)] }) as unknown as ProjectSheet;

const WALL = [{ x: -2, y: -0.15 }, { x: 2, y: -0.15 }, { x: 2, y: 0.15 }, { x: -2, y: 0.15 }];
const DRAWING = {
  config: { plane: { axis: 'y', position: 1.2, flipped: false }, projectionDepth: 10, includeHiddenLines: true, creaseAngle: 30, scale: 100 },
  lines: WALL.map((a, i) => ({ line: { start: a, end: WALL[(i + 1) % 4] }, category: 'cut', visibility: 'visible', entityId: 7, ifcType: 'IfcWall', modelIndex: 0, depth: 0 })),
  cutPolygons: [{ polygon: { outer: WALL, holes: [] }, entityId: 7, ifcType: 'IfcWall', modelIndex: 0, isCut: true }],
  projectionPolygons: [],
  bounds: { min: { x: -2, y: -0.15 }, max: { x: 2, y: 0.15 } },
  stats: { cutLineCount: 4, projectionLineCount: 0, hiddenLineCount: 0, silhouetteLineCount: 0, polygonCount: 1, totalTriangles: 0, processingTimeMs: 0 },
} as unknown as Drawing2D;

const loadFont = (url: string) => new Uint8Array(readFileSync(new URL(`../../../../public${url}`, import.meta.url)));
const realFetch = globalThis.fetch;

/** The PDF step's font fetch, held until `release()`: while it is held the issue is inside its PDF step. */
function heldFonts() {
  let asked = 0;
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  globalThis.fetch = (async (url: unknown) => {
    asked++;
    await held;
    return new Response(loadFont(String(url)) as BodyInit, { status: 200 });
  }) as typeof fetch;
  return { asked: () => asked, release };
}

beforeEach(() => {
  resetProject();
  clearDownloads();
  const views = ['One', 'Two'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({ name: 'Casa', sheets: [sheet('s1', 'A-101', 'Ground', views[0]), sheet('s2', 'A-102', 'Second', views[1])] });
  window.jspdf = jspdf;
});
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  resetProject();
  useViewDrawings.setState({ byView: {} });
});

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === text);
const FORMATS = ['Issue as PDF', 'SVG, zipped', 'DXF, zipped', 'Hand over (ZIP)'];

describe('Cancel in the issue form while the PDF is written', () => {
  it('saves nothing, records nothing, and leaves the form as it was before the issue', async () => {
    const fonts = heldFonts();
    const root = render(<IssueForm skin={WALL_SKIN} />);
    click(button(root, 'Issue as PDF')!);
    await waitFor(() => fonts.asked() > 0 && (root.textContent ?? '').includes('Writing the files…'), 'the issue reaches its PDF step');
    assert.equal(button(root, 'Issue as PDF')!.disabled, true, 'an issue is running');
    const cancel = button(root, 'Cancel');
    assert.ok(cancel, 'Cancel is offered while the files are written');

    click(cancel);
    fonts.release();
    await waitFor(() => root.querySelector('[data-issue-progress]') === null, 'the progress line goes');

    assert.deepEqual([...downloadedNames()], [], 'no file is saved: no PDF and no drawing list');
    assert.equal(useProjectStore.getState().issues?.length ?? 0, 0, 'no issue is recorded');
    for (const label of FORMATS) assert.equal(button(root, label)?.disabled, false, `"${label}" is enabled again`);
    const text = root.textContent ?? '';
    assert.ok(text.includes('The issue was cancelled. Nothing was issued and nothing was recorded.'), text);
    assert.ok(!text.includes('Writing the files…'));
    assert.ok(!/AbortError|aborted/i.test(text), `a Cancel is not shown as an error: ${text}`);
  });

  it('issues and saves when Cancel is not pressed (the same steps, the fetch let go)', async () => {
    const fonts = heldFonts();
    const root = render(<IssueForm skin={WALL_SKIN} />);
    click(button(root, 'Issue as PDF')!);
    await waitFor(() => fonts.asked() > 0 && (root.textContent ?? '').includes('Writing the files…'), 'the issue reaches its PDF step');
    fonts.release();
    await waitFor(() => root.querySelector('[data-issue-progress]') === null, 'the issue ends');
    assert.ok(downloadedNames().some((n) => n.endsWith('.pdf')), `the PDF is saved: ${downloadedNames().join()}`);
    assert.equal(useProjectStore.getState().issues?.length, 1);
  });
});
