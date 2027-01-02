/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


/** The title block: layout, parameters, sources, revisions, the standard and the Romanian block, and text measuring. Add new exports of this area here, not in `../index.ts`. */

// The title block's layout, parameters and printing
export { printTitleBlock, sheetFields, sheetLookup, titleBlockField, titleBlockMisfits, type TitleBlockMisfit } from '../title-block-print.js';
export { formatTitleBlockDate } from '../title-block-date.js';
export { sheetScaleLine, sheetScaleText } from '../sheet-scale.js';
export { LOGO_FIELD, LOGO_MAX_BYTES, TITLE_BLOCK_FIELDS, titleBlockOf, withTypedProjectName, type TitleBlockField } from '../title-block-fields.js';
export {
  DEFAULT_SOURCES, effectiveFields, fieldsWithoutSource, isPlaceholder, MODEL_ENTITIES, OWNER_PARTS, PRESET_SOURCES, projectNameFromFile, projectTitleFields, readTitleSources, resolveField, resolvedTitleBlock, resolveTitleBlock,
  sameSource, sourcesOf, sourceText, withSources,
  type ModelEntity, type ModelFacts as TitleBlockFacts, type OwnerPart, type ResolvedField, type TitleSource, type TitleSources,
} from '../title-block-sources.js';
export { readStoreFacts, SILENT_FACTS, type FactOverrides } from '../title-block-records.js';
export { cloudRevisionId, currentRevisionOf, REVISION_ID_PARAM, sheetRevisions, type CurrentRevision, type ProjectRevision, type RevisionDraft, type RevisionSource } from '../revisions.js';
export { DEFAULT_SHEET_TYPE, DEFAULT_SHEET_WEIGHTS, DEFAULT_TITLE_BLOCK_METRICS, jobParamsOf, standardTitleBlock, STANDARD_CAPTIONS_EN, STANDARD_CAPTIONS_RO, standardCaptionsFor, type StandardCaption, type TitleBlockMetrics } from '../title-block-standard.js';
export { BUILTIN_PARAMS, FIELD_PARAMS, fieldBuiltins, paramLookup, resolveParamText, SOFT_BUILTINS, TOKEN, type BuiltinParam, type TitleBlockParam } from '../title-block-params.js';
export { fitCell, fitText, ITEM_KINDS, MAX_CELL_LINES, MAX_TEXT, TEXT_FIT_MIN, TITLE_BLOCK_MUTED_INK, type CellLine, type FittedCell, type TemplateItem, type TemplateLine, type TemplateLogo, type TemplateRect, type TemplateText, type TitleBlockTemplate } from '../title-block-template.js';
export { textWidthEm, truncateToWidth } from '../text-width.js';
export { readTitleBlockTemplate } from '../title-block-template-read.js';
export { MAX_TEMPLATE_ITEMS, PLACEABLE_FIELDS, TitleBlockImportError, importTitleBlockDxf, importTitleBlockSvg, ownTitleBlockPack, placeField, placedFields, type ImportedTitleBlock, type PlaceFieldOptions } from '../title-block-import.js';
export { checkParamName, PARAM_NAME, readSheetParams, readTitleBlock, readTitleBlockParams, type ParamNameProblem } from '../title-block-file-read.js';
export { RO_COLUMNS, RO_ONLY_CAPTIONS_EN, RO_ROWS, TITLE_BLOCK_CAPTIONS_RO, romanianTitleBlock, type RoCaption, type RoOnlyCaption } from '../title-block-ro.js';
export { resolvedTextDraft, resolvedTextDrafts } from '../draft-text-params.js';
export { ISO7200_CAPTIONS_DE, ISO7200_CAPTIONS_EN, ISO7200_CAPTIONS_RO, ISO7200_ID_PREFIX, iso7200CaptionsFor, iso7200TitleBlock, isIso7200, type Iso7200Caption } from '../title-block-iso7200.js';
export { ISO7200_FIELDS, iso7200Misfits, type Iso7200Field, type Iso7200Misfit } from '../title-block-iso7200-check.js';
export { documentTypeOf, iso7200Values, languageCodeOf, type Iso7200Input } from '../title-block-iso7200-values.js';
