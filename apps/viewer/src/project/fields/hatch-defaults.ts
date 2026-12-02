/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { hatchKey, type HatchOverrides } from '@bimvoice/ifcsheet/hatch';
import { optionalField } from './define';

declare module '../types' {
  interface ProjectFieldTypes {
    /** The project's own scale and angle per hatch pattern (#987), by pattern name in capitals; a pattern not here takes the built-in ones (`hatchDefaults`). */
    hatchDefaults?: HatchOverrides;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Each entry that holds a scale above zero and an angle; undefined when none does. */
export function readHatchOverrides(raw: unknown): HatchOverrides | undefined {
  if (!isObject(raw)) return undefined;
  const out = Object.entries(raw).flatMap(([name, v]) => (
    hatchKey(name) !== '' && isObject(v) && typeof v.scale === 'number' && Number.isFinite(v.scale) && v.scale > 0 && typeof v.angle === 'number' && Number.isFinite(v.angle)
      ? [[hatchKey(name), { scale: v.scale, angle: v.angle }] as const] : []));
  return out.length > 0 ? Object.fromEntries(out) : undefined;
}

/** Set by one undoable step (`project/hatch-defaults.ts`), so undo puts it back. */
export const hatchDefaultsField = {
  ...optionalField('hatchDefaults', (raw) => {
    const value = readHatchOverrides(raw.hatchDefaults);
    return value ? { hatchDefaults: value } : {};
  }),
  heldByUndo: true,
} as const;

/** Registered by this file (`./registered.ts`): found there, not listed. */
export const registeredFields = [hatchDefaultsField] as const;
declare module './registered' {
  interface RegisteredFieldKeys {
    hatchDefaults: true;
  }
}
