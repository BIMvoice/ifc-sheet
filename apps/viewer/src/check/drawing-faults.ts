/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing check in the app (#994): the drafting faults of the project's sheets, found by the engine's `checkDrawings`, the one
 * `ifcsheet check-drawings` and the MCP tool run. Nothing is measured here. The app hands the engine what the command line reads
 * from disk: the project file it would save (`serializeProject`) and the model it has already parsed and meshed (`modelOfStores`),
 * and the engine draws the sheets as `ifcsheet build --project` prints them (`drawProjectForCheck`) and checks those. So the app
 * lists what `ifcsheet check-drawings <model> --project <saved file>` lists (`drawing-faults.parity.fzk.test.tsx`).
 *
 * The safe fixes are the engine's too (`fixDrawings`: applied, drawn again, checked again, a fix that leaves a new fault taken
 * back), put on the project's drafts by the engine's `applySafeFixes` as ONE undo step.
 *
 * The engine draws in the page's own thread, so the work is given a turn of the event loop before each view and each sheet
 * (`DrawingCheckRun`): the page says how far it is and a signal stops it there.
 *
 * What it reads is one model, as the command line does: with several models open the check says so and does not run. The sheets
 * are the engine's print of the project, so what the engine does not print yet (`leftOut`) is not checked.
 */

import type { GeometryResult } from '@ifc-lite/geometry';
import type { IfcDataStore } from '@ifc-lite/parser';
import { applySafeFixes, checkDrawings, fixDrawings, type DrawingFault, type DrawingFixChange } from '@bimvoice/ifcsheet';
import { entityBounds } from '@/drafting/annotation';
import { commitDrafts } from '@/drafting/draft-store';
import { serializeProject } from '@/project/project-file';
import { projectDocument, useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
import { goToFinding, type FindingNav } from './go';
import { pageTurn, type Turn } from '@/issue/turns';
import type { FindingPlace } from './types';

/** Why the check did not run, or a fix was not applied: no model is open, several are, there is no sheet (or no geometry) to draw, or the project changed while the fixes were proved. */
export type DrawingCheckRefusal = 'noModel' | 'severalModels' | 'noSheets' | 'changed';

export interface DrawingCheckDone {
  faults: DrawingFault[];
  /** How many sheets were drawn and checked. */
  sheets: number;
  /** What the project holds that the engine's sheets do not print yet, so the check did not see it. */
  leftOut: string[];
}

export interface DrawingFixDone extends DrawingCheckDone {
  /** The fixes put on the drafts, as one undo step. */
  applied: DrawingFixChange[];
  /** The fixes taken back because the drawing checked worse with them. */
  reverted: DrawingFixChange[];
}

export type Refused = { refused: DrawingCheckRefusal };

/** How far a check is: the views being cut, the sheets being laid out, the sheets being read for faults; `done` of `total` are finished. */
export interface DrawingCheckProgress { phase: 'views' | 'sheets' | 'faults'; done: number; total: number }

/** How a check or a fix is run by who asked for it. */
export interface DrawingCheckRun {
  /** Stops the work at its next turn: the promise rejects with the signal's reason, nothing is kept and nothing is put on the project. */
  signal?: AbortSignal;
  /** Called before each view, each sheet laid out and each sheet read. */
  onProgress?: (at: DrawingCheckProgress) => void;
  /** The turn given back between two of them (default: a turn of the page's event loop, `pageTurn`). */
  turn?: Turn;
}

type Run = typeof import('@bimvoice/ifcsheet/drawing-check-run');

/** The engine's drawing, loaded when the check is first asked for: the app does not carry it otherwise. */
const engine = (): Promise<Run> => import('@bimvoice/ifcsheet/drawing-check-run');

type Step = (at?: DrawingCheckProgress) => Promise<void>;

/** One step of a run: says how far it is, gives the page its turn, and throws the signal's reason once it is aborted. */
function stepOf(run: DrawingCheckRun): Step {
  const turn = run.turn ?? pageTurn;
  return async (at) => {
    stopIfAborted(run.signal);
    if (at) run.onProgress?.(at);
    await turn();
    stopIfAborted(run.signal);
  };
}

/** Throws the signal's reason (an `AbortError`) once it is aborted. */
function stopIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : new DOMException('The drawing check was stopped.', 'AbortError');
}

interface ModelSource { ds: IfcDataStore; geometry: GeometryResult; name: string }

