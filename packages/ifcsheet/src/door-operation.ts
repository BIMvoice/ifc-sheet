/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A door's handedness as the model states it: `IfcDoor.OperationType`, else its
 * type's (`IfcDoorType.OperationType`, `IfcDoorStyle.OperationType` in IFC2X3). The one rule
 * the plan symbols, the schedule and the headless engine all use.
 *
 * Convention (IFC4.3 `IfcDoorTypeOperationEnum`, buildingSMART
 * https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcDoorTypeOperationEnum.htm):
 * "SINGLE_SWING_LEFT: the hinges are on the left side as viewed in the direction of the positive
 * y-axis", RIGHT likewise on the right; "open to the outside is declared as open into the
 * direction of the positive y-axis", both of the door's ObjectPlacement. Bonsai
 * (IfcOpenShell `bonsai/bim/module/model/door.py`) agrees: a LEFT type puts the hinge at the
 * door's local x = 0 (its minimum X) and a RIGHT type at x = OverallWidth, the leaf opening to +Y.
 * Seen along +Y with Z up, +X is on the right, so LEFT = hinge on local -X, RIGHT = local +X, and
 * the leaf swings to local +Y. A mirrored placement (negative determinant of its axes) is handled
 * by mapping those local directions through the placement as it is, not by assuming it is right-handed.
 */

import type { IfcDataStore } from '@ifc-lite/parser';
import { getAttributeNamesForSchema } from '@ifc-lite/parser';
import { predefinedTypeText } from './schedule-filter.js';
import { attributes, type Live } from './joinery-schedule.js';

export interface DoorOperation {
  /**
   * How the leaf moves: swings on hinges, slides along the wall, folds, turns as the four leaves of a revolving drum (REVOLVING), turns as one
   * leaf about a vertical axis in its middle (`pivot`, REVOLVING_VERTICAL), or lifts / rolls up overhead.
   */
  motion: 'swing' | 'sliding' | 'folding' | 'revolving' | 'pivot' | 'overhead';
  /** The hinged side seen along the opening direction (+Y) of a swinging door; null for a pair of leaves, which has none, and for the other motions. */
  hinge: 'left' | 'right' | null;
  /** The side a single sliding leaf slides to, or a single folding leaf stacks at, seen along +Y; null for a pair and for the other motions. */
  towards: 'left' | 'right' | null;
  /** One leaf or a pair. */
  leaves: 1 | 2;
  /** Swings both ways. */
  doubleActing: boolean;
  /**
   * Of a pair whose leaves swing opposite ways (DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_*), the leaf, seen along +Y, that swings to -Y; the other
   * swings to +Y. Absent for every other operation.
   */
  oppositeLeaf?: 'left' | 'right';
  /** SWING_FIXED_*: the swinging leaf takes one half of the opening, on its hinge side, and a fixed panel the other half. Absent otherwise. */
  fixedPanel?: true;
}

/**
 * A door's operation from an `IfcDoorTypeOperationEnum` value (`.SINGLE_SWING_LEFT.` or bare); null for NOTDEFINED, USERDEFINED and the values
 * not drawn. IFC4.3 names what each value means, and the plan and elevation symbols draw exactly that:
 * - SINGLE_SWING_LEFT / RIGHT: one leaf hinged on that side, opening to +Y;
 * - DOUBLE_SWING_LEFT / RIGHT: one leaf hinged on that side that swings to both sides (double-acting);
 * - DOUBLE_DOOR_SINGLE_SWING / DOUBLE_DOOR_DOUBLE_SWING: a pair of leaves, one hinged on each jamb, swinging one way or both;
 * - SLIDING_TO_LEFT / RIGHT: one leaf sliding along the wall to that side;
 * - DOUBLE_DOOR_SLIDING: two leaves sliding apart, one to each side;
 * - FOLDING_TO_LEFT / RIGHT: one folding leaf stacking on that side;
 * - DOUBLE_DOOR_FOLDING: two folding leaves, one stacking on each jamb;
 * - REVOLVING: four leaves set as a cross, turning about a vertical axis in the middle of the opening (the revolving drum);
 * - REVOLVING_VERTICAL: one panel, revolving about a vertical axis (`pivot`). IFC4.3 defines it only as "Revolving vertical", with no figure;
 *   it is read as one leaf because the enum marks a second panel with DOUBLE_DOOR_ and the four-leaf drum is REVOLVING, and its axis is put
 *   in the middle of the leaf as `IfcWindowPanelOperationEnum.PIVOTVERTICAL` puts it ("hinges are in the middle");
 * - LIFTING_HORIZONTAL / LIFTING_VERTICAL_* / DOUBLE_DOOR_LIFTING_VERTICAL / ROLLINGUP: a panel that lifts or rolls up overhead: it swings nowhere, so no arc.
 * - SWING_FIXED_*: one swinging leaf hinged on that side and one fixed panel (`fixedPanel`); the enum's figure shows each taking half the opening;
 * - DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT / RIGHT: a pair of leaves, one swinging to each side. The enum's figures settle the hand: in
 *   OPPOSITE_LEFT the leaf on the placement's -X jamb swings to -Y and the one on the +X jamb to +Y; OPPOSITE_RIGHT the other way round.
 *   `oppositeLeaf` names the leaf, seen along +Y, that swings to -Y.
 * Left and right are read in the view the swing values name: along the placement's +Y.
 * Source: the IFC4.3 documentation of `IfcDoorTypeOperationEnum` (https://ifc43-docs.standards.buildingsmart.org/, built from
 * github.com/buildingSMART/IFC4.3.x-development `docs/schemas/shared/IfcSharedBldgElements/Types/IfcDoorTypeOperationEnum.md`).
 */
