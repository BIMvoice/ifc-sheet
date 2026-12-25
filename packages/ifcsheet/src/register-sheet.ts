/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drawing register's place in the set: a sheet of its own numbered ahead of the drawings (A-000), and the continuation sheets it
 * needs for a row per sheet, its own counted. The app's "Drawing register" and "Annotate the set", and `ifcsheet build --register`, all
 * place it here.
 */

import { withContinuationPages } from './continuation-pages.js';
import type { NumberingScheme, ProjectSheet } from './document.js';
import { drawingRegisterRows, registerFitOn, registerPaper, registerSheetFit, type RegisterInput } from './drawing-register.js';
import { drawingArea, SET_PAPER } from './drawing-set.js';
import { nameOf } from './names.js';
import { registerNumberIn } from './numbering.js';
import { layoutRegisterPage } from './register-layout.js';
import { registerHolders } from './schedule-place.js';
import type { SchedulePager } from './sheet-schedules.js';
import { registerLabelsOf, sheetSayFor } from './sheet-words.js';
import type { ProjectSchedule } from './sub-reports.js';
import { freshProjectId } from './view-defaults.js';

/** The register's own sheet, its table over the drawing area: numbered by its slot in the scheme while that is free. */
export function registerSheet(input: { sheets: readonly ProjectSheet[]; scheduleId: string; name: string; scheme?: NumberingScheme; now?: number }): ProjectSheet {
  const { sheets, scheduleId, name, scheme, now = Date.now() } = input;
  const area = drawingArea(SET_PAPER);
  return {
    id: freshProjectId('sheet'), number: registerNumberIn(sheets, scheme), series: 'general', name, createdAt: now, paper: SET_PAPER, orientation: 'landscape',
    viewports: [{ id: freshProjectId('viewport'), viewId: scheduleId, x: area.x + area.w / 2, y: area.y + area.h / 2, scale: 1, width: 0, height: 0, center: null }],
  };
}

/** `sheets` with the register over as many sheets as its rows need; null when nothing changes, or when it is on no sheet. */
export function withRegisterPages(sheets: readonly ProjectSheet[], registerId: string): ProjectSheet[] | null {
  const holders = registerHolders(sheets, registerId);
  if (!holders[0]) return null;
  const others = sheets.length - holders.length;
  // Each continuation sheet is a row of the register too: settle on a count that holds itself.
  let pages = 1;
  for (let i = 0; i < 8; i++) {
    const need = registerSheetFit(others + pages, sheets, registerId).pages;
    if (need === pages) break;
    pages = need;
  }
  return withContinuationPages(sheets, registerId, pages);
}

/** What draws a register on its sheets, a page to each: the rows of `input`, shrunk to the register's own sheet and then split. */
export function registerPager(input: RegisterInput, register: { id: string; name: string }, language: string): SchedulePager {
  const say = sheetSayFor(language);
  const rows = drawingRegisterRows({ ...input, asIndicated: say('sheets.asIndicated') });
  const first = input.schedules?.find((s) => s.kind === 'register')?.id ?? register.id;
  return ({ sheets, sheet, vp }) => layoutRegisterPage(rows, registerLabelsOf(say, register.name), registerFitOn(rows.length, registerPaper(sheets, first) ?? registerPaper([sheet], register.id)), vp.page ?? 0);
}

/**
 * The set with its register: a new one, on a sheet of its own ahead of the drawings, when `add` and the set shows none; one already on a
 * sheet with the pages its rows need now. Null when the set shows no register and none is asked for.
 */
export function setWithRegister(input: Omit<RegisterInput, 'asIndicated' | 'schedules'> & { schedules: readonly Pick<ProjectSchedule, 'id' | 'kind' | 'name'>[]; add: boolean; scheme?: NumberingScheme; now?: number; language: string }): { sheets: ProjectSheet[]; id: string; pager: SchedulePager; added?: ProjectSheet } | null {
  const { sheets, schedules, add, scheme, now, language, ...facts } = input;
  const own = schedules.find((s) => s.kind === 'register');
  const placed = own !== undefined && registerHolders(sheets, own.id).length > 0;
  if (!placed && !add) return null;
  const register = own ?? { id: freshProjectId('schedule'), kind: 'register' as const, name: nameOf('names.sheet.register') };
  const added = placed ? undefined : registerSheet({ sheets, scheduleId: register.id, name: register.name, scheme, now });
  const all = added ? [added, ...sheets] : [...sheets];
  const paged = withRegisterPages(all, register.id) ?? all;
  return { sheets: paged, id: register.id, pager: registerPager({ ...facts, sheets: paged, schedules: own ? schedules : [...schedules, register] }, register, language), ...(added ? { added } : {}) };
}
