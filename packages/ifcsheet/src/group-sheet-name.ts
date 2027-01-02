/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The title of a sheet a drawing is hung on, in the project's language. A sheet whose plans are all structural, foundation or roof
 * plans is titled for them: "Floor plans" over a structural plan names a drawing that is not on the sheet.
 */

import type { DisciplineId, ProjectSheet, ProjectView } from './document.js';
import type { SetGroup } from './drawing-set.js';
import { nameOf, type EngineNameKey } from './names.js';

const GROUP_NAMES: Record<SetGroup, EngineNameKey> = {
  plans: 'names.sheet.plans', elevations: 'names.sheet.elevations', sections: 'names.sheet.sections', interiors: 'names.sheet.interiors', schedules: 'names.sheet.schedules',
};
const DISCIPLINE_NAMES: Record<DisciplineId, EngineNameKey> = {
  structural: 'names.sheet.structural', foundation: 'names.sheet.foundation', roof: 'names.sheet.roof',
};

/** The title of a new sheet of `group` that holds `members`. */
export function groupSheetName(group: SetGroup, members: readonly ProjectView[]): string {
  const [first] = members;
  const discipline = first?.kind === 'plan' ? first.discipline : undefined;
  const all = discipline && members.every((v) => v.kind === 'plan' && v.discipline === discipline);
  return nameOf(all ? DISCIPLINE_NAMES[discipline] : GROUP_NAMES[group]);
}

/** The title of `sheet` once it holds `after` instead of `before`: made again when it is the one it was given, kept when a person wrote it. */
export const regroupedName = (sheet: ProjectSheet, group: SetGroup, before: readonly ProjectView[], after: readonly ProjectView[]): string =>
  (before.length > 0 && sheet.name === groupSheetName(group, before) ? groupSheetName(group, after) : sheet.name);
