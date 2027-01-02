/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Annotate the set" (#333): TAGALL and DIMALL on every plan, TAGALL (the doors
 * and windows shown, the rooms cut, #1028) and LEVELALL on every elevation and
 * section, with no view open. Each view is annotated by the
 * command itself, given the view's own drawing and what the open view would give
 * it (`run-view.ts`); this module walks the views, keeps the page free between
 * them and reports what happened to each.
 *
 * - As an action (`undoable`) the whole run is ONE undo step, and the drafts
 *   each view gains are the commands' own: a second run adds nothing, because the
 *   commands report what is there already.
 * - As the start of a project made from a set template (`starting`) it leaves no
 *   undo step, as the set it annotates is none.
 */

import { getLocale } from '@/i18n';
import { openUndoSpan, runAsStartingState, editDrafts } from '@/drafting/draft-store';
import { currentSheetLocale } from '@/project/units-and-numbers';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import type { DraftEntity } from '@/drafting/types';
import { useProjectStore } from '@/project/project-store';
import { freshProjectId } from '@/project/view-defaults';
import { annotateViews, type AnnotateProgress, type PaperStep, type SheetContinued, type SetSummary as EngineSummary, type TagParts, type ViewSummary } from '@bimvoice/ifcsheet';
import { commandsFor, type AnnotateChoices } from './choices';
import { demandDrawings, waitForDrawing, type DrawingResult } from './drawing-demand';
import { appReaders, type AnnotatableView } from './run-view';
import { clearSectionHeads } from './section-heads';
import { addAskedRegister, addMissingSchedule } from './schedule-sheet';
import { makeRoomOnSheets, sheetsOf } from './sheet-room';

export type { AnnotateProgress, ViewSummary };
/** What the run did to each view, the sheets it put on a larger paper to hold it or went on with over next sheets, the door and window schedule's sheet it added, and the drawing register's when one was asked for (`added` false: the set had it). */
export type SetSummary = EngineSummary & { papers?: PaperStep[]; continued?: SheetContinued[]; schedule?: { number: string; name: string }; register?: { number: string; name: string; added: boolean } };

export interface AnnotateRun {
  choices: AnnotateChoices;
  mode: 'undoable' | 'starting';
  /** Which labels TAGALL places (an annotation preset, #497); absent: every kind. */
  tagParts?: TagParts;
  /** Also add the drawing register, on a sheet of its own; only a run on the whole set does. */
  register?: boolean;
  /** Only these views (a preset applied to one plan); absent: every view of the right kind. */
  viewIds?: ReadonlySet<string>;
  /** Only the drafts this accepts are kept (labels for the new elements of a reload, #991); absent: all. */
  keep?: (view: AnnotatableView, draft: DraftEntity) => boolean;
  onProgress?: (progress: AnnotateProgress) => void;
  /** Called with true once the view's drawing has been waited for {@link WAIT_NOTICE_MS}, and with false when the wait ends (#869). */
  onDrawingWait?: (waiting: boolean) => void;
  /** Stop: ends the run at once, the wait for a drawing included; what was drafted stays. */
  signal?: AbortSignal;
  /** Where the drawing of a view comes from; by default the views' own generators (`drawing-demand.ts`). Ends its wait on `signal`. */
  drawingOf?: (view: AnnotatableView, signal?: AbortSignal) => Promise<DrawingResult>;
}

/** Drawings asked for ahead of the view being annotated, so the worker makes the next ones while this one is drafted. */
const LOOKAHEAD = 2;

/** How long a view's drawing is waited for before the panel says that it is being made (#869). */
export const WAIT_NOTICE_MS = 3_000;

/** `drawingOf`, telling `onWaiting` when the wait has gone on for {@link WAIT_NOTICE_MS}, and when it ends. */
function noticingWait(drawingOf: NonNullable<AnnotateRun['drawingOf']>, onWaiting: AnnotateRun['onDrawingWait']): NonNullable<AnnotateRun['drawingOf']> {
  if (!onWaiting) return drawingOf;
  return async (view, signal) => {
    let said = false;
    const notice = setTimeout(() => { said = true; onWaiting(true); }, WAIT_NOTICE_MS);
    try {
      return await drawingOf(view, signal);
    } finally {
      clearTimeout(notice);
      if (said) onWaiting(false);
    }
  };
}

/** Let the page paint and answer input between two views. */
export const yieldToPage = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const isAnnotatable = (view: { kind: string }): view is AnnotatableView => view.kind === 'plan' || view.kind === 'elevation' || view.kind === 'section';

