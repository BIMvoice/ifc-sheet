/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The shapes of the changed elements in one drawing (#972): the outlines and lines the drawing holds of the elements whose
 * GlobalId the last run marked, the same shapes the selection highlight draws (`modelHighlight`). Pure but for the
 * GlobalId lookup, which a caller may replace. The answer is kept per drawing and set of elements, so a sheet with many
 * viewports does not walk a drawing again on every render.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DraftShape } from '@/drafting/types';
import { modelHighlight } from '@/components/viewer/drafting/drafting-shapes';
import { renderIdGlobalId } from '@/project/element-guid';

const kept = new WeakMap<Drawing2D, { guids: ReadonlySet<string>; shapes: DraftShape[] }>();

/** The shapes of the elements of `guids` in `drawing`; none when the drawing, or the set, is empty. */
export function changedShapes(drawing: Drawing2D | null, guids: ReadonlySet<string>, guidOf: (renderId: number) => string | null = renderIdGlobalId): DraftShape[] {
  if (!drawing || guids.size === 0) return [];
  const hit = kept.get(drawing);
  if (hit && hit.guids === guids) return hit.shapes;
  const wanted = new Set<number>();
  const seen = new Set<number>();
  const consider = (id: number): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const guid = guidOf(id);
    if (guid && guids.has(guid)) wanted.add(id);
  };
  for (const polygon of drawing.cutPolygons) consider(polygon.entityId);
  for (const line of drawing.lines) consider(line.entityId);
  const shapes = modelHighlight(drawing, wanted);
  kept.set(drawing, { guids, shapes });
  return shapes;
}
