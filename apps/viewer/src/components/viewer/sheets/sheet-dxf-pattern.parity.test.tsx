/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A cut face hatched with a pattern in the sheet's DXF (DXF audit, material patterns): the app's writer (`viewportPens`, the pen drawn
 * as the sheet draws it, `svgToDxf`) and the engine's (`sheetGraphicToDxf`, from a pen that carries the same face and pattern) write
 * the same HATCH, group code for group code, on paper and in model units. The pattern's strokes, which draw it on the sheet, are in
 * neither file.
 */

import '@/test/setup-dom.js';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Fragment } from 'react';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DxfUnits } from '@bimvoice/ifcsheet/dxf';
import { sheetGraphicToDxf, type SheetGraphic } from '@bimvoice/ifcsheet/headless';
import { HATCH_UNIT_M } from '@/drafting/annotation';
import { drawingToScreen, type SectionAxisName } from '@/drafting/frame';
import { findPattern } from '@/drafting/hatch/library';
import { resetProject } from '@/project/project-store';
import { cleanup, render } from '@/test/render.js';
import { penTags } from './dxf-tags';
import { dxfIgnore, SchemeHatchDxf } from './SchemeHatchDxf';
import { svgToDxf } from './sheet-dxf';
import { viewportPens } from './viewport-pens';

/** A wall cut 2 m by 0.5 m, and a second one with a hole, in a view whose walls are hatched BRICKCUT2 at half size. */
const WALL = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0.5 }, { x: 0, y: 0.5 }];
const RING = { outer: [{ x: 3, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 2 }, { x: 3, y: 2 }], holes: [[{ x: 3.5, y: 0.5 }, { x: 4.5, y: 0.5 }, { x: 4.5, y: 1.5 }, { x: 3.5, y: 1.5 }]] };
const drawing = {
  cutPolygons: [
    { polygon: { outer: WALL, holes: [] }, entityId: 1, ifcType: 'IfcWall', modelIndex: 0, isCut: true },
    { polygon: RING, entityId: 2, ifcType: 'IfcWall', modelIndex: 0, isCut: true },
  ],
  lines: [],
} as unknown as Drawing2D;
const SCALE = 0.5;
const graphics = { categories: { walls: { cutHatch: 'BRICKCUT2', hatchScale: SCALE } } };
/** A 1:50 viewport whose drawing's origin is at paper (100, 150): 20 mm of paper per metre. */
const T = { scale: 20, x: 100, y: 150 };

/** The HATCH entities of a DXF, each as its group codes but its handle (code 5), which counts the entities written before it. */
function hatchesOf(dxf: string): string[][] {
  const l = dxf.split(/\r?\n/).map((v) => v.trim());
  const start = l.findIndex((v, i) => v === 'ENTITIES' && l[i - 1] === '2');
  const out: string[][] = [];
  let current: string[] | null = null;
  for (let i = start + 1; i + 1 < l.length; i += 2) {
    if (l[i] === '0') {
      current = l[i + 1] === 'HATCH' ? [] : null;
      if (current) out.push(current);
      if (l[i + 1] === 'ENDSEC') break;
    } else if (current && l[i] !== '5') current.push(`${l[i]}=${l[i + 1]}`);
  }
  return out;
}
/** How many entities of `type` the file's ENTITIES section holds. */
const count = (dxf: string, type: string) => dxf.slice(dxf.indexOf('\nENTITIES\n')).split(/\r?\n/).filter((v, i, all) => v.trim() === type && all[i - 1]?.trim() === '0').length;
const value = (hatch: readonly string[], code: string) => hatch.find((c) => c.startsWith(`${code}=`))?.slice(code.length + 1);

