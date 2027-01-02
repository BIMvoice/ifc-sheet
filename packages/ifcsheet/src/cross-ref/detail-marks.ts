/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a detail's mark says. Its label is the one reference that is stored in a draft (the others are made as a sheet is drawn), so it is
 * written again whenever the sheets change: by the app's store, and by the engine when annotating a set moved a detail to another sheet.
 */

import type { ProjectSheet, ProjectView } from '../document.js';
import type { DraftEntity } from '../draft-types.js';
import { viewReference, type ViewReference } from './reference.js';
import { DETAIL_LINK } from './section-geometry.js';

/** The number a detail mark shows for a view: a detail's own, or a drafting view's once a mark was made for it. */
export function detailNumberOf(view: ProjectView | undefined): number | undefined {
  if (!view) return undefined;
  return view.kind === 'drafting' ? view.number : view.detail?.number;
}

/** The detail view whose mark `e` is a part of. */
export const detailLink = (e: Pick<DraftEntity, 'params'>): string | null => {
  const id = e.params[DETAIL_LINK];
  return typeof id === 'string' ? id : null;
};

/** The detail's own number (`2`) on no sheet; on a sheet, the drawing number the sheet's title prints and the sheet's number (`1/A-901`). */
export const detailLabel = (number: number, ref?: ViewReference | null): string => (ref ? `${ref.drawing}/${ref.sheet}` : String(number));

/** The label of the mark of detail view `detailViewId`, numbered `number`, with the views and sheets as they are now. */
export function detailMarkLabel(
  detailViewId: string, number: number, views: readonly { id: string }[], sheets: readonly Pick<ProjectSheet, 'number' | 'viewports'>[],
): string {
  return detailLabel(number, viewReference(detailViewId, new Set(views.map((v) => v.id)), sheets));
}

/** The drafts with every detail mark's label showing where its detail is drawn (`detailMarkLabel`). The same array when nothing changes. */
export function settleDetailMarks(drafts: DraftEntity[], views: readonly ProjectView[], sheets: readonly Pick<ProjectSheet, 'number' | 'viewports'>[]): DraftEntity[] {
  let changed = false;
  const next = drafts.map((d) => {
    const id = detailLink(d);
    if (!id || d.shape.type !== 'text') return d;
    const number = detailNumberOf(views.find((v) => v.id === id));
    if (number === undefined) return d;
    const text = detailMarkLabel(id, number, views, sheets);
    if (d.shape.text === text) return d;
    changed = true;
    return { ...d, shape: { ...d.shape, text } };
  });
  return changed ? next : drafts;
}
