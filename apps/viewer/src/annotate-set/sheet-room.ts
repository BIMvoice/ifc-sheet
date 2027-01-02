/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Room on the sheets for what "Annotate the set" placed, by the engine's own rule (`sheetsWithAnnotationRoom`, which `ifcsheet build
 * --annotate` runs): the drawings of a sheet stand apart by what their annotation measures, on a larger paper where the one the layout
 * chose is too small, or with the drawings that do not fit on a next sheet of the series where the paper is kept. A sheet a person
 * arranged is left as it is.
 */

import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { buildDrawingSet, sheetGroup, sheetsWithAnnotationRoom, withNextSheets, type PaperStep, type SheetContinued, type ModelExtent, type ProjectSheet } from '@bimvoice/ifcsheet';
import { getLocale } from '@/i18n';
import type { DraftEntity } from '@/drafting/types';
import { numberingScheme, useProjectStore } from '@/project/project-store';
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
  // A room's interior elevations are no sheet of the set (`isSetSheet`), and keep their own paper.
  return sheets.every((s) => { const group = sheetGroup(s); return !group || group === 'interiors' || (s.templateId === undefined && s.paper === papers.get(group)); });
}

/**
 * Give the sheets room for the project's drafts, `before` being the drafts before the run and `drawings` the drawing of each view; a
 * sheet with a view whose drawing is not there is left as it is. `wholeSet`: the run was over the whole set; only then are papers changed
 * and next sheets added, so a single annotated drawing leaves the set's sheets what they are. What was changed.
 */
export function makeRoomOnSheets(input: { drawings: ReadonlyMap<string, Drawing2D>; before: readonly DraftEntity[]; wholeSet: boolean }): { papers: PaperStep[]; continued: SheetContinued[] } {
  const { extent } = useSetExtent.getState();
  const state = useProjectStore.getState();
  if (!extent) return { papers: [], continued: [] };
  const whole = state.sheets.filter((s) => (s.viewports ?? []).some((vp) => input.drawings.has(vp.viewId)));
  const ready = whole.filter((s) => (s.viewports ?? []).every((vp) => input.drawings.has(vp.viewId)));
  const { sheets, papers, continued } = sheetsWithAnnotationRoom({
    document: { views: state.views, sheets: ready },
    extent, drawings: input.drawings, before: input.before, numbered: state.sheets, scheme: numberingScheme(state), ...(input.wholeSet ? {} : { keepSheets: true }),
    annotations: {
      drafts: state.drafts, layers: state.draftLayers, groups: state.layerGroups ?? [], lineTypes: state.lineTypes,
      book: { textStyles: state.textStyles ?? [], dimStyles: state.dimStyles ?? [] },
      symbols: state.symbols, levels: state.levels, locale: currentSheetLocale(getLocale()),
    },
    ...(input.wholeSet && ready.length === whole.length && papersAsLaid(ready, extent) ? { paperChosen: true } : {}),
  });
  const had = new Map(ready.map((s) => [s.id, s]));
  const moved = new Map(sheets.filter((s) => had.has(s.id) && had.get(s.id) !== s).map((s) => [s.id, s]));
  if (moved.size > 0) {
    useProjectStore.setState((s) => {
      let all = s.sheets.map((sheet) => moved.get(sheet.id) ?? sheet);
      for (const c of continued) {
        const from = all.find((sheet) => sheet.number === c.sheet);
        if (from) all = withNextSheets(all, from, sheets.filter((sheet) => !had.has(sheet.id) && c.on.includes(sheet.number)));
      }
      return { sheets: all, dirty: true };
    });
  }
  return { papers, continued };
}
