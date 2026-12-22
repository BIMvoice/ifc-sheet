/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet is not drawn again when another view's drawing moves on: it read every view's entry for its progress overlays, so
 * each progress tick of any view redrew every sheet on screen, about 800 times each on the Wall of a large model (28 sheets) while its views were cut
 * (2026-12-18), the paper's overlays worked out again each time. Its own views still show their progress.
 */
import '@/test/setup-dom.js';
import { installLayout } from '@/test/dom-layout.js';
installLayout();
import { act, Profiler } from 'react';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, render } from '@/test/render.js';
import { resetProject, useProjectStore } from '@/project/project-store';
import { patchViewDrawing, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet, ProjectView, SheetViewport } from '@/project/types';
import { WallSheet } from './WallSheet.js';

const view = (id: string, name: string): ProjectView => ({ id, kind: 'plan', name, createdAt: 0, level: { name, elevation: 0, storeyGlobalIds: [] }, cutHeight: 1.2 });
const vp: SheetViewport = { id: 'vp', viewId: 'p', x: 150, y: 150, scale: 50, width: 0, height: 0, center: null };
const sheet: ProjectSheet = { id: 's', number: 'A-101', name: 'Plans', createdAt: 0, paper: 'A2', orientation: 'landscape', viewports: [vp] };

beforeEach(() => {
  resetProject();
  useViewDrawings.setState({ byView: {} });
  useProjectStore.setState({ views: [view('p', 'Ground'), view('q', 'First')], sheets: [sheet] });
});
afterEach(() => cleanup());

describe('a sheet on the Wall', () => {
  it('is not drawn again while a view it does not show is being cut', () => {
    const commits: string[] = [];
    render(<Profiler id="sheet" onRender={(_id, phase) => commits.push(phase)}><WallSheet sheet={sheet} width={1000} /></Profiler>);
    const before = commits.length;
    for (let p = 0; p <= 100; p += 10) act(() => patchViewDrawing('q', { status: 'generating', progress: p, phase: 'Cutting' }));
    act(() => patchViewDrawing('q', { status: 'ready' }));
    assert.equal(commits.length - before, 0, `the sheet committed ${commits.length - before} times for another view's progress`);
  });

  it('still shows the progress of its own view', () => {
    const ui = render(<WallSheet sheet={sheet} width={1000} />);
    act(() => patchViewDrawing('p', { status: 'generating', progress: 40, phase: 'Cutting' }));
    assert.match(ui.querySelector('[data-viewport-overlay="vp"]')?.textContent ?? '', /Cutting 40%/);
    act(() => patchViewDrawing('p', { status: 'generating', progress: 70, phase: 'Cutting' }));
    assert.match(ui.querySelector('[data-viewport-overlay="vp"]')?.textContent ?? '', /Cutting 70%/);
  });
});
