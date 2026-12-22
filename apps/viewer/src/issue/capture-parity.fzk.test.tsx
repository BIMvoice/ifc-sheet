/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The two ways the issue draws a sheet's paper give the same SVG text (`CaptureOptions.paper`): `react`, one
 * transition, and `sliced`, its heavy values worked out between renders and its pens' path data kept out of the page
 * and put back in the text (`capture-sliced.ts`).
 *
 * The set is AC20-FZK-Haus's default set, annotated (dimensions, level marks, room tags), with a schedule of every
 * kind, the urban indicators, a legend, a revision cloud on a plan and one on a sheet, a sheet note, and a 3D view
 * printed as a picture. Every sheet's text is compared whole, character by character.
 *
 * What is normalised, and nothing else: the ids React generates (`useId`: a clip path's id and its `url(#…)`), which
 * count up across the page and so differ between any two drawings of the same sheet, whichever way it is drawn. Each
 * is replaced by its order of first appearance in the text. Attribute order, whitespace and numbers are compared as
 * written.
 *
 * Each way styles and pens from cold (the drawings are given as new objects before each), so neither reads what the
 * other worked out. Two more cases: a paper whose line work cannot be put back in the text is drawn again React's way
 * and reads the same, and a Cancel in the middle of a value's steps stops there and keeps nothing half made.
 *
 * Not on this set, so not compared here: road drawings, a site plan with its key plan, pictures and DXF linework under
 * a view, a colour scheme's hatch and coloured surfaces.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { annotateSet } from '@/annotate-set/annotate-set';
import { ALL_CHOICES } from '@/annotate-set/choices';
import { addBoqArticle, updateBoqArticle } from '@/boq/boq-actions';
import { PEN_DATA_ATTRIBUTE, PenData } from '@/components/viewer/sheets/paper-capture';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory } from '@/drafting/draft-store';
import { addListScheduleToSet } from '@/joinery/list-schedule-actions';
import { addLegend, placeLegend } from '@/legend/legend-actions';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { addScheduleToSet, startDrawingSet } from '@/project/drawing-set-actions';
import { modelLevels } from '@/project/model-levels';
import { addProjectView, resetProject, syncProjectWithModels, useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from '@/project/view-drawings';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { cloudDraft } from '@/whatchanged/cloud';
import { captureSheets } from './capture.js';

/** The text with React's generated ids (`:r1:`, `«r1»`, `_r_1_`, by React version) each replaced by its order of first appearance. */
function withoutGeneratedIds(text: string): string {
  const seen = new Map<string, string>();
  return text.replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, (id) => {
    if (!seen.has(id)) seen.set(id, `generated-id-${seen.size}`);
    return seen.get(id)!;
  });
}

/** Where two texts first differ, with what stands around it in each; null when they are the same. */
function firstDifference(a: string, b: string): string | null {
  if (a === b) return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const around = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 120), i + 120));
  return `at character ${i} (lengths ${a.length} and ${b.length})\n  sliced: ${around(a)}\n  react:  ${around(b)}`;
}

/** The same drawings as new objects: nothing worked out for them is held (the memos are per drawing object), so whoever draws next styles and pens from cold. */
function drawingsFromCold(): void {
  useViewDrawings.setState((s) => ({ byView: Object.fromEntries(Object.entries(s.byView).map(([id, e]) => [id, e.drawing ? { ...e, drawing: { ...e.drawing } } : e])) }));
}

/** A holder whose path data cannot be put back in the text: the capture must draw the paper again with it in the page. */
class NeverRestored extends PenData {
  override restoredIn(): string | null {
    return null;
  }
}

/** What a capture leaves in the page when it has cleaned up after itself: no paper, and the body's children as they were (its host is one while it draws). */
const inPage = (): [papers: number, children: number] => [document.querySelectorAll('svg[data-sheet-id]').length, document.body.children.length];

