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
import type { FindingPlace } from './types';

/** Why the check did not run: no model is open, several are, or there is no sheet (or no geometry) to draw. */
export type DrawingCheckRefusal = 'noModel' | 'severalModels' | 'noSheets';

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

type Run = typeof import('@bimvoice/ifcsheet/drawing-check-run');

/** The engine's drawing, loaded when the check is first asked for: the app does not carry it otherwise. */
const engine = (): Promise<Run> => import('@bimvoice/ifcsheet/drawing-check-run');

/** The one model the check reads, from the app's stores; a refusal when there is none or more than one. */
function modelSource(): { ds: IfcDataStore; geometry: GeometryResult; name: string } | Refused {
  const state = useViewerStore.getState();
  const loaded = [...state.models.values()].filter((m) => m.ifcDataStore && m.geometryResult);
  // An offset model's meshes carry federation ids, which the engine's readers would not find in its data store.
  if (loaded.length > 1 || (loaded.length === 1 && (loaded[0].idOffset ?? 0) !== 0)) return { refused: 'severalModels' };
  const [one] = loaded;
  if (one?.ifcDataStore && one.geometryResult) return { ds: one.ifcDataStore, geometry: one.geometryResult, name: one.name };
  if (state.models.size === 0 && state.ifcDataStore && state.geometryResult) return { ds: state.ifcDataStore, geometry: state.geometryResult, name: '' };
  return { refused: 'noModel' };
}

type Drawn = NonNullable<Awaited<ReturnType<Run['drawProjectForCheck']>>>;

/** The project file's text but for the moment it is saved at: the same project gives the same text. */
const SAVED_AT = new Date(0);

/** The last drawing: a fix asked for right after a check proves itself on the sheets the check drew, not on a second drawing of them. */
let last: { text: string; ds: IfcDataStore; geometry: GeometryResult; drawn: Drawn; leftOut: string[] } | null = null;

/** The project's sheets as the engine draws them, with what it left out. Drawn again only when the project or the model has changed since. */
async function drawn(): Promise<{ drawn: Drawn; leftOut: string[] } | Refused> {
  const source = modelSource();
  if ('refused' in source) return source;
  const doc = projectDocument();
  if (doc.sheets.length === 0) return { refused: 'noSheets' };
  const text = serializeProject(doc, SAVED_AT);
  if (last && last.text === text && last.ds === source.ds && last.geometry === source.geometry) return { drawn: last.drawn, leftOut: last.leftOut };
  const { drawProjectForCheck, modelOfStores } = await engine();
  const model = modelOfStores(source.ds, source.geometry.meshes, source.geometry.coordinateInfo, { includeFarElements: doc.includeFarElements === true, ...(source.name ? { fileName: source.name } : {}) });
  const leftOut: string[] = [];
  const result = await drawProjectForCheck({ model, modelName: source.name, projectText: text, onLeftOut: (left) => leftOut.push(`${left.sheet}: ${left.what}`) });
  if (!result) return { refused: 'noSheets' };
  last = { text, ds: source.ds, geometry: source.geometry, drawn: result, leftOut };
  return { drawn: result, leftOut };
}

/** Forget the last drawing (a test starts from none). */
export function forgetDrawnSheets(): void {
  last = null;
}

/** The drafting faults of the project's sheets, as the engine finds them. */
export async function checkAppDrawings(): Promise<DrawingCheckDone | Refused> {
  const made = await drawn();
  if ('refused' in made) return made;
  return { faults: checkDrawings(made.drawn.sheets), sheets: made.drawn.sheets.length, leftOut: made.leftOut };
}

/**
 * Applies the engine's safe fixes to the project's drafts as one undo step, and returns the faults left. The engine proves them
 * first on its own print (`fixDrawings`); the ones it keeps are then put on the drafts of the project by the same `applySafeFixes`.
 */
export async function fixAppDrawings(): Promise<DrawingFixDone | Refused> {
  const made = await drawn();
  if ('refused' in made) return made;
  const { sheets, drafts, redraw } = made.drawn;
  const result = await fixDrawings({ drafts, sheets, redraw });
  let applied: DrawingFixChange[] = [];
  if (result.changes.length > 0) {
    const kept = new Set(result.changes.map((c) => c.entity));
    const next = applySafeFixes(useProjectStore.getState().drafts, result.before.filter((f) => f.fix !== undefined && kept.has(f.fix.entity)));
    if (next.changes.length > 0) commitDrafts(next.drafts);
    applied = next.changes;
  }
  return { faults: result.after, sheets: sheets.length, leftOut: made.leftOut, applied, reverted: result.reverted };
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
