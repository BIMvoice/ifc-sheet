/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * #975, #976, #1018: `ifcsheet build --project` prints a dimension style's arc leaders and extension lines of a set length as the app's sheet
 * draws them, and both DXF writers store the arc leader as one ARC. On AC20-FZK-Haus the Wall lays out its set; the Standard dimension style
 * gets arc leaders and 2 mm extension lines, and two dimensions with their figures moved off their lines are drawn on A-101's plan, the second
 * overriding the leader with none. Then:
 *   - every corner of what the app's sheet strokes for the two dimensions (the arc's points among them) is a corner of a path in the PDF;
 *   - the app's DXF and the command line's each hold one ARC on the dimensions' layer, for the first dimension only, of the same radius.
 * The engine's own side, without the app, is `packages/ifcsheet/src/dimension-leaders.test.ts`.
 */

import '@/test/setup-dom.js';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXIT, run } from '@bimvoice/ifcsheet/cli';
import { setExtent } from '@/draft-set/body';
import { clearDraftHistory, commitDrafts, newDraft } from '@/drafting/draft-store';
import { DEFAULT_DIM_STYLE } from '@/drafting/styles';
import { captureSheets } from '@/issue/capture';
import { publishDrawingRuntime } from '@/lib/drawing/drawing-runtime';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { useViewerStore } from '@/store';
import { FZK_HAUS, loadPlanModel, planModelMissing, type LoadedPlanModel } from '@/test/discipline-plan-fixture';
import { addLayer } from './drafting-standards';
import { startDrawingSet } from './drawing-set-actions';
import { modelLevels } from './model-levels';
import { projectDocument, resetProject, syncProjectWithModels, useProjectStore } from './project-store';
import { serializeProject } from './project-file';
import { EMPTY_VIEW_DRAWING, useViewDrawings } from './view-drawings';

const MM_PER_PT = 25.4 / 72;
const TOLERANCE = 0.3;
const WASM = new URL('../../../../packages/wasm/pkg/ifc-lite_bg.wasm', import.meta.url);
const skip = planModelMissing(FZK_HAUS) || (existsSync(WASM) ? false : 'the wasm bundle is not built: run `pnpm build:wasm:fetch`');

interface Corner { x: number; y: number }

/** Every point of the paths `root` strokes (paper mm; the sheet writes M and L with absolute points). */
function svgCorners(root: Element): Corner[] {
  return [...root.querySelectorAll('path')].flatMap((p) => [...(p.getAttribute('d') ?? '').matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) })));
}

/** The sheet's transform of a draft group to the paper: the translates of its ancestors (a viewport's room is translated, not turned). */
function offsetOf(el: Element): Corner {
  let x = 0, y = 0;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const m = (e.getAttribute('transform') ?? '').match(/translate\(([-\d.]+)[ ,]+([-\d.]+)\)/);
    if (m) { x += Number(m[1]); y += Number(m[2]); }
  }
  return { x, y };
}

/** Every point of every path the PDF's page draws (paper mm from the top left). */
async function pdfCorners(bytes: Uint8Array, pageIndex: number): Promise<Corner[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const pdf = await task.promise;
  try {
    const page = await pdf.getPage(pageIndex + 1);
    const height = page.view[3] * MM_PER_PT;
    const { fnArray, argsArray } = await page.getOperatorList();
    const corners: Corner[] = [];
    fnArray.forEach((fn, j) => {
      if (fn !== pdfjs.OPS.constructPath) return;
      const ops = Array.from(argsArray[j][1][0] as ArrayLike<number>);
      const takes = [2, 2, 6, 4, 0];
      for (let k = 0; k < ops.length; k += 1 + takes[ops[k]]) {
        for (let m = 1; m <= takes[ops[k]]; m += 2) corners.push({ x: ops[k + m] * MM_PER_PT, y: height - ops[k + m + 1] * MM_PER_PT });
      }
    });
    return corners;
  } finally {
    await task.destroy();
  }
}

/** The ARC entities of a DXF text on `layer`: their radius. */
function arcsOn(dxf: string, layer: string): number[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const start = lines.findIndex((l, i) => l === 'ENTITIES' && lines[i - 1] === '2');
  const out: number[] = [];
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i] !== '0') continue;
    if (lines[i + 1] === 'ENDSEC') break;
    if (lines[i + 1] !== 'ARC') continue;
    const e = new Map<string, string>();
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) if (!e.has(lines[j])) e.set(lines[j], lines[j + 1]);
    if (e.get('8') === layer) out.push(Number(e.get('40')));
  }
  return out;
}

