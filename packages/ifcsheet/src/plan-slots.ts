/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A sheet of plans with its slots sized to what the plans draw. The set lays every plan out in a slot the size of the
 * building's footprint (`viewExtent`), so a floor much smaller than the building sits in a large empty frame: model A's upper
 * floors draw 18 to 20 m in a 43 m slot, model B's top floors 25 to 30 m in a 118 x 162 m one (measured 2026-12-18). The
 * slot cannot be known before the drawing: the engine clips a drawing to its slot, and a floor's own elements say too
 * little (model A's ground floor holds 15 m of elements and draws 30 m), so it is measured on the drawings once they are made.
 *
 * All plans of one sheet share one room and one centre, the box all their drawings fill, so they stay in line with
 * each other (decided 2026-12-18). Only the slots tighten: the scale, the paper and which plans are on the sheet stay.
 * A sheet arranged by hand (`sheetIsAsLaid`) is left as it is, and one already sized is not sized again.
 */

import { isSiteType, type Drawing2D } from '@ifc-lite/drawing-2d';
import type { ProjectSheet, ProjectView } from './document.js';
import { placeViewports, viewExtent, type ModelExtent } from './drawing-set.js';
import { membersOf, sheetIsAsLaid } from './sheet-relayout.js';
import { viewCentre } from './view-centre.js';

/** A drawing's bounds, metres on the drawing. */
export interface DrawnBounds {
  min: { x: number; y: number };
  max: { x: number; y: number };
}

/** Plans that fill at least this share of their slot both ways keep it: a slot is tightened only where it was much too large. */
export const SLOT_FILL = 0.9;
/**
 * Room kept round the drawings' box on each side, metres: what a plan prints beyond its drawn lines and the drawing is
 * clipped to, a door's swing out of an outside wall (a leaf is up to about 1 m) and a window's sill.
 */
export const SLOT_MARGIN_M = 1;

const isSetPlan = (v: ProjectView): boolean => v.kind === 'plan' && !v.detail && !v.site;
const finite = (b: DrawnBounds): boolean => [b.min.x, b.min.y, b.max.x, b.max.y].every(Number.isFinite) && b.max.x >= b.min.x && b.max.y >= b.min.y;

/** The plans of `sheet` when it holds plans of the set only and is not sized yet; else null. */
function unsizedPlans(sheet: ProjectSheet, views: readonly ProjectView[]): ProjectView[] | null {
  const members = membersOf(sheet, views);
  return members && members.every(isSetPlan) && !(sheet.viewports ?? []).some((vp) => vp.room) ? members : null;
}

/**
 * Whether `sheet` is to wait for its plans' drawings before it shows any of them: it may be sized (`withPlanSlots`) and a
 * drawing is still to come (`done`: made, or failed), so no plan is shown where it will not stay (decided 2026-12-18: no
 * sheet reflows in front of the person as its drawings land).
 */
export function awaitsPlanSlots(sheet: ProjectSheet, views: readonly ProjectView[], extent: ModelExtent, done: (viewId: string) => boolean): boolean {
  const members = unsizedPlans(sheet, views);
  return !!members && !members.every((v) => done(v.id)) && sheetIsAsLaid(sheet, views, extent);
}

/**
 * `sheet` with its plans' slots sized to the box their drawings fill (`boundsOf`, by view id), all sharing it and its
 * centre; the sheet unchanged when it holds anything but plans of the set, was arranged by hand, is already sized, a
 * drawing is not there yet, or the plans fill their slot (`SLOT_FILL`).
 */
export function withPlanSlots(sheet: ProjectSheet, views: readonly ProjectView[], extent: ModelExtent, boundsOf: (viewId: string) => DrawnBounds | null | undefined): ProjectSheet {
  const vps = sheet.viewports ?? [];
  const members = unsizedPlans(sheet, views);
  if (!members) return sheet;
  const boxes = members.map((v) => boundsOf(v.id));
  if (!boxes.every((b): b is DrawnBounds => !!b && finite(b))) return sheet;
  if (!sheetIsAsLaid(sheet, views, extent)) return sheet;
  const u = {
    x0: Math.min(...boxes.map((b) => b.min.x)), x1: Math.max(...boxes.map((b) => b.max.x)),
    y0: Math.min(...boxes.map((b) => b.min.y)), y1: Math.max(...boxes.map((b) => b.max.y)),
  };
  const slot = viewExtent(members[0], extent);
  const laidCentre = vps[0].center ?? viewCentre(members[0], extent);
  if (!laidCentre) return sheet;
  // Each way on its own: where the drawings with their margin are as large as the slot (or outgrow it), that way keeps the slot and its centre.
  const along = (lo: number, hi: number, length: number, mid: number): { size: number; mid: number } =>
    hi - lo + 2 * SLOT_MARGIN_M < length ? { size: hi - lo + 2 * SLOT_MARGIN_M, mid: (lo + hi) / 2 } : { size: length, mid };
  const across = along(u.x0, u.x1, slot.w, laidCentre.x);
  const down = along(u.y0, u.y1, slot.h, laidCentre.y);
  const room = { w: across.size, h: down.size };
  if (room.w >= SLOT_FILL * slot.w && room.h >= SLOT_FILL * slot.h) return sheet;
  const center = { x: across.mid, y: down.mid };
  const scale = vps[0].scale;
  const placed = placeViewports(members, members.map(() => room), scale, sheet, extent);
  return { ...sheet, viewports: vps.map((vp, i) => ({ ...vp, x: placed[i].x, y: placed[i].y, center, room })) };
}

/**
 * The box `drawing` fills, measured on its lines and faces; null for none. Not its `bounds`: those are the generator's, and
 * what is added after it is not in them (model A's gate level prints 43 m wide, its bounds say 30 m).
 * The site (IfcSite) is not measured: a plan shows what of it falls inside the building's room, and ground wider than the
 * building keeps no slot large. For plans only: an elevation's ground line is typed IfcSite too.
 */
export function drawnBoundsOf(drawing: Pick<Drawing2D, 'lines' | 'cutPolygons' | 'projectionPolygons'> | null | undefined): DrawnBounds | null {
  if (!drawing) return null;
  const b = { min: { x: Infinity, y: Infinity }, max: { x: -Infinity, y: -Infinity } };
  const take = (p: { x: number; y: number }): void => {
    b.min.x = Math.min(b.min.x, p.x); b.min.y = Math.min(b.min.y, p.y); b.max.x = Math.max(b.max.x, p.x); b.max.y = Math.max(b.max.y, p.y);
  };
  for (const l of drawing.lines) if (!isSiteType(l.ifcType)) { take(l.line.start); take(l.line.end); }
  for (const p of [...drawing.cutPolygons, ...drawing.projectionPolygons]) if (!isSiteType(p.ifcType)) for (const q of p.polygon.outer) take(q);
  return finite(b) ? b : null;
}
