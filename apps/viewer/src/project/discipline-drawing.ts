/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a discipline plan draws of the elements its plane cuts. The drawing a view stores holds all of them: the discipline's
 * filter (`viewOmits`) and the view's hidden categories (`elementShown`) are applied when it is painted (`styledDrawing`). What
 * reads the stored drawing to tag, label or dimension it (`drafting/view-inputs.ts`) asks here, so it reads what is painted.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { drawnBySymbol, elementShown } from '@bimvoice/ifcsheet';
import { hostOfFilling, viewOmits } from './discipline-facts';
import { renderIdGlobalId } from './element-guid';
import type { ProjectView } from './types';

export type DrawsElement = (renderId: number, ifcType: string | undefined) => boolean;

/** Whether a discipline plan draws an element; undefined for any other view, whose doors and windows are drawn by their symbols and read from the cut. */
export function disciplineDraws(view: ProjectView): DrawsElement | undefined {
  if (view.kind !== 'plan' || !view.discipline) return undefined;
  const omits = viewOmits(view);
  const known = new Map<number, boolean>();
  return (renderId, ifcType) => {
    let draws = known.get(renderId);
    if (draws === undefined) known.set(renderId, (draws = !omits?.(renderId, ifcType) && elementShown(view.graphics, renderIdGlobalId(renderId), ifcType)));
    return draws;
  };
}

/**
 * What DIMALL reads of a discipline plan: what it draws, and the doors and windows of the walls it draws. The plan shows the gap
 * such a door or window leaves in its wall, and DIMALL measures the wall's ends there and closes the building's outline across it;
 * without them a wall with openings is separate pieces and gets no dimension. One whose model names no wall is kept: DIMALL
 * reads it only when it fills a gap between drawn walls.
 */
export function disciplineMeasures(view: ProjectView): DrawsElement | undefined {
  const draws = disciplineDraws(view);
  if (!draws) return undefined;
  return (renderId, ifcType) => {
    if (!drawnBySymbol(ifcType)) return draws(renderId, ifcType);
    const host = hostOfFilling(renderId);
    return host === null || draws(host.renderId, host.className);
  };
}

/** `drawing` with only the elements `draws` keeps; the drawing itself without a filter. */
export function drawingOf(drawing: Drawing2D | null, draws: DrawsElement | undefined): Drawing2D | null {
  if (!drawing || !draws) return drawing;
  const kept = (e: { entityId: number; ifcType?: string }) => draws(e.entityId, e.ifcType);
  return { ...drawing, cutPolygons: drawing.cutPolygons.filter(kept), projectionPolygons: drawing.projectionPolygons.filter(kept), lines: drawing.lines.filter(kept) };
}