describe('a cut face\'s pattern hatch: the app and the engine write the same HATCH', () => {
  // happy-dom has no layout: every element's screen matrix is the identity, so the sheet's millimetres are the file's.
  const proto = SVGElement.prototype as unknown as { getScreenCTM?: () => DOMMatrix };
  const own = Object.getOwnPropertyDescriptor(proto, 'getScreenCTM');
  beforeEach(() => {
    resetProject();
    proto.getScreenCTM = () => new DOMMatrix();
  });
  afterEach(() => {
    cleanup();
    if (own) Object.defineProperty(proto, 'getScreenCTM', own);
    else delete proto.getScreenCTM;
  });

  // A plan (its y down the paper, so the pattern is mirrored as the sheet shows it), a front view and a side view (its x the other way).
  for (const axis of ['down', 'front', 'side'] as const satisfies readonly SectionAxisName[]) {
    const at = (p: { x: number; y: number }) => drawingToScreen(p, T, axis);
    const hatchPens = () => viewportPens(drawing, graphics, T, axis, []).filter((p) => p.layer === 'HATCH');

    /** The app's file: the hatch pens as the sheet draws them (the strokes, and what `SchemeHatchDxf` adds for the DXF), in a viewport. */
    const app = (units: DxfUnits): string => {
      const ui = render(
        <svg viewBox="0 0 420 297">
          <g data-viewport-id="vp" data-dxf-frame={`${T.x} ${T.y} ${T.scale}`}>
            {hatchPens().map((p, i) => (
              <Fragment key={i}>
                <path {...penTags(p.layer, p.width, false, p.stroke ?? '#000000', p)} {...dxfIgnore(p)} d={p.d} fill="none" stroke={p.stroke ?? 'none'} strokeWidth={p.width} />
                <SchemeHatchDxf pen={p} />
              </Fragment>
            ))}
          </g>
        </svg>,
      );
      return new TextDecoder('latin1').decode(svgToDxf(ui.querySelector('svg') as unknown as SVGSVGElement, 297, 'parity', 1, [], units));
    };

    /** The engine's file: one hatch pen that carries the two faces with their pattern, as `materialPens` makes it. */
    const engine = (units: DxfUnits): string => {
      const [pen] = hatchPens();
      const unit = SCALE * HATCH_UNIT_M;
      const axes = { o: at({ x: 0, y: 0 }), x: at({ x: unit, y: 0 }), y: at({ x: 0, y: unit }) };
      const pattern = findPattern('BRICKCUT2')!;
      const sheet: SheetGraphic = {
        sheetId: 's', number: 'A-101', name: 'Plan', paper: { w: 420, h: 297 }, frame: [], fills: [], cut: [], lines: [],
        pens: [{
          layer: 'HATCH', stroke: '#000000', width: pen.width, fill: null, regions: [], frame: { x: T.x, y: T.y, s: T.scale }, viewId: 'v',
          runs: [[at({ x: 0, y: 0 }), at({ x: 0.5, y: 0.5 })]],
          // The one run is a stroke of the first face's pattern.
          patterns: [{ pattern, loops: [WALL.map(at)], axes, strokes: { from: 0, count: 1 } }, { pattern, loops: [RING.outer.map(at), ...RING.holes.map((h) => h.map(at))], axes, strokes: { from: 1, count: 0 } }],
        }],
        symbols: { strokes: [], solids: [] }, marks: [], texts: [], images: [], underlays: [], viewports: [],
      };
      return new TextDecoder('latin1').decode(sheetGraphicToDxf(sheet, { units }));
    };

    it(`${axis}: a face with no ring of three points is no region of the pen, so it hides no stroke and writes no HATCH`, () => {
      const sliver = { polygon: { outer: [{ x: 6, y: 0 }, { x: 7, y: 0 }], holes: [] }, entityId: 3, ifcType: 'IfcWall', modelIndex: 0, isCut: true };
      const withSliver = { ...drawing, cutPolygons: [...drawing.cutPolygons, sliver] } as unknown as Drawing2D;
      const pens = viewportPens(withSliver, graphics, T, axis, []).filter((p) => p.layer === 'HATCH');
      assert.deepEqual(pens.map((p) => p.patterns?.map((h) => [h.name, h.regions])), [[['BRICKCUT2', [1, 2]]]]);
    });

    for (const units of ['paper', 'model', 'model-mm'] as const) {
      it(`${axis}, ${units}: one HATCH per face with the same boundary and the same pattern lines, and no stroke`, () => {
        const [pen, ...others] = hatchPens();
        assert.equal(others.length, 0, 'one hatch pen');
        assert.ok(pen.d.length > 100, 'the sheet draws the pattern as strokes');
        assert.deepEqual(pen.patterns?.map((h) => [h.name, h.regions]), [['BRICKCUT2', [1, 2]]], 'and carries the two faces, the second with its hole');
        const fromApp = app(units), fromEngine = engine(units);
        const a = hatchesOf(fromApp), e = hatchesOf(fromEngine);
        assert.equal(a.length, 2, 'the app writes one HATCH per face');
        assert.deepEqual(a, e);
        // A pattern named after the hatch (type 1, as ever), its two line families in the file, two boundary paths for the face with a hole.
        assert.deepEqual(a.map((h) => [value(h, '2'), value(h, '76'), value(h, '78'), value(h, '91')]), [['BRICKCUT2', '1', '2', '1'], ['BRICKCUT2', '1', '2', '2']]);
        // The pattern at its printed size: half a pattern unit a tenth of a metre, at 1:50 a paper millimetre.
        assert.equal(Number(value(a[0], '41')), { paper: 1, model: 0.05, 'model-mm': 50 }[units]);
        // The strokes that draw the pattern on the sheet are not in the app's file.
        assert.equal(count(fromApp, 'LINE') + count(fromApp, 'LWPOLYLINE'), 0);
      });
    }
  }
});
