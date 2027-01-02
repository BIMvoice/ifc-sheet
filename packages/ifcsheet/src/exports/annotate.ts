/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** "Annotate the set" as plain functions (#707): which commands run on which kind of view, and the annotation presets. Add new exports of this area here, not in `../index.ts`. */

export { ALL_CHOICES, COMMAND_ORDER, choicesFrom, choicesOfTemplate, commandsFor, hasChoices, type AnnotateChoices, type AnnotateCommand, type AnnotatedKind } from '../annotate/choices.js';
export { effectiveOptions, readAnnotationPresets, withPreset, withoutPreset, type AnnotationOptions, type AnnotationPreset } from '../annotate/presets.js';
export { annotateViews, runAnnotateCommand, type AnnotateKey, type AnnotateProgress, type AnnotateReaders, type AnnotateView, type AnnotateViewsInput, type AnnotateViewsResult, type CommandResult, type DraftChange, type DrawingResult, type Outcome, type ReadCall, type ReasonKey, type Said, type SetSummary, type ViewDrafts, type ViewSummary } from '../annotate/views.js';
export { ANNOTATE_WORDS, readAnnotateSpec, type AnnotateSpec } from '../annotate/spec.js';
export { sheetsWithAnnotationRoom, withNextSheets, type AnnotationLayoutInput, type PaperStep, type SheetContinued, type TightSheet } from '../annotation-layout.js';
export { frameOutline, paperBox } from '../sheet-text-frame.js';
