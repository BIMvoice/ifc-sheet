/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Grips: the handles a selected entity shows on the canvas, and what
 * dragging one does to the shape.
 *
 *  - dimension: its two measured points, its line (`at`) and its value
 *    (`text`: moving it sets the dimension's own text position, `textAt`);
 *  - radial / angular: the line / arc position; text: the insertion point and
 *    its width handle (#978), which sets the width it wraps in;
 *    level: the symbol (free along the horizontal on a section) and the
 *    reference it measures; leader: every vertex;
 *  - axis: its two ends (the bubbles follow);
 *  - line, polyline: every vertex; circle, arc: the centre.
 */

import { dimensionLayout, textWithWidth, textWrapAt, textWrapHandle } from './annotation';
import { cloudOutlineOf, moveOutlineGrip, outlineGrips, outlineParams, scallopRing } from './cloud-outline';
import { moveReference, placeSymbol, type LevelResolver } from './level-mark';
import type { DraftParamValue, EntityShape, Pt } from './types';

type Params = Readonly<Record<string, DraftParamValue>>;

export interface Grip {
  /** The entity it belongs to. */
  id: string;
  key: string;
  at: Pt;
  /** The depth handle of a section's band: the section it sets the depth of (see `section-depth`). */
  section?: { viewId: string; a: Pt; b: Pt; side: Pt };
  /** A crop grip of a detail's mark: the detail it changes and its area as it is. */
  detail?: { viewId: string; rect: { min: Pt; max: Pt } };
  /** Dragged as it is, without snaps, the ortho lock or dimension alignment (a text's width handle, #978). */
  free?: true;
}

/** `params`: a revision cloud's outline; `freeText`: the entity is a text a person wrote (`isFreeText`), which has a width handle; a tag or a label does not. */
export function gripsOf(id: string, shape: EntityShape, params?: Params, freeText = false): Grip[] {
  const g = (key: string, at: Pt): Grip => ({ id, key, at });
  switch (shape.type) {
    case 'line':
    case 'axis': return [g('a', shape.a), g('b', shape.b)];
    case 'polyline': {
      // A revision cloud that knows its outline has a grip on each corner and the middle of each edge, not one on every scallop point (#974).
      const cloud = params ? cloudOutlineOf(params) : null;
      return cloud ? outlineGrips(cloud.outline).map(({ key, at }) => g(key, at)) : shape.pts.map((p, i) => g(`pt${i}`, p));
    }
    case 'circle':
    case 'arc': return [g('c', shape.c)];
    case 'text': return freeText ? [g('p', shape.p), { ...g('width', textWrapHandle(shape)), free: true }] : [g('p', shape.p)];
    case 'symbol': return [g('p', shape.p)];
    case 'level': return shape.ref ? [g('p', shape.p), g('ref', shape.ref.at)] : [g('p', shape.p)];
    case 'leader': return shape.pts.map((p, i) => g(`pt${i}`, p));
    case 'dimension': return [g('a', shape.a), g('b', shape.b), g('at', shape.at), g('text', dimensionLayout(shape).textAt)];
    case 'radial':
    case 'angular': return [g('at', shape.at)];
    default: return [];
  }
}

/**
 * A revision cloud with an outline (`./cloud-outline.ts`) with grip `key` (a corner or an edge) dragged to `p`: the outline
 * is moved and the scallops are drawn again from it, the shape and the parameters that keep the outline together. Null for a
 * shape that is not such a cloud or a key that is not one of its grips.
 */
export function moveCloudGrip(entity: { shape: EntityShape; params: Params }, key: string, p: Pt): { shape: EntityShape; params: Params } | null {
  const shape = entity.shape;
  const cloud = shape.type === 'polyline' ? cloudOutlineOf(entity.params) : null;
  if (shape.type !== 'polyline' || !cloud || !/^[oe]\d+$/.test(key)) return null;
  const outline = moveOutlineGrip(cloud.outline, key, p);
  return { shape: { ...shape, pts: scallopRing(outline, cloud.radius) }, params: { ...entity.params, ...outlineParams(outline, cloud.radius) } };
}

/** `shape` with grip `key` dragged to `p`. */
export function moveGrip(shape: EntityShape, key: string, p: Pt, resolveLevel?: LevelResolver): EntityShape {
  const vertex = /^pt(\d+)$/.exec(key);
  switch (shape.type) {
    case 'line':
    case 'axis': return key === 'a' ? { ...shape, a: p } : key === 'b' ? { ...shape, b: p } : shape;
    case 'polyline':
    case 'leader':
      if (!vertex) return shape;
      return { ...shape, pts: shape.pts.map((q, i) => (i === Number(vertex[1]) ? p : q)) };
    case 'circle':
    case 'arc': return key === 'c' ? { ...shape, c: p } : shape;
    case 'text': return key === 'p' ? { ...shape, p } : key === 'width' ? textWithWidth(shape, textWrapAt(shape, p)) : shape;
    case 'symbol': return key === 'p' ? { ...shape, p } : shape;
    case 'level':
      if (key === 'p') return placeSymbol(shape, p);
      return key === 'ref' ? moveReference(shape, p, resolveLevel ?? (() => null)) : shape;
    case 'dimension':
      if (key === 'text') return { ...shape, textAt: p };
      // Moving the line takes a moved value along (it stays where it was relative to the line).
      if (key === 'at') {
        if (!shape.textAt) return { ...shape, at: p };
        const d = { x: p.x - shape.at.x, y: p.y - shape.at.y };
        return { ...shape, at: p, textAt: { x: shape.textAt.x + d.x, y: shape.textAt.y + d.y } };
      }
      return key === 'a' || key === 'b' ? { ...shape, [key]: p } : shape;
    case 'radial':
    case 'angular': return key === 'at' ? { ...shape, at: p } : shape;
    default: return shape;
  }
}

/** The grip within `tolerance` (drawing units) of `p`, nearest first. */
export function gripAt(grips: readonly Grip[], p: Pt, tolerance: number): Grip | null {
  let best: Grip | null = null;
  let bestD = tolerance;
  for (const grip of grips) {
    const d = Math.hypot(grip.at.x - p.x, grip.at.y - p.y);
    // Strictly nearer wins, so of grips on one spot the first (a level mark's symbol, not its reference) is taken.
    if (d < bestD || (best === null && d <= bestD)) { best = grip; bestD = d; }
  }
  return best;
}
