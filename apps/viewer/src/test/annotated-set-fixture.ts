/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A loaded model's default set, annotated and with its drawings in hand, for the tests that compare the ways the issue
 * draws a sheet's paper (`issue/capture-text.*.test.tsx`), and what those tests compare texts with.
 */

import assert from 'node:assert/strict';
import { annotateSet } from '@/annotate-set/annotate-set';
import { ALL_CHOICES } from '@/annotate-set/choices';
import { addBoqArticle, updateBoqArticle } from '@/boq/boq-actions';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory } from '@/drafting/draft-store';
import { addListScheduleToSet } from '@/joinery/list-schedule-actions';
import { addLegend, placeLegend } from '@/legend/legend-actions';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { addScheduleToSet, startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { addProjectView, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { cloudDraft } from '@/whatchanged/cloud';
import type { LoadedPlanModel } from './discipline-plan-fixture';

/** The text with React's generated ids (`:r1:`, `«r1»`, `_r_1_`, by React version) each replaced by its order of first appearance. */
export function withoutGeneratedIds(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, (id) => {
    if (!seen.has(id)) seen.set(id, `generated-id-${seen.size}`);
    return seen.get(id)!;
  });
}

/** Where two texts first differ, with what stands around it in each; null when they are the same. */
export function firstDifference(a: string, b: string, names: [string, string] = ['text', 'react']): string | null {
  if (a === b) return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const around = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 120), i + 120));
  return `at character ${i} (lengths ${a.length} and ${b.length})\n  ${names[0]}: ${around(a)}\n  ${names[1]}: ${around(b)}`;
}

/** The same drawings as new objects: nothing worked out for them is held (the memos are per drawing object), so whoever draws next styles and pens from cold. */
export function drawingsFromCold(): void {
  useViewDrawings.setState((s) => ({ byView: Object.fromEntries(Object.entries(s.byView).map(([id, e]) => [id, e.drawing ? { ...e, drawing: { ...e.drawing } } : e])) }));
}

/** What a capture leaves in the page when it has cleaned up after itself: no paper, and the body's children as they were. */
export const inPage = (): [papers: number, children: number] => [document.querySelectorAll('svg[data-sheet-id]').length, document.body.children.length];

/** Whether the sheet shows a view whose drawing is in hand. */
export const hasDrawing = (sheet: ProjectSheet): boolean => (sheet.viewports ?? []).some((vp) => useViewDrawings.getState().byView[vp.viewId]?.drawing);

/**
 * Lays out the loaded model's default set with every drawing made, and annotates it (dimensions, level marks, tags).
 * `extras`: also a schedule of every kind, a legend, a revision cloud on a plan and one on its sheet, a sheet note and
 * a 3D view printed as a picture.
 */
export async function layOutAnnotatedSet(model: LoadedPlanModel, extras: boolean): Promise<void> {
  resetProject();
  clearDraftHistory();
  useViewDrawings.setState({ byView: {} });
  syncProjectWithModels([{ key: 'm', name: 'm' }], modelLevels('m'));
  const meshes = [...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []);
  const { models, geometryResult } = useViewerStore.getState();
  const extent = setExtent(useProjectStore.getState().levels, meshes, mergedSectionBounds(models, geometryResult)).extent;
  assert.ok(startDrawingSet(meshes, extent), 'the Wall lays out a set');
  for (const view of useProjectStore.getState().views) {
    if (view.kind === '3d') continue;
    const drawing = await model.planOf(view);
    useViewDrawings.setState((s) => ({ byView: { ...s.byView, [view.id]: { ...EMPTY_VIEW_DRAWING, drawing, status: 'ready' } } }));
  }
  await annotateSet({ choices: ALL_CHOICES, mode: 'undoable' });
  if (!extras) return;
  const article = addBoqArticle('m2');
  updateBoqArticle(article, { code: 'W1', description: 'Walls', quantity: 'NetSideArea', factor: 1.5, waste: 5, filter: { classes: ['IfcWallStandardCase'] } });
  addListScheduleToSet('Walls by type', {
    filter: { classes: ['IfcWallStandardCase'] }, groupBy: ['type'], sum: ['area'],
    columns: [{ id: 'type', source: 'attribute', propertyName: 'Type' }, { id: 'area', source: 'quantity', psetName: 'BaseQuantities', propertyName: 'NetSideArea' }],
  });
  for (const kind of ['door', 'window', 'rooms', 'finishes', 'materials', 'types', 'boq', 'urban'] as const) addScheduleToSet(kind, `Schedule ${kind}`);
  const first = useProjectStore.getState().views[0].id;
  const sample = (id: string) => ({ id: `sample-${id}`, viewId: first, layerId: '0', shape: { type: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, params: { atype: id } }) as never;
  useProjectStore.setState((s) => ({
    annotationTypes: [{ id: 'dim', name: 'Dimension', tool: 'dimlinear' }, { id: 'lvl', name: 'Level', tool: 'level' }],
    drafts: [...s.drafts, sample('dim'), sample('lvl')],
  }));
  const legend = addLegend('Legend', { categories: ['annotations'], scope: 'project' });
  const labels = { heading: { materials: '', annotations: '', symbols: '', layers: '', colours: '' }, continued: (h: string) => h, tool: (t: string) => t, membrane: '', sampleText: 'Text' } as never;
  assert.ok(placeLegend(useProjectStore.getState().sheets[0].id, legend, labels), 'a legend is placed on the first sheet');
  const plan = useProjectStore.getState().views.find((v) => v.kind === 'plan')!;
  const sheet = useProjectStore.getState().sheets.find((s) => (s.viewports ?? []).some((vp) => vp.viewId === plan.id))!;
  const picture = addProjectView({ kind: '3d', name: 'Street view', viewpoint: null, projection: 'perspective' });
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  useProjectStore.setState((s) => ({
    drafts: [...s.drafts, cloudDraft(plan.id, { x0: 1, y0: 1, x1: 4, y1: 3 }, 0.1, { revision: 'whatchanged' }), cloudDraft(sheet.id, { x0: 20, y0: 20, x1: 60, y1: 50 }, 1, { revision: 'whatchanged' })],
    views: s.views.map((v) => (v.id === picture ? { ...v, raster: { href: pixel, widthPx: 1, heightPx: 1, widthMm: 40, heightMm: 30 } } : v)),
    sheets: s.sheets.map((o) => (o.id === sheet.id ? { ...o, notes: ['Format A2: the drawing does not fit A3 at 1:50.'], viewports: [...(o.viewports ?? []), { id: 'vp-picture', viewId: picture, x: 60, y: 60, scale: 100, width: 40, height: 30 }] } as ProjectSheet : o)),
  }));
}
