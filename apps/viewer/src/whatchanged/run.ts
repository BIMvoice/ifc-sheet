/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * WHATCHANGED: after a new version of the model is loaded, what changed on each sheet. The model is
 * compared with the state the project recorded (`modelState`): the first run records one, ACCEPT
 * replaces it. It lists per sheet "A-101: 3 changes" with what changed, and marks what changed in each
 * view with revision clouds on a Revisions layer, drawn as ordinary polylines stamped `revision` so a
 * run replaces the last run's and CLEAR removes them.
 *
 *   WHATCHANGED          compare, list, mark
 *   WHATCHANGED CLEAR    remove the clouds
 *   WHATCHANGED ACCEPT   take the model as it is now as the state to compare with; remove the clouds
 */

import { editDrafts } from '@/drafting/draft-store';
import type { DraftEntity } from '@/drafting/types';
import { resolve } from '@/i18n/registry';
import type { TranslationKey } from '@/i18n';
import { mergedSectionBounds } from '@/lib/section/section-distance';
import { paperUnitOf } from '@/project/drafting-standards';
import { holdsUnvouchedDimensions } from '@/project/unvouched-dimensions';
import { useProjectStore } from '@/project/project-store';
import { ALL_CLOUDS, deleteClouds } from '@/project/revision-clouds';
import { useViewerStore } from '@/store';
import { setResult, useWhatChanged } from './baseline';
import { viewBands } from './bands';
import { cloudBoxes, cloudDraft, ensureRevisionsLayer, groupBoxes, mergeNearBoxes, REVISIONS_LAYER } from './cloud';
import { changeMarkingOf, clearHighlight, setChangeMarking, setHighlight, showHighlight, type ChangeMarking } from './marking';
import { isAutomaticCloud, latestRevisionId, REVISION_ID_PARAM, REVISION_STAMP } from '@/project/revisions';
import { compareStates, type ModelChange } from './compare';
import { currentSnapshot } from './current';
import { renderFrameOffset } from './frame';
import { followMovedElements } from './follow';
import { followDimensions } from './follow-dimensions';
import { annotationImpacts } from './impact';
import { renewDimensions, type RenewedDimensions } from './renew-dimensions';
import { sheetChanges, type SheetChanges } from './report';
import { dimensionLines, sheetLines } from './say';
import { taggedKindOf, type NewElement } from './new-elements';
import { replaceReference, type ModelSnapshot, type SnapshotBody } from './snapshot';
import { toRenderFrame, type ViewBand } from './visibility';

export { REVISION_STAMP };
export { REVISIONS_LAYER };
/** `highlight`, `clouds` and `none` choose how the changes are shown (`changeMarking`) and then compare; `show` and `hide` switch the highlight. */
export type Mode = 'compare' | 'clear' | 'accept' | 'show' | 'hide' | ChangeMarking;

const t = (key: string, params: Record<string, string | number> = {}) => resolve(`whatchanged.${key}` as TranslationKey, params);
const m = (key: string, params: Record<string, string | number> = {}) => resolve(`changemark.msg.${key}` as TranslationKey, params);

const MODE_WORDS: Record<string, Mode> = { '': 'compare', clear: 'clear', accept: 'accept', show: 'show', hide: 'hide', highlight: 'highlight', clouds: 'clouds', none: 'none' };

/** The mode the words after WHATCHANGED mean: nothing, CLEAR, ACCEPT, SHOW, HIDE, HIGHLIGHT, CLOUDS or NONE; none for anything else. */
export function parseMode(args: string): Mode | null {
  return MODE_WORDS[args.trim().toLowerCase()] ?? null;
}

const isCloud = isAutomaticCloud;

/** Every cloud this command drew, in every drawing; the ones drawn by hand stay (`project/revision-clouds.ts` deletes those too, when asked). */
const removeClouds = (): number => deleteClouds(ALL_CLOUDS, false);

