/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the ISO 7200 layout's fields say that no typed field holds (`title-block-iso7200.ts`). The standard's data
 * fields map onto the title block like this:
 *
 *   legal owner = `organisation` (and the logo, when set); title = the sheet's name; date of issue = `date`;
 *   sheet number = the sheet's number; revision index = the sheet's current revision (`currentRevisionOf`);
 *   creator = `drawnBy`; approval person = `approvedBy` (not `checkedBy`: the approver is not the checker);
 *   number of sheets, language code and paper size are computed here;
 *   identification number = `documentNumber`, else the project number and the sheet number;
 *   document type = `documentType`, else the kind of the sheet's views, in the language;
 *   document status = `documentStatus`, else the set's status (`sheet-status.ts`), else "Released" on an issued sheet and "In preparation" otherwise;
 *   supplementary title, responsible department, technical reference, classification / key words: typed fields.
 *
 * The app's sheets and this package's PDF both read through {@link iso7200Values}, so a field cannot print one thing
 * on screen and another on paper. Pure.
 */

import type { ProjectSheet, ProjectView } from './document.js';
import { paperLabel } from './paper.js';
import type { BuiltinParam } from './title-block-params.js';

/** The languages the layout's own words (document types, statuses) are written in; any other reads as English. */
type Words = 'en' | 'ro' | 'de';
const wordsOf = (language: string | undefined): Words => (language === 'ro' || language === 'de' ? language : 'en');

/** The kinds of document a sheet is, by what it draws. */
const DOCUMENT_TYPES = {
  plan: { en: 'Floor plan', ro: 'Plan', de: 'Grundriss' },
  elevation: { en: 'Elevation', ro: 'Fațadă', de: 'Ansicht' },
  section: { en: 'Section', ro: 'Secțiune', de: 'Schnitt' },
  '3d': { en: '3D view', ro: 'Vedere 3D', de: '3D-Ansicht' },
  drafting: { en: 'Detail', ro: 'Detaliu', de: 'Detail' },
  schedule: { en: 'Schedule', ro: 'Tabel', de: 'Liste' },
  sheet: { en: 'Sheet', ro: 'Planșă', de: 'Zeichnung' },
} as const satisfies Record<string, Record<Words, string>>;

/** The statuses the standard gives as examples that the layout sets by itself. */
const DOCUMENT_STATUSES = {
  released: { en: 'Released', ro: 'Emis', de: 'Freigegeben' },
  inPreparation: { en: 'In preparation', ro: 'În pregătire', de: 'In Vorbereitung' },
} as const satisfies Record<string, Record<Words, string>>;

/** What a sheet is, by the views it places: its views' kind when they all have one, a schedule when it places none, else a sheet. */
export function documentTypeOf(sheet: Pick<ProjectSheet, 'viewports'>, views: readonly Pick<ProjectView, 'id' | 'kind'>[], language?: string): string {
  const placed = sheet.viewports ?? [];
  const kinds = new Set(placed.flatMap((v) => views.find((x) => x.id === v.viewId)?.kind ?? []));
  const key = kinds.size === 1 ? [...kinds][0] : placed.length > 0 && kinds.size === 0 ? 'schedule' : 'sheet';
  return DOCUMENT_TYPES[key as keyof typeof DOCUMENT_TYPES][wordsOf(language)];
}

/** The ISO 639-1 code of the sheet's language: `ro`, `de`, `en`; another two-letter code stays as it is. */
export function languageCodeOf(language: string | undefined): string {
  const code = (language ?? '').trim().toLowerCase();
  return /^[a-z]{2}$/.test(code) ? code : 'en';
}

/** What the layout reads of the project to say a sheet's fields. */
export interface Iso7200Input {
  sheet: Pick<ProjectSheet, 'number' | 'paper' | 'viewports'>;
  /** The sheet's title block fields as they print (`titleBlockOf`): the typed values and the model's. */
  fields: Readonly<Record<string, string>>;
  /** How many sheets the set has: what `{Page}` counts out of. */
  sheetCount: number;
  views: readonly Pick<ProjectView, 'id' | 'kind'>[];
  /** The interface or `--locale` language. */
  language?: string;
  /** The sheet is printed as part of an issue: its status reads "Released" until someone types one. */
  issued?: boolean;
  /** The status printed on every sheet of the set (`ProjectDocument.sheetStatus`): the cell must not say another. */
  status?: string;
}

/**
 * The ISO 7200 built-ins of one sheet, to be laid over `fieldBuiltins`: the typed fields with their defaults, and the three computed ones (`SheetCount`, `Language`, `PaperSize`).
 * A typed value always wins over a default.
 */
export function iso7200Values(i: Iso7200Input): Partial<Record<BuiltinParam, string>> {
  const typed = (field: string): string => i.fields[field]?.trim() ?? '';
  const words = wordsOf(i.language);
  return {
    // The project number and the sheet number make a number no other sheet of the project has.
    DocumentNumber: typed('documentNumber') || [typed('projectNumber'), i.sheet.number].filter(Boolean).join('-'),
    DocumentType: typed('documentType') || documentTypeOf(i.sheet, i.views, i.language),
    DocumentStatus: typed('documentStatus') || i.status || DOCUMENT_STATUSES[i.issued ? 'released' : 'inPreparation'][words],
    SheetCount: String(i.sheetCount),
    Language: languageCodeOf(i.language),
    PaperSize: paperLabel(i.sheet.paper ?? 'A1'),
  };
}
