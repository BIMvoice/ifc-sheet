/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DXF by element, in the app: what has no element is on a layer named for what it is (the engine's `dxf-unowned-layers.ts`), from the
 * tags the app's own components put on a sheet. The engine's table is by tag, and most of its tags are written only here, in the
 * app (the revision table, a schedule, a legend, the site plan's footprint, setbacks and balance, the key plan, the grid, the contour
 * labels). Nothing else ties the two: so the components are drawn, and every pen tag they carry must have a row and be written on the
 * row's layer by the app's DXF walker (`svgToDxf`). A tag renamed or added in a component drawn here has no row and fails this file.
 *
 * Not drawn here, so not held: ROOF (`roofOverlays`) and ROAD (`corridorOverlays`) need a modelled roof and a corridor in a loaded
 * model; COLOUR, HATCH, MEMBRANE and SYMBOLS are the model drawing's pens, which the engine names (`PenLayer`).
 *
 * And the other way (review of 2026-12-22): a drafting layer a person named "Grid" or "frame", and a DXF underlay's layers HATCH and
 * ROAD, are not pens. They keep their names beside the sheet's own frame, which is on A-ANNO-TTLB-BORD.
 */

import '@/test/setup-dom.js';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import { DEFAULT_DXF_EXPORT, elementLayerRules } from '@bimvoice/ifcsheet/dxf';
import { newDraft } from '@/drafting/draft-store';
import type { DraftLayer } from '@/drafting/types';
import { CONTOUR_LABEL_LAYER } from '@/project/contour-overlay';
import { gridOverlaysOf, type ViewGridAxis } from '@/project/grid-overlay';
import { resetProject } from '@/project/project-store';
import type { ProjectSheet, ProjectView } from '@/project/types';
import { setbacks } from '@/siteplan/plot';
import { cleanup, render } from '@/test/render.js';
import { addDxfUnderlayFromText, setDxfPrintsOn } from '@/underlay/dxf-underlay-actions';
import { ScheduleGraphic } from '../joinery/ScheduleGraphic';
import { LegendGraphic } from '../legend/LegendGraphic';
import { SiteBalance } from '../siteplan/SiteBalance';
import { KeyPlanHighlight, SiteOverlay } from '../siteplan/SiteGraphics';
import { useDxfExportOptions } from './dxf-export-options';
import { OverlayPaths } from './OverlayPaths';
import { RevisionTable } from './RevisionTable';
import { sheetDxf, svgToDxf } from './sheet-dxf';
import { SheetPaper } from './SheetPaper';
import { ViewportMarks } from './ViewportMarks';

/** The element standard's rows for what has no element: a pen's tag, and the layer it is written on. */
const ROWS = new Map(elementLayerRules().flatMap((r) => (r.pen && r.source ? [[r.source, r.layer] as const] : [])));

/** Each entity of a DXF text: its type and its layer (group 8). */
function entitiesOf(dxf: string): { type: string; layer: string }[] {
  const lines = dxf.split(/\r?\n/).map((l) => l.trim());
  const start = lines.findIndex((l, i) => l === 'ENTITIES' && lines[i - 1] === '2');
  const out: { type: string; layer: string }[] = [];
  for (let i = start + 1; i + 1 < lines.length; i += 2) {
    if (lines[i] !== '0') continue;
    if (lines[i + 1] === 'ENDSEC') break;
    let layer = '';
    for (let j = i + 2; j + 1 < lines.length && lines[j] !== '0'; j += 2) if (lines[j] === '8') layer = lines[j + 1];
    out.push({ type: lines[i + 1], layer });
  }
  return out;
}
const layersOf = (dxf: string): string[] => [...new Set(entitiesOf(dxf).map((e) => e.layer))].sort();
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

/** The tags of the pens drawn in `svg` (`penTags` alone sets `data-dxf-pen`), sorted, one of each. */
const penTagsDrawn = (svg: Element): string[] => [...new Set([...svg.querySelectorAll('[data-dxf-pen]')].map((el) => el.getAttribute('data-dxf-layer') ?? ''))].sort();

describe('DXF by element in the app: what has no element, from the tags the app\'s components carry', () => {
  // happy-dom has no layout and does not map presentation attributes to computed style, which the DXF walker needs: the identity for a
  // screen CTM (only layers are read here, not places) and the stroke and fill an element's attributes give (as `sheet-dxf-cli.parity.fzk.test.tsx`).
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
  beforeEach(() => resetProject());
  afterEach(() => {
    cleanup();
    resetProject();
    useDxfExportOptions.setState({ ...DEFAULT_DXF_EXPORT });
  });

  it('the revision table, a schedule, a legend, the marks, the site plan, the key plan, the grid and the contour labels each have a row and are written on its layer', () => {
    const PLANE: SectionPlaneConfig = { axis: 'y', position: 1.2, flipped: false };
    const AXES: ViewGridAxis[] = [{ key: 'g:A', tag: 'A', a: [0, 0, 0], b: [0, 0, -5] }, { key: 'g:1', tag: '1', a: [-1, 0, -1], b: [7, 0, -1] }];
    // A 20 x 12 m footprint in a 42 x 29 m plot (as `SiteGraphics.test.tsx`), at 1:200.
    const footprint = [[{ x: 3, y: 5 }, { x: 23, y: 5 }, { x: 23, y: 17 }, { x: 3, y: 17 }]];
    const boundary = [{ x: 0, y: -4 }, { x: 42, y: -4 }, { x: 42, y: 25 }, { x: 0, y: 25 }];
    const transform = { scale: 5, x: 100, y: 100 };
    const ui = render(
      <svg viewBox="0 0 841 594" width="841" height="594">
        <RevisionTable revisions={[{ id: 'rev-a', code: 'A', date: '2026-09-01', description: 'First issue', by: 'PC' }]} block={{ x: 640, y: 520, w: 190, h: 60 }} strip={false} />
        <ScheduleGraphic x={20} y={300} layout={{ width: 60, height: 30, prims: [
          { kind: 'line', x1: 0, y1: 0, x2: 60, y2: 0, w: 0.25 },
          { kind: 'path', pts: [{ x: 5, y: 5 }, { x: 25, y: 5 }, { x: 25, y: 25 }], w: 0.18, view: 'front' },
          { kind: 'text', x: 2, y: 28, text: 'W-01', size: 2.5, anchor: 'start' },
        ] }} />
        <LegendGraphic x={120} y={300} layout={{ width: 60, height: 30, prims: [
          { kind: 'line', x1: 0, y1: 0, x2: 60, y2: 0, w: 0.35 },
          { kind: 'path', pts: [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 10 }], w: 0.13 },
          { kind: 'text', x: 20, y: 9, text: 'Concrete', size: 2.5, anchor: 'start' },
        ] }} />
        <ViewportMarks shapes={{ strokes: [[{ x: 400, y: 300 }, { x: 400, y: 320 }]], solids: [[{ x: 396, y: 320 }, { x: 404, y: 320 }, { x: 400, y: 300 }]], texts: [{ at: { x: 400, y: 296 }, text: 'N', size: 2.5, align: 'center' }] }} />
        <SiteOverlay site={{ boundary, footprint, setbacks: setbacks(footprint, boundary) }} transform={transform} axis="down" scale={200} />
        <SiteBalance x={500} y={300} />
        <KeyPlanHighlight rect={{ x: 700, y: 100, width: 40, height: 20 }} />
        <OverlayPaths
          overlays={[...gridOverlaysOf(AXES, 'plan', PLANE, 'both', 0.1), { layer: CONTOUR_LABEL_LAYER, width: 0.18, shapes: [], texts: [{ at: { x: 4, y: 4 }, text: '312.50' }] }]}
          transform={{ scale: 10, x: 500, y: 100 }} axis="down"
        />
      </svg>,
    );
    const svg = ui.querySelector('svg') as unknown as SVGSVGElement;
    assert.ok(svg, 'the components are drawn');

    // Every tag a component carries has a row: one renamed or added has none.
    const drawn = penTagsDrawn(svg);
    assert.deepEqual(drawn.filter((tag) => !ROWS.has(tag)), [], 'a pen tag the app draws has no row in the engine\'s table (dxf-unowned-layers.ts)');
    assert.deepEqual(drawn, ['CONTOUR-LABELS', 'GRID', 'KEY-PLAN', 'LEGEND', 'REVISION-TABLE', 'SCHEDULE', 'SCHEDULE-SYMBOLS', 'SITE-BALANCE', 'SITE-FOOTPRINT', 'SITE-SETBACKS', 'SITE-SYMBOLS']);

    // And the app's walker writes each on its row's layer, none on a pen's.
    const layers = layersOf(text(svgToDxf(svg, 594, 'test', 1, elementLayerRules())));
    assert.deepEqual(layers, drawn.map((tag) => ROWS.get(tag) ?? tag).sort());
    assert.deepEqual(layers.filter((l) => !/^[AC](-[A-Z0-9]{2,4})+$/.test(l)), [], 'every layer is a name of the standard');
  });

  it('every row is drawn by a component of this file, or is one of the model drawing\'s pens, the roof or the road', () => {
    // The rows the first and the last test of this file draw between them; a row added to the table says here which side draws it.
    const here = ['CONTOUR-LABELS', 'FRAME', 'GRID', 'KEY-PLAN', 'LEGEND', 'REVISION-TABLE', 'SCHEDULE', 'SCHEDULE-SYMBOLS', 'SITE-BALANCE', 'SITE-FOOTPRINT', 'SITE-SETBACKS', 'SITE-SYMBOLS', 'TITLEBLOCK', 'VIEWPORT-LABELS'];
    assert.deepEqual([...ROWS.keys()].filter((tag) => !here.includes(tag)).sort(), ['COLOUR', 'HATCH', 'MEMBRANE', 'ROAD', 'ROOF', 'SYMBOLS']);
  });

  // Review of 2026-12-22 (B1): the rows matched the tag's text alone, case ignored, so these four were renamed A-GRID, A-ANNO-TTLB-BORD,
  // A-ANNO-PATT and C-ROAD and merged with the sheet's own.
  it('drafting layers named "Grid" and "frame" and a DXF underlay\'s layers HATCH and ROAD keep their names; the sheet\'s own frame, title block and view title do not', () => {
    const line = (layer: string, x0: number, y0: number, x1: number, y1: number): string => ['0', 'LINE', '8', layer, '10', `${x0}`, '20', `${y0}`, '30', '0', '11', `${x1}`, '21', `${y1}`, '31', '0'].join('\n');
    // A consultant's DXF in millimetres (as `dxf-underlay.test.tsx`): a 4 m x 3 m outline on HATCH and one 1 m line on ROAD.
    const UNDERLAY = [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER',
      '0', 'LAYER', '2', 'HATCH', '70', '0', '62', '1', '0', 'LAYER', '2', 'ROAD', '70', '0', '62', '3', '0', 'ENDTAB', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      line('HATCH', 0, 0, 4000, 0), line('HATCH', 4000, 0, 4000, 3000), line('HATCH', 4000, 3000, 0, 3000), line('HATCH', 0, 3000, 0, 0),
      line('ROAD', 1000, 1000, 2000, 1000),
      '0', 'ENDSEC', '0', 'EOF', '',
    ].join('\n');
    const view = { id: 'plan-1', kind: 'plan', name: 'Ground floor', scale: 100 } as unknown as ProjectView;
    const sheet: ProjectSheet = { id: 'sheet-a', number: 'A-101', name: 'Plans', createdAt: 0, viewports: [{ id: 'vp-a', viewId: 'plan-1', x: 200, y: 150, scale: 100, width: 300, height: 200, center: { x: 0, y: 0 } }] };
    const layers: DraftLayer[] = [
      { id: 'layer-grid', name: 'Grid', color: '#2563eb', visible: true, locked: false },
      { id: 'layer-frame', name: 'frame', color: '#16a34a', visible: true, locked: false },
    ];
    const drafts = [
      newDraft(view.id, 'layer-grid', { type: 'line', a: { x: -3, y: 6 }, b: { x: 3, y: 6 } }),
      newDraft(view.id, 'layer-frame', { type: 'line', a: { x: -3, y: 7 }, b: { x: 3, y: 7 } }),
    ];
    const underlay = addDxfUnderlayFromText(UNDERLAY, 'survey.dxf', view.id);
    setDxfPrintsOn(underlay, sheet.id, true);

    const ui = render(<SheetPaper sheet={sheet} projectName="House" content={() => ({ view, drawing: null, drafts })} layers={layers} extraPatterns={[]} selectedViewportId={null} pxPerMm={1} />);
    const svg = ui.querySelector('svg') as unknown as SVGSVGElement;
    assert.ok(svg, 'the sheet is drawn');
    // On the sheet the names are there as the person and the file wrote them, and none of the four is a pen's.
    const tagged = (name: string) => [...svg.querySelectorAll('[data-dxf-layer]')].filter((el) => el.getAttribute('data-dxf-layer') === name);
    for (const name of ['Grid', 'frame', 'HATCH', 'ROAD']) {
      assert.ok(tagged(name).length > 0, `the sheet draws something on ${name}`);
      assert.ok(tagged(name).every((el) => !el.hasAttribute('data-dxf-pen')), `${name} is not a pen`);
    }
    assert.deepEqual(penTagsDrawn(svg).filter((tag) => !ROWS.has(tag)), [], 'the sheet\'s own pens each have a row');

    // By pen first: what each name holds when nothing is renamed.
    const byPen = entitiesOf(text(sheetDxf(svg, sheet)));
    useDxfExportOptions.setState({ layers: 'element' });
    const entities = entitiesOf(text(sheetDxf(svg, sheet)));
    const count = (list: readonly { layer: string }[], layer: string) => list.filter((e) => e.layer === layer).length;
    const on = (layer: string) => count(entities, layer);
    assert.equal(on('Grid'), 1, 'the line drafted on "Grid"');
    assert.equal(on('frame'), 1, 'the line drafted on "frame"');
    assert.ok(on('HATCH') > 0 && on('ROAD') > 0, 'the underlay\'s lines on HATCH and ROAD');
    for (const name of ['Grid', 'frame', 'HATCH', 'ROAD']) assert.equal(on(name), count(byPen, name), `${name} holds what it holds by pen`);
    assert.deepEqual([on('A-GRID'), on('A-ANNO-PATT'), on('C-ROAD')], [0, 0, 0], 'none of them joined the sheet\'s own');
    // The sheet's own pens of the same words are on the standard's layers, and only they are: the border's layer holds the frame alone.
    assert.ok(count(byPen, 'FRAME') > 0, 'by pen the frame is on FRAME');
    assert.equal(on('A-ANNO-TTLB-BORD'), count(byPen, 'FRAME'), 'the sheet\'s frame, alone on its layer');
    assert.ok(on('A-ANNO-TTLB') > 0 && on('A-ANNO-TITL') > 0, 'the title block and the view title');
    assert.deepEqual([on('FRAME'), on('TITLEBLOCK'), on('VIEWPORT-LABELS')], [0, 0, 0], 'no pen\'s layer is left for them');
  });
});