/** The views the choices run on, in the project's order. */
export function targetViews(choices: AnnotateChoices, only?: ReadonlySet<string>): AnnotatableView[] {
  return useProjectStore.getState().views.filter((v): v is AnnotatableView => isAnnotatable(v) && (!only || only.has(v.id)) && commandsFor(v, choices).length > 0);
}

export async function annotateSet(run: AnnotateRun): Promise<SetSummary> {
  const made = run.drawingOf ?? ((view: { id: string }, signal?: AbortSignal) => waitForDrawing(view.id, { signal }));
  // The drawings are kept to the end of the run: the sheets make room by what their drawings and annotation measure together.
  const drawings = new Map<string, Drawing2D>();
  const drawingOf = noticingWait(async (view, signal) => {
    const result = await made(view, signal);
    if (result.drawing) drawings.set(view.id, result.drawing);
    return result;
  }, run.onDrawingWait);
  const before = useProjectStore.getState().drafts;
  const span = run.mode === 'undoable' ? openUndoSpan() : null;
  const draft = (change: () => void) => (span ? span.run(change) : runAsStartingState(change));
  const releases = new Map<string, () => void>();
  const ask = (view: AnnotatableView) => { if (!releases.has(view.id)) releases.set(view.id, demandDrawings([view.id])); };
  try {
    const { summary } = await annotateViews<AnnotatableView, Drawing2D>({
      views: targetViews(run.choices, run.viewIds),
      choices: run.choices,
      presets: { tagParts: run.tagParts },
      readers: appReaders,
      drawingOf,
      newId: () => freshProjectId('draft'),
      locale: currentSheetLocale(getLocale()),
      signal: run.signal,
      // The view as it is now: one deleted, or a project opened since, is not annotated.
      refresh: (planned) => {
        const now = useProjectStore.getState().views.find((v) => v.id === planned.id);
        return now && isAnnotatable(now) ? now : null;
      },
      onProgress: run.onProgress,
      beforeView: (_view, i, targets) => { for (const next of targets.slice(i, i + 1 + LOOKAHEAD)) ask(next); },
      afterCommand: (view, _command, change) => {
        const add = run.keep ? change.add.filter((d) => run.keep!(view, d)) : change.add;
        if (add.length > 0) draft(() => { editDrafts({ add: [...add], update: new Map(change.update) }); });
      },
      pause: yieldToPage,
      // The view's drawing is let go, unless a tab or a sheet on the screen holds it.
      afterView: (view) => { releases.get(view.id)?.(); releases.delete(view.id); },
    });
    // The whole set, asked for by hand: a template's sheets are its rules', and a run on some views or for a reload's new elements adds no sheet.
    const wholeSet = run.mode === 'undoable' && !run.viewIds && !run.keep && !run.signal?.aborted;
    const askedRegister = (): Pick<SetSummary, 'register'> => {
      let register: SetSummary['register'] | null = null;
      if (wholeSet && run.register && !run.signal?.aborted) draft(() => { register = addAskedRegister(); });
      return register ? { register } : {};
    };
    if (summary.added === 0) return { ...summary, ...askedRegister() };
    // A sheet is laid out by all its drawings, so one beside an annotated view is asked for too.
    const annotated = new Set(drawings.keys());
    const beside = sheetsOf(annotated).flatMap((s) => (s.viewports ?? []).map((vp) => vp.viewId));
    for (const view of useProjectStore.getState().views.filter(isAnnotatable)) {
      if (run.signal?.aborted || !beside.includes(view.id) || drawings.has(view.id)) continue;
      ask(view);
      await drawingOf(view, run.signal);
    }
    let room: ReturnType<typeof makeRoomOnSheets> = { papers: [], continued: [] };
    let schedule: SetSummary['schedule'] | null = null;
    draft(() => { clearSectionHeads(drawings); room = makeRoomOnSheets({ drawings, before, wholeSet: run.mode === 'undoable' && !run.viewIds }); if (wholeSet && !run.signal?.aborted) schedule = addMissingSchedule(run); });
    return { ...summary, ...(room.papers.length > 0 ? { papers: room.papers } : {}), ...(room.continued.length > 0 ? { continued: room.continued } : {}), ...(schedule ? { schedule } : {}), ...askedRegister() };
  } finally {
    for (const release of releases.values()) release();
    span?.close();
  }
}
