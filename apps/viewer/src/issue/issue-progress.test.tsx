/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A running issue says where it is and can be stopped, by the real issue: the set of a large model (28 sheets) took five minutes in the app with
 * nothing on screen but a disabled button (2026-12-18). Each sheet is reported as it is drawn, then the files; stopped
 * between two sheets, nothing is built and nothing is recorded.
 */
import '@/test/setup-dom.js';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { addProjectView, resetProject, useProjectStore } from '@/project/project-store';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import type { ProjectSheet } from '@/project/types';
import { runIssue, type IssueProgress } from './run.js';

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

function project(): string[] {
  resetProject();
  const views = ['One', 'Two', 'Three'].map((name) => addProjectView({ kind: 'plan', name, level: { name: 'L0', elevation: 0 }, cutHeight: 1.2, scale: 100 } as never));
  useViewDrawings.setState({ byView: Object.fromEntries(views.map((v) => [v, { ...EMPTY_VIEW_DRAWING, drawing: DRAWING, status: 'ready' }])) });
  useProjectStore.setState({ name: 'Casa', titleBlock: { project: 'Casa', date: '1999-01-01' }, sheets: [sheet('s1', 'A-101', 'Ground', views[0]), sheet('s2', 'A-102', 'Second', views[1]), sheet('s3', 'A-201', 'Roof', views[2])] });
  return views;
}

beforeEach(project);

const said = (p: IssueProgress) => (p.stage === 'sheet' ? `${p.place}/${p.total} ${p.number}` : 'files');

describe('a running issue', () => {
  it('reports each sheet as it is drawn, in order, then the files', async () => {
    const seen: string[] = [];
    const result = await runIssue({ format: 'svg', name: 'Issue 1', listFirst: false, onProgress: (p) => seen.push(said(p)) });
    assert.deepEqual(seen, ['1/3 A-101', '2/3 A-102', '3/3 A-201', 'files']);
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.done');
  });

  it('stopped while sheet 2 is drawn, builds nothing and records nothing', async () => {
    const control = new AbortController();
    const seen: string[] = [];
    const result = await runIssue({ format: 'pdf', name: 'Issue 1', listFirst: false, signal: control.signal, onProgress: (p) => { seen.push(said(p)); if (p.stage === 'sheet' && p.place === 2) control.abort(); } });
    assert.deepEqual(seen, ['1/3 A-101', '2/3 A-102'], 'no sheet after the one being drawn, and no files');
    assert.equal(result.pdf, null);
    assert.equal(result.zip, null);
    assert.equal(result.lines.at(-1)?.key, 'issue.msg.cancelled');
    assert.equal(useProjectStore.getState().issues?.length ?? 0, 0, 'no issue is recorded');
  });
});