/** What changed between two snapshots, boxes in the render frame the views are drawn in (the snapshots' own are absolute). */
export function compareInRenderFrame(base: SnapshotBody, head: SnapshotBody, offset = renderFrameOffset()): ModelChange[] {
  return toRenderFrame(compareStates(base, head), offset);
}

/**
 * Which sheets show `changes`, and the annotations they hit: the one answer behind the WHATCHANGED list and
 * the issue's changed-since-the-last-issue list (#335). The clouds an earlier run drew are not annotations of the model.
 */
export function sheetImpact(changes: readonly ModelChange[]): { report: SheetChanges[]; bands: ViewBand[]; unread: string[] } {
  const { sheets, views, levels, drafts } = useProjectStore.getState();
  const s = useViewerStore.getState();
  const { bands, unread } = viewBands(views, levels, mergedSectionBounds(s.models, s.geometryResult));
  return { report: sheetChanges(sheets, bands, changes, annotationImpacts(drafts.filter((d) => !isCloud(d)), changes)), bands, unread };
}

/** At most this many clouds in one view: past it, changes that lie near each other share one. */
export const CLOUD_LIMIT = 100;

/** Clouds whose boxes touch or lie closer than this on paper (millimetres) are drawn as one outline. */
export const CLOUD_MERGE_MM = 3;

/** Revision clouds round each changed element in each view that shows it; `revisionId` is the revision they belong to, when the project has one. */
export function cloudsFor(changes: readonly ModelChange[], bands: readonly ViewBand[], revisionId: string | null = null): DraftEntity[] {
  return bands.flatMap((band) => {
    const unit = paperUnitOf(band.viewId);
    const pad = 1.5 * unit;
    const boxes = cloudBoxes(changes, band).map((r) => ({ x0: r.x0 - pad, y0: r.y0 - pad, x1: r.x1 + pad, y1: r.y1 + pad }));
    // Changes that lie together get one cloud round them (#973); one that stands alone keeps its own.
    return mergeNearBoxes(groupBoxes(boxes, CLOUD_LIMIT), CLOUD_MERGE_MM * unit).map((rect) => cloudDraft(band.viewId, rect, unit, { revision: REVISION_STAMP, ...(revisionId ? { [REVISION_ID_PARAM]: revisionId } : {}) }));
  });
}

/** True while the models are still being read or drawn: their boxes would be missing. */
function stillLoading(): boolean {
  const s = useViewerStore.getState();
  return s.loading || s.geometryStreamingActive;
}

