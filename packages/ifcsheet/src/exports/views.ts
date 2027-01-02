/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */


/** The document and what draws a view: classification, view templates, per-element graphics, the styler and the pens. Add new exports of this area here, not in `../index.ts`. */

// The document
export type {
  AxonometricPreset, CameraViewpoint, CategoryGraphics, CategoryLineWeight, CustomPaper, DisciplineId, DraftingProjectView,
  ElevationDirection, ElevationProjectView, ElongatedPaper, GridEnds, GroupPattern, InteriorElevation, NumberGroup, NumberingScheme,
  Paper, PaperSize, PhaseId, PhaseStyle, PlanProjectView, ProjectDocument, ProjectionMode, ProjectLevel, ProjectModelRef, ProjectSheet,
  ProjectView, ProjectViewBase, ProjectViewKind, SectionCustomPlane, SectionPlaneAxis, SectionProjectPlane, SectionProjectView,
  SheetFrame, SheetTemplate, SheetViewport, TemplateSeries, ThreeDProjection, ThreeDProjectView, TitleBlockPosition, ViewDetail,
  ViewGraphics, ViewGridGraphics, ViewPhases, ViewRaster, ProjectViewTemplate, TemplateGraphics, ViewTemplateKind,
  ElementGraphics, ElementLineStyle, GlobalId, LineStyleOverride, LineStyleType, ResolvedViewGraphics, StyleRule, StyleRuleStyle,
} from '../document.js';
// Detail level per view (#444): coarse / medium / fine, the scale's default, and the one function that simplifies a drawing by it
export { COARSE_FROM_SCALE, DETAIL_LEVELS, FINE_UP_TO_SCALE, atDetailLevel, defaultDetailLevel, resolveDetailLevel, type DetailLevel } from '../detail-level.js';
// A view template's class and material mapping (#31)
export {
  CLASSIFICATION_BY, classificationOf, classifiedTypes, mappingsFor, matchKey, parseClassificationRows, readClassificationMapping, readClassificationMappings, readClassificationRule, classificationRuleOf, systemLabel, withRule,
  type ClassificationBy, type ClassificationImport, type ClassificationMapping, type ClassificationModel, type ClassificationProblem, type ClassificationProblemKind, type ClassificationResult, type ClassificationRule, type ClassificationSystem,
  type ClassifiedElement, type ClassifiedType, type ModelClassificationRef,
} from '../classification.js';
export { classKey, itemRules, materialKey, ruleStyleFor, type ItemRules } from '../style-rules.js';
// Coverings left `other` (#960): what an older file says of `other` it still says of them
export { inheritOldCoverings, withCoveringsMark } from '../category-coverings.js';
// View templates (#44): named graphics many views follow, and the one function that layers them
export {
  VIEW_CATEGORY_CLASSES, VIEW_TEMPLATE_KINDS, assignDefaultTemplates, defaultViewTemplates, hiddenClassesOf, resolveViewGraphics, resolveViewport,
  ownGraphicsOf, templateGraphicsOf, templateKindOf, templateOf, untemplatedGraphics, viewportHiddenLayers,
} from '../view-templates.js';
// Single elements in a view (#32, #33): hidden, drawn differently, one line hidden; all by GlobalId
export {
  categoryIdOf, elementShown, hasElementGraphics, hiddenElementIds, hiddenLineElement, hiddenLineEntry, lineHidden, lineKey, lineOverride, orphanElements, resolveElementGraphics, withoutElements,
  type ElementStyle, type OrphanElement,
} from '../element-graphics.js';
// A view limited to spatial containers (#933): the one rule of what a container shows, and every edit of it
export {
  containerShows, hasContainerFilter, isolateContainer, orphanContainers, readContainers, setContainerShown,
  type ContainerNode, type ViewContainers,
} from '../container-filter.js';
export { containerHiddenMeshIds, containerIndexOf, meshesOfView, type ContainerIndex } from '../container-index.js';
// What a structural, foundation or roof plan draws: the one rule, and the one walk that reads what it asks of an element, for the app and the engine
export { emptyDiscipline, emptyDisciplineWhy, type EmptyDiscipline } from '../empty-discipline.js';
export { disciplineKeeps, type DisciplineFacts, type DisciplineModel } from '../discipline-rule.js';
export { boundsKept, disciplineDrawn, disciplineMeasured, disciplineOmits, drawingWith, type DrawsElement, factsOf, hostOfFilling, leftOutIds, loadBearingOf, readDisciplineFacts, rememberedFacts, type FactsSource } from '../discipline-plan.js';
export { hasStructuralPlan, wallBearingOf, type WallSource } from '../wall-bearing.js';
// The style of every face and line of a view (#34): one styler and one pen table for the drafting view, the sheets and every export
export {
  CENTRE_DASH_MM, DASH_MM, DEFAULT_FACE_FILL, DEFAULT_INK, DEFAULT_VIEW_PRESET, HIDDEN_DASH_MM, PEN_TABLE, elementProperties, presetRules, rulesReadProperties, viewOverrideRules, viewStyler,
  type ItemStyle, type PenKind, type PenTable, type StyleItem, type ViewStyleInputs, type ViewStyler, type WeightPair,
} from '../view-style.js';
export { shapesOffLines, withoutHiddenOnShapes, type CoverLine, type SymbolShapes } from '../line-overlap.js';
export { coverLinesOf, hasMergedLines, linesDrawnOnce, mergeAhead, penGroups, penOrder, type MergeAhead, type PenGroup, type PenLayer } from '../drawing-pens.js';
// Like cut faces joined where they meet (#349): no mitre diagonal at a wall corner, no line across a T; the app's styled drawing and the headless sheets call it
export { joinLikeCuts, joinLikeHatches, likeCutKey, likeHatchKeys, type JoinedHatch } from '../cut-join-drawing.js';
export { inDrawOrder, layerOrder, movedInOrder } from '../draw-order.js';
export { fillColourOf, fillLoopsOf, maskingFill } from '../fill-mask.js';
export { makeDraft } from '../make-draft.js';
export type { MakeDraftOptions } from '../make-draft.js';
// Terrain contours on a site plan (#182): marching triangles over a TIN, and the one function that puts them on a plan drawing
export { CONTOUR_DEFAULT_INTERVAL, CONTOUR_MAJOR_EVERY, MAX_CONTOUR_LEVELS, contourLevels, contourLines, isTerrainMesh, type ContourLine } from '../contours.js';
export { predefinedTypeReader } from '../terrain.js';
export { terrainMeshesOf } from '../view-drawings.js';
// The ground of an elevation and a section (#683): one heavy line at the top of the terrain, the cut ground in an earth tone; the app and the engine draw it with this
export { EARTH_TONE, GROUND_OVERHANG_M, drawingWithGround, groundLevelY, leftOutWithoutHidden, type GroundLine } from '../ground.js';
// What a facade elevation draws below its ground line: its outline by default, all of it, or nothing (#557)
export { BELOW_GROUND, atBelowGround, resolveBelowGround, type BelowGround } from '../below-ground.js';
export { contourIntervalOf, withContours, withModelContours } from '../contour-drawing.js';
export { CONTOUR_IFC_TYPE, CONTOUR_LABEL_MM, contourLabelsOf, layoutContourLabels, type ContourLabel, type ContourText } from '../contour-labels.js';
// What a detail and an interior elevation show of their drawing: one crop for the app's views and the engine's sheets
export { drawingInArea, taggedArea } from '../drawing-crop.js';
