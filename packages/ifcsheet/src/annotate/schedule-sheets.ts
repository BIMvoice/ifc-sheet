/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The door and window schedule "Annotate the set" adds, read of an opened model and ready to print (`ifcsheet build --annotate`). */

import type { NumberingScheme, ProjectSheet } from '../document.js';
import { joineryScheduleSheets, SCHEDULE_SCALE } from '../joinery-schedule-sheet.js';
import type { OpenedModel } from '../model.js';
import { projectSheetOptions, type ProjectSheetSource } from '../project-sheets.js';
import { joineryReads, scheduleViewsOf } from '../project-sheets-joinery.js';
import type { SheetSchedules } from '../sheet-schedules.js';
import type { ProjectSchedule } from '../sub-reports.js';
import type { SheetLocale } from '../units-and-numbers.js';

/** What of a project the schedule reads: its joinery catalogue, symbol mapping and typed cells, and its text styles. */
export type ScheduleSheetProject = Omit<ProjectSheetSource, 'schedules'>;

const NO_PROJECT: ScheduleSheetProject = {
  set: { views: [], sheets: [], drafts: [], draftLayers: [], textStyles: [], dimStyles: [], layerGroups: [], lineTypes: [], issues: [], revisions: [], viewTemplates: [], hatchPatterns: [], symbols: [] },
};

/** The sheets of a new door and window schedule of `model`, numbered after `sheets`, and the schedules they print; null when it has neither door nor window. */
export async function annotatedScheduleSheets(input: {
  model: OpenedModel; modelName: string; sheets: readonly ProjectSheet[]; project?: ScheduleSheetProject; scheme?: NumberingScheme; language: string; format: SheetLocale; now?: number;
}): Promise<{ sheets: ProjectSheet[]; schedule: ProjectSchedule; schedules: SheetSchedules } | null> {
  const { model, modelName, sheets, project = NO_PROJECT, scheme, language, format, now } = input;
  const reads = joineryReads({ ...project, schedules: [] }, model, modelName);
  const data = reads.dataOf({ id: '', name: '', kind: 'all', createdAt: 0 });
  const views = await scheduleViewsOf(reads.models, model)(data, SCHEDULE_SCALE);
  const made = joineryScheduleSheets({ sheets, data, views, scheme, now });
  if (!made) return null;
  const { schedules } = projectSheetOptions({ ...project, set: { ...project.set, sheets: made.sheets }, schedules: [made.schedule] }, model, language, format, modelName, undefined, { reads, views: new Map([[made.schedule.id, views]]) });
  return schedules ? { sheets: made.sheets, schedule: made.schedule, schedules } : null;
}

/** The schedules of a project's own sheets with the ones of `added`. */
export function withSchedules(own: SheetSchedules | undefined, added: SheetSchedules): SheetSchedules {
  return own ? { ...own, tables: new Map([...own.tables, ...added.tables]), pages: new Map([...(own.pages ?? []), ...(added.pages ?? [])]), ids: new Set([...(own.ids ?? []), ...(added.ids ?? [])]) } : added;
}