/** `read` gives the model as it is now (`currentSnapshot`: from the viewer's models). */
export async function runWhatChanged(mode: Mode, say: (text: string) => void, read: () => Promise<ModelSnapshot | null> = currentSnapshot, renew: (changes: readonly ModelChange[], bands: readonly ViewBand[]) => Promise<RenewedDimensions> = renewDimensions): Promise<void> {
  if (mode === 'show' || mode === 'hide') {
    showHighlight(mode === 'show');
    say(useWhatChanged.getState().highlightGuids.size === 0 ? m('noneHighlighted') : m(mode === 'show' ? 'shown' : 'hidden'));
    return;
  }
  if (mode === 'clear') {
    clearHighlight();
    const count = removeClouds();
    const last = useWhatChanged.getState().result;
    if (last) setResult({ ...last, clouds: 0 });
    say(t('cleared', { count }));
    return;
  }
  if (stillLoading()) { say(t('loading')); return; }
  const current = await read();
  if (!current) { say(t('noModel')); return; }
  if (mode === 'accept') {
    const removed = removeClouds();
    clearHighlight();
    useProjectStore.setState({ modelState: replaceReference(useProjectStore.getState().modelState, current), dirty: true });
    setResult(null);
    say(t('accepted', { count: removed }));
    return;
  }
  const reference = useProjectStore.getState().modelState;
  if (!reference) {
    useProjectStore.setState({ modelState: current, dirty: true });
    say(t('noBaseline'));
    // The dimensions the project came with were measured on a model nobody kept: on this one now, as the reference says from here on.
    if (holdsUnvouchedDimensions(useProjectStore.getState().drafts)) {
      const dimensions = await renew([], []);
      useWhatChanged.setState({ continued: dimensions });
      for (const line of dimensionLines(dimensions)) say(line);
    }
    return;
  }
  const changes = compareInRenderFrame(reference, current);
  say(t('against', { count: changes.length }));
  const { views, drafts } = useProjectStore.getState();
  const { report, bands, unread } = sheetImpact(changes);
  const byGuid = new Map(changes.map((c) => [c.guid, c]));
  for (const line of sheetLines(report, (id) => views.find((v) => v.id === id)?.name ?? '', (g) => byGuid.get(g))) say(line);
  // Tags and labels of the elements that moved go with them: derived from the model, so no undo step, as the text they read.
  // The first band of each view, as `bands.find` gave it, looked up in constant time: this runs once per annotation.
  const bandById = new Map<string, ViewBand>();
  for (const b of bands) if (!bandById.has(b.viewId)) bandById.set(b.viewId, b);
  const bandOf = (id: string) => bandById.get(id);
  // Dimensions snapped to an element that changed are measured again on the new version (#459).
  const followed = followDimensions(followMovedElements(drafts, changes, bandOf), changes, bandOf);
  if (followed !== drafts) useProjectStore.setState({ drafts: followed as typeof drafts, dirty: true });
  // The dimensions placed automatically hold no element: those that no longer match the model are measured again, before the undo step of the clouds.
  const dimensions = await renew(changes, bands);
  // How the changes are shown is the project's choice (#972); a word after WHATCHANGED makes it. Clouds replace the last run's.
  const marking = mode === 'compare' ? changeMarkingOf() : mode;
  if (mode !== 'compare') setChangeMarking(marking);
  if (marking === 'clouds') ensureRevisionsLayer();
  const clouds = marking === 'clouds' ? cloudsFor(changes, bands, latestRevisionId(useProjectStore.getState())) : [];
  const old = new Set(useProjectStore.getState().drafts.filter(isCloud).map((d) => d.id));
  editDrafts({ remove: old, add: clouds });
  if (marking === 'highlight') setHighlight(changes.map((c) => c.guid));
  else clearHighlight();
  // Annotations whose element is gone are kept, and counted wherever they are drawn, on a sheet or not (#922).
  const lost = new Set(annotationImpacts(drafts.filter((d) => !isCloud(d)), changes).filter((i) => i.how === 'lost').map((i) => i.draftId)).size;
  const added = changes.flatMap((c): NewElement[] => { const kind = c.kinds.includes('added') ? taggedKindOf(c.className) : null; return kind ? [{ guid: c.guid, kind }] : []; });
  setResult({ changed: changes.length, sheets: report, unread: unread.length, clouds: clouds.length, lost, added, changedGuids: changes.map((c) => c.guid), dimensions });
  for (const line of dimensionLines(dimensions)) say(line);
  say(marking === 'clouds' ? t('clouds', { count: clouds.length }) : marking === 'highlight' ? m('highlighted', { count: changes.length }) : m('marksOff'));
  if (unread.length > 0) say(t('unread', { count: unread.length }));
}

/** The whole run as the panel and the command line start it: one at a time, and a failure is said, not swallowed. */
export async function runGuarded(mode: Mode, say: (text: string) => void): Promise<void> {
  if (useWhatChanged.getState().running) { say(t('busy')); return; }
  useWhatChanged.setState({ running: true, message: null });
  const sayAndKeep = (text: string): void => {
    if (useWhatChanged.getState().message === null) useWhatChanged.setState({ message: text });
    say(text);
  };
  try {
    await runWhatChanged(mode, sayAndKeep);
  } catch (err: unknown) {
    console.warn('[whatchanged] stopped', err);
    sayAndKeep(t('failed', { reason: err instanceof Error ? err.message : String(err) }));
  } finally {
    useWhatChanged.setState({ running: false });
  }
}
