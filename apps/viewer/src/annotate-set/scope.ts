/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What "Annotate" runs on (#989): this drawing, this sheet, drawings chosen in the panel, or the whole set. Where the
 * user is (`useAnnotateWhere`, written by the sheet stepped into) decides the default; the engine's `viewIds` does the
 * rest. A view on several sheets is one id, so it is annotated once.
 */

import { create } from 'zustand';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet, ProjectView } from '@/project/types';

export type AnnotateScope = 'drawing' | 'sheet' | 'chosen' | 'set';

/** Where the user is: the sheet stepped into (null on the Wall) and the drawings in front or picked on it. */
export interface AnnotateWhere {
  sheetId: string | null;
  drawingIds: readonly string[];
}

export const useAnnotateWhere = create<AnnotateWhere>()(() => ({ sheetId: null, drawingIds: [] }));

interface ScopeState {
  /** What the user picked in the panel; null: the default of the place. */
  scope: AnnotateScope | null;
  /** The drawings ticked for `chosen`; kept while the panel is open. */
  chosen: ReadonlySet<string>;
}

export const useAnnotateScope = create<ScopeState>()(() => ({ scope: null, chosen: new Set() }));

export const chooseScope = (scope: AnnotateScope): void => useAnnotateScope.setState({ scope });
export const resetScope = (): void => useAnnotateScope.setState({ scope: null, chosen: new Set() });
export function tickDrawing(id: string, on: boolean): void {
  useAnnotateScope.setState((s) => {
    const chosen = new Set(s.chosen);
    if (on) chosen.add(id); else chosen.delete(id);
    return { chosen };
  });
}

/** In a sheet with a drawing chosen: that drawing; in a sheet with none: the sheet; on the Wall: the set. */
export function defaultScope(where: AnnotateWhere): AnnotateScope {
  return where.sheetId === null ? 'set' : where.drawingIds.length > 0 ? 'drawing' : 'sheet';
}

/** The picked scope when it can be run from here (this drawing / this sheet need the user to be in one), else the default. */
export function effectiveScope(picked: AnnotateScope | null, where: AnnotateWhere): AnnotateScope {
  if (picked === 'drawing' && where.drawingIds.length === 0) return defaultScope(where);
  if (picked === 'sheet' && where.sheetId === null) return defaultScope(where);
  return picked ?? defaultScope(where);
}

/** The ids of the views a scope covers; undefined for the whole set (the engine's "every view"). */
export function scopeViewIds(scope: AnnotateScope, where: AnnotateWhere, chosen: ReadonlySet<string>, sheets: readonly ProjectSheet[]): ReadonlySet<string> | undefined {
  if (scope === 'set') return undefined;
  if (scope === 'drawing') return new Set(where.drawingIds);
  if (scope === 'chosen') return new Set(chosen);
  const sheet = sheets.find((s) => s.id === where.sheetId);
  return new Set((sheet?.viewports ?? []).map((vp) => vp.viewId));
}

/** The scope the panel is in now (or `override`), and the ids it covers, read from the stores. */
export function currentScope(override?: AnnotateScope): { scope: AnnotateScope; viewIds: ReadonlySet<string> | undefined } {
  const where = useAnnotateWhere.getState();
  const { scope: picked, chosen } = useAnnotateScope.getState();
  const scope = override ?? effectiveScope(picked, where);
  return { scope, viewIds: scopeViewIds(scope, where, chosen, useProjectStore.getState().sheets) };
}

/** A view the one-action commands run on, listed for ticking. */
export const isTickable = (view: ProjectView): boolean => view.kind === 'plan' || view.kind === 'elevation' || view.kind === 'section';

/** The drawings that can be ticked, by sheet (a view on several sheets under each), then those on none. */
export function tickableBySheet(views: readonly ProjectView[], sheets: readonly ProjectSheet[]): { sheet: ProjectSheet | null; views: ProjectView[] }[] {
  const byId = new Map(views.filter(isTickable).map((v) => [v.id, v]));
  const groups = sheets
    .map((sheet) => ({ sheet: sheet as ProjectSheet | null, views: [...new Set((sheet.viewports ?? []).map((vp) => vp.viewId))].flatMap((id) => byId.get(id) ?? []) }))
    .filter((g) => g.views.length > 0);
  const placed = new Set(groups.flatMap((g) => g.views.map((v) => v.id)));
  const loose = [...byId.values()].filter((v) => !placed.has(v.id));
  return loose.length > 0 ? [...groups, { sheet: null, views: loose }] : groups;
}
