/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the drafting view in front installs for the session: the reference
 * shapes to snap to, the closed loops a hatch fills, where a level mark gets
 * its reference and number, the view's work plane and the pickers for model
 * elements. The session reads them back through the getters here.
 */

import type { ObstacleBox as Box, ViewElement } from '@bimvoice/ifcsheet';
import type { PlanPart } from '@bimvoice/ifcsheet';
import type { RoomOfPlan } from '@bimvoice/ifcsheet';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { ProjectView } from '@/project/types';
import type { ModelLinePick } from './commands/types';
import type { ElementBox } from './dimension-anchor';
import type { LevelResolver } from './level-mark';
import type { ViewInputs } from './view-inputs';
import type { CutFace } from '@bimvoice/ifcsheet/hatch';
import type { DraftShape, LevelRef, Pt } from './types';

let referenceProvider: (min: Pt, max: Pt) => DraftShape[] = () => [];
/** Picks a model element under an idle click that hit no drafted entity (the view installs it). */
let modelPicker: ((p: Pt, tolerance: number, additive: boolean) => void) | null = null;
let loopProvider: () => Pt[][] = () => [];
let levelProvider: (p: Pt) => number = () => 0;
let levelRefProvider: (p: Pt) => LevelRef = (p) => ({ at: p });
let levelResolver: LevelResolver = (ref) => levelProvider(ref.at);
let planeProvider: () => SectionPlaneConfig | null = () => null;
let viewKindProvider: () => 'plan' | 'section' | 'elevation' | null = () => null;
let viewProvider: () => ProjectView | null = () => null;
/** The model element (renderer id) drawn under a drawing point, from the view in front. */
let elementPicker: (p: Pt) => number | null = () => null;

/** The shapes a view offers to snap to inside a box. */
export function setReferenceProvider(references: (min: Pt, max: Pt) => DraftShape[]): void {
  referenceProvider = references;
}
export const referenceShapesIn = (min: Pt, max: Pt): DraftShape[] => referenceProvider(min, max);

/** The view installs where hatch boundaries and level values come from. */
export function setAnnotationProviders(loops: () => Pt[][], levelAt: (p: Pt) => number): void {
  loopProvider = loops;
  levelProvider = levelAt;
}
export const closedLoopsOfView = (): Pt[][] => loopProvider();
export const levelAtPoint = (p: Pt): number => levelProvider(p);

/**
 * The view installs what a level mark measures: the reference a point gives
 * (a plan names its storey) and the number a reference reads. Without it a
 * point is its own reference and its number is `levelAt`.
 */
export function setLevelReferenceProviders(refAt: (p: Pt) => LevelRef, resolve: LevelResolver): void {
  levelRefProvider = refAt;
  levelResolver = resolve;
}

/** The number a level reference reads in the view in front (null when it cannot be resolved). */
export const resolveLevelRef: LevelResolver = (ref) => levelResolver(ref);
/** The reference a point has in the view in front. */
export const levelRefAt = (p: Pt): LevelRef => levelRefProvider(p);

/** The view installs its work plane and kind (work-plane commands need them). */
export function setWorkPlaneProvider(plane: () => SectionPlaneConfig | null, view: () => ProjectView | null): void {
  planeProvider = plane;
  viewProvider = view;
  viewKindProvider = () => {
    const kind = view()?.kind;
    return kind === 'plan' || kind === 'section' || kind === 'elevation' ? kind : null;
  };
}
export const viewKindOf = (): 'plan' | 'section' | 'elevation' | null => viewKindProvider();

/** The view in front and its work plane, as the commands see them. */
export const activeWorkPlane = (): { plane: SectionPlaneConfig | null; view: ProjectView | null } => ({ plane: planeProvider(), view: viewProvider() });

export function setModelPicker(picker: typeof modelPicker): void {
  modelPicker = picker;
}
export const hasModelPicker = (): boolean => modelPicker !== null;
export const pickModel = (p: Pt, tolerance: number, additive: boolean): void => modelPicker?.(p, tolerance, additive);

/** The line of the model's drawing under a point (the view installs it): what TRIM and EXTEND take when no drafted line is picked. */
let modelLinePicker: (p: Pt, tolerance: number) => ModelLinePick | null = () => null;
export function setModelLinePicker(picker: ((p: Pt, tolerance: number) => ModelLinePick | null) | null): void {
  modelLinePicker = picker ?? (() => null);
}
export const modelLineAt = (p: Pt, tolerance: number): ModelLinePick | null => modelLinePicker(p, tolerance);

export function setElementPicker(picker: ((p: Pt) => number | null) | null): void {
  elementPicker = picker ?? (() => null);
}
export const modelElementAt = (p: Pt): number | null => elementPicker(p);

/** The elements a drawing point is a corner of, with their boxes in the view (a dimension snapped there stays attached to them). */
let elementBoxProvider: (p: Pt) => ElementBox[] = () => [];
export function setElementBoxProvider(provider: ((p: Pt) => ElementBox[]) | null): void {
  elementBoxProvider = provider ?? (() => []);
}
export const elementBoxesAt = (p: Pt): ElementBox[] => elementBoxProvider(p);

