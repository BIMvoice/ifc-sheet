/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { axisChoicesRo } from '../catalogues/axis-choices.ro';
import { dimensionLeadersRo } from '../catalogues/dimension-leaders.ro';
import { drawingMenuRo } from '../catalogues/drawing-menu.ro';
import { drawingCheckRo } from '../catalogues/drawing-check.ro';
import { drawingCheckModelsRo } from '../catalogues/drawing-check-models.ro';
import { drawingCheckHiddenRo } from '../catalogues/drawing-check-hidden.ro';
import { dimensionChainCardRo } from '../catalogues/dimension-chain-card.ro';
import { dimensionRunRo } from '../catalogues/dimension-run.ro';
import { doorHandsRo } from '../catalogues/door-hands.ro';
import { docsLinksRo } from '../catalogues/docs-links.ro';
import { addDrawingKindsRo } from '../catalogues/add-drawing-kinds.ro';
import { emptyDisciplineRo } from '../catalogues/empty-discipline.ro';
import { ifcsheetTourInviteRo } from '../catalogues/ifcsheet-tour-invite.ro';
import { contoursRo } from '../catalogues/contours.ro';
import { lengthUnitsFootRo } from '../catalogues/length-units-foot.ro';
import { afterReloadRo } from '../catalogues/after-reload.ro';
import { autosaveFullRo } from '../catalogues/autosave-full.ro';
import { belowGroundRo } from '../catalogues/below-ground.ro';
import { annotateAllRo } from '../catalogues/annotate-all.ro';
import { annotatePaletteRo } from '../catalogues/annotate-palette.ro';
import { annotateRunRo } from '../catalogues/annotate-run.ro';
import { annotateScopeRo } from '../catalogues/annotate-scope.ro';
import { annotateSetRo } from '../catalogues/annotate-set.ro';
import { annotatePaperRo } from '../catalogues/annotate-paper.ro';
import { annotateRegisterRo } from '../catalogues/annotate-register.ro';
import { drawingsPerSheetRo } from '../catalogues/drawings-per-sheet.ro';
import { annotateScheduleRo } from '../catalogues/annotate-schedule.ro';
import { annotateWaitRo } from '../catalogues/annotate-wait.ro';
import { annotatedIfcRo } from '../catalogues/annotated-ifc.ro';
import { annotationLabelFrameRo } from '../catalogues/annotation-label-frame.ro';
import { annotationLabelGapRo } from '../catalogues/annotation-label-gap.ro';
import { annotationLeaderEndRo } from '../catalogues/annotation-leader-end.ro';
import { anonymizedExportRo } from '../catalogues/anonymized-export.ro';
import { appearancePickersRo } from '../catalogues/appearance-pickers.ro';
import { boqRo } from '../catalogues/boq.ro';
import { byggesaksbimRo } from '../catalogues/byggesaksbim.ro';
import { cadLayersRo } from '../catalogues/cad-layers.ro';
import { catalogueRo } from '../catalogues/catalogue.ro';
import { changeMarkingRo } from '../catalogues/change-marking.ro';
import { checkLineEditRo } from '../catalogues/check-line-edit.ro';
import { checkRo } from '../catalogues/check.ro';
import { classificationRo } from '../catalogues/classification.ro';
import { colourSchemeRo } from '../catalogues/colour-scheme.ro';
import { commandPaletteRo } from '../catalogues/command-palette.ro';
import { creditsRo } from '../catalogues/credits.ro';
import { cutawayAxoRo } from '../catalogues/cutaway-axo.ro';
import { aiReportsRo } from '../catalogues/ai-reports.ro';
import { documentBlocksRo } from '../catalogues/document-blocks.ro';
import { documentPanelRo } from '../catalogues/document-panel.ro';
import { drawingPanelRo } from '../catalogues/drawing-panel.ro';
import { drawingUnderlayRo } from '../catalogues/drawing-underlay.ro';
import { documentStartRo } from '../catalogues/document-start.ro';
import { contentStorageRo } from '../catalogues/content-storage.ro';
import { documentRo } from '../catalogues/document.ro';
import { draftingRo } from '../catalogues/drafting.ro';
import { drawOrderRo } from '../catalogues/draw-order.ro';
import { drawChoicesRo } from '../catalogues/draw-choices.ro';
import { drawingMainThreadRo } from '../catalogues/drawing-main-thread.ro';
import { draftingStandardsRo } from '../catalogues/drafting-standards.ro';
import { dxfViewRo } from '../catalogues/dxf-view.ro';
import { dxfWorkingFileRo } from '../catalogues/dxf-working-file.ro';
import { dxfSiteRo } from '../catalogues/dxf-site.ro';
import { doorFlipButtonsRo } from '../catalogues/door-flip-buttons.ro';
import { earlierProjectRo } from '../catalogues/earlier-project.ro';
import { cardFoldRo } from '../catalogues/card-fold.ro';
import { keptWorkRo } from '../catalogues/kept-work.ro';
import { elementGraphicsRo } from '../catalogues/element-graphics.ro';
import { joineryDraftRo } from '../catalogues/joinery-draft.ro';
import { exportChangesReviewRo } from '../catalogues/export-changes-review.ro';
import { exportDialogRo } from '../catalogues/export-dialog.ro';
import { exportToastsRo } from '../catalogues/export-toasts.ro';
import { faceRo } from '../catalogues/face.ro';
import { featuresRo } from '../catalogues/features.ro';
import { feedbackRo } from '../catalogues/feedback.ro';
import { federationFallbackRo } from '../catalogues/federation-fallback.ro';
import { fillMaskRo } from '../catalogues/fill-mask.ro';
import { geometryExportDialogsRo } from '../catalogues/geometry-export-dialogs.ro';
import { germanyRo } from '../catalogues/germany.ro';
import { handoverRo } from '../catalogues/handover.ro';
import { hatchAddRo } from '../catalogues/hatch-add.ro';
import { hatchJoinedRo } from '../catalogues/hatch-joined.ro';
import { hierarchyRo } from '../catalogues/hierarchy.ro';
import { idsPanelRo } from '../catalogues/ids-panel.ro';
import { ionUploadRo } from '../catalogues/ion-upload.ro';
import { issueChangesRo } from '../catalogues/issue-changes.ro';
import { issueProgressRo } from '../catalogues/issue-progress.ro';
import { issueRo } from '../catalogues/issue.ro';
import { issuePensRo } from '../catalogues/issue-pens.ro';
import { joineryRo } from '../catalogues/joinery.ro';
import { keyboardShortcutsRo } from '../catalogues/keyboard-shortcuts.ro';
import { ifcClassRo } from '../catalogues/ifc-class.ro';
import { joineryCellRo } from '../catalogues/joinery-cell.ro';
import { joineryBlockRo } from '../catalogues/joinery-block.ro';
import { joineryHeadRo } from '../catalogues/joinery-head.ro';
import { joineryReachRo } from '../catalogues/joinery-reach.ro';
import { joinLinesRo } from '../catalogues/join-lines.ro';
import { landxmlRo } from '../catalogues/landxml.ro';
import { loadPhaseRo } from '../catalogues/load-phase.ro';
import { lineStyleRo } from '../catalogues/line-style.ro';
import { lineStylePlainRo } from '../catalogues/line-style-plain.ro';
import { layerDuplicateRo } from '../catalogues/layer-duplicate.ro';
import { labelPresetsRo } from '../catalogues/labelpresets.ro';
import { labelPresetsMatchRo } from '../catalogues/labelpresets-match.ro';
import { labelAllTypeRo } from '../catalogues/label-all-type.ro';
import { levelNamesRo } from '../catalogues/level-names.ro';
import { listScheduleRo } from '../catalogues/list-schedule.ro';
import { georeferencePanelRo } from '../catalogues/georeference-panel.ro';
import { changesPanelRo } from '../catalogues/changes-panel.ro';
import { landXmlSourceRo } from '../catalogues/landxml-source.ro';
import { listBuilderRo } from '../catalogues/list-builder.ro';
import { filterEditorRo } from '../catalogues/filter-editor.ro';
import { listColumnsRo } from '../catalogues/list-columns.ro';
import { listScopeRo } from '../catalogues/list-scope.ro';
import { listPresetsRo } from '../catalogues/list-presets.ro';
import { listsPanelRo } from '../catalogues/lists-panel.ro';

