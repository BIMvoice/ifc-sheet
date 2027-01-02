/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where a viewport puts its view on the paper, the room the layout made for the drawing and what its annotation is cut to: the app's
 * rule (`fitExtent`, `viewportBox`), so the PDF, the DXF and the app's sheet print the same annotation. A viewport that fits its content
 * grows with the view's drafts (#140), so a dimension chain or a level mark drawn beside the building prints whole; a viewport sized by
 * hand is a crop, and a detail shows its rectangle: both cut what is outside.
 */

import type { Drawing2D, Point2D } from '@ifc-lite/drawing-2d';
import type { ProjectSheet, ProjectView, SheetViewport } from './document.js';
import type { ModelExtent } from './drawing-set.js';
import { viewportAnnotations, type SheetAnnotations, type SheetStroke } from './sheet-annotations.js';
import type { Rect } from './sheet-frame.js';
import type { SheetText } from './sheet-graphic.js';
import { printedPaperBoxes, type PaperBox } from './title-clear.js';
import { viewCentre } from './view-centre.js';
import { slotOf } from './viewport-slot.js';

/**
 * Which way each drawing axis runs on the paper, by the axis the drawing is cut
 * along: a plan (`y`) keeps its second axis pointing down the paper (a point
 * further south is lower), an elevation or section (`z`, `x`) points it up; a
 * drawing looking along `x` (east and west elevations) also mirrors its first
 * axis. The sheet in the app reads the same signs (`screenSigns` in
 * `drafting/frame.ts`), so a drawing is on the sheet the way it is in the PDF.
 */
export function paperSigns(axis: 'x' | 'y' | 'z'): { kx: 1 | -1; ky: 1 | -1 } {
  return { kx: axis === 'x' ? -1 : 1, ky: axis === 'y' ? 1 : -1 };
}

/**
 * `drawing` mapped onto the paper: its centre (the viewport's `center`, a plan's
 * extent centre from `viewCentre`, else the middle of its bounds) at the
 * viewport's position, drawing metres to paper mm at the viewport's scale, the
 * axes signed by the cut (`paperSigns`).
 */
export function placer(drawing: Pick<Drawing2D, 'bounds'> & { config: Pick<Drawing2D['config'], 'plane'> }, vp: NonNullable<ProjectSheet['viewports']>[number], centre: Point2D | null = null): (p: Point2D) => Point2D {
  const k = 1000 / vp.scale;
  const { kx, ky } = paperSigns(drawing.config.plane.axis);
  const cx = vp.center?.x ?? centre?.x ?? (drawing.bounds.min.x + drawing.bounds.max.x) / 2;
  const cy = vp.center?.y ?? centre?.y ?? (drawing.bounds.min.y + drawing.bounds.max.y) / 2;
  return (p) => ({ x: vp.x + (p.x - cx) * kx * k, y: vp.y + (p.y - cy) * ky * k });
}

/** The box a set of boxes fills; null for none. */
export function unionBox(boxes: readonly PaperBox[]): PaperBox | null {
  if (boxes.length === 0) return null;
  const out = { ...boxes[0] };
  for (const b of boxes) {
    out.x0 = Math.min(out.x0, b.x0);
    out.y0 = Math.min(out.y0, b.y0);
    out.x1 = Math.max(out.x1, b.x1);
    out.y1 = Math.max(out.y1, b.y1);
  }
  return out;
}

/** What a viewport's annotation is cut to: the crop the person sized, a detail's rectangle (`box`), nothing for a viewport that fits its content. */
function annotationClip(vp: SheetViewport, view: ProjectView | undefined, box: Rect | null): Rect | null {
  if (vp.width > 0 && vp.height > 0) return { x: vp.x - vp.width / 2, y: vp.y - vp.height / 2, w: vp.width, h: vp.height };
  return view?.detail ? box : null;
}

export interface ViewportRoom {
  /** The room the layout made for the drawing, which cuts it; null when the layout gave the view none. */
  box: Rect | null;
  /** A drawing point on the paper; null without a drawing. */
  at: ((p: Point2D) => Point2D) | null;
  /** The view's drafts as they print; null when the sheet carries none. */
  noted: { strokes: SheetStroke[]; texts: SheetText[] } | null;
  /** The paper box of `noted`; null when nothing prints. */
  notedBox: PaperBox | null;
}

/** The room of `vp` on its sheet: where its drawing goes and what its annotation prints. */
export function viewportRoom(
  vp: SheetViewport, view: ProjectView | undefined, drawing: Drawing2D | null | undefined, extent: ModelExtent | null | undefined, annotations: SheetAnnotations | undefined,
): ViewportRoom {
  const k = 1000 / vp.scale;
  // An interior elevation's drawing holds the side walls cut at its ends too, wider than the wall the slot is made for.
  const interior = view?.kind === 'elevation' && view.interior !== undefined && drawing;
  const size = view && extent && !interior ? slotOf(vp, view, extent)
    : drawing ? { w: drawing.bounds.max.x - drawing.bounds.min.x, h: drawing.bounds.max.y - drawing.bounds.min.y } : null;
  const box: Rect | null = size && Number.isFinite(size.w + size.h) ? { x: vp.x - (size.w * k) / 2, y: vp.y - (size.h * k) / 2, w: size.w * k, h: size.h * k } : null;
  if (!drawing || !Number.isFinite(drawing.bounds.min.x)) return { box, at: null, noted: null, notedBox: null };
  const centre = view && extent ? viewCentre(view, extent) : null;
  const at = placer(drawing, vp, centre);
  if (!annotations) return { box, at, noted: null, notedBox: null };
  const clip = annotationClip(vp, view, box);
  const { plane } = drawing.config;
  const print = (to: (p: Point2D) => Point2D) => viewportAnnotations({ view, vp, at: to, frame: paperSigns(plane.axis), box: clip, plane }, annotations);
  const noted = print(at);
  const notedBox = unionBox(printedPaperBoxes(noted));
  const still: ViewportRoom = { box, at, noted, notedBox };
  // A viewport centred on what it shows is centred on its drafts too, as the app's is (`fittedBounds`); a plan of the set keeps its storeys in line.
  if (clip || !notedBox || vp.center || centre) return still;
  const [a, b] = [at(drawing.bounds.min), at(drawing.bounds.max)];
  const drawn: PaperBox = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  const whole = unionBox([notedBox, drawn]) ?? drawn;
  const [dx, dy] = [vp.x - (whole.x0 + whole.x1) / 2, vp.y - (whole.y0 + whole.y1) / 2];
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return still;
  const moved = (p: Point2D): Point2D => {
    const q = at(p);
    return { x: q.x + dx, y: q.y + dy };
  };
  return {
    box: box && { ...box, x: box.x + dx, y: box.y + dy }, at: moved, noted: print(moved),
    notedBox: { x0: notedBox.x0 + dx, y0: notedBox.y0 + dy, x1: notedBox.x1 + dx, y1: notedBox.y1 + dy },
  };
}
