/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimensions "Annotate the set" and DIMALL placed are measured again on the new version of the model, in each view that shows a
 * change: one whose walls moved would go on printing the old figure. The rule is the engine's (`renewDimAll`), the one a build from
 * the command line uses; here it reads each view's own drawing, made from the new model. Derived from the model, as a tag's place is
 * (`follow.ts`): no undo step.
 */

import { isDimAll, renewDimAll } from '@bimvoice/ifcsheet';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { demandDrawings, waitForDrawing, type DrawingResult } from '@/annotate-set/drawing-demand';
import { appReaders, type AnnotatableView } from '@/annotate-set/run-view';
import { draftsOfView } from '@/drafting/draft-store';
import type { DraftEntity } from '@/drafting/types';
import { getLocale } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { currentSheetLocale } from '@/project/units-and-numbers';
import { freshProjectId } from '@/project/view-defaults';
import type { ModelChange } from './compare';
import { changesInView, type ViewBand } from './visibility';

export interface RenewedDimensions {
  /** The dimensions that no longer matched the model and were taken out. */
  removed: number;
  /** The dimensions measured on the new model that took their place; fewer where nothing is left to measure, or one span does for two. */
  added: number;
  /** The names of the views they were on. */
  views: string[];
  /** Views whose drawing did not come, by name: their dimensions are as they were. */
  unread: string[];
}

/** Where the drawing of a view comes from: its generator, once it has drawn the model that is loaded now. */
const drawnNow = (view: AnnotatableView): Promise<DrawingResult> => waitForDrawing(view.id, { ofLoadedModel: true });

/** The views that carry automatic dimensions and show one of `changes`; one cut along no axis has no band, and is read whatever changed. */
function touched(changes: readonly ModelChange[], bands: readonly ViewBand[]): AnnotatableView[] {
  const { views, drafts } = useProjectStore.getState();
  const dimensioned = new Set(drafts.filter(isDimAll).map((d) => d.viewId));
  return views.filter((v): v is AnnotatableView => {
    if ((v.kind !== 'plan' && v.kind !== 'elevation' && v.kind !== 'section') || !dimensioned.has(v.id)) return false;
    const own = bands.filter((b) => b.viewId === v.id);
    return own.length === 0 || own.some((b) => changesInView(changes, b).length > 0);
  });
}

/** What the dimensions of `view` become on `drawing`: nothing when every one is still true. */
function renewed(view: AnnotatableView, drawing: Drawing2D): { remove: string[]; add: DraftEntity[] } {
  const call = { view, drawing, placed: draftsOfView(view.id), newId: () => freshProjectId('draft'), locale: currentSheetLocale(getLocale()) };
  const plan = () => renewDimAll(appReaders.dimall(call));
  return appReaders.inFrame ? appReaders.inFrame(view, drawing, plan) : plan();
}

export async function renewDimensions(changes: readonly ModelChange[], bands: readonly ViewBand[], drawingOf: (view: AnnotatableView) => Promise<DrawingResult> = drawnNow): Promise<RenewedDimensions> {
  const result: RenewedDimensions = { removed: 0, added: 0, views: [], unread: [] };
  if (changes.length === 0) return result;
  const views = touched(changes, bands);
  const release = demandDrawings(views.map((v) => v.id));
  try {
    for (const [i, view] of views.entries()) {
      const { drawing, timedOutMs } = await drawingOf(view);
      // Nothing is making drawings: the other views' will not come either, and each would be waited for as long.
      if (timedOutMs !== undefined) { result.unread.push(...views.slice(i).map((v) => v.name)); break; }
      // A view deleted while its drawing was made has no dimensions left to measure.
      if (!useProjectStore.getState().views.some((v) => v.id === view.id)) continue;
      if (!drawing) { result.unread.push(view.name); continue; }
      const { remove, add } = renewed(view, drawing);
      if (remove.length === 0) continue;
      const gone = new Set(remove);
      useProjectStore.setState((s) => ({ drafts: [...s.drafts.filter((d) => !gone.has(d.id)), ...add], dirty: true }));
      result.removed += remove.length;
      result.added += add.length;
      result.views.push(view.name);
    }
  } finally {
    release();
  }
  return result;
}
