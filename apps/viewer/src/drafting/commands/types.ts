/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting command contract: a small state machine driven by the
 * session (`../session.ts`) from clicks, picks and the command line.
 * Commands never touch the stores directly except through `DraftContext`.
 */

import type { TranslationKey } from '@/i18n';
import type { TagFieldName } from '@/catalogue/types';
import type { SectionPlaneConfig } from '@ifc-lite/drawing-2d';
import type { ViewElement } from '@bimvoice/ifcsheet';
import type { PlanPart } from '@bimvoice/ifcsheet';
import type { RoomOfPlan } from '@bimvoice/ifcsheet';
import type { ProjectView } from '@/project/types';
import type { ObstacleBox as Box } from '@bimvoice/ifcsheet';
import type { CutFace, HatchScope } from '@bimvoice/ifcsheet/hatch';
import type { ElementBox } from '../dimension-anchor';
import type { DraftEntity, DraftShape, LevelRef, Pt } from '../types';

/** A line of the generated drawing picked by a command: its element and where it lies (drawing space). */
export interface ModelLinePick {
  globalId: string;
  a: Pt;
  b: Pt;
}

export type StepResult = 'continue' | 'done';

export interface Prompt {
  key: TranslationKey;
  params?: Record<string, string | number>;
  /**
   * Answers the step offers to click, besides typing: each is submitted as typed. A count, when there is one, shows beside it;
   * `chosen` marks a choice already in effect (a pen's weight), shown pressed. `labelKey` names it in plain words on the tool
   * prompt ("Erase the original" for MIRROR's `E`); the AutoCAD command line shows the word that is typed.
   */
  choices?: readonly { value: string; count?: number; chosen?: boolean; labelKey?: TranslationKey }[];
  /** A colour the step takes as a typed `#rrggbb`, offered as a colour field on the tool prompt: `value` is the one in effect, if any. */
  colour?: { value: string | null; labelKey: TranslationKey };
}

/** What a click on the drawing means at the current step. */
export type InputKind = 'point' | 'pick' | 'stroke';

/** A line the drawing carries; `unseen` when the view does not show it (a hidden line, a space's). */
export interface PlanLine {
  a: Pt;
  b: Pt;
  unseen?: true;
  /** A plan draws it dashed: an edge hidden or over the cut. */
  dashed?: true;
}

export interface DraftContext {
  viewId: string;
  layerId: string;
  /** The view's drafted entities on visible, unlocked layers. */
  entities(): DraftEntity[];
  /** Generated drawing lines near a region, as line shapes (trim/extend boundaries). */
  referenceShapes(min: Pt, max: Pt): DraftShape[];
  selection(): ReadonlySet<string>;
  setSelection(ids: ReadonlySet<string>): void;
  /** Closed loops a hatch can fill: drafted closed shapes and the drawing's cut outlines. */
  closedLoops(): Pt[][];
  /** The drawing's cut faces, each with its element's GlobalId and IfcMaterial: what HATCH JOINED and MATERIAL fill (#985). Absent: none. */
  cutFaces?(): CutFace[];
  /** The height (m) a level mark at this drawing point reports. */
  levelAt(p: Pt): number;
  /** What a level mark placed at `p` measures, and the number a reference reads. */
  levelRefAt(p: Pt): LevelRef;
  resolveLevel(ref: LevelRef): number | null;
  /** The view's work plane (world units), when known. */
  plane(): SectionPlaneConfig | null;
  /** The kind of view being drafted on. */
  viewKind(): 'plan' | 'section' | 'elevation' | null;
  /** The project view being drafted on. */
  view(): ProjectView | null;
  /** The model element (renderer id) drawn under a drawing point, or null. */
  elementAt(p: Pt): number | null;
  /** The elements the point is a corner of, nearest first, with their boxes in the view (a snapped dimension point stays attached to one). */
  elementBoxesAt?(p: Pt): ElementBox[];
  /** Every model element the view draws, with a point to label it at. */
  viewElements(): ViewElement[];
  /** The walls, doors and windows the plan is cut through, for DIMALL. */
  planParts(): PlanPart[];
  /** The boxes of what the plan draws over its cut (door leaves and swings, window frames, roofs, grid): what a ceiling tag keeps clear of. */
  planObstacles(): Box[];
  /** The rooms of the plan in front. */
  rooms(): RoomOfPlan[];
  /** Every line the plan's drawing carries (cut, projected and hidden), drawing space: what a dimension inside a room keeps its figure and its line off. Absent: none. */
  planLines?(): PlanLine[];
  /** +1, or −1 when the drawing is mirrored on screen (a user CCW angle is CW in drawing space). */
  orientation: 1 | -1;
  settings: DraftSettings;
  /** Echo a line into the command history. */
  say(key: TranslationKey, params?: Record<string, string | number>): void;
}

