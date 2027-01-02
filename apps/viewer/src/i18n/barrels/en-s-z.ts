/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { starEn } from '../catalogues/star.en';
import { trackingEn } from '../catalogues/tracking.en';
import { underlayEn } from '../catalogues/underlay.en';
import { scanToBimEn } from '../catalogues/scan-to-bim.en';
import { sceneActionsEn } from '../catalogues/scene-actions.en';
import { scheduleExportEn } from '../catalogues/schedule-export.en';
import { scaleFieldEn } from '../catalogues/scale-field.en';
import { scheduleEn } from '../catalogues/schedule.en';
import { scriptPanelEn } from '../catalogues/script-panel.en';
import { searchFiltersEn } from '../catalogues/search-filters.en';
import { searchModalEn } from '../catalogues/search-modal.en';
import { section2dEn } from '../catalogues/section-2d.en';
import { sectionCreatedDocsEn } from '../catalogues/section-created-docs.en';
import { sectionToolEn } from '../catalogues/section-tool.en';
import { selectionTurnEn } from '../catalogues/selection-turn.en';
import { semanticIdentityEn } from '../catalogues/semantic-identity.en';
import { semanticResultsEn } from '../catalogues/semantic-results.en';
import { semanticEn } from '../catalogues/semantic.en';
import { setCoarseScaleEn } from '../catalogues/set-coarse-scale.en';
import { setTemplateEn } from '../catalogues/set-template.en';
import { sheetBooksEn } from '../catalogues/sheet-books.en';
import { sheetStatusEn } from '../catalogues/sheet-status.en';
import { settingsEn } from '../catalogues/settings.en';
import { sharedCommandsEn } from '../catalogues/shared-commands.en';
import { sheetTemplatesEn } from '../catalogues/sheet-templates.en';
import { sheetsPdfEn } from '../catalogues/sheets-pdf.en';
import { sheetsEn } from '../catalogues/sheets.en';
import { shellChromeEn } from '../catalogues/shell-chrome.en';
import { sitePlanEn } from '../catalogues/site-plan.en';
import { sourcesEn } from '../catalogues/sources.en';
import { spaceEnvelopeEn } from '../catalogues/space-envelope.en';
import { splitToolEn } from '../catalogues/split-tool.en';
import { standardsPacksEn } from '../catalogues/standards-packs.en';
import { stairRailingEn } from '../catalogues/stair-railing.en';
import { storeyContextEn } from '../catalogues/storey-context.en';
import { structuralPropertiesEn } from '../catalogues/structural-properties.en';
import { styleRulesEn } from '../catalogues/style-rules.en';
import { sweptDiskInspectionEn } from '../catalogues/swept-disk-inspection.en';
import { tableCorrectionsEn } from '../catalogues/table-corrections.en';
import { tagFieldsEn } from '../catalogues/tag-fields.en';
import { tagShowsEn } from '../catalogues/tag-shows.en';
import { tagCardEn } from '../catalogues/tag-card.en';
import { tagCustomEn } from '../catalogues/tag-custom.en';
import { symbolToolFieldsEn } from '../catalogues/symbol-tool-fields.en';
import { terrainImageryEn } from '../catalogues/terrain-imagery.en';
import { titleBlockPrintedEn } from '../catalogues/title-block-printed.en';
import { titleBlockParamsEn } from '../catalogues/title-block-params.en';
import { toolCancelEn } from '../catalogues/tool-cancel.en';
import { titleBlockRoEn } from '../catalogues/title-block-ro.en';
import { titleBlockIso7200En } from '../catalogues/title-block-iso7200.en';
import { titleBlockSourcesEn } from '../catalogues/title-block-sources.en';
import { textAlignEn } from '../catalogues/text-align.en';
import { textLinesEn } from '../catalogues/text-lines.en';
import { textOnDrawingEn } from '../catalogues/text-on-drawing.en';
import { textWrapEn } from '../catalogues/text-wrap.en';
import { toursEn } from '../catalogues/tours.en';
import { trimExtendEn } from '../catalogues/trim-extend.en';
import { unitsNumbersEn } from '../catalogues/units-numbers.en';
import { urbanEn } from '../catalogues/urban.en';
import { validationEditorEn } from '../catalogues/validation-editor.en';
import { validationPanelEn } from '../catalogues/validation-panel.en';
import { viewCoveringsEn } from '../catalogues/view-coverings.en';
import { viewFoundationEn } from '../catalogues/view-foundation.en';
import { viewGraphicsEn } from '../catalogues/view-graphics.en';
import { viewTemplatesEn } from '../catalogues/view-templates.en';
import { windowPanesEn } from '../catalogues/window-panes.en';
import { viewerShellEn } from '../catalogues/viewer-shell.en';
import { viewCubeEn } from '../catalogues/view-cube.en';
import { viewportLightingEn } from '../catalogues/viewport-lighting.en';
import { visibilityReasonsEn } from '../catalogues/visibility-reasons.en';
import { wallArrangeEn } from '../catalogues/wall-arrange.en';
import { wallExitsEn } from '../catalogues/wall-exits.en';
import { wallFindEn } from '../catalogues/wall-find.en';
import { wallAlignEn } from '../catalogues/wall-align.en';
import { wallDropEn } from '../catalogues/wall-drop.en';
import { wallZoomEn } from '../catalogues/wall-zoom.en';
import { wallCompareEn } from '../catalogues/wall-compare.en';
import { wallKeyPresetsEn } from '../catalogues/wall-key-presets.en';
import { wallEditToolsEn } from '../catalogues/wall-edit-tools.en';
import { wallChamferEn } from '../catalogues/wall-chamfer.en';
import { wallHideLineEn } from '../catalogues/wall-hide-line.en';
import { wallEditFieldsEn } from '../catalogues/wall-edit-fields.en';
import { wallRectangleEn } from '../catalogues/wall-rectangle.en';
import { wallKeysEn } from '../catalogues/wall-keys.en';
import { wallMaterialsEn } from '../catalogues/wall-materials.en';
import { wallRelayoutEn } from '../catalogues/wall-relayout.en';
import { wallReviewEn } from '../catalogues/wall-review.en';
import { wallPhasesEn } from '../catalogues/wall-phases.en';
import { sectionRoomTagsEn } from '../catalogues/section-room-tags.en';
import { sectionTrayEn } from '../catalogues/section-tray.en';
import { wallSectionsEn } from '../catalogues/wall-sections.en';
import { wallIntroActionsEn } from '../catalogues/wall-intro-actions.en';
import { wallIntroSheetsEn } from '../catalogues/wall-intro-sheets.en';
import { wallBatchEn } from '../catalogues/wall-batch.en';
import { wallStartEn } from '../catalogues/wall-start.en';
import { wallNoSetEn } from '../catalogues/wall-no-set.en';
import { wallRenameEn } from '../catalogues/wall-rename.en';
import { wallEn } from '../catalogues/wall.en';
import { viewContainersEn } from '../catalogues/view-containers.en';
import { webgpuTroubleshootingEn } from '../catalogues/webgpu-troubleshooting.en';
import { wallDxfCardEn } from '../catalogues/wall-dxf-card.en';
import { wallSvgExportEn } from '../catalogues/wall-svg-export.en';
import { savedFileLineEn } from '../catalogues/saved-file-line.en';
import { wallUnreadableEn } from '../catalogues/wall-unreadable.en';
import { whatChangedEn } from '../catalogues/whatchanged.en';
import { zonesPanelEn } from '../catalogues/zones-panel.en';
import { selectMatchEn } from '../catalogues/select-match.en';
import { whatsNewEn } from '../catalogues/whats-new.en';

