/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A revision cloud as a drafted shape: a closed run of scallops round a
 * rectangle, each scallop a half circle bulging outward, drawn as a polyline so
 * it is an ordinary shape (it moves, deletes, exports to DXF like any other).
 * `radius` is the scallop's radius; the rectangle is the box to mark, drawing
 * units. Pure; the same box gives the same cloud.
 */

import { outlineParams, rectCorners, scallopRing, unionOutline } from '@/drafting/cloud-outline';
import { newDraft } from '@/drafting/draft-store';
import type { DraftEntity, DraftParamValue, Pt } from '@/drafting/types';
import { resolve } from '@/i18n/registry';
import { useProjectStore } from '@/project/project-store';
import type { LeaderRect as Rect } from '@bimvoice/ifcsheet';
import type { ModelChange } from './compare';
import { boxInView, drawingRect, type ViewBand } from './visibility';

/** The layer revision clouds are drawn on. */
export const REVISIONS_LAYER = 'revisions';

/** The Revisions layer, added when the project has none. */
export function ensureRevisionsLayer(): void {
  const { draftLayers } = useProjectStore.getState();
  if (!draftLayers.some((l) => l.id === REVISIONS_LAYER)) useProjectStore.setState({ draftLayers: [...draftLayers, { id: REVISIONS_LAYER, name: resolve('whatchanged.layer'), color: '#dc2626', visible: true, locked: false }], dirty: true });
}

/**
 * A revision cloud as a drafted shape, round `area` (a box, or the corners of an orthogonal outline) on `viewId`: the one
 * cloud both the WHATCHANGED run and the revision cloud tool draw. `unit` is drawing units per paper millimetre where it
 * lives (`paperUnitOf`), so the scallops are 2 mm on paper whatever the scale. The outline the scallops follow is kept in
 * the cloud's parameters (`drafting/cloud-outline.ts`), so its corners and edges can be moved and the scallops rebuilt (#974).
 */
export function cloudDraft(viewId: string, area: Rect | readonly Pt[], unit: number, params: Record<string, DraftParamValue> = {}): DraftEntity {
  const outline = 'x0' in area ? rectCorners(area) : [...area];
  const radius = 2 * unit;
  return newDraft(viewId, REVISIONS_LAYER, { type: 'polyline', pts: scallopRing(outline, radius), closed: true }, { ...params, ...outlineParams(outline, radius) });
}

/** The scallops round `box`, about `radius` wide. */
export function cloudRing(box: Rect, radius: number): Pt[] {
  return scallopRing(rectCorners(box), radius);
}

/**
 * The boxes, those that touch or lie closer than `gap` (the larger of the distances across and along) made one outline
 * each (#973): the union of the group's boxes, each grown by half the gap so the space between close boxes is closed,
 * as an orthogonal polygon. A box with no neighbour stays a box of its own. Groups are in the order of their first box.
 */
export function mergeNearBoxes(boxes: readonly Rect[], gap: number): (Rect | Pt[])[] {
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const apart = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, a0 - b1, b0 - a1);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (Math.max(apart(a.x0, a.x1, b.x0, b.x1), apart(a.y0, a.y1, b.y0, b.y1)) < gap) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, Rect[]>();
  boxes.forEach((b, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), b]); });
  const grow = gap / 2;
  return [...groups.values()].map((g) => {
    if (g.length === 1) return g[0];
    const outline = unionOutline(g.map((b) => ({ x0: b.x0 - grow, y0: b.y0 - grow, x1: b.x1 + grow, y1: b.y1 + grow })));
    return outline.length >= 3 ? outline : g.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  });
}

/**
 * At most `max` boxes covering `boxes`: all of them when they are few; else the boxes are sorted into a grid of
 * about `max` cells by their centres and each cell gets the box round its members. A new version that moves
 * most of a model would otherwise ask for a cloud per element per view, thousands of drawn shapes.
 */
export function groupBoxes(boxes: readonly Rect[], max: number): Rect[] {
  if (boxes.length <= max) return [...boxes];
  const all = boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
  const side = Math.max(1, Math.floor(Math.sqrt(max)));
  const w = (all.x1 - all.x0) / side || 1, h = (all.y1 - all.y0) / side || 1;
  const cells = new Map<number, Rect>();
  for (const b of boxes) {
    const ix = Math.min(side - 1, Math.floor(((b.x0 + b.x1) / 2 - all.x0) / w)), iy = Math.min(side - 1, Math.floor(((b.y0 + b.y1) / 2 - all.y0) / h));
    const k = ix * side + iy, c = cells.get(k);
    cells.set(k, c ? { x0: Math.min(c.x0, b.x0), y0: Math.min(c.y0, b.y0), x1: Math.max(c.x1, b.x1), y1: Math.max(c.y1, b.y1) } : b);
  }
  return [...cells.values()];
}

/**
 * The rectangles of a view to mark, in its drawing: round each changed element where it is now (an added,
 * moved, reshaped or edited element), where it was when it is gone, and, when it moved, where it was as well.
 * Only a place the view shows is marked (a moved element whose old place is outside the view's band, or an
 * element that stands elsewhere, gets none there).
 */
export function cloudBoxes(changes: readonly ModelChange[], band: ViewBand): Rect[] {
  const plane = band.plane;
  if (!plane) return [];
  const out: Rect[] = [];
  for (const c of changes) {
    const places = [c.after ?? c.before, ...(c.after && c.before && c.kinds.includes('moved') ? [c.before] : [])];
    for (const box of places) if (box && boxInView(box, band)) out.push(drawingRect(box, plane));
  }
  return out;
}