/** The model elements the view in front draws, with a point each to label them at. */
let viewElementsProvider: () => ViewElement[] = () => [];
export function setViewElementsProvider(provider: (() => ViewElement[]) | null): void {
  viewElementsProvider = provider ?? (() => []);
}
export const viewElementsOf = (): ViewElement[] => viewElementsProvider();

/** The walls, doors and windows the plan in front is cut through (`dimall/parts.ts`). */
let planPartsProvider: () => PlanPart[] = () => [];
export function setPlanPartsProvider(provider: (() => PlanPart[]) | null): void {
  planPartsProvider = provider ?? (() => []);
}
export const planPartsOf = (): PlanPart[] => planPartsProvider();

/** The rooms the plan in front shows: each space's footprint at the cut and its GlobalId (`tagall/footprint.ts`). */
let roomsProvider: () => RoomOfPlan[] = () => [];
export function setRoomsProvider(provider: (() => RoomOfPlan[]) | null): void {
  roomsProvider = provider ?? (() => []);
}
export const roomsOf = (): RoomOfPlan[] => roomsProvider();

/** The boxes of what the plan in front draws over its cut (door leaves and swings, window frames, roofs, grid): what a tag keeps clear of (`rcp/ceiling-tag-obstacles.ts`). */
let planObstaclesProvider: () => Box[] = () => [];
export function setPlanObstaclesProvider(provider: (() => Box[]) | null): void {
  planObstaclesProvider = provider ?? (() => []);
}
export const planObstaclesOf = (): Box[] => planObstaclesProvider();

/** The lines the plan in front's drawing carries, for the room dimensions of DIMALL. */
let planLinesProvider: () => { a: Pt; b: Pt }[] = () => [];
export function setPlanLinesProvider(provider: (() => { a: Pt; b: Pt }[]) | null): void {
  planLinesProvider = provider ?? (() => []);
}
export const planLinesOf = (): { a: Pt; b: Pt }[] => planLinesProvider();

/** The cut faces of the drawing in front, by element and material (HATCH JOINED, MATERIAL; #985). */
let cutFacesProvider: () => CutFace[] = () => [];
export function setCutFacesProvider(provider: (() => CutFace[]) | null): void {
  cutFacesProvider = provider ?? (() => []);
}
export const cutFacesOfView = (): CutFace[] => cutFacesProvider();

/** The view in front gives the session all it reads from the view and its drawing (`view-inputs.ts`). */
export function installViewInputs(inputs: ViewInputs): void {
  setViewElementsProvider(inputs.viewElements);
  setPlanPartsProvider(inputs.planParts);
  setPlanObstaclesProvider(inputs.planObstacles);
  setRoomsProvider(inputs.rooms);
  setPlanLinesProvider(inputs.planLines ?? null);
  setCutFacesProvider(inputs.cutFaces ?? null);
  setAnnotationProviders(inputs.closedLoops, inputs.levelAt);
  setLevelReferenceProviders(inputs.levelRefAt, inputs.resolveLevel);
  planeProvider = inputs.plane;
  viewProvider = inputs.view;
  viewKindProvider = inputs.viewKind;
}

/** The view in front goes: the session reads no view's data until another is installed. */
export function clearViewInputs(): void {
  setViewElementsProvider(null);
  setPlanPartsProvider(null);
  setPlanObstaclesProvider(null);
  setRoomsProvider(null);
  setPlanLinesProvider(null);
  setCutFacesProvider(null);
}

/** The shapes the view in front offers to snap to, as a function (for `parkViewProviders`' caller: `referenceShapesIn` always asks the current one). */
export const referenceProviderOf = (): ((min: Pt, max: Pt) => DraftShape[]) => referenceProvider;

/**
 * Everything the view in front installed, kept; the returned function puts it back. A drafting view shown over another for a while (the
 * plan symbol editor, #448) installs its own and clears them on leaving, so the one in front has to be given back.
 */
export function parkViewProviders(): () => void {
  const kept = {
    referenceProvider, modelPicker, loopProvider, levelProvider, levelRefProvider, levelResolver, planeProvider, viewKindProvider, viewProvider,
    elementPicker, elementBoxProvider, viewElementsProvider, planPartsProvider, roomsProvider, planObstaclesProvider, planLinesProvider, cutFacesProvider,
  };
  return () => {
    ({
      referenceProvider, modelPicker, loopProvider, levelProvider, levelRefProvider, levelResolver, planeProvider, viewKindProvider, viewProvider,
      elementPicker, elementBoxProvider, viewElementsProvider, planPartsProvider, roomsProvider, planObstaclesProvider, planLinesProvider, cutFacesProvider,
    } = kept);
  };
}

/** What the commands read from the view in front, as the session holds it. */
export function installedViewInputs(): ViewInputs {
  return {
    closedLoops: closedLoopsOfView, levelAt: levelAtPoint, levelRefAt, resolveLevel: resolveLevelRef,
    plane: () => activeWorkPlane().plane, viewKind: viewKindOf, view: () => activeWorkPlane().view,
    viewElements: viewElementsOf, planParts: planPartsOf, planObstacles: planObstaclesOf, rooms: roomsOf, planLines: planLinesOf, cutFaces: cutFacesOfView,
  };
}