export interface DraftSettings {
  filletRadius: number;
  /** CHAMFER: how far along each line the corner is cut. */
  chamferDistance: number;
  offsetDistance: number | null;
  /** Annotation text height, model metres. */
  textHeight: number;
  hatchPattern: string;
  hatchScale: number;
  hatchAngle: number;
  /** HATCH fills the closed area clicked, the joined cut elements there, or every cut face of the material there (#985). */
  hatchScope: HatchScope;
  extrudeClass: string;
  extrudeDepth: number;
  roofKind: 'flat' | 'mono' | 'gable' | 'hip';
  /** Build a roof system (per-edge rules, covering and structure as parts) rather than one solid. */
  roofSystem: boolean;
  /** ROOF picks an existing closed contour (PICK) rather than drawing the roof's own outline (DRAW, the default). */
  roofPick: boolean;
  /** Degrees. */
  roofSlope: number;
  roofThickness: number;
  roofOverhang: number;
  /** AXIS: the next axis's label (it counts on: 1, 2… / A, B…), bubble, ends, bubble size (model metres; null: four text heights) and line type. */
  axisLabel: string;
  axisBubble: 'circle' | 'square';
  axisEnds: 'both' | 'start' | 'end' | 'none';
  axisSize: number | null;
  axisLineType: 'continuous' | 'dashed' | 'dotted' | 'dashdot';
  /** DIMALIGNED / DIMLINEAR chain further dimensions from the last end (the default) rather than stopping after one. */
  dimContinuous: boolean;
  /** Dimension lines snap onto a close, parallel dimension line while placed or dragged (the ALIGN keyword toggles it). */
  dimAlign: boolean;
  /** The styles new annotations take. */
  currentTextStyle: string;
  currentDimStyle: string;
  /** TAG: what the label shows. */
  tagField: TagFieldName;
  /** The annotation type the next annotation of its tool is stamped with (`params.atype`), or null. */
  annotationType: { id: string; tool: string } | null;
  /** SYMBOL: the symbol placed, its scale factor and rotation (degrees). */
  symbolId: string | null;
  symbolScale: number;
  symbolRotation: number;
  /** MAKESYMBOL: the symbol to redefine from the selection, or null for a new one. */
  symbolTarget: string | null;
}

export interface DraftCommand {
  prompt(): Prompt;
  input(): InputKind;
  /** The rubber-band origin: ortho/polar and typed distances measure from it. */
  basePoint(): Pt | null;
  onPoint?(p: Pt): StepResult;
  onPick?(entity: DraftEntity, at: Pt): StepResult;
  /** A pick step that also takes a window, crossing or lasso: the entities the region takes in (MATCHPROP's targets). A click still comes to `onPick`. */
  onRegion?(entities: DraftEntity[]): StepResult;
  /** A pick step that found no drafted entity under the click: the model's drawing line there, if the command works on those (TRIM, EXTEND). */
  onPickModelLine?(line: ModelLinePick, at: Pt): StepResult;
  /** A pick that found neither a drafted entity nor a line of the model's drawing: a command that takes model lines says why nothing happened. */
  onNoModelLine?(at: Pt): StepResult;
  /** A bare typed number when the step wants a value (radius, angle, distance) rather than a point. */
  wantsValue?(): boolean;
  onValue?(value: number): StepResult;
  /** The step wants free text (a note, a label): the whole line goes to `onText`. */
  wantsText?(): boolean;
  onText?(text: string): StepResult;
  /** Where the words the step wants print (drawing space): the view opens its text editor there, unless AutoCAD mode keeps them in the command line (#168). */
  textAt?(): Pt | null;
  /** When the words follow a leader: the point its last segment runs from, so the editor sits on the side of the end where the words print. */
  textFrom?(): Pt | null;
  /** A one-click answer the step offers on the drawing beside `at` (a Note's "No bend"): pressing it is Enter. */
  shortcut?(): { key: TranslationKey; at: Pt } | null;
  /** Done (`endCommand`): finish with what is drawn so far. Without it, Done is Enter, and a step Enter only advances is cancelled. */
  onDone?(): StepResult;
  /** A typed keyword (e.g. "C" to close); `undefined` if not understood. */
  onKeyword?(word: string): StepResult | undefined;
  onEnter?(): StepResult;
  /** A point step whose press can be dragged into a box (TEXT's paragraph, #978): where it was let go, after `onPoint` took the press. */
  onCorner?(p: Pt): StepResult;
  /** A freehand step (`input()` is 'stroke'): points of the pointer's path while it is down, then its end; `tolerance` is how far the saved line may stray, drawing units. */
  stroke?: { move(p: Pt): void; end(tolerance: number): StepResult };
  /** What the next click would make, dashed; `hover` is the entity under the cursor while the step picks one (TRIM shows the piece it would take away). */
  preview?(cursor: Pt, hover?: DraftEntity | null): DraftShape[];
  /** What the step would add, drawn faintly until it is placed (DIMALL's strings before Enter, `placeAllStep`). */
  ghosts?(): readonly DraftEntity[];
  /** The preview shows what a click does to the entity under the cursor: while it shows, that entity is not lit as well (the lit line would hide the dashed piece). */
  previewsHover?: boolean;
}

export interface DraftCommandDef {
  id: string;
  /** Command-line names, upper case (the first is the canonical name). */
  aliases: string[];
  labelKey: TranslationKey;
  /** Modify commands act on a selection, gathered first when empty. */
  needsSelection?: boolean;
  create(ctx: DraftContext): DraftCommand;
  /** Started in the drafting view, used instead of `create`: the first step, or null when the command did its work, or said why it cannot, as it was named (DIMALL with nothing to add, `placeAllStep`). */
  start?(ctx: DraftContext): DraftCommand | null;
  /** A command that needs no further input: it does its work when named, instead of `create`. `args` is what was typed after its name (only for a command that `takesArgs`). */
  run?(ctx: DraftContext, args: string): void;
  /** The command line may carry text after the name (`ISSUE svg P02`, `WHATCHANGED ACCEPT`). */
  takesArgs?: boolean;
  /** The command works on the project, not on the drawing in front: it runs with no view attached, and when typed it runs even while another tool is waiting for input. */
  projectWide?: boolean;
}