describe('ifcsheet build --project prints a style\'s arc leaders and set-length extension lines as the app draws them (#975, #976, #1018)', { skip }, () => {
  let model: LoadedPlanModel;
  const dir = skip ? '' : mkdtempSync(join(tmpdir(), 'dim-leaders-'));
  before(async () => {
    model = await loadPlanModel(FZK_HAUS);
    const geometryResult = [...useViewerStore.getState().models.values()][0].geometryResult;
    publishDrawingRuntime({ geometryResult, sourceCoordinateInfo: undefined, generateDrawing: async () => {}, isRegenerating: false });
  });
  after(() => {
    publishDrawingRuntime(null);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  // happy-dom has no layout: the DXF walker gets the identity for a screen CTM and the stroke an element's attributes give (as
  // `sheet-dxf-cli.parity.fzk.test.tsx`). The identity leaves out the room's translate, which moves an arc but keeps its radius.
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const ownCtm = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  const realStyle = window.getComputedStyle.bind(window);
  before(() => {
    proto.getScreenCTM = () => new DOMMatrix();
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => new Proxy(realStyle(el, pseudo), {
      get: (target, key) => (key === 'stroke' || key === 'fill' ? target[key] || el.getAttribute(key) || '' : Reflect.get(target, key) instanceof Function ? Reflect.get(target, key).bind(target) : Reflect.get(target, key)),
    })) as typeof window.getComputedStyle;
  });
  after(() => {
    window.getComputedStyle = realStyle;
    if (ownCtm) Object.defineProperty(proto, 'getScreenCTM', ownCtm); else delete proto.getScreenCTM;
  });

  it('the PDF strokes every corner the sheet draws, and both DXFs hold the one arc leader', async () => {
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
    const sheet = useProjectStore.getState().sheets.find((s) => s.number === 'A-101')!;
    const vp = sheet.viewports!.find((v) => useProjectStore.getState().views.find((w) => w.id === v.viewId)?.kind === 'plan')!;
    assert.ok(vp.center, 'A-101 prints a plan that keeps its centre');
    const c = vp.center;

    // The Standard style: arc leaders, extension lines 2 mm from the dimension line. Two moved figures on a layer of their own.
    useProjectStore.setState((s) => ({ dimStyles: (s.dimStyles ?? [DEFAULT_DIM_STYLE]).map((d) => (d.id === 'standard' ? { ...d, figureLeader: 'arc' as const, extMode: 'fixed' as const, extLength: 2 } : d)) }));
    const layerId = addLayer('A-ANNO-DIMS');
    const moved = (dy: number) => ({ type: 'dimension' as const, variant: 'aligned' as const, a: { x: c.x - 2, y: c.y + dy }, b: { x: c.x - 1.6, y: c.y + dy }, at: { x: c.x - 1.8, y: c.y + dy + 1 }, height: 0.25, textAt: { x: c.x - 1.4, y: c.y + dy + 2.2 } });
    commitDrafts([
      ...useProjectStore.getState().drafts,
      newDraft(vp.viewId, layerId, moved(-3)),
      newDraft(vp.viewId, layerId, moved(-1), { 'o.figureLeader': 'none' }),
    ]);

    const captured = await captureSheets([sheet], { dxf: true });
    assert.deepEqual(captured.failed, []);
    const out = mkdtempSync(join(dir, 'run-'));
    const file = join(out, 'p.ifclite-project.json');
    writeFileSync(file, serializeProject(projectDocument()));
    const err: string[] = [];
    const code = await run(['build', FZK_HAUS, '--project', file, '--out', join(out, 'set.pdf'), '--dxf', join(out, 'dxf')], { stdout: () => undefined, stderr: (t) => void err.push(t) });
    assert.equal(code, EXIT.ok, err.join(''));

    // The sheet's two dimensions: the plan room's two draft groups on their layer, in the order they were drawn.
    const svg = new DOMParser().parseFromString(captured.svgs.get(sheet.id) ?? '', 'image/svg+xml').documentElement;
    const room = svg.querySelector(`[data-viewport-id="${vp.id}"] > g`)!;
    const ours = [...room.children].filter((g) => g.getAttribute('data-dxf-layer') === 'A-ANNO-DIMS');
    assert.equal(ours.length, 2, 'the sheet draws the two dimensions on their layer');
    const [first, second] = ours;
    assert.equal(first.querySelectorAll('path[data-dxf-arc="true"]').length, 1, 'the first dimension carries the style\'s arc leader');
    assert.equal(second.querySelectorAll('path[data-dxf-arc="true"]').length, 0, 'the second overrides it with none');

    const sheets = useProjectStore.getState().sheets;
    const paths = await pdfCorners(new Uint8Array(readFileSync(join(out, 'set.pdf'))), sheets.findIndex((s) => s.id === sheet.id));
    for (const [what, group] of [['the arc-led dimension', first], ['the dimension without a leader', second]] as const) {
      const shift = offsetOf(group);
      const corners = svgCorners(group).map((p) => ({ x: p.x + shift.x, y: p.y + shift.y }));
      assert.ok(corners.length >= 6, `${what}: the sheet strokes its lines`);
      for (const q of corners) {
        const off = Math.min(...paths.map((p) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))));
        assert.ok(off < TOLERANCE, `${what}: a corner at (${q.x.toFixed(2)}, ${q.y.toFixed(2)}) is ${off.toFixed(2)} mm from the nearest path point of the PDF`);
      }
    }

    const app = arcsOn(Buffer.from(captured.dxfs.get(sheet.id) ?? []).toString('latin1'), 'A-ANNO-DIMS');
    const cli = arcsOn(readFileSync(join(out, 'dxf', 'A-101.dxf')).toString('latin1'), 'A-ANNO-DIMS');
    assert.equal(cli.length, 1, 'the command line writes the arc leader as one ARC');
    assert.equal(app.length, 1, 'the app writes the arc leader as one ARC');
    assert.ok(Math.abs(app[0] - cli[0]) < 0.01, `of the same radius (app ${app[0]} mm, command line ${cli[0]} mm)`);
  });
});
