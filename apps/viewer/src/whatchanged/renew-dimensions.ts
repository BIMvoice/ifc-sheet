/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The dimensions "Annotate the set" and DIMALL placed are measured again on the new version of the model, in each view that shows a
 * change: one whose walls moved would go on printing the old figure. The rule is the engine's (`renewDimAll`), the one a build from
 * the command line uses; here it reads each view's own drawing, made from the new model. Derived from the model, as a tag's place is
 * (`follow.ts`), but one undo step takes all of it back. A dimension the person drew, moved or typed over is left alone, and listed: nobody else knows
 * whether it still says what is there.
 */

import { asDimAllPlaced, isDimAll, renewDimAll } from '@bimvoice/ifcsheet';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { demandDrawings, waitForDrawing, type DrawingResult } from '@/annotate-set/drawing-demand';
import { appReaders, type AnnotatableView } from '@/annotate-set/run-view';
import { draftsOfView, openUndoSpan } from '@/drafting/draft-store';
import { anchorsOf } from '@/drafting/dimension-anchor';
import type { DraftEntity } from '@/drafting/types';
import { getLocale } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { holdsUnvouchedDimensions, noteDimensionsMeasured } from '@/project/unvouched-dimensions';
import { currentSheetLocale } from '@/project/units-and-numbers';
import { freshProjectId } from '@/project/view-defaults';
import { useWhatChanged } from './baseline';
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
  /** The dimensions the person drew, moved or typed over that were not checked, view by view. */
  byHand: HandDimensions[];
}

export interface HandDimensions {
  viewId: string;
  name: string;
  /** The dimensions, by draft id. */
  ids: string[];
}

/** Where the drawing of a view comes from: its generator, once it has drawn the model that is loaded now. */
const drawnNow = (view: AnnotatableView): Promise<DrawingResult> => waitForDrawing(view.id, { ofLoadedModel: true });

/** How long the measuring goes on before the top bar says so. */
const SLOW_MS = 1_000;

/** What changed in the model, or null when nobody knows: then every view may show a change. */
export type KnownChanges = readonly ModelChange[] | null;

/** The views that show one of `changes`; one cut along no axis has no band, and is read whatever changed. */
function touched(changes: KnownChanges, bands: readonly ViewBand[]): AnnotatableView[] {
  return useProjectStore.getState().views.filter((v): v is AnnotatableView => {
    if (v.kind !== 'plan' && v.kind !== 'elevation' && v.kind !== 'section') return false;
    const own = bands.filter((b) => b.viewId === v.id);
    return changes === null || own.length === 0 || own.some((b) => changesInView(changes, b).length > 0);
  });
}

/**
 * Whether nobody checked `d` against the new model: it is not one DIMALL placed, and it did not follow the elements it was snapped
 * to (`follow-dimensions.ts`), having words of its own, an end on nothing, or no comparison to follow.
 */
function notChecked(d: DraftEntity, compared: boolean): boolean {
  if (d.shape.type !== 'dimension' || (isDimAll(d) && asDimAllPlaced(d))) return false;
  return !compared || !!d.shape.text || anchorsOf(d).length < 2;
}

function byHandOn(views: readonly AnnotatableView[], compared: boolean): HandDimensions[] {
  const { drafts } = useProjectStore.getState();
  return views.flatMap(({ id, name }) => {
    const ids = drafts.filter((d) => d.viewId === id && notChecked(d, compared)).map((d) => d.id);
    return ids.length > 0 ? [{ viewId: id, name, ids }] : [];
  });
}

/** What the dimensions of `view` become on `drawing`: nothing when every one is still true. */
function renewed(view: AnnotatableView, drawing: Drawing2D): { remove: string[]; add: DraftEntity[] } {
  const call = { view, drawing, placed: draftsOfView(view.id), newId: () => freshProjectId('draft'), locale: currentSheetLocale(getLocale()) };
  const plan = () => renewDimAll(appReaders.dimall(call));
  return appReaders.inFrame ? appReaders.inFrame(view, drawing, plan) : plan();
}

/**
 * `changes` are what the comparison found; null when there is no model state to compare with, and every view is measured. So it is
 * while the project holds dimensions it came with and no state: a comparison says nothing of figures that were wrong before it.
 * `look`: nothing is changed, the result is what measuring would do.
 */
export async function renewDimensions(changes: KnownChanges, bands: readonly ViewBand[], drawingOf: (view: AnnotatableView) => Promise<DrawingResult> = drawnNow, look = false): Promise<RenewedDimensions> {
  const result: RenewedDimensions = { removed: 0, added: 0, views: [], unread: [], byHand: [] };
  const every = changes === null || holdsUnvouchedDimensions(useProjectStore.getState().drafts);
  if (!every && changes.length === 0) return result;
  const shown = touched(every ? null : changes, bands);
  result.byHand = byHandOn(shown, !every);
  const unread = new Set<string>();
  const dimensioned = new Set(useProjectStore.getState().drafts.filter(isDimAll).map((d) => d.viewId));
  const views = shown.filter((v) => dimensioned.has(v.id));
  const span = openUndoSpan();
  const release = demandDrawings(views.map((v) => v.id));
  const slow = setTimeout(() => useWhatChanged.setState({ measuring: true }), SLOW_MS);
  try {
    for (const [i, view] of views.entries()) {
      const { drawing, timedOutMs } = await drawingOf(view);
      // Nothing is making drawings: the other views' will not come either, and each would be waited for as long.
      if (timedOutMs !== undefined) { for (const v of views.slice(i)) { result.unread.push(v.name); unread.add(v.id); } break; }
      // A view deleted while its drawing was made has no dimensions left to measure.
      if (!useProjectStore.getState().views.some((v) => v.id === view.id)) continue;
      if (!drawing) { result.unread.push(view.name); unread.add(view.id); continue; }
      const { remove, add } = renewed(view, drawing);
      if (remove.length === 0) continue;
      const gone = new Set(remove);
      if (!look) span.run(() => useProjectStore.setState((s) => ({ drafts: [...s.drafts.filter((d) => !gone.has(d.id)), ...add], dirty: true })));
      result.removed += remove.length;
      result.added += add.length;
      result.views.push(view.name);
    }
    // Looked at and found right counts as measured, but for the ones made by hand: those were only listed, and not to the person yet.
    const hand = new Set(look ? result.byHand.flatMap((v) => v.ids) : []);
    if (every && (!look || result.removed === 0)) noteDimensionsMeasured(useProjectStore.getState().drafts.filter((d) => !hand.has(d.id)), unread);
  } finally {
    span.close();
    clearTimeout(slow);
    useWhatChanged.setState({ measuring: false });
    release();
  }
  return result;
}
