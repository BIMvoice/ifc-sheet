/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { renewedDimensionsRo } from '../catalogues/renewed-dimensions.ro';
import { viewContainersRo } from '../catalogues/view-containers.ro';
import { polylineCardRo } from '../catalogues/polyline-card.ro';
import { newProjectRo } from '../catalogues/new-project.ro';
import { projectNavigatorRo } from '../catalogues/project-navigator.ro';
import { penRo } from '../catalogues/pen.ro';
import { planSlotsRo } from '../catalogues/plan-slots.ro';
import { repeatToolRo } from '../catalogues/repeat-tool.ro';
import { manualValidationRo } from '../catalogues/manual-validation.ro';
import { measuredQuantitiesRo } from '../catalogues/measured-quantities.ro';
import { modelReloadRo } from '../catalogues/model-reload.ro';
import { modelReloadSourceRo } from '../catalogues/model-reload-source.ro';
import { miscPanelsBRo } from '../catalogues/misc-panels-b.ro';
import { miscReachableRo } from '../catalogues/misc-reachable.ro';
import { mutationPermissionRo } from '../catalogues/mutation-permission.ro';
import { namesRo } from '../catalogues/names.ro';
import { planDepthRo } from '../catalogues/plan-depth.ro';
import { phoneToolsRo } from '../catalogues/phone-tools.ro';
import { phoneViewRo } from '../catalogues/phone-view.ro';
import { phoneWebgpuRo } from '../catalogues/phone-webgpu.ro';
import { placeAllRo } from '../catalogues/place-all.ro';
import { placedElsewhereRo } from '../catalogues/placed-elsewhere.ro';
import { planOverheadRo } from '../catalogues/plan-overhead.ro';
import { norwayRo } from '../catalogues/norway.ro';
import { officeTemplateRo } from '../catalogues/office-template.ro';
import { offlineRo } from '../catalogues/offline.ro';
import { narrowWindowRo } from '../catalogues/narrow-window.ro';
import { onboardingRo } from '../catalogues/onboarding.ro';
import { pacRo } from '../catalogues/pac.ro';
import { panelTitlesRo } from '../catalogues/panel-titles.ro';
import { phasesRo } from '../catalogues/phases.ro';
import { planOrientationRo } from '../catalogues/plan-orientation.ro';
import { printPreviewRo } from '../catalogues/print-preview.ro';
import { profileSectionRo } from '../catalogues/profile-section.ro';
import { projectPackageRo } from '../catalogues/project-package.ro';
import { remeshRo } from '../catalogues/remesh.ro';
import { reviewRo } from '../catalogues/review.ro';
import { revisionsRo } from '../catalogues/revisions.ro';
import { revisionCloudsRo } from '../catalogues/revision-clouds.ro';
import { roofRo } from '../catalogues/roof.ro';
import { roomScheduleRo } from '../catalogues/room-schedule.ro';
import { regionSelectRo } from '../catalogues/region-select.ro';
import { roomSummaryRo } from '../catalogues/room-summary.ro';
import { scheduleExportRo } from '../catalogues/schedule-export.ro';
import { scaleFieldRo } from '../catalogues/scale-field.ro';
import { selectionBarRo } from '../catalogues/selection-bar.ro';
import { selectionTurnRo } from '../catalogues/selection-turn.ro';
import { setCoarseScaleRo } from '../catalogues/set-coarse-scale.ro';
import { setTemplateRo } from '../catalogues/set-template.ro';
import { sheetBooksRo } from '../catalogues/sheet-books.ro';
import { sheetStatusRo } from '../catalogues/sheet-status.ro';
import { settingsRo } from '../catalogues/settings.ro';
import { sharedCommandsRo } from '../catalogues/shared-commands.ro';
import { sheetContentRo } from '../catalogues/sheet-content.ro';
import { sheetTablesRo } from '../catalogues/sheet-tables.ro';
import { sheetTemplatesRo } from '../catalogues/sheet-templates.ro';
import { sheetsPdfRo } from '../catalogues/sheets-pdf.ro';
import { sheetsRo } from '../catalogues/sheets.ro';
import { shellChromeRo } from '../catalogues/shell-chrome.ro';
import { splitToolRo } from '../catalogues/split-tool.ro';
import { standardsPacksRo } from '../catalogues/standards-packs.ro';
import { styleRulesRo } from '../catalogues/style-rules.ro';
import { tagFieldsRo } from '../catalogues/tag-fields.ro';
import { tagShowsRo } from '../catalogues/tag-shows.ro';
import { tagCardRo } from '../catalogues/tag-card.ro';
import { tagCustomRo } from '../catalogues/tag-custom.ro';
import { symbolToolFieldsRo } from '../catalogues/symbol-tool-fields.ro';
import { titleBlockPrintedRo } from '../catalogues/title-block-printed.ro';
import { titleBlockParamsRo } from '../catalogues/title-block-params.ro';
import { toolCancelRo } from '../catalogues/tool-cancel.ro';
import { titleBlockRoRo } from '../catalogues/title-block-ro.ro';
import { titleBlockIso7200Ro } from '../catalogues/title-block-iso7200.ro';
import { titleBlockSourcesRo } from '../catalogues/title-block-sources.ro';
import { textAlignRo } from '../catalogues/text-align.ro';
import { textLinesRo } from '../catalogues/text-lines.ro';
import { textOnDrawingRo } from '../catalogues/text-on-drawing.ro';
import { textWrapRo } from '../catalogues/text-wrap.ro';
import { toursRo } from '../catalogues/tours.ro';
import { unitsNumbersRo } from '../catalogues/units-numbers.ro';
import { viewCoveringsRo } from '../catalogues/view-coverings.ro';
import { viewFoundationRo } from '../catalogues/view-foundation.ro';
import { viewTemplatesRo } from '../catalogues/view-templates.ro';
import { windowPanesRo } from '../catalogues/window-panes.ro';
import { viewCubeRo } from '../catalogues/view-cube.ro';
import { viewerShellRo } from '../catalogues/viewer-shell.ro';
import { visibilityReasonsRo } from '../catalogues/visibility-reasons.ro';
import { wallArrangeRo } from '../catalogues/wall-arrange.ro';
import { wallExitsRo } from '../catalogues/wall-exits.ro';
import { wallKeyPresetsRo } from '../catalogues/wall-key-presets.ro';
import { wallEditToolsRo } from '../catalogues/wall-edit-tools.ro';
import { wallChamferRo } from '../catalogues/wall-chamfer.ro';
import { wallHideLineRo } from '../catalogues/wall-hide-line.ro';
import { wallEditFieldsRo } from '../catalogues/wall-edit-fields.ro';
import { wallRectangleRo } from '../catalogues/wall-rectangle.ro';
import { wallKeysRo } from '../catalogues/wall-keys.ro';
import { wallMaterialsRo } from '../catalogues/wall-materials.ro';
import { wallReviewRo } from '../catalogues/wall-review.ro';
import { wallPhasesRo } from '../catalogues/wall-phases.ro';
import { sectionCreatedDocsRo } from '../catalogues/section-created-docs.ro';
import { sectionRoomTagsRo } from '../catalogues/section-room-tags.ro';
import { sectionTrayRo } from '../catalogues/section-tray.ro';
import { wallSectionsRo } from '../catalogues/wall-sections.ro';
import { wallRelayoutRo } from '../catalogues/wall-relayout.ro';
import { trackingRo } from '../catalogues/tracking.ro';
import { underlayRo } from '../catalogues/underlay.ro';
import { wallAlignRo } from '../catalogues/wall-align.ro';
import { wallDropRo } from '../catalogues/wall-drop.ro';
import { wallZoomRo } from '../catalogues/wall-zoom.ro';
import { wallCompareRo } from '../catalogues/wall-compare.ro';
import { starRo } from '../catalogues/star.ro';
import { wallIntroActionsRo } from '../catalogues/wall-intro-actions.ro';
import { wallIntroSheetsRo } from '../catalogues/wall-intro-sheets.ro';
import { wallBatchRo } from '../catalogues/wall-batch.ro';
import { wallStartRo } from '../catalogues/wall-start.ro';
import { wallNoSetRo } from '../catalogues/wall-no-set.ro';
import { wallRenameRo } from '../catalogues/wall-rename.ro';
import { wallRo } from '../catalogues/wall.ro';
import { plainHintsRo } from '../catalogues/plain-hints.ro';
import { wallDxfCardRo } from '../catalogues/wall-dxf-card.ro';
import { wallSvgExportRo } from '../catalogues/wall-svg-export.ro';
import { savedFileLineRo } from '../catalogues/saved-file-line.ro';
import { wallUnreadableRo } from '../catalogues/wall-unreadable.ro';
import { whatChangedRo } from '../catalogues/whatchanged.ro';
import { selectMatchRo } from '../catalogues/select-match.ro';
import { whatsNewRo } from '../catalogues/whats-new.ro';
import { measurePanelRo } from '../catalogues/measure-panel.ro';
import { modelTreeRo } from '../catalogues/model-tree.ro';
import { propertiesSelectionRo } from '../catalogues/properties-selection.ro';
import { modelChangesRo } from '../catalogues/model-changes.ro';
import { presentationPanelRo } from '../catalogues/presentation-panel.ro';
import { propertiesSourceRo } from '../catalogues/properties-source.ro';