/** The catalogues whose file starts with `a` to `l` (#144): a sub-barrel keeps the barrel under the module-size limit, and adding a catalogue touches one of them. Static imports, so `TranslationKey` sees every key. */
export const roAL = {
  ...lengthUnitsFootRo,
  ...addDrawingKindsRo,
  ...emptyDisciplineRo,
  ...contoursRo,
  ...annotateAllRo,
  ...annotatePaletteRo,
  ...annotateRunRo,
  ...axisChoicesRo,
  ...annotateScopeRo,
  ...annotateSetRo,
  ...annotatePaperRo,
  ...annotateRegisterRo,
  ...drawingsPerSheetRo,
  ...annotateScheduleRo,
  ...annotateWaitRo,
  ...annotatedIfcRo,
  ...annotationLabelFrameRo,
  ...annotationLabelGapRo,
  ...annotationLeaderEndRo,
  ...anonymizedExportRo,
  ...appearancePickersRo,
  ...boqRo,
  ...byggesaksbimRo,
  ...cadLayersRo,
  ...catalogueRo,
  ...changeMarkingRo,
  ...checkLineEditRo,
  ...checkRo,
  ...classificationRo,
  ...colourSchemeRo,
  ...commandPaletteRo,
  ...creditsRo,
  ...cutawayAxoRo,
  ...aiReportsRo,
  ...documentBlocksRo,
  ...documentPanelRo,
  ...drawingPanelRo,
  ...drawingUnderlayRo,
  ...documentStartRo,
  ...contentStorageRo,
  ...documentRo,
  ...draftingRo,
  ...drawOrderRo,
  ...drawChoicesRo,
  ...drawingMenuRo,
  ...drawingCheckRo,
  ...drawingCheckModelsRo,
  ...drawingCheckHiddenRo,
  ...drawingMainThreadRo,
  ...draftingStandardsRo,
  ...dxfViewRo,
  ...dxfWorkingFileRo,
  ...dxfSiteRo,
  ...doorFlipButtonsRo,
  ...earlierProjectRo,
  ...cardFoldRo,
  ...keptWorkRo,
  ...elementGraphicsRo,
  ...joineryDraftRo,
  ...exportChangesReviewRo,
  ...exportDialogRo,
  ...exportToastsRo,
  ...faceRo,
  ...featuresRo,
  ...feedbackRo,
  ...federationFallbackRo,
  ...ifcClassRo,
  ...fillMaskRo,
  ...geometryExportDialogsRo,
  ...germanyRo,
  ...handoverRo,
  ...hatchAddRo,
  ...hatchJoinedRo,
  ...hierarchyRo,
  ...idsPanelRo,
  ...ifcsheetTourInviteRo,
  ...ionUploadRo,
  ...issueChangesRo,
  ...issueProgressRo,
  ...issueRo,
  ...issuePensRo,
  ...joineryRo,
  ...keyboardShortcutsRo,
  ...joineryCellRo,
  ...joineryHeadRo,
  ...joineryBlockRo,
  ...joineryReachRo,
  ...joinLinesRo,
  ...landxmlRo,
  ...loadPhaseRo,
  ...lineStyleRo,
  ...lineStylePlainRo,
  ...layerDuplicateRo,
  ...listScheduleRo,
  ...labelPresetsRo,
  ...labelPresetsMatchRo,
  ...labelAllTypeRo,
  ...levelNamesRo,
  ...dimensionChainCardRo,
  ...dimensionRunRo,
  ...doorHandsRo,
  ...docsLinksRo,
  ...dimensionLeadersRo,
  ...afterReloadRo,
  ...autosaveFullRo,
  ...belowGroundRo,
  ...georeferencePanelRo,
  ...changesPanelRo,
  ...landXmlSourceRo,
  ...listBuilderRo,
  ...listPresetsRo,
  ...listColumnsRo,
  ...listScopeRo,
  ...filterEditorRo,
  ...listsPanelRo,
} as const;
