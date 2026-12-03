/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { CHANGE_MARKINGS, type ChangeMarking } from '@/whatchanged/marking-kinds';
import { optionalField } from './define';

declare module '../types' {
  interface ProjectFieldTypes {
    /**
     * How a reload or a WHATCHANGED run shows what changed (#972): `clouds` (revision clouds in the drawings), `highlight`
     * (the changed elements in red on screen only, never printed) or `none`. Absent: clouds.
     */
    changeMarking?: ChangeMarking;
  }
}

/** Written only when the project chose something other than clouds; a value that is none of the three loads as absent. */
export const changeMarkingField = optionalField('changeMarking', (raw) => {
  const value = CHANGE_MARKINGS.find((m) => m === raw.changeMarking);
  return value && value !== 'clouds' ? { changeMarking: value } : {};
});

export const registeredFields = [changeMarkingField] as const;

declare module './registered' {
  interface RegisteredFieldKeys {
    changeMarking: true;
  }
}