/** The catalogues whose file starts with `s` to `z` (#144): a sub-barrel keeps the barrel under the module-size limit, and adding a catalogue touches one of them. Static imports, so `TranslationKey` sees every key. */
export const enSZ = {
  ...scanToBimEn,
  ...sceneActionsEn,
  ...scheduleExportEn,
  ...scaleFieldEn,
  ...scheduleEn,
  ...scriptPanelEn,
  ...searchFiltersEn,
  ...searchModalEn,
  ...section2dEn,
  ...sectionToolEn,
  ...selectionTurnEn,
  ...semanticIdentityEn,
  ...semanticResultsEn,
  ...semanticEn,
  ...setCoarseScaleEn,
  ...setTemplateEn,
  ...sheetBooksEn,
  ...sheetStatusEn,
  ...settingsEn,
  ...sharedCommandsEn,
  ...sheetTemplatesEn,
  ...sheetsPdfEn,
  ...sheetsEn,
  ...shellChromeEn,
  ...sitePlanEn,
  ...sourcesEn,
  ...spaceEnvelopeEn,
  ...splitToolEn,
  ...standardsPacksEn,
  ...stairRailingEn,
  ...storeyContextEn,
  ...structuralPropertiesEn,
  ...styleRulesEn,
  ...sweptDiskInspectionEn,
  ...tableCorrectionsEn,
  ...tagFieldsEn,
  ...symbolToolFieldsEn,
  ...tagShowsEn,
  ...tagCardEn,
  ...tagCustomEn,
  ...terrainImageryEn,
  ...titleBlockPrintedEn,
  ...titleBlockParamsEn,
  ...toolCancelEn,
  ...titleBlockRoEn,
  ...titleBlockIso7200En,
  ...titleBlockSourcesEn,
  ...textAlignEn,
  ...textLinesEn,
  ...textOnDrawingEn,
  ...textWrapEn,
  ...toursEn,
  ...trimExtendEn,
  ...unitsNumbersEn,
  ...urbanEn,
  ...validationEditorEn,
  ...validationPanelEn,
  ...viewCoveringsEn,
  ...viewFoundationEn,
  ...viewGraphicsEn,
  ...viewTemplatesEn,
  ...viewerShellEn,
  ...viewCubeEn,
  ...viewportLightingEn,
  ...visibilityReasonsEn,
  ...wallArrangeEn,
  ...wallExitsEn,
  ...wallFindEn,
  ...wallRelayoutEn,
  ...wallZoomEn,
  ...wallDropEn,
  ...wallAlignEn,
  ...wallCompareEn,
  ...wallKeyPresetsEn,
  ...wallKeysEn,
  ...wallEditToolsEn,
  ...wallChamferEn,
  ...wallHideLineEn,
  ...wallEditFieldsEn,
  ...wallRectangleEn,
  ...wallMaterialsEn,
  ...wallReviewEn,
  ...wallPhasesEn,
  ...starEn,
  ...trackingEn,
  ...underlayEn,
  ...sectionRoomTagsEn,
  ...sectionTrayEn,
  ...sectionCreatedDocsEn,
  ...wallSectionsEn,
  ...wallIntroActionsEn,
  ...wallIntroSheetsEn,
  ...wallBatchEn,
  ...wallStartEn,
  ...wallNoSetEn,
  ...wallRenameEn,
  ...wallEn,
  ...viewContainersEn,
  ...webgpuTroubleshootingEn,
  ...whatChangedEn,
  ...windowPanesEn,
  ...zonesPanelEn,
  ...whatsNewEn,
  ...selectMatchEn,
  ...wallDxfCardEn,
  ...wallSvgExportEn,
  ...savedFileLineEn,
  ...wallUnreadableEn,
} as const;
