/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The scale a section or an elevation is annotated at. What is drawn on a view is sized and spaced in paper millimetres at the view's
 * own scale (`ProjectViewBase.scale`, 1:100 when it has none). A set lays its drawings out at the scale that fits the paper, so a view
 * with no scale of its own on a 1:200 sheet had its dimension strings and marks standing at half the distance they were planned at,
 * its text at full size: figures over the next string. A plan is given the scale of its sheet before the sheets are laid out; the
 * sections and elevations take theirs here, once they are. One function, so the app and the engine give a view the same scale.
 */

import type { ProjectSheet, ProjectView } from './document.js';

/** The scale each section and elevation of `views` with none of its own is drawn at on `sheets`, by view id; a detail keeps to its own. */
export function sheetScales(views: readonly ProjectView[], sheets: readonly Pick<ProjectSheet, 'viewports'>[]): Map<string, number> {
  const scales = new Map<string, number>();
  const missing = new Set(views.filter((v) => (v.kind === 'section' || v.kind === 'elevation') && !v.detail && v.scale === undefined).map((v) => v.id));
  for (const sheet of sheets) for (const vp of sheet.viewports ?? []) {
    if (missing.has(vp.viewId) && vp.scale > 0 && !scales.has(vp.viewId)) scales.set(vp.viewId, vp.scale);
  }
  return scales;
}
