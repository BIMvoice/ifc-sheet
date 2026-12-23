/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a saved project adds to its sheets besides the views (#479): the drafts on the views and the schedules placed on the
 * sheets (the lists, the rooms schedule, the finishes schedule, the material takeoff, the quantities by type, the urban indicators, the joinery schedules, the bill of quantities, the drawing register), as options of `sheetGraphics`. `ifcsheet build --project` and the MCP server's export of a loaded project both take
 * them from here, so the two print the same sheets. What a sheet holds that the engine does not print yet is reported through
 * `onLeftOut`, never dropped silently.
 */

import { tablesFace } from './draft-look.js';
import type { ProjectSet } from './project-set.js';
import type { ClassificationMapping } from './classification.js';
import type { BoqArticle } from './boq.js';
import { boqResult } from './boq-result.js';
import { boqSayFor } from './boq-words.js';
import { layoutBoq } from './boq-layout.js';
import { notDrawingIds, drawingRegisterRows, registerFitOn, registerPaper } from './drawing-register.js';
import { siteFrameOf } from './site-frame.js';
import { listScheduleTableOn } from './list-headless.js';
import type { OpenedModel } from './model.js';
import { layoutRegisterPage } from './register-layout.js';
import { finishLabelsOf, finishesSayFor } from './finishes-words.js';
import { roomScheduleWords } from './room-schedule.js';
import { layoutRoomSchedule } from './room-schedule-layout.js';
import { roomFinishes } from './room-finishes.js';
import { layoutRoomFinishes } from './room-finishes-layout.js';
import { roomInputsOf } from './room-finishes-read.js';
import { takeoffRows } from './material-takeoff.js';
import { layoutMaterialTakeoff } from './material-takeoff-layout.js';
import { takeoffElementsOf } from './material-takeoff-read.js';
import { takeoffLabelsOf, takeoffSayFor } from './takeoff-words.js';
import type { TypeQuantities } from './type-quantities.js';
import { layoutTypeQuantities } from './type-quantities-layout.js';
import { typeQuantitiesOver } from './type-quantities-read.js';
import { typeLabelsOf, typesSayFor } from './type-quantities-words.js';
import { layoutTableOnSheet } from './schedule-place.js';
import { joineryLabelsOf, joinerySayFor } from './joinery-words.js';
import { layoutJoineryOnSheet } from './joinery-schedule-place.js';
import { isJoineryKind, joineryReads, joineryScaleOf, joineryViewsOf, type JoineryProjectSource, type JoineryReads, type JoineryViews } from './project-sheets-joinery.js';
import { scheduleModelsOf } from './schedule-models.js';
import type { SheetGraphicsOptions } from './set-sheets.js';
import { sheetRoomsOf } from './sheet-rooms.js';
import { sheetUrbanOf, urbanResultOf } from './sheet-urban.js';
import { SCHEDULE_CONTINUED, type PlacedTable, type SchedulePager } from './sheet-schedules.js';
import { registerLabelsOf, roomScheduleLabelsOf, sheetSayFor } from './sheet-words.js';
import type { ProjectSchedule } from './sub-reports.js';
import type { SheetLocale } from './units-and-numbers.js';
import type { UrbanSettings } from './urban-indicators.js';
import { layoutUrban } from './urban-layout.js';
import { urbanLabelsOf, urbanSayFor } from './urban-words.js';

/** What of a project the sheets draw: its set, its schedules and the classification mappings a list may group by. */
export interface ProjectSheetSource extends Omit<JoineryProjectSource, 'set' | 'schedules'> {
  set: ProjectSet;
  schedules: readonly ProjectSchedule[];
  /** The project's opening-line convention, which the joinery cards' opening symbols draw by; absent: `handle`. */
  openingLines?: 'handle' | 'hinge';
  classificationMappings?: readonly ClassificationMapping[];
  /** The bill of quantities' articles (`boq` schedules sum them). */
  boqArticles?: readonly BoqArticle[];
  /** The project's title block values, the register's revision and date read them with the set's issues and revisions. */
  titleBlock?: Record<string, string>;
  /** The urban indicators' settings the room schedule's area summary and the urban schedule are measured with. */
  urbanSettings?: UrbanSettings;
  /** The site area typed in the project, m² (`siteArea`): the urban schedule's POT and CUT are measured on it before the plot drawn on a site plan and the model's IfcSite. */
  siteArea?: number;
}

/** Something a sheet of the project holds that the engine does not print yet, said once per kind and sheet. */
export interface LeftOut {
  sheet: string;
  what: string;
}

/**
 * The `sheetGraphics` options that print a project's drafts and placed list schedules. `language` words the lists (`en`, `ro`);
 * `format` writes their figures and the dimensions' (`sheetFormat` of the language and the project's "Units and numbers").
 */
export function projectSheetOptions(
  project: ProjectSheetSource, model: OpenedModel, language: string, format: SheetLocale, modelName: string,
  onLeftOut: (left: LeftOut) => void = () => {},
  joinery: { reads?: JoineryReads; views?: JoineryViews } = {},
): Pick<SheetGraphicsOptions, 'annotations' | 'schedules'> {
  const { set } = project;
  const said = new Set<string>();
  const leaveOut = (sheet: string, what: string) => {
    if (said.has(`${sheet}\n${what}`)) return;
    said.add(`${sheet}\n${what}`);
    onLeftOut({ sheet, what });
  };
  const tables = new Map<string, PlacedTable>();
  const pages = new Map<string, SchedulePager>();
  const say = sheetSayFor(language);
  // What the rooms schedule reads of the model: only when a sheet shows one (the footprints are measured for its area summary).
  let rooms: ReturnType<typeof sheetRoomsOf> | undefined;
  // The levels, rooms and footprints, measured once and shared by the rooms schedule and the urban schedule; and the indicators on the site area.
  let measured: ReturnType<typeof sheetUrbanOf> | undefined;
  const measure = () => (measured ??= sheetUrbanOf(model, modelName));
  let urban: ReturnType<typeof urbanResultOf> | undefined;
  let boq: ReturnType<typeof boqResult> | undefined;
  // The finishes schedule's rooms: read once, and only when a sheet shows one.
  let finishRooms: ReturnType<typeof roomFinishes> | undefined;
  // The material takeoff's rows: read once, and only when a sheet shows one (materials are parsed on demand).
  let takeoff: ReturnType<typeof takeoffRows> | undefined;
  // The quantities by type, once per classification choice: two types schedules on a sheet may choose differently.
  const byTypeCache = new Map<string, TypeQuantities>();
  // The joinery schedules' rows: read once per kind, and only when a sheet shows one. Their cards' views are cut by the caller (`projectSheetOptionsWithViews`).
  let joineryRead: JoineryReads | undefined;
  const registerId = project.schedules.find((s) => s.kind === 'register')?.id;
  const registerRows = (): ReturnType<typeof drawingRegisterRows> => drawingRegisterRows({
    sheets: set.sheets, titleBlock: project.titleBlock, issues: set.issues, asIndicated: say('sheets.asIndicated'), schedules: project.schedules, revisions: set.revisions, drafts: set.drafts,
  });
  for (const sheet of set.sheets) {
    for (const vp of sheet.viewports ?? []) {
      const schedule = project.schedules.find((s) => s.id === vp.viewId);
      if (!schedule || tables.has(schedule.id) || pages.has(schedule.id)) continue;
      if (schedule.kind === 'register') {
        // Shrunk to the register's own sheet's drawing area, then split into pages: a viewport shows its own (the app's `useSheetSchedules`).
        const rows = registerRows();
        pages.set(schedule.id, ({ sheets, sheet: on, vp: at }) => layoutRegisterPage(rows, registerLabelsOf(say, schedule.name), registerFitOn(rows.length, (registerId ? registerPaper(sheets, registerId) : null) ?? registerPaper([on], schedule.id)), at.page ?? 0));
        continue;
      }
      if (schedule.kind === 'rooms') {
        rooms ??= sheetRoomsOf(measure(), project.urbanSettings);
        const read = rooms;
        if (!read.data) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the rooms schedule "${schedule.name}" (the model has no room)`); continue; }
        const data = read.data;
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutRoomSchedule(data.schedule, roomScheduleLabelsOf(say, roomScheduleWords(language), format, schedule.name, data, read.summary), paging)));
        continue;
      }
      if (schedule.kind === 'urban') {
        urban ??= urbanResultOf(measure().areas, { siteArea: project.siteArea, views: set.views, drafts: set.drafts, urbanSettings: project.urbanSettings });
        const read = urban;
        if (!read.result.storeys.some((s) => s.builtArea !== null)) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the urban schedule "${schedule.name}" (no storey of the model has a wall, column or slab to measure)`); continue; }
        const urbanSay = urbanSayFor(language);
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutUrban(read.result, urbanLabelsOf(urbanSay, format, schedule.name, read.areas, read.site), paging)));
        continue;
      }
      if (schedule.kind === 'boq') {
        boq ??= boqResult(model.dataStore, project.boqArticles ?? []);
        const result = boq;
        const boqSay = boqSayFor(language);
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutBoq(result, { locale: format, title: schedule.name, say: boqSay, detail: schedule.detail === true }, paging)));
        continue;
      }
      if (schedule.kind === 'finishes') {
        finishRooms ??= roomFinishes(roomInputsOf(scheduleModelsOf(model, modelName)));
        const read = finishRooms;
        if (read.length === 0) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the finishes schedule "${schedule.name}" (the model has no room)`); continue; }
        const finishSay = finishesSayFor(language);
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutRoomFinishes(read, finishLabelsOf(finishSay, format, schedule.name), paging)));
        continue;
      }
      if (schedule.kind === 'materials') {
        takeoff ??= takeoffRows(takeoffElementsOf(scheduleModelsOf(model, modelName)));
        const read = takeoff;
        if (read.length === 0) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the materials schedule "${schedule.name}" (no element of the model has a material)`); continue; }
        const takeoffSay = takeoffSayFor(language);
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutMaterialTakeoff(read, takeoffLabelsOf(takeoffSay, format, schedule.name), paging)));
        continue;
      }
      if (schedule.kind === 'types') {
        const choice = schedule.classification;
        const key = choice ? `${choice.mapping ?? ''}|${choice.group === true}` : '';
        let read = byTypeCache.get(key);
        if (!read) byTypeCache.set(key, (read = typeQuantitiesOver(scheduleModelsOf(model, modelName), project.classificationMappings, choice)));
        const data = read;
        if (data.rows.length === 0) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the types schedule "${schedule.name}" (no element of the model has a quantity set or a type)`); continue; }
        const typesSay = typesSayFor(language);
        pages.set(schedule.id, (place) => layoutTableOnSheet(place, (paging) => layoutTypeQuantities(data, typeLabelsOf(typesSay, format, schedule.name), paging)));
        continue;
      }
      if (isJoineryKind(schedule.kind)) {
        joineryRead ??= joinery.reads ?? joineryReads(project, model, modelName);
        const data = joineryRead.dataOf(schedule);
        if (data.entries.length === 0) { leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the ${schedule.kind} schedule "${schedule.name}" (the model has no ${schedule.kind === 'all' ? 'door or window' : schedule.kind})`); continue; }
        const labels = joineryLabelsOf(joinerySayFor(language), format, schedule.name);
        const views = joinery.views?.get(schedule.id);
        pages.set(schedule.id, (place) => layoutJoineryOnSheet({ ...place, data, labels, scale: joineryScaleOf(schedule), views, convention: project.openingLines }));
        continue;
      }
      if (schedule.kind !== 'list' || !schedule.list) {
        leaveOut(`${sheet.number} ${sheet.name}`.trim(), `the ${schedule.kind} schedule "${schedule.name}"`);
        continue;
      }
      tables.set(schedule.id, {
        name: schedule.name,
        table: listScheduleTableOn(model, { id: schedule.id, name: schedule.name, list: schedule.list }, language, { modelName, classificationMappings: project.classificationMappings ?? [] }),
      });
    }
  }
  // A view's drafts print over the drawing cut from the model (`sheet-graphic.ts`): a drafting or 3D view has none, and the drafts
  // drawn on a sheet itself are on no view, so neither prints. Said here, where the sheets are known, rather than left off unsaid.
  const viewOf = new Map(set.views.map((v) => [v.id, v]));
  const drafted = new Set(set.drafts.map((d) => d.viewId));
  for (const sheet of set.sheets) {
    const where = `${sheet.number} ${sheet.name}`.trim();
    if (drafted.has(sheet.id)) leaveOut(where, 'the drafts drawn on the sheet itself');
    for (const vp of sheet.viewports ?? []) {
      const view = viewOf.get(vp.viewId);
      if (view && (view.kind === 'drafting' || view.kind === '3d') && vp.keyPlanOf === undefined && drafted.has(view.id)) leaveOut(where, `the drafts on the ${view.kind} view "${view.name}"`);
    }
  }
  const tableFace = tablesFace(set.textStyles);
  return {
    annotations: {
      drafts: set.drafts, layers: set.draftLayers, groups: set.layerGroups, lineTypes: set.lineTypes, book: { textStyles: set.textStyles, dimStyles: set.dimStyles }, patterns: set.hatchPatterns, symbols: set.symbols, site: siteFrameOf(model), locale: format,
    },
    schedules: { tables, pages, ids: notDrawingIds(project.schedules), locale: format, ...(tableFace.styled ? { face: { font: tableFace.font, italic: tableFace.italic } } : {}), ...(SCHEDULE_CONTINUED[language] ? { continued: SCHEDULE_CONTINUED[language] } : {}) },
  };
}

/**
 * `projectSheetOptions` with the element views the joinery schedules' cards draw, cut from the model's meshes first (the cut is
 * asynchronous): what `ifcsheet build --project` and the MCP server's export call, so the two print the same cards.
 */
export async function projectSheetOptionsWithViews(
  project: ProjectSheetSource, model: OpenedModel, language: string, format: SheetLocale, modelName: string,
  onLeftOut: (left: LeftOut) => void = () => {},
): Promise<Pick<SheetGraphicsOptions, 'annotations' | 'schedules'>> {
  const reads = joineryReads(project, model, modelName);
  const views = reads.placed().length > 0 ? await joineryViewsOf(reads, model) : undefined;
  return projectSheetOptions(project, model, language, format, modelName, onLeftOut, { reads, views });
}