/** The one model the check reads, from the app's stores; a refusal when there is none or more than one. */
function modelSource(): ModelSource | Refused {
  const state = useViewerStore.getState();
  const loaded = [...state.models.values()].filter((m) => m.ifcDataStore && m.geometryResult);
  // An offset model's meshes carry federation ids, which the engine's readers would not find in its data store.
  if (loaded.length > 1 || (loaded.length === 1 && (loaded[0].idOffset ?? 0) !== 0)) return { refused: 'severalModels' };
  const [one] = loaded;
  if (one?.ifcDataStore && one.geometryResult) return { ds: one.ifcDataStore, geometry: one.geometryResult, name: one.name };
  // A model held outside the models map has no record to name it: the file the last load read is its file, as the command line names a model.
  if (state.models.size === 0 && state.ifcDataStore && state.geometryResult) return { ds: state.ifcDataStore, geometry: state.geometryResult, name: state.loadingFileName ?? '' };
  return { refused: 'noModel' };
}

type Drawn = NonNullable<Awaited<ReturnType<Run['drawProjectForCheck']>>>;

/** A drawing of the project's sheets, with the project text and the model it was made from. */
interface DrawnSheets { text: string; ds: IfcDataStore; geometry: GeometryResult; drawn: Drawn; leftOut: string[] }

/** The project file's text but for the moment it is saved at: the same project gives the same text. */
const SAVED_AT = new Date(0);

/** The last drawing: a fix asked for right after a check proves itself on the sheets the check drew, not on a second drawing of them. */
let last: DrawnSheets | null = null;
/** Moves on each time the last drawing is forgotten: a drawing begun before is not kept when it ends. */
let generation = 0;
/** How many lists are shown. The last drawing is forgotten when the last of them goes, not when any one does. */
let holders = 0;

/** The project's sheets as the engine draws them, with what it left out. Drawn again only when the project or the model has changed since. */
async function drawn(step: Step): Promise<DrawnSheets | Refused> {
  const source = modelSource();
  // No model to read: what was drawn from the one that was open is let go with it.
  if ('refused' in source) { last = null; return source; }
  const doc = projectDocument();
  if (doc.sheets.length === 0) return { refused: 'noSheets' };
  const text = serializeProject(doc, SAVED_AT);
  if (last && last.text === text && last.ds === source.ds && last.geometry === source.geometry) return last;
  // What was drawn from another project or another model is let go before the new drawing is made, not when it ends.
  last = null;
  const mine = generation;
  // A turn before the work starts: the list shows that it is checking.
  await step();
  const { drawProjectForCheck, modelOfStores } = await engine();
  const model = modelOfStores(source.ds, source.geometry.meshes, source.geometry.coordinateInfo, { includeFarElements: doc.includeFarElements === true, ...(source.name ? { fileName: source.name } : {}) });
  const leftOut: string[] = [];
  const result = await drawProjectForCheck({ model, modelName: source.name, projectText: text, onLeftOut: (left) => leftOut.push(`${left.sheet}: ${left.what}`), turn: step });
  if (!result) return { refused: 'noSheets' };
  const made: DrawnSheets = { text, ds: source.ds, geometry: source.geometry, drawn: result, leftOut };
  // Forgotten meanwhile (the last list left, a test started over): it is handed back, not kept.
  if (generation === mine) last = made;
  return made;
}

/** Whether the project and the model are still the ones `made` was drawn from. */
function stillAsDrawn(made: DrawnSheets): boolean {
  const source = modelSource();
  return !('refused' in source) && source.ds === made.ds && source.geometry === made.geometry && serializeProject(projectDocument(), SAVED_AT) === made.text;
}

/** Forget the last drawing (a test starts from none). A drawing still being made is not kept either. */
export function forgetDrawnSheets(): void {
  last = null;
  generation += 1;
}

/**
 * A list that shows the faults holds the last drawing while it is shown; what this returns lets go of it. With the last list gone
 * the drawing is forgotten, so the model, its geometry and every sheet's graphic are not kept by a list nobody sees.
 */
export function holdDrawnSheets(): () => void {
  holders += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holders -= 1;
    if (holders === 0) forgetDrawnSheets();
  };
}

/** The faults of drawn sheets, read sheet by sheet with a turn between two: what `checkDrawings` lists for them all, in its order. */
async function faultsOf(sheets: Drawn['sheets'], step: Step): Promise<DrawingFault[]> {
  const faults: DrawingFault[] = [];
  for (const [done, sheet] of sheets.entries()) {
    await step({ phase: 'faults', done, total: sheets.length });
    faults.push(...checkDrawings([sheet]));
  }
  return faults;
}

