/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Drawings per sheet: two / as many as fit", the choice offered where a set arrives: the starting set's sheets laid out again the
 * other way, by the engine's own rule (`set-pack.ts`, `ifcsheet build --per-sheet`). Its views stay as they are. Only a starting set
 * nobody has worked on is laid out again (`isUntouched`); once something is drawn, moved or typed the choice is gone. Like the start
 * itself it is the project's starting state, not an undo step: the other choice takes it back.
 */

import type { DrawingsPerSheet, ModelExtent } from '@bimvoice/ifcsheet';
import { runAsStartingState } from '@/drafting/draft-store';
import { buildDrawingSet } from './drawing-set';
import { seriesTemplates } from './drawing-set-actions';
import { numberingScheme, useProjectStore, type ProjectState } from './project-store';
import { isUntouched, rememberStartingSet, startingSet } from './starting-set';

/** How the starting set in `state` is laid out; null when there is none, or somebody has worked on it. */
export function drawingsPerSheet(state: ProjectState): DrawingsPerSheet | null {
  const set = startingSet();
  return set && isUntouched(set, state) ? set.perSheet : null;
}

/** Lay the starting set out again with `perSheet` drawings to a sheet. Returns whether it did. */
export function setDrawingsPerSheet(perSheet: DrawingsPerSheet, extent: ModelExtent): boolean {
  const state = useProjectStore.getState();
  const now = drawingsPerSheet(state);
  if (now === null || now === perSheet) return false;
  const hung = new Set(state.sheets.flatMap((s) => (s.viewports ?? []).map((vp) => vp.viewId)));
  const sheets = buildDrawingSet({ views: state.views.filter((v) => hung.has(v.id)), extent, templates: seriesTemplates(), scheme: numberingScheme(), perSheet });
  runAsStartingState(() => useProjectStore.setState({ sheets, dirty: true }));
  rememberStartingSet(useProjectStore.getState(), perSheet);
  return true;
}