export function parseDoorOperation(value: unknown): DoorOperation | null {
  const v = predefinedTypeText(value);
  const swing = (hinge: 'left' | 'right' | null, leaves: 1 | 2, doubleActing: boolean): DoorOperation => ({ motion: 'swing', hinge, towards: null, leaves, doubleActing });
  const moving = (motion: 'sliding' | 'folding', towards: 'left' | 'right' | null): DoorOperation => ({ motion, hinge: null, towards, leaves: towards ? 1 : 2, doubleActing: false });
  const overhead = (leaves: 1 | 2): DoorOperation => ({ motion: 'overhead', hinge: null, towards: null, leaves, doubleActing: false });
  switch (v) {
    case 'SINGLE_SWING_LEFT': return swing('left', 1, false);
    case 'SINGLE_SWING_RIGHT': return swing('right', 1, false);
    case 'DOUBLE_SWING_LEFT': return swing('left', 1, true);
    case 'DOUBLE_SWING_RIGHT': return swing('right', 1, true);
    // A swing leaf beside a fixed panel: the hand names the leaf's hinge, as SINGLE_SWING_* does and as this repo's writer emits it (joinery-ifc.ts `doorOperation`).
    case 'SWING_FIXED_LEFT': return { ...swing('left', 1, false), fixedPanel: true };
    case 'SWING_FIXED_RIGHT': return { ...swing('right', 1, false), fixedPanel: true };
    // Two leaves swinging opposite ways, as the enum's figures draw them: OPPOSITE_LEFT's left leaf swings to -Y, OPPOSITE_RIGHT's right one.
    case 'DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT': return { ...swing(null, 2, false), oppositeLeaf: 'left' };
    case 'DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_RIGHT': return { ...swing(null, 2, false), oppositeLeaf: 'right' };
    case 'DOUBLE_DOOR_SINGLE_SWING': return swing(null, 2, false);
    case 'DOUBLE_DOOR_DOUBLE_SWING': return swing(null, 2, true);
    case 'SLIDING_TO_LEFT': return moving('sliding', 'left');
    case 'SLIDING_TO_RIGHT': return moving('sliding', 'right');
    case 'DOUBLE_DOOR_SLIDING': return moving('sliding', null);
    case 'FOLDING_TO_LEFT': return moving('folding', 'left');
    case 'FOLDING_TO_RIGHT': return moving('folding', 'right');
    case 'DOUBLE_DOOR_FOLDING': return moving('folding', null);
    case 'LIFTING_HORIZONTAL':
    case 'LIFTING_VERTICAL_LEFT':
    case 'LIFTING_VERTICAL_RIGHT':
    case 'ROLLINGUP': return overhead(1);
    case 'DOUBLE_DOOR_LIFTING_VERTICAL': return overhead(2);
    case 'REVOLVING_VERTICAL': return { motion: 'pivot', hinge: null, towards: null, leaves: 1, doubleActing: false };
    case 'REVOLVING': return { motion: 'revolving', hinge: null, towards: null, leaves: 1, doubleActing: false };
    default: return null;
  }
}

function operationTextAt(dataStore: IfcDataStore, attrs: unknown[] | null, type: string | undefined): string | null {
  if (!attrs || !type) return null;
  const slot = getAttributeNamesForSchema(type, dataStore.schemaVersion).indexOf('OperationType');
  return slot < 0 ? null : predefinedTypeText(attrs[slot]);
}

/**
 * The operation of door `expressId`: its own OperationType, and only when that is NOTDEFINED or absent
 * (IFC2X3 has none on the door) its type's (`typeId`). A USERDEFINED door states no handedness and does not fall through.
 * When neither states one, a door whose Name or whose type's Name says it is a lift door slides (`LIFT_DOOR_OPERATION`): a sample model's
 * 36 `liftdeur` doors (IFC2X3, an IfcDoorStyle of NOTDEFINED operation) were drawn as a pair of swinging leaves into the shaft (#557).
 */
