/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The plan symbols of doors and windows, and the joinery symbol strokes they are made of: one copy for the app and the headless engine. Add new exports of this area here, not in `../index.ts`. */

// Doors and windows as a plan draws them: read from the mesh, with the stated operation and the configured type
export {
  DOUBLE_LEAF_WIDTH, doorSymbol, hullCandidates, minAreaRect, openingSymbols, symbolShapes, windowGlass, windowSymbol,
  type OpeningRect, type OpeningSymbol,
} from '../opening-symbols.js';
// The host-wall rule: a door or window whose host wall the plan cuts is drawn on it (#586)
export { curtainPartsOf, hostedInCutWall, openingHostsOf, storeyMembersOf } from '../opening-hosts.js';
export { hostWallMeshes } from '../opening-in-wall.js';
export { doorStatedOf } from '../door-stated.js';
export type { DoorStated } from '../door-loose-pieces.js';
// A configured type's strokes in plan, elevation and section, and its plan symbol put where the element is
export {
  elevationSymbol, openingMarks, planSymbol, sectionSymbol, strokeBounds,
  type ElevationOptions, type JoineryStroke, type OpeningConvention, type P2, type PlanOptions, type SectionOptions, type StrokeWeight,
} from '../joinery-symbols.js';
export { typedPlanSymbol, type TypedPlanSymbol } from '../joinery-plan-placement.js';
export { statedDoorElevationSymbol, typedElevationSymbol, type ElevationPlacementOptions } from '../joinery-elevation-placement.js';
export { DEFAULT_SEGMENTAL_RISE, archPoints, headArch, type HeadArch } from '../joinery-head-shape.js';
export { glazingBarStrokes, type BarClip } from '../joinery-glazing-bars.js';
// What a plan draws of its doors and windows: the symbols of a view, by pen, with the bodies they replace left out
export {
  OPENING_CLASS, drawnBySymbol, openingPens, openingReads, openingSheetPens, planOpeningSymbols, simplifyOpeningSymbol, symbolOverhangs, symbolsClipped, viewOpeningSymbols, withoutOpeningBodies,
  type OpeningPen, type OpeningSources,
} from '../plan-openings.js';
// A door's or window's own plan representation in place of its generated symbol (#831)
export { withOwnPlanRepresentations } from '../opening-plan-representation.js';
// Which loaded model draws a door's or window's symbol when several are loaded: the architectural one, and one copy (#830)
export { symbolMeshes, type OpeningSource } from '../opening-owners.js';
export { modelDisciplineOf, type ModelDiscipline } from '../model-discipline.js';
// What an elevation or a section draws of the doors and windows its drawing shows
export { elevationOpeningSymbols, visibleEntities, type ElevationReads } from '../elevation-openings.js';
// What an elevation or section paints on the panes of its windows (#980) and whether it draws the opening lines (#965)
export {
  PANE_CATEGORY, elevationSymbolOptions, openingLinesOn, paneGeometry, panePaintOf,
  type ElevationSymbolOptions, type PaneGeometry, type PanePaint,
} from '../pane-paint.js';
export { PANE_CLASS, panesOnSheet } from '../pane-sheet.js';
// A plan's window draws no hidden line through it (#557): the app's drafting view and sheets cut them as the engine's sheets do
export { closedOutlines, windowFrames, withoutHiddenInWindows } from '../window-hidden.js';
