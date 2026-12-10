/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The safe fixes of the drawing check, applied in one step (#994). `applySafeFixes` changes the drafts the faults name; `fixDrawings`
 * does it and then proves it: it draws the sheets again, checks them again, and takes back the fix of any entity that a new fault
 * (one the first check did not have) involves, so a fix never leaves the drawing worse than it was. Which fixes exist is `drawing-fix-place.ts`.
 * Pure but for the redraw it is given.
 */

import { checkDrawings } from './drawing-check.js';
import type { DrawingCheckOptions, DrawingFault, DrawingFaultKind, DrawingFix } from './drawing-check-types.js';
import type { DraftEntity, Pt } from './draft-types.js';
import type { SheetGraphic } from './sheet-graphic.js';

/** What a fix changed in one draft: the new value of the one field of its shape (`null`: the field is dropped), for a writer that patches a project file. */
export type DraftPatch = { textAt: null } | { p: Pt };

export interface DrawingFixChange {
  sheet: string;
  kind: DrawingFaultKind;
  entity: string;
  do: DrawingFix['do'];
  patch: DraftPatch;
  /** A moved text: the move on the paper, mm. */
  byMm?: Pt;
}

/** The drafts with the safe fixes of `faults` applied, one fix per draft, and what changed; a fix whose draft is not what it expects is left out. */
export function applySafeFixes(drafts: readonly DraftEntity[], faults: readonly DrawingFault[]): { drafts: DraftEntity[]; changes: DrawingFixChange[] } {
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const changes: DrawingFixChange[] = [];
  const next = new Map<string, DraftEntity>();
  for (const f of faults) {
    const fix = f.fix;
    if (!f.safeFix || !fix || next.has(fix.entity)) continue;
    const draft = byId.get(fix.entity);
    if (!draft) continue;
    const base = { sheet: f.sheet, kind: f.kind, entity: fix.entity, do: fix.do };
    if (fix.do === 'default-figure-place' && draft.shape.type === 'dimension' && draft.shape.textAt) {
      const { textAt: _moved, upright: _upright, ...shape } = draft.shape;
      next.set(draft.id, { ...draft, shape });
      changes.push({ ...base, patch: { textAt: null } });
    } else if (fix.do === 'move-text' && draft.shape.type === 'text' && !draft.shape.leader) {
      const p = { x: round(draft.shape.p.x + fix.by.x), y: round(draft.shape.p.y + fix.by.y) };
      next.set(draft.id, { ...draft, shape: { ...draft.shape, p } });
      changes.push({ ...base, patch: { p }, byMm: fix.byMm });
    }
  }
  return { drafts: drafts.map((d) => next.get(d.id) ?? d), changes };
}

const round = (v: number): number => Math.round(v * 1e5) / 1e5 + 0;

/** A fault told from its twin on another run: where it is may move with a fix, what it is about does not. */
const keyOf = (f: DrawingFault): string => `${f.sheetId}|${f.kind}|${f.items.map((i) => `${i.what}:${i.text ?? ''}:${i.entity ?? ''}:${i.viewId ?? ''}:${i.part ?? ''}`).join('/')}`;

/** The faults of `after` that `before` does not have (counted: one more of a kind-and-items is one new fault). */
export function newFaults(before: readonly DrawingFault[], after: readonly DrawingFault[]): DrawingFault[] {
  const left = new Map<string, number>();
  for (const f of before) left.set(keyOf(f), (left.get(keyOf(f)) ?? 0) + 1);
  return after.filter((f) => {
    const n = left.get(keyOf(f)) ?? 0;
    if (n > 0) { left.set(keyOf(f), n - 1); return false; }
    return true;
  });
}

export interface FixDrawingsInput {
  drafts: readonly DraftEntity[];
  /** The sheets as they are drawn now. */
  sheets: readonly SheetGraphic[];
  /** The sheets drawn again from changed drafts. */
  redraw: (drafts: readonly DraftEntity[]) => Promise<readonly SheetGraphic[]>;
  options?: DrawingCheckOptions;
}

export interface FixDrawingsResult {
  drafts: DraftEntity[];
  changes: DrawingFixChange[];
  /** Fixes taken back because the drawing checked worse with them. */
  reverted: DrawingFixChange[];
  before: DrawingFault[];
  /** The faults of the drawing with the changes: none new. */
  after: DrawingFault[];
}

/** Applies the safe fixes and proves none leaves a new fault (see the header). With nothing to fix the sheets are not drawn again. */
export async function fixDrawings({ drafts, sheets, redraw, options = {} }: FixDrawingsInput): Promise<FixDrawingsResult> {
  const before = checkDrawings(sheets, options);
  const first = applySafeFixes(drafts, before);
  if (first.changes.length === 0) return { drafts: [...drafts], changes: [], reverted: [], before, after: before };
  const verify = async (changes: DrawingFixChange[]): Promise<{ drafts: DraftEntity[]; after: DrawingFault[]; fresh: DrawingFault[] }> => {
    const applied = applySafeFixes(drafts, before.filter((f) => f.fix && changes.some((c) => c.entity === f.fix?.entity)));
    const after = checkDrawings(await redraw(applied.drafts), options);
    return { drafts: applied.drafts, after, fresh: newFaults(before, after) };
  };
  const all = await verify(first.changes);
  if (all.fresh.length === 0) return { drafts: all.drafts, changes: first.changes, reverted: [], before, after: all.after };
  // Take back the fix of every entity a new fault is about; when no new fault names one, take back all of them.
  const named = new Set(all.fresh.flatMap((f) => f.items.flatMap((i) => (i.entity ? [i.entity] : []))));
  const blamed = first.changes.filter((c) => named.has(c.entity));
  const kept = blamed.length > 0 ? first.changes.filter((c) => !named.has(c.entity)) : [];
  const retry = kept.length > 0 ? await verify(kept) : null;
  if (retry && retry.fresh.length === 0) return { drafts: retry.drafts, changes: kept, reverted: first.changes.filter((c) => !kept.includes(c)), before, after: retry.after };
  return { drafts: [...drafts], changes: [], reverted: first.changes, before, after: before };
}