export function doorOperationOf(live: Live, expressId: number, typeId: number | null): DoorOperation | null {
  const { dataStore, view } = live;
  const typeName = (id: number) => String((view?.getNewEntity(id) ?? dataStore.getEntity(id))?.type ?? '');
  const ownAttrs = attributes(live, expressId);
  const own = operationTextAt(dataStore, ownAttrs, typeName(expressId));
  if (own && own !== 'NOTDEFINED') return parseDoorOperation(own);
  const typeAttrs = typeId === null ? null : attributes(live, typeId);
  const inherited = typeId === null ? null : operationTextAt(dataStore, typeAttrs, typeName(typeId));
  if (inherited && inherited !== 'NOTDEFINED') return parseDoorOperation(inherited);
  // Nothing stated: a lift door slides (`LIFT_DOOR_NAME`).
  return [ownAttrs?.[2], typeAttrs?.[2]].some(namesLiftDoor) ? LIFT_DOOR_OPERATION : null;
}

/**
 * A door's or its type's Name that says it is a lift door, in the languages of the models and standards IfcSheet reads: Dutch `liftdeur`,
 * English `lift door` / `elevator door`, German `Aufzugstür` / `Fahrstuhltür`, Norwegian `heisdør`, Romanian `ușă lift`. A lift's car and
 * landing doors slide along the shaft wall; they never swing into it. A word that only ends in `lift` (`forklift`) does not count.
 */
const LIFT_DOOR_NAME = /(?<![a-z])(lift|elevator|aufzugs?|fahrstuhl|heis)[\s_-]*(deur|door|t(?:ü|ue?)r|d(?:ø|o)r)|u(?:ș|ş|s)(?:ă|a)[\s_-]+(?:de[\s_-]+)?lift/i;

/** Whether an IfcRoot Name names a lift door (`LIFT_DOOR_NAME`). */
export function namesLiftDoor(name: unknown): boolean {
  return typeof name === 'string' && LIFT_DOOR_NAME.test(name);
}

/**
 * The operation drawn for a lift door that states none: sliding, as two leaves parting (DOUBLE_DOOR_SLIDING). The name says the door
 * slides but not which way; centre-opening is drawn because it commits to no side, and a model that states SLIDING_TO_LEFT / RIGHT is drawn as it states.
 */
export const LIFT_DOOR_OPERATION: DoorOperation = { motion: 'sliding', hinge: null, towards: null, leaves: 2, doubleActing: false };

/**
 * The hand a door is drawn with when neither it nor its type states one (OperationType unset or NOTDEFINED), relative to its own placement:
 * hinged on local -X, the leaf opening to local +Y, i.e. SINGLE_SWING_LEFT. IfcOpenShell's `add_door_representation` defaults
 * `operation_type` to "SINGLE_SWING_LEFT", and a door Bonsai made without stating one (a sample model's D2 to D5, #679) has exactly that body: hinge at
 * local x = 0, leaf and arc to +Y, whatever its placement. Used for the flips only: the symbol still draws a wide door as a pair of leaves, as it did.
 */
export const UNSTATED_DOOR_OPERATION: DoorOperation = { motion: 'swing', hinge: 'left', towards: null, leaves: 1, doubleActing: false };

export interface Dir2 { x: number; y: number }

/**
 * The plan symbol flips (bit 1: hinge, or the side a sliding / folding leaf goes to, or the jamb of the leaf of an opposite-swinging pair that
 * opens to +Y, on the +u jamb, bit 2: leaf to the -n side) that put the hinge and the swing
 * where `op` says, given the placement's local X and Y axes and the opening's width axis `u` and normal `n`, all in the
 * drawing's frame. null when the placement's X does not run along the opening's width (the symbol is left as it was).
 * Because the axes are the placement's own, a mirrored one flips the result.
 */
export function doorSwingFlips(op: DoorOperation, localX: Dir2, localY: Dir2, u: Dir2, n: Dir2): number | null {
  const dot = (a: Dir2, b: Dir2) => a.x * b.x + a.y * b.y;
  const len = (a: Dir2) => Math.hypot(a.x, a.y);
  if (len(localX) < 1e-9 || len(localY) < 1e-9) return null;
  const along = dot(localX, u) / len(localX);
  const across = dot(localY, n) / len(localY);
  if (Math.abs(along) < 0.7 || Math.abs(across) < 0.7) return null;
  // LEFT: the hinge on local -X.
  const side = op.hinge ?? op.towards ?? (op.oppositeLeaf ? (op.oppositeLeaf === 'left' ? 'right' : 'left') : null);
  const hingeOnU = side === null ? false : (side === 'left') === (along < 0);
  return (hingeOnU ? 1 : 0) | (across < 0 ? 2 : 0);
}
