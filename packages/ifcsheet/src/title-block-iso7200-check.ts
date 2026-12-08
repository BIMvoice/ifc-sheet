/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the ISO 7200:2004 layout (`title-block-iso7200.ts`) is checked for, from the standard's field tables 1 to 3: a
 * mandatory field (M) with nothing in it is a finding naming the field and the sheet; a value longer than the
 * recommended number of characters is a warning, since the standard only recommends the length. A layout that is not
 * the ISO 7200 one is not checked here (`isIso7200`).
 */

import { resolveParamText } from './title-block-params.js';
import { isIso7200, ISO7200_CAPTIONS_EN } from './title-block-iso7200.js';
import type { TitleBlockTemplate } from './title-block-template.js';

/** One data field of the standard: the parameter that prints it, the recommended number of characters (`null`: unspecified) and whether it is mandatory (M) or optional (O). */
export interface Iso7200Field {
  param: string;
  /** English name, the finding's when the layout has no caption for it. */
  name: string;
  chars: number | null;
  mandatory: boolean;
  /** False where the value is the set's own numbering, which the standard's length does not describe (see the table). */
  lengthChecked?: boolean;
}

/**
 * The data fields, in the standard's tables (identifying, descriptive, administrative). The fields the standard
 * lists that this layout does not print are the page number and the number of pages (O), which are for a document
 * of several pages; a sheet has none.
 */
export const ISO7200_FIELDS: readonly Iso7200Field[] = [
  { param: 'Organisation', name: ISO7200_CAPTIONS_EN['tb7200.owner'], chars: null, mandatory: true },
  { param: 'DocumentNumber', name: ISO7200_CAPTIONS_EN['tb7200.number'], chars: 16, mandatory: true },
  { param: 'Revision', name: ISO7200_CAPTIONS_EN['tb7200.revision'], chars: 2, mandatory: false },
  { param: 'Date', name: ISO7200_CAPTIONS_EN['tb7200.date'], chars: 10, mandatory: true },
  // The standard's 4 characters are for a count (1, 2, 3 ...). A sheet here is numbered by the set's scheme (A-101), which is the user's own, so its length is not judged.
  { param: 'SheetNumber', name: ISO7200_CAPTIONS_EN['tb7200.sheet'], chars: 4, mandatory: true, lengthChecked: false },
  { param: 'SheetCount', name: ISO7200_CAPTIONS_EN['tb7200.sheets'], chars: 4, mandatory: false },
  { param: 'Language', name: ISO7200_CAPTIONS_EN['tb7200.language'], chars: 4, mandatory: false },
  { param: 'SheetName', name: ISO7200_CAPTIONS_EN['tb7200.title'], chars: 30, mandatory: true },
  { param: 'SupplementaryTitle', name: ISO7200_CAPTIONS_EN['tb7200.supplementary'], chars: 30, mandatory: false },
  { param: 'ResponsibleDepartment', name: ISO7200_CAPTIONS_EN['tb7200.department'], chars: 10, mandatory: false },
  { param: 'TechnicalReference', name: ISO7200_CAPTIONS_EN['tb7200.reference'], chars: 20, mandatory: false },
  { param: 'ApprovedBy', name: ISO7200_CAPTIONS_EN['tb7200.approved'], chars: 20, mandatory: true },
  { param: 'DrawnBy', name: ISO7200_CAPTIONS_EN['tb7200.creator'], chars: 20, mandatory: true },
  { param: 'DocumentType', name: ISO7200_CAPTIONS_EN['tb7200.type'], chars: 30, mandatory: true },
  { param: 'Keywords', name: ISO7200_CAPTIONS_EN['tb7200.keywords'], chars: null, mandatory: false },
  { param: 'DocumentStatus', name: ISO7200_CAPTIONS_EN['tb7200.status'], chars: 20, mandatory: false },
  { param: 'PaperSize', name: ISO7200_CAPTIONS_EN['tb7200.paper'], chars: 4, mandatory: false },
];

/** The cell's caption in the layout, for the parameter: the muted text that goes before the value that prints it. Absent when the layout has no such cell. */
function captionOf(template: TitleBlockTemplate, param: string, lookup: (name: string) => string | undefined): string | undefined {
  let caption: string | undefined;
  for (const item of template.items) {
    if (item.kind !== 'text') continue;
    if (item.muted) caption = resolveParamText(item.text, lookup);
    else if (item.text === `{${param}}`) return caption;
  }
  return undefined;
}

/** What the check says about one value on one sheet: `missing` (a mandatory field is empty) or `long` (over the recommended length, a warning). */
export interface Iso7200Misfit {
  sheet: string;
  field: string;
  kind: 'missing' | 'long';
  /** `long`: the value's length and the recommended one. */
  chars?: number;
  max?: number;
}

/** The ISO 7200 findings of `sheets` under `template`; none for any other layout. `sheet` is the label the caller gives each sheet. */
export function iso7200Misfits(template: TitleBlockTemplate, sheets: readonly { sheet: string; lookup: (name: string) => string | undefined }[]): Iso7200Misfit[] {
  if (!isIso7200(template)) return [];
  const out: Iso7200Misfit[] = [];
  for (const { sheet, lookup } of sheets) {
    for (const f of ISO7200_FIELDS) {
      const value = (lookup(f.param) ?? '').trim();
      const field = captionOf(template, f.param, lookup) ?? f.name;
      if (value === '' && f.mandatory) out.push({ sheet, field, kind: 'missing' });
      else if (f.chars !== null && f.lengthChecked !== false && [...value].length > f.chars) out.push({ sheet, field, kind: 'long', chars: [...value].length, max: f.chars });
    }
  }
  return out;
}
