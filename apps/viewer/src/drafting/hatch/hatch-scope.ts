/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which hatches a change to a chosen one reaches (#984): this one, all joined to it (their loops touch, cross or lie one in another,
 * on its drawing), all of its material (recorded when it was made from cut elements, else the cut face under it), or all with its
 * pattern on its drawing. The card changes the pattern, scale and angle of all of them in one undoable edit. Pure.
 */

import { cutFaceAt, hatchSourceOf, pointInHatch, touchingHatches, type CutFace } from '@bimvoice/ifcsheet/hatch';
import type { AnnotationShape, DraftEntity } from '../types';

export const HATCH_CHANGE_SCOPES = ['this', 'joined', 'material', 'pattern'] as const;
export type HatchChangeScope = (typeof HATCH_CHANGE_SCOPES)[number];

type HatchShape = Extract<AnnotationShape, { type: 'hatch' }>;
export type HatchEntity = DraftEntity & { shape: HatchShape };

const isHatch = (d: DraftEntity): d is HatchEntity => d.shape.type === 'hatch';
const key = (s: string | null): string | null => (s ? s.trim().toLowerCase() : null);

/** The material a hatch covers: the one it recorded when made from cut elements (#985), else that of the cut face under it in `faces`. */
export function hatchMaterialOf(h: HatchEntity, faces: readonly CutFace[]): string | null {
  const recorded = hatchSourceOf(h.params)?.material;
  if (recorded) return recorded;
  const p = pointInHatch(h.shape.loops);
  const at = p ? cutFaceAt(p, faces) : -1;
  return at >= 0 ? faces[at].material : null;
}

/** The hatches of `drafts` that `scope` reaches from `chosen`, in the drafts' order (the chosen ones included). */
export function hatchesInScope(chosen: readonly HatchEntity[], drafts: readonly DraftEntity[], scope: HatchChangeScope, materialOf: (h: HatchEntity) => string | null): HatchEntity[] {
  if (scope === 'this' || chosen.length === 0) return [...chosen];
  const views = new Set(chosen.map((h) => h.viewId));
  const pool = drafts.filter(isHatch).filter((h) => views.has(h.viewId));
  const ids = new Set(chosen.map((h) => h.id));
  if (scope === 'pattern') {
    const patterns = new Set(chosen.map((h) => h.shape.pattern));
    return pool.filter((h) => ids.has(h.id) || patterns.has(h.shape.pattern));
  }
  if (scope === 'material') {
    const materials = new Set(chosen.map((h) => key(materialOf(h))).filter((m): m is string => !!m));
    return pool.filter((h) => ids.has(h.id) || (materials.size > 0 && materials.has(key(materialOf(h)) ?? '')));
  }
  // Joined: drawing by drawing, through loops that touch.
  const reached = new Set<string>();
  for (const view of views) {
    const here = pool.filter((h) => h.viewId === view);
    const seeds = here.flatMap((h, i) => (ids.has(h.id) ? [i] : []));
    for (const i of touchingHatches(here.map((h) => h.shape.loops), seeds)) reached.add(here[i].id);
  }
  return pool.filter((h) => reached.has(h.id));
}
