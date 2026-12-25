/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The door and window schedule "Annotate the set" adds, so the marks it put on the plans can be read: on a sheet of its own in the
 * schedules series, once, when the project has no joinery schedule. When it is wanted is the engine's rule (`wantsJoinerySchedule`), which
 * `ifcsheet build --annotate` asks too; the sheet is the one "Add a schedule" makes (`addScheduleToSet`).
 */

import { nameOf, type TagParts } from '@bimvoice/ifcsheet';
import { wantsJoinerySchedule } from '@bimvoice/ifcsheet/project';
import { scheduleData } from '@/joinery/schedule-data';
import { addRegisterToSet, addScheduleToSet } from '@/project/drawing-set-actions';
import { useProjectStore } from '@/project/project-store';
import type { AnnotateChoices } from './choices';

/** Adds the schedule and its sheet when the run leaves the set in want of one; returns the sheet's number and name, or null when nothing was added. */
export function addMissingSchedule(run: { choices: AnnotateChoices; tagParts?: TagParts }): { number: string; name: string } | null {
  if (!wantsJoinerySchedule(run, useProjectStore.getState().schedules ?? []) || scheduleData('all').entries.length === 0) return null;
  const id = addScheduleToSet('all', nameOf('names.sheet.joinery'));
  const sheet = useProjectStore.getState().sheets.find((s) => s.id === id);
  return sheet ? { number: sheet.number, name: sheet.name } : null;
}

/** Puts the drawing register on its sheet, or finds the one the set has (`added` false); it lists the sheets as they stand, so it goes on last. */
export function addAskedRegister(): { number: string; name: string; added: boolean } | null {
  const before = new Set(useProjectStore.getState().sheets.map((s) => s.id));
  const id = addRegisterToSet(nameOf('names.sheet.register'));
  const sheet = useProjectStore.getState().sheets.find((s) => s.id === id);
  return sheet ? { number: sheet.number, name: sheet.name, added: !before.has(id) } : null;
}