/** The catalogues whose file starts with `m` to `z` (#144): a sub-barrel keeps the barrel under the module-size limit, and adding a catalogue touches one of them. Static imports, so `TranslationKey` sees every key. */
export const roMZ = {
  ...manualValidationRo,
  ...plainHintsRo,
  ...measuredQuantitiesRo,
  ...modelReloadRo,
  ...modelReloadSourceRo,
  ...miscPanelsBRo,
  ...miscReachableRo,
  ...mutationPermissionRo,
  ...namesRo,
  ...norwayRo,
  ...officeTemplateRo,
  ...offlineRo,
  ...narrowWindowRo,
  ...phoneToolsRo,
  ...phoneViewRo,
  ...phoneWebgpuRo,
  ...onboardingRo,
  ...pacRo,
  ...planDepthRo,
  ...placeAllRo,
  ...placedElsewhereRo,
  ...planOverheadRo,
  ...panelTitlesRo,
  ...phasesRo,
  ...planOrientationRo,
  ...newProjectRo,
  ...projectNavigatorRo,
  ...printPreviewRo,
  ...profileSectionRo,
  ...projectPackageRo,
  ...remeshRo,
  ...reviewRo,
  ...revisionsRo,
  ...revisionCloudsRo,
  ...roofRo,
  ...roomScheduleRo,
  ...regionSelectRo,
  ...roomSummaryRo,
  ...scheduleExportRo,
  ...scaleFieldRo,
  ...selectionBarRo,
  ...selectionTurnRo,
  ...repeatToolRo,
  ...setCoarseScaleRo,
  ...setTemplateRo,
  ...sheetBooksRo,
  ...sheetStatusRo,
  ...settingsRo,
  ...sharedCommandsRo,
  ...sheetContentRo,
  ...sheetTablesRo,
  ...sheetTemplatesRo,
  ...sheetsPdfRo,
  ...sheetsRo,
  ...shellChromeRo,
  ...splitToolRo,
  ...standardsPacksRo,
  ...styleRulesRo,
  ...tagFieldsRo,
  ...symbolToolFieldsRo,
  ...tagShowsRo,
  ...tagCardRo,
  ...tagCustomRo,
  ...titleBlockPrintedRo,
  ...titleBlockParamsRo,
  ...toolCancelRo,
  ...titleBlockRoRo,
  ...titleBlockIso7200Ro,
  ...titleBlockSourcesRo,
  ...textAlignRo,
  ...textLinesRo,
  ...textOnDrawingRo,
  ...textWrapRo,
  ...toursRo,
  ...unitsNumbersRo,
  ...viewCoveringsRo,
  ...viewFoundationRo,
  ...viewTemplatesRo,
  ...windowPanesRo,
  ...viewCubeRo,
  ...viewerShellRo,
  ...visibilityReasonsRo,
  ...wallArrangeRo,
  ...wallExitsRo,
  ...wallKeyPresetsRo,
  ...wallKeysRo,
  ...wallEditToolsRo,
  ...wallChamferRo,
  ...wallHideLineRo,
  ...wallEditFieldsRo,
  ...wallRectangleRo,
  ...wallMaterialsRo,
  ...wallReviewRo,
  ...wallPhasesRo,
  ...sectionRoomTagsRo,
  ...sectionTrayRo,
  ...sectionCreatedDocsRo,
  ...wallSectionsRo,
  ...wallRelayoutRo,
  ...trackingRo,
  ...underlayRo,
  ...starRo,
  ...wallZoomRo,
  ...wallDropRo,
  ...wallAlignRo,
  ...wallCompareRo,
  ...wallIntroActionsRo,
  ...wallIntroSheetsRo,
  ...wallBatchRo,
  ...wallStartRo,
  ...wallNoSetRo,
  ...wallRenameRo,
  ...wallRo,
  ...viewContainersRo,
  ...whatChangedRo,
  ...whatsNewRo,
  ...polylineCardRo,
  ...penRo,
  ...selectMatchRo,
  ...wallDxfCardRo,
  ...wallSvgExportRo,
  ...savedFileLineRo,
  ...wallUnreadableRo,
  ...planSlotsRo,
  ...measurePanelRo,
  ...modelTreeRo,
  ...propertiesSelectionRo,
  ...presentationPanelRo,
  ...modelChangesRo,
  ...propertiesSourceRo,
  ...renewedDimensionsRo,
} as const;
