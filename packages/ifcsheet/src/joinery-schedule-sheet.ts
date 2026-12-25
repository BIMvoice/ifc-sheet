/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window schedule a set needs once its plans carry door and window marks: a D1 or W3 on a plan says nothing until a table
 * gives its size and how many there are. "Annotate the set" adds one, on a sheet of its own in the schedules series, when the set has no
 * joinery schedule. The app (`annotate-set/schedule-sheet.ts`) and `ifcsheet build --annotate` ask the same question here
 * (`wantsJoinerySchedule`) and lay the sheet on the same paper (`paperHolding`).
 */

import type { AnnotateChoices } from './annotate/choices.js';
import { withContinuationPages } from './continuation-pages.js';
import type { NumberingScheme, Paper, ProjectSheet } from './document.js';
import { SET_PAPER } from './drawing-set.js';
import type { ElementViews } from './joinery-element-views.js';
import type { ScheduleData } from './joinery-schedule.js';
import { scheduleMinBox } from './joinery-schedule-layout.js';
import { joineryPages } from './joinery-schedule-place.js';
import { nameOf } from './names.js';
import { nextNumber } from './numbering.js';
import { ISO_PAPERS } from './paper.js';
import { sheetDrawingArea } from './schedule-place.js';
import type { Rect } from './sheet-frame.js';
import type { ProjectSchedule } from './sub-reports.js';
import { ALL_TAG_PARTS, type TagParts } from './tagall/types.js';
import { freshProjectId } from './view-defaults.js';

/** The scale the elevations of a schedule's cards are drawn at when it names none. */
export const SCHEDULE_SCALE = 50;

/** Whether a run of "Annotate the set" that marks the doors or windows leaves the set in want of their schedule: it has none yet, of either. */
export function wantsJoinerySchedule(run: { choices: AnnotateChoices; tagParts?: TagParts }, schedules: readonly Pick<ProjectSchedule, 'kind'>[]): boolean {
  const parts = run.tagParts ?? ALL_TAG_PARTS;
  return run.choices.plan.includes('tagall') && (parts.doors || parts.windows) && !schedules.some((s) => s.kind === 'door' || s.kind === 'window' || s.kind === 'all');
}

/** Whether one band of `data` at `scale` fits `box` whole. */
export function bandFits(data: ScheduleData, scale: number, box: Rect, views?: ReadonlyMap<string, ElementViews>): boolean {
  const min = scheduleMinBox(data, { scale, views });
  return min.width <= box.w && min.height <= box.h;
}

/** `paper` if one band of `data` fits its drawing area at `scale`, else the next larger ISO paper that holds it (the largest when none does). */
export function paperHolding(sheet: ProjectSheet, data: ScheduleData, scale: number, views?: ReadonlyMap<string, ElementViews>): Paper | undefined {
  const base = sheet.paper;
  if (typeof base !== 'string') return base;
  for (let i = ISO_PAPERS.indexOf(base); i >= 0; i--) {
    if (bandFits(data, scale, sheetDrawingArea({ ...sheet, paper: ISO_PAPERS[i] }), views)) return ISO_PAPERS[i];
  }
  return ISO_PAPERS[0];
}

/** A door and window schedule of `data` (its cards drawing `views`) and the sheets it takes, numbered after `sheets`; null when the model has neither door nor window. */
export function joineryScheduleSheets(input: { sheets: readonly ProjectSheet[]; data: ScheduleData; views?: ReadonlyMap<string, ElementViews>; scheme?: NumberingScheme; now?: number }): { schedule: ProjectSchedule; sheets: ProjectSheet[] } | null {
  const { sheets, data, views, scheme, now = Date.now() } = input;
  if (data.entries.length === 0) return null;
  const name = nameOf('names.sheet.joinery');
  const schedule: ProjectSchedule = { id: freshProjectId('schedule'), name, kind: 'all', createdAt: now, scale: SCHEDULE_SCALE };
  const bare: ProjectSheet = { id: freshProjectId('sheet'), number: nextNumber(sheets, 'schedules', scheme), series: 'schedules', name, createdAt: now, paper: SET_PAPER, orientation: 'landscape' };
  const sheet: ProjectSheet = { ...bare, paper: paperHolding(bare, data, SCHEDULE_SCALE, views) };
  const area = sheetDrawingArea(sheet);
  const vp = { id: freshProjectId('viewport'), viewId: schedule.id, x: area.x + area.w / 2, y: area.y + area.h / 2, scale: SCHEDULE_SCALE, width: area.w, height: area.h, center: null };
  sheet.viewports = [vp];
  const pages = joineryPages({ data, scale: SCHEDULE_SCALE, views, sheets: [sheet], sheet, vp });
  return { schedule, sheets: withContinuationPages([...sheets, sheet], schedule.id, pages)?.slice(sheets.length) ?? [sheet] };
}