describe('a sheet drawn in slices is the sheet drawn by React, on AC20-FZK-Haus', { skip: planModelMissing(FZK_HAUS) }, () => {
  let model: LoadedPlanModel;
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  });
  after(() => publishDrawingRuntime(null));

  /** The annotated set with its schedules, legend, clouds, note and picture. */
  async function layOutTheSet(): Promise<void> {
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
    // A cloud on the first plan and one on its sheet, a note on that sheet, and a 3D view printed as a picture on it.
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

  it('every sheet of the annotated set, with its schedules, legend, clouds, note and picture, has the same SVG text either way', async () => {
    await layOutTheSet();
    // Once first, so whatever drawing a sheet settles in the project (a sheet of plans sized to its plans) is settled before the two are compared.
    assert.deepEqual((await captureSheets(useProjectStore.getState().sheets)).failed, []);
    // The slices have their work to do.
    drawingsFromCold();
    const sheets = useProjectStore.getState().sheets;
    const how = new Map<string, { passes: number; later: Record<string, number>; pens: number }>();
    const sliced = await captureSheets(sheets, { paper: 'sliced', onSliced: (sheet, h) => how.set(sheet.id, h) });
    // And React its own: it would otherwise read the styled drawings the slices made, and compare them with themselves.
    drawingsFromCold();
    const react = await captureSheets(sheets, { paper: 'react' });
    const settled = useProjectStore.getState().sheets === sheets ? '' : ' (the project\'s sheets changed while the two were drawn: the difference may be theirs)';
    assert.deepEqual([sliced.failed, react.failed], [[], []]);
    assert.ok(sheets.length >= 12, `a set with its schedules: ${sheets.map((s) => s.number).join(', ')}`);

    const different: string[] = [];
    for (const sheet of sheets) {
      const a = sliced.svgs.get(sheet.id);
      const b = react.svgs.get(sheet.id);
      assert.ok(a && b, `${sheet.number} was drawn both ways`);
      assert.ok(!a.includes(PEN_DATA_ATTRIBUTE), `${sheet.number}: every pen's path data is back in the text`);
      const difference = firstDifference(withoutGeneratedIds(a), withoutGeneratedIds(b));
      if (difference) different.push(`${sheet.number} ${sheet.name}: ${difference}`);
    }
    assert.deepEqual(different, [], `${different.length} of ${sheets.length} sheets differ${settled}`);

    // The slices did the work, not a paper that happened to be drawn the old way: every sheet reported, and a sheet
    // with a drawing had it penned between two renders (and styled, unless another sheet had styled the same view at
    // the same scale) and its path data kept out of the page.
    assert.equal(how.size, sheets.length, 'every sheet was drawn in slices');
    const withDrawing = sheets.filter((s) => (s.viewports ?? []).some((vp) => useViewDrawings.getState().byView[vp.viewId]?.drawing));
    assert.ok(withDrawing.length >= 3, `sheets with a drawing: ${withDrawing.map((s) => s.number).join(', ')}`);
    assert.ok(withDrawing.some((s) => (how.get(s.id)?.later.style ?? 0) > 0), 'a drawing was styled between two renders');
    for (const sheet of withDrawing) {
      const h = how.get(sheet.id)!;
      assert.ok((h.later.pens ?? 0) > 0 && h.pens > 0 && h.passes >= 3, `${sheet.number}: ${JSON.stringify(h)}`);
      const d = [...(sliced.svgs.get(sheet.id) ?? '').matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].map((m) => m[1].length);
      assert.ok(d.some((n) => n > 100), `${sheet.number}: its line work is in the text`);
    }
  });

  /** A sheet with a drawing, drawn once so what it settles in the project is settled; read again, since settling may replace it. */
  async function settledSheetWithDrawing(): Promise<ProjectSheet> {
    await layOutTheSet();
    const has = (s: ProjectSheet) => (s.viewports ?? []).some((vp) => useViewDrawings.getState().byView[vp.viewId]?.drawing);
    const first = useProjectStore.getState().sheets.find(has)!;
    assert.deepEqual((await captureSheets([first])).failed, []);
    return useProjectStore.getState().sheets.find((s) => s.id === first.id)!;
  }

  it('a paper whose line work cannot be put back in the text is drawn again the React way, and reads the same', async () => {
    const sheet = await settledSheetWithDrawing();
    drawingsFromCold();
    const before = inPage();
    const how: { passes: number; pens: number }[] = [];
    const sliced = await captureSheets([sheet], { paper: 'sliced', slices: { pens: () => new NeverRestored() }, onSliced: (_, h) => how.push(h) });
    assert.deepEqual(inPage(), [0, before[1]], 'nothing of the capture is left in the page');
    drawingsFromCold();
    const react = await captureSheets([sheet], { paper: 'react' });
    assert.deepEqual([sliced.failed, react.failed, sliced.cancelled], [[], [], false]);
    // It was drawn in slices first, and none of its path data was put back from outside the page.
    assert.equal(how.length, 1);
    assert.ok(how[0].passes >= 3 && how[0].pens === 0, JSON.stringify(how[0]));
    const a = sliced.svgs.get(sheet.id);
    const b = react.svgs.get(sheet.id);
    assert.ok(a && b, `${sheet.number} was drawn both ways`);
    assert.ok(!a.includes(PEN_DATA_ATTRIBUTE), 'no mark is left in the text');
    assert.ok([...a.matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].some((m) => m[1].length > 100), 'its line work is in the text');
    assert.equal(firstDifference(withoutGeneratedIds(a), withoutGeneratedIds(b)), null);
  });

  it('a Cancel in the middle of a value\'s steps stops the issue there: no text for the sheet, nothing left in the page, nothing half made kept', async () => {
    const sheet = await settledSheetWithDrawing();
    const other = useProjectStore.getState().sheets.find((s) => s.id !== sheet.id)!;
    drawingsFromCold();
    const before = inPage();
    const stop = new AbortController();
    const steps: string[] = [];
    // Stopped at the first step of the first pens: after a styled drawing was worked out, inside the next value on the queue.
    const stopped = await captureSheets([sheet, other], {
      paper: 'sliced', signal: stop.signal,
      slices: { step: (label) => { steps.push(label); if (label === 'pens') stop.abort(); } },
    });
    assert.equal(stopped.cancelled, true);
    assert.deepEqual([[...stopped.svgs.keys()], stopped.failed], [[], []], 'the sheet has no text and is not reported as failed; the next is not started');
    assert.ok(steps.includes('style'), 'a value before it on the queue was worked out');
    assert.equal(steps.filter((l) => l === 'pens').length, 1, 'the pens went no further than the step the Cancel came at');
    assert.deepEqual(inPage(), [0, before[1]], 'the paper and its host are out of the page');
    // The pens stopped half way were not kept: the same drawings, drawn again, have them worked out from their first step,
    // and the drawing styled before the Cancel is found (it was whole).
    const again: string[] = [];
    const whole = await captureSheets([sheet], { paper: 'sliced', slices: { step: (label) => void again.push(label) } });
    assert.deepEqual([whole.failed, whole.cancelled], [[], false]);
    assert.ok(again.filter((l) => l === 'pens').length > 1, `the pens were worked out again: ${again.join(' ')}`);
    assert.ok(!whole.svgs.get(sheet.id)!.includes(PEN_DATA_ATTRIBUTE));
  });

  it('a set issued as DXF is drawn by React whatever is asked, and its DXF is written', async () => {
    await layOutTheSet();
    const sheet = useProjectStore.getState().sheets.find((s) => (s.viewports ?? []).some((vp) => useViewDrawings.getState().byView[vp.viewId]?.drawing))!;
    let slicedSheets = 0;
    const out = await captureSheets([sheet], { dxf: true, paper: 'sliced', onSliced: () => { slicedSheets++; } });
    assert.deepEqual(out.failed, []);
    assert.equal(slicedSheets, 0, 'the DXF reads the paper in the page: it is not drawn in slices');
    assert.ok((out.dxfs.get(sheet.id)?.length ?? 0) > 0 || (out.dxfViews.get(sheet.id)?.length ?? 0) > 0, 'the sheet has its DXF');
    assert.ok(!out.svgs.get(sheet.id)!.includes(PEN_DATA_ATTRIBUTE));
  });
});
