/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Room on the sheets for what "Annotate the set" placed, by the engine's own rule (`sheetsWithAnnotationRoom`, which `ifcsheet build
 * --annotate` runs): the drawings of a sheet stand apart by what their annotation measures, on a larger paper where the one the layout
 * chose is too small. A sheet a person arranged is left as it is.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { buildDrawingSet, sheetGroup, sheetsWithAnnotationRoom, type PaperStep, type ModelExtent, type ProjectSheet } from '@bimvoice/ifcsheet';
import { getLocale } from '@/i18n';
import type { DraftEntity } from '@/drafting/types';
import { useProjectStore } from '@/project/project-store';
import { useSetExtent } from '@/project/set-extent';
import { currentSheetLocale } from '@/project/units-and-numbers';

/** The sheets that hold one of `viewIds`: what an annotation of those views can crowd. */
export const sheetsOf = (viewIds: ReadonlySet<string>): ProjectSheet[] =>
  useProjectStore.getState().sheets.filter((s) => (s.viewports ?? []).some((vp) => viewIds.has(vp.viewId)));

/**
 * Whether the papers of the set are the ones the layout chooses by itself: each group's sheets are on the paper a set laid out now for
 * the same views would take (as many drawings to a sheet as fit, when one stands in a grid), from no sheet template. Only then may a paper be changed; one a person or a template chose is kept.
 */
function papersAsLaid(sheets: readonly ProjectSheet[], extent: ModelExtent): boolean {
  const papers = new Map(buildDrawingSet({ views: useProjectStore.getState().views, extent, perSheet: sheets.some((s) => s.columns) ? 'fit' : 'two' }).map((s) => [sheetGroup(s), s.paper]));
  return sheets.every((s) => { const group = sheetGroup(s); return !group || (s.templateId === undefined && s.paper === papers.get(group)); });
}

/**
 * Give the sheets room for the project's drafts, `before` being the drafts before the run and `drawings` the drawing of each view; a
 * sheet with a view whose drawing is not there is left as it is. `mayChangePaper`: the run was over the whole set. The papers changed.
 */
export function makeRoomOnSheets(input: { drawings: ReadonlyMap<string, Drawing2D>; before: readonly DraftEntity[]; mayChangePaper: boolean }): PaperStep[] {
  const { extent } = useSetExtent.getState();
  const state = useProjectStore.getState();
  if (!extent) return [];
  const whole = state.sheets.filter((s) => (s.viewports ?? []).some((vp) => input.drawings.has(vp.viewId)));
  const ready = whole.filter((s) => (s.viewports ?? []).every((vp) => input.drawings.has(vp.viewId)));
  const { sheets, papers } = sheetsWithAnnotationRoom({
    document: { views: state.views, sheets: ready },
    extent, drawings: input.drawings, before: input.before,
    annotations: {
      drafts: state.drafts, layers: state.draftLayers, groups: state.layerGroups ?? [], lineTypes: state.lineTypes,
      book: { textStyles: state.textStyles ?? [], dimStyles: state.dimStyles ?? [] },
      symbols: state.symbols, levels: state.levels, locale: currentSheetLocale(getLocale()),
    },
    ...(input.mayChangePaper && ready.length === whole.length && papersAsLaid(ready, extent) ? { paperChosen: true } : {}),
  });
  const moved = new Map(sheets.filter((s, i) => s !== ready[i]).map((s) => [s.id, s]));
  if (moved.size > 0) useProjectStore.setState((s) => ({ sheets: s.sheets.map((sheet) => moved.get(sheet.id) ?? sheet), dirty: true }));
  return papers;
}
