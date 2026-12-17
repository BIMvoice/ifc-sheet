/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A viewport's north arrow and graphic scale bar on the sheet
 * (`SheetViewport.northArrow` / `scaleBar`). The shapes are the engine's
 * (`viewportMarks` in `@bimvoice/ifcsheet/viewport-marks`), the same call the
 * PDF and DXF writers make, so the screen and the file draw them alike; this
 * only turns them into SVG. They go on the `SITE-SYMBOLS` layer of the DXF.
 */

import type { Drawing2D, Point2D } from '@ifc-lite/drawing-2d';
import { drawnPaperBox, flattenShape, symbolsClipped } from '@bimvoice/ifcsheet';
import type { PlanOverlay } from '@/project/plan-overlays';
import type { PlanDirection } from '@bimvoice/ifcsheet/true-north';
import { siteMarks, siteObstacles, type Box, type SiteMarkSource } from '@bimvoice/ifcsheet/site-marks';
import { markArea, markBox, northDegrees, titleScaleBar, viewportMarkFlags, viewportMarks, type ViewportMarkShapes } from '@bimvoice/ifcsheet/viewport-marks';
import type { ViewTitleLayout } from '@bimvoice/ifcsheet';
import type { SheetLocale } from '@bimvoice/ifcsheet/names';
import type { ProjectView, SheetViewport } from '@/project/types';
import type { Rect } from '@/project/sheet-frame';
import { penTags } from './dxf-tags';

const STROKE_MM = 0.25;

/**
 * The marks `vp` shows in its box, or null when it shows none. `box` is the
 * viewport's box on the paper and `drawingArea` the frame above the title
 * block (`drawingAreaIn`); the marks sit in the part of the box inside it.
 */
export function viewportMarkShapes(input: {
  vp: SheetViewport; view: ProjectView | undefined; drawing: Pick<Drawing2D, 'config' | 'bounds' | 'cutPolygons'> | null;
  drawingArea: Rect; north: PlanDirection | null; locale: SheetLocale;
  /** On a site plan: what its marks keep clear of (`siteObstacles`); they are then placed by the engine's one rule (`siteMarks`, #430), as `sheetGraphic` places them. */
  site?: Pick<SiteMarkSource, 'drafts' | 'toPaper'> & { labels?: readonly Box[] };
  /** The view's title as laid out (`viewTitleLayout`) under its box: any other view's scale bar goes on its line (`titleScaleBar`), as the PDF places it. */
  title?: { box: Rect; layout: ViewTitleLayout; text: string; size: number; marks: readonly { x0: number; x1: number; y0: number; y1: number }[] };
}): ViewportMarkShapes | null {
  const flags = viewportMarkFlags(input.vp, input.view);
  const b = input.drawing?.bounds ?? null;
  const k = 1000 / input.vp.scale;
  const drawn = b ? { x: input.vp.x - ((b.max.x - b.min.x) * k) / 2, y: input.vp.y - ((b.max.y - b.min.y) * k) / 2, w: (b.max.x - b.min.x) * k, h: (b.max.y - b.min.y) * k } : null;
  const box = markBox(input.vp, drawn);
  const area = box ? markArea(box, input.drawingArea) : null;
  if (!area || !input.drawing || !(flags.northArrow || flags.scaleBar)) return null;
  const arrowDegrees = flags.northArrow ? northDegrees(input.drawing.config.plane, input.north) : null;
  if (input.site && box) {
    const obstacles = siteObstacles({ polygons: input.drawing.cutPolygons, viewId: input.vp.viewId, locale: input.locale, ...input.site });
    return siteMarks({ box, drawingArea: input.drawingArea, scale: input.vp.scale, arrowDegrees, bar: flags.scaleBar, locale: input.locale, obstacles });
  }
  const marks = viewportMarks({ area, scale: input.vp.scale, bar: false, locale: input.locale, arrowDegrees });
  const bar = flags.scaleBar && input.title ? titleScaleBar({ ...input.title, title: input.title.layout, scale: input.vp.scale, locale: input.locale }) : null;
  return bar ? { strokes: [...marks.strokes, ...bar.shapes.strokes], solids: [...marks.solids, ...bar.shapes.solids], texts: [...marks.texts, ...bar.shapes.texts] } : marks;
}

const run = (pts: readonly { x: number; y: number }[]): string => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');

export function ViewportMarks({ shapes }: { shapes: ViewportMarkShapes }) {
  return (
    <g data-viewport-marks="true" {...penTags('SITE-SYMBOLS', STROKE_MM)}>
      {shapes.solids.map((pts, i) => <path key={`s${i}`} data-dxf-fill="solid" d={`${run(pts)} Z`} fill="#000" stroke="none" />)}
      {shapes.strokes.map((pts, i) => <path key={`l${i}`} d={run(pts)} fill="none" stroke="#000" strokeWidth={STROKE_MM} strokeLinejoin="round" />)}
      {shapes.texts.map((t, i) => (
        <text key={`t${i}`} x={t.at.x} y={t.at.y} fontSize={t.size} textAnchor={t.align === 'center' ? 'middle' : 'start'} fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#000">{t.text}</text>
      ))}
    </g>
  );
}

/**
 * The box a viewport's title stands under: what its drawing prints, left with it, not the corner of the frame (`drawnPaperBox`, the engine's one
 * measure, so the PDF places the title the same way). A plan's door and window symbols count as they print: whole, or cut at the frame.
 */
export function viewportTitleBox(input: { drawing: Pick<Drawing2D, 'cutPolygons' | 'lines'> | null; view: ProjectView | undefined; overlays: readonly PlanOverlay[]; frame: Rect; toPaper: (p: Point2D) => Point2D }): Rect {
  const { drawing, frame } = input;
  if (!drawing) return frame;
  const cut = (p: Point2D): Point2D => ({ x: Math.min(Math.max(p.x, frame.x), frame.x + frame.w), y: Math.min(Math.max(p.y, frame.y), frame.y + frame.h) });
  const clipped = symbolsClipped(input.view);
  const symbols = input.overlays.filter((o) => o.layer === 'SYMBOLS').flatMap((o) => o.shapes.map((s) => {
    const f = flattenShape(s);
    return (f.closed ? [...f.pts, f.pts[0]] : f.pts).map((p) => { const q = input.toPaper(p); return clipped ? cut(q) : q; });
  }));
  return drawnPaperBox(drawing, input.toPaper, frame, symbols) ?? frame;
}
