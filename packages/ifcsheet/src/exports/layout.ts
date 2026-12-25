/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


/** Pure layout: ids, paper, frames, sheet templates, numbering, default views, section proposals and the drawing set. Add new exports of this area here, not in `../index.ts`. */

// Pure layout
export { freshProjectId } from '../ids.js';
export { CUSTOM_MM, ELONGATED_MM, ELONGATED_PAPERS, ISO_PAPERS, PAPER_MM, isCustom, isElongated, paperFromLabel, paperLabel, paperMm, readPaper } from '../paper.js';
export { DEFAULT_FRAME, FRAME_MARGIN_MM, MARGIN_MM, TITLE_BLOCK_MM, drawingAreaIn, frameOf, frameProblem, frameRect, readFrame, titleBlockRect, type FrameProblem, type Rect } from '../sheet-frame.js';
export { BUILT_IN_TEMPLATES, FILING_MARGIN_MM, allTemplates, findTemplate, readSeriesTemplates, readTemplate, templateFields, templateFromSheet } from '../sheet-templates.js';
export {
  DEFAULT_SCHEME, NUMBER_GROUPS, SCHEME_PRESETS, SEQUENTIAL_SCHEME, formatNumber, nextNumber, numberAt, numberGroupOf, numberSheets, planRenumber,
  readNumberingScheme, registerNumberIn, registerSlot, renumbered, typedBeforeSchemes, type OverrideMode, type RenumberRow,
} from '../numbering.js';
export { PROJECT_FILE_FORMAT, PROJECT_FILE_VERSION, declaredVersion } from '../project-version.js';
export { SHEET_SCALES, boundsAbout, fitViewportBox, mmPerMetre, paperOf } from '../viewport-fit.js';
export { paperSigns, placer } from '../viewport-room.js';
export { readSheetStatus, SHEET_STATUS_LINE_MM, SHEET_STATUS_MAX, sheetStatusLayout, type SheetStatusLayout } from '../sheet-status.js';
export { SHEET_NOTE_SIZE, sheetNoteLines, steppedUpNote, rescaledNote, isRescaledNote, type SheetNoteLine } from '../sheet-notes.js';
export {
  DEFAULT_PLAN_CUT_HEIGHT_M, ELEVATION_DIRECTIONS, LEVEL_MATCH_TOLERANCE_M, NEXT_FLOOR_CLEARANCE_M, defaultPlanCutHeight, defaultViews, elevationName, isPlanOf, levelFloorY, levelsFromStoreys, levelsWithoutPlan, namedStorey,
  planDepthBelowCut, planViewFor, resolveLevel, resolvePlanLevel, sameElevation, sameLevel, syncDefaultViews, uniqueViewName, type StoreyBuilding, type StoreyInput,
} from '../view-defaults.js';
export { foundationBottomOf, foundationReach, stairRangesOf, type FoundationReach, type HeightRange } from '../foundation-plan.js';
export { drawingWithoutFarOverhead, drawingWithoutLowerFloor, OVERHEAD_REACH_M, viewCutOptions, viewShowsHidden, viewShowsLowerFloor, type ViewCutOptions } from '../view-cut-options.js';
export { roofIdsOf } from '../roof-overhead.js';
export { drawingWithOverheadRoof } from '../roof-framing.js';
export { automaticDepthOfSpan, boundedProjectionBands, planLevelFloors, planProjectionBands, SECTION_VIEW_DEPTH_FRACTION, storeyFloorsOf, viewOverheadHeight, viewProjection, type BoundedBandsInput, type PlanBandOptions, type PlanLevelFloors, type PlanBandsInput, type ProjectionBands, type ViewProjection } from '../plan-projection.js';
export { DEPTH_MARGIN_M, ELEVATION_CLEARANCE_M, elevationDepth, elevationPlaneOffset, proposalDepth, type Extent3 } from '../set-defaults.js';
export { CUT_OVERHANG_M, PROPOSAL_WALL_TYPES, SAME_CUT_M, SMALLEST_ROOM_M2, proposeSections, type Footprint, type ProposalInput, type RoomFootprint, type SectionProposal } from '../section-proposals.js';
export { customPlaneCenter, sectionPlaneThrough, type WorldPoint } from '../section-plane.js';
export { DRAWINGS_PER_SHEET, type DrawingsPerSheet } from '../set-pack.js';
export { fitsOnSheet } from '../sheet-grid.js';
export {
  PER_SHEET, SET_PAPER, SET_PAPERS, SET_SCALES, TARGET_SCALE, buildDrawingSet, choosePaper, detailedScaleThatFits, drawingArea, fitsScale, fittingScale,
  groundPlan, groupOfView, groupsThatDoNotFit, isSetSheet, overrun, placeViewports, scaleOn, sheetGroup, sheetSeries, viewCentre, viewExtent,
  withViewHung, type Arrangement, type ModelExtent, type SetGroup, type SetInput, type SheetLayout,
} from '../drawing-set.js';
export { boundsInRoom } from '../bounds-in-room.js';
export { sheetScaleReason, type Reason } from '../scale-reason.js';
export { resolveStoreyOriginMeters, storeyFloorY, type Point3 } from '../storey-origin.js';
export { storeyBuildingKeys, storeyBuildings } from '../storey-buildings.js';
export { boundsFromIndex, createEntityBoundsLookup, getEntityBounds, indexMeshesByEntity, isValidCoord, unionEntityBounds, type BoundingBox3D, type Point3D } from '../entity-bounds.js';
export { FRAMING_RULE, boxGap, farElementLabel, frameElements, frameEntities, type FarElement, type FramedElement, type Framing, type FramingOptions } from '../framing.js';
export { storeyElementIds } from '../storey-elements.js';
export { buildingElementIds } from '../building-ids.js';
export { mainBodyFrame, midHeight } from '../main-body.js';
export { isOriginMarker } from '../origin-marker.js';
export { relaySheet, sheetIsAsLaid, type SheetRelayout } from '../sheet-relayout.js';
export { awaitsPlanSlots, drawnBoundsOf, withPlanSlots } from '../plan-slots.js';
export { AXIS_CODE, createMeshOutlineProvider, type MeshOutline2dFn, type MeshOutlineHandle, type MeshOutlineInput, type MeshOutlineProvider } from '../mesh-outline-provider.js';
