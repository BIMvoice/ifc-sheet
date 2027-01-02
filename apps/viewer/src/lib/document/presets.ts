/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Document presets (#4594): a blank page, and a coordination cover sheet
 * that shows what bindings do — every value on it comes from the model.
 */
import { newChartSpec } from '../charts/presets.js';
import type { TranslationKey, UseTranslationResult } from '@/i18n';
import { resolveEnglish } from '@/i18n/registry';
import { freshBlockId, freshDocumentId } from './persistence.js';
import { DOCUMENT_VERSION, TABLE_ROWS_DEFAULT, type DocumentBlock, type DocumentSpec, type TableBlock, type TableColumnId, type ValidationRowsMode, type TextBlock } from './types.js';

/** The words a new document starts with: of the language of the app, or English. */
type Words = UseTranslationResult['t'];
/** A field as a text holds it, read when the page is drawn. */
const read = (path: string): string => `{${path}}`;

const text = (style: TextBlock['style'], value: string): TextBlock => ({ kind: 'text', id: freshBlockId(), style, text: value });

export function blankDocument(t: Words = resolveEnglish): DocumentSpec {
  return {
    version: DOCUMENT_VERSION,
    id: freshDocumentId(),
    name: t('documentStart.untitled'),
    page: { size: 'A4', orientation: 'portrait' },
    blocks: [text('title', '{IfcProject.Name}'), text('body', '')],
  };
}

export function coverSheetDocument(t: Words = resolveEnglish): DocumentSpec {
  const blocks: DocumentBlock[] = [
    text('title', '{IfcProject.LongName}'),
    text('body', t('documentStart.cover.project', { project: read('IfcProject.Name'), model: read('Model.Name'), schema: read('Model.Schema'), elements: read('Model.Elements') })),
    text('heading', t('documentStart.cover.place')),
    text('body', t('documentStart.cover.placeLines', {
      site: read('IfcSite.Name'), building: read('IfcBuilding.Name'), storeys: read('Count[IfcBuildingStorey]'),
      walls: read('Count[IfcWall]'), doors: read('Count[IfcDoor]'), windows: read('Count[IfcWindow]'),
    })),
    text('heading', t('documentStart.cover.types')),
    { kind: 'chart', id: freshBlockId(), chart: newChartSpec(), snapshot: true },
    text('body', t('documentStart.cover.issued', { date: read('Today') })),
  ];
  return { version: DOCUMENT_VERSION, id: freshDocumentId(), name: t('documentStart.cover'), page: { size: 'A4', orientation: 'portrait' }, blocks };
}

export const DOCUMENT_PRESETS: ReadonlyArray<{ id: string; nameKey: TranslationKey; create: (t?: Words) => DocumentSpec }> = [
  { id: 'Blank page', nameKey: 'documentStart.blank', create: blankDocument },
  { id: 'Cover sheet', nameKey: 'documentStart.cover', create: coverSheetDocument },
];

/** Binding paths offered by the "Insert field" picker, with what they read. */
export const FIELD_SUGGESTIONS: ReadonlyArray<{ path: string; labelKey: TranslationKey }> = [
  { path: 'IfcProject.Name', labelKey: 'documentStart.field.projectName' },
  { path: 'IfcProject.LongName', labelKey: 'documentStart.field.projectLongName' },
  { path: 'IfcProject.Description', labelKey: 'documentStart.field.projectDescription' },
  { path: 'IfcSite.Name', labelKey: 'documentStart.field.siteName' },
  { path: 'IfcBuilding.Name', labelKey: 'documentStart.field.buildingName' },
  { path: 'IfcBuildingStorey[1].Name', labelKey: 'documentStart.field.firstStoreyName' },
  { path: 'Model.Name', labelKey: 'documentStart.field.modelName' },
  { path: 'Model.Schema', labelKey: 'documentStart.field.schema' },
  { path: 'Model.Elements', labelKey: 'documentStart.field.elements' },
  { path: 'Count[IfcWall]', labelKey: 'documentStart.field.walls' },
  { path: 'Count[IfcSpace]', labelKey: 'documentStart.field.spaces' },
  { path: 'Today', labelKey: 'documentStart.field.today' },
];

/** Default columns for a fresh validation-results table block, per rows mode (#5138): entity rows
 *  lead with what to triage an element by, set rows with what identifies the group and its violation. */
export const DEFAULT_VALIDATION_COLUMNS: Record<ValidationRowsMode, TableColumnId[]> = {
  failed: ['rule', 'result', 'entityType', 'name', 'globalId', 'reason'],
  passed: ['rule', 'result', 'entityType', 'name', 'globalId'],
  all: ['rule', 'result', 'entityType', 'name', 'globalId'],
  sets: ['rule', 'result', 'set', 'members', 'actual', 'expected', 'reason'],
};

/**
 * Append a validation-results table block to `document` (#5138): the helper
 * both the TableBlockEditor's source-kind switch and, from a different
 * panel, the results panel's "Insert results table" affordance (PR 4) call
 * — a pure function so either caller can pass it straight to `upsertDocument`.
 */
export function insertValidationTableBlock(document: DocumentSpec, options: { ruleId?: string; rows?: ValidationRowsMode } = {}): DocumentSpec {
  const rows = options.rows ?? 'failed';
  const block: TableBlock = {
    kind: 'table',
    id: freshBlockId(),
    source: { kind: 'validation', ruleId: options.ruleId, rows, columns: DEFAULT_VALIDATION_COLUMNS[rows] },
    maxRows: TABLE_ROWS_DEFAULT,
  };
  return { ...document, blocks: [...document.blocks, block] };
}
