/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which title block fields the panel lists (#653). The fields F_01 of Romanian practice adds (registration number,
 * professional titles, capacity of the authors, the verifier's capacity, requirement and report) mean nothing to a
 * project drawn to another standard, so the panel leaves them out until something asks for them: the Romanian
 * standards pack is installed, the project's layout prints one, or the field already holds a value (a field with
 * data is never hidden). The fields the ISO 7200 layout adds (identification number, approval, document type and status, department, technical
 * reference, key words, supplementary title) wait for that layout in the same way.
 */

import { FIELD_PARAMS, TOKEN, type TitleBlockField } from '@bimvoice/ifcsheet';
import type { TitleBlockTemplate } from './title-block-template';

/** The title block fields that only the Romanian layout uses. */
export const ROMANIAN_ONLY_FIELDS: readonly TitleBlockField[] = [
  'registrationNumber', 'projectManagerTitle', 'designerTitle', 'drawnByTitle', 'authorsCapacity', 'verifierCapacity', 'verifierRequirement', 'reportNumber', 'reportDate',
];

/** The title block fields that only the ISO 7200 layout uses (the other data fields of the standard are the original ones or computed). */
export const ISO7200_ONLY_FIELDS: readonly TitleBlockField[] = [
  'documentNumber', 'supplementaryTitle', 'approvedBy', 'documentType', 'documentStatus', 'responsibleDepartment', 'technicalReference', 'keywords',
];

/** The id of the Romanian standards pack (`standards/standard-pack.ts`). */
const ROMANIAN_PACK_ID = 'ro-stas';

/** The fields the standard layout prints: its cells, and the phase and project number once somebody gives them (`jobParamsOf`). */
const STANDARD_PRINTS: readonly TitleBlockField[] = ['project', 'address', 'client', 'organisation', 'phase', 'projectNumber', 'drawnBy', 'checkedBy', 'date'];

/** Whether the layout in use prints the field `key` somewhere. The ISO 7200 identification number is made of the project number until one is typed. */
export function titleBlockFieldPrinted(key: TitleBlockField, template: TitleBlockTemplate | undefined, documentNumber = ''): boolean {
  if (!template) return STANDARD_PRINTS.includes(key);
  const prints = (field: TitleBlockField) => template.items.some((item) => item.kind === 'text' && [...item.text.matchAll(TOKEN)].some((m) => m[1].trim() === FIELD_PARAMS[field]));
  return prints(key) || (key === 'projectNumber' && documentNumber.trim() === '' && prints('documentNumber'));
}

export interface TitleBlockVisibility {
  /** What the panel shows in the field now (typed or from the model). */
  value: string;
  template: TitleBlockTemplate | undefined;
  installedStandardId: string | undefined;
}

export function titleBlockFieldShown(key: TitleBlockField, on: TitleBlockVisibility): boolean {
  if (!ROMANIAN_ONLY_FIELDS.includes(key) && !ISO7200_ONLY_FIELDS.includes(key)) return true;
  if (on.value.trim() !== '' || (on.installedStandardId === ROMANIAN_PACK_ID && ROMANIAN_ONLY_FIELDS.includes(key))) return true;
  const param = `{${FIELD_PARAMS[key]}}`;
  return on.template?.items.some((item) => item.kind === 'text' && item.text.includes(param)) ?? false;
}