/** The drafting faults of the project's sheets, as the engine finds them. Rejects with the signal's reason when stopped. */
export async function checkAppDrawings(run: DrawingCheckRun = {}): Promise<DrawingCheckDone | Refused> {
  const step = stepOf(run);
  const made = await drawn(step);
  if ('refused' in made) return made;
  return { faults: await faultsOf(made.drawn.sheets, step), sheets: made.drawn.sheets.length, leftOut: made.leftOut };
}

/**
 * Applies the engine's safe fixes to the project's drafts as one undo step, and returns the faults left. The engine proves them
 * first on its own print (`fixDrawings`); the ones it keeps are then put on the drafts of the project by the same `applySafeFixes`.
 *
 * Proving them draws the set again, which takes a while: when the project or the model is no longer the one the fixes were proved
 * on (a draft moved or deleted meanwhile), nothing is applied and the answer is the refusal `changed`. When stopped, it rejects with
 * the signal's reason and nothing is applied.
 */
export async function fixAppDrawings(run: DrawingCheckRun = {}): Promise<DrawingFixDone | Refused> {
  const step = stepOf(run);
  const made = await drawn(step);
  if ('refused' in made) return made;
  const { sheets, drafts, redraw } = made.drawn;
  const result = await fixDrawings({ drafts, sheets, redraw: (changed) => redraw(changed, step) });
  stopIfAborted(run.signal);
  // Read again now, after the wait: the fixes are places worked out on the drafts as they were drawn.
  if (!stillAsDrawn(made)) return { refused: 'changed' };
  let applied: DrawingFixChange[] = [];
  if (result.changes.length > 0) {
    const kept = new Set(result.changes.map((c) => c.entity));
    const next = applySafeFixes(useProjectStore.getState().drafts, result.before.filter((f) => f.fix !== undefined && kept.has(f.fix.entity)));
    if (next.changes.length > 0) commitDrafts(next.drafts);
    applied = next.changes;
  }
  return { faults: result.after, sheets: sheets.length, leftOut: made.leftOut, applied, reverted: result.reverted };
}

/** A key for each fault of a list, from what the fault is (kind, place, what it is about), not from where it stands in the list: a fault keeps its key when another leaves. */
export function faultKeys(faults: readonly DrawingFault[]): string[] {
  const seen = new Map<string, number>();
  return faults.map((f) => {
    const key = `${f.sheetId}:${f.kind}:${f.at.x}:${f.at.y}:${f.items.map((i) => i.entity ?? i.text ?? i.what).join('|')}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n === 0 ? key : `${key}#${n}`;
  });
}

/** Where a fault is in the project: its sheet, and the drafted annotation it is about (the first it names that the project still holds), on its view. */
export function faultPlace(fault: DrawingFault): FindingPlace {
  const { drafts, sheets } = useProjectStore.getState();
  const sheetId = sheets.some((s) => s.id === fault.sheetId) ? fault.sheetId : undefined;
  for (const item of fault.items) {
    const draft = item.entity ? drafts.find((d) => d.id === item.entity) : undefined;
    if (draft) return { ...(sheetId ? { sheetId } : {}), viewId: draft.viewId, draftId: draft.id, box: entityBounds(draft.shape) };
  }
  return sheetId ? { sheetId } : {};
}

/** Opens a fault's place: the view of its annotation, zoomed to it and with it selected, else its sheet. False when there is nothing to open. */
export function goToFault(fault: DrawingFault, nav: FindingNav): boolean {
  return goToFinding(faultPlace(fault), nav);
}

/** The faults by sheet, in the order the engine lists them. */
export function faultsBySheet(faults: readonly DrawingFault[]): { sheetId: string; title: string; faults: DrawingFault[] }[] {
  const { sheets } = useProjectStore.getState();
  const groups: { sheetId: string; title: string; faults: DrawingFault[] }[] = [];
  for (const f of faults) {
    const g = groups.find((x) => x.sheetId === f.sheetId);
    if (g) { g.faults.push(f); continue; }
    const sheet = sheets.find((s) => s.id === f.sheetId);
    groups.push({ sheetId: f.sheetId, title: sheet ? `${sheet.number} ${sheet.name}`.trim() : f.sheet, faults: [f] });
  }
  return groups;
}
