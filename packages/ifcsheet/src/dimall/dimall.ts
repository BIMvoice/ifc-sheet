/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL as one pure function (#707): the dimension strings an architect draws around a building and through its rooms, from
 * what the plan in front carries. The app, the command line and MCP each build the inputs from where they keep the project and
 * apply the result; none of them plans. The result names its messages by translation key and parameters, never as text.
 */

import type { StyleBook } from '../draft-look.js';
import type { DraftEntity, EntityShape, Pt } from '../draft-types.js';
import type { Rect } from '../text-leader.js';
import type { SheetLocale } from '../units-and-numbers.js';
import { dimensionDrafts, isDimAll } from './apply.js';
import { planDetailDimAll, planSectionDimAll } from './detail.js';
import type { DetailInputs } from './detail-plan.js';
import { isRoomDim, roomDrafts, roomStamp } from './apply-rooms.js';
import { stringsThroughHeads, symbolPieces } from './avoid.js';
import type { DraftReader, RectsOf } from './measure.js';
import { drawnOut, maskedOver, maskOverLines } from './over-lines.js';
import { planDimensions } from './plan.js';
import { roomLabelMoves } from './room-labels.js';
import { roomScene } from './room-scene.js';
import { clearTags } from './tag-clear.js';
import type { PlanPart } from './types.js';

export interface DimAllInputs {
  viewId: string;
  layerId: string;
  /** The drafts the view carries now. */
  placed: readonly DraftEntity[];
  /** The walls, doors and windows the plan is cut through. */
  parts: readonly PlanPart[];
  /** The model's spaces on the plan: GlobalId and outline, drawing space. */
  rooms: readonly { guid: string; ring: readonly Pt[] }[];
  /** What the drawing carries besides the drafts (a dashed one may be crossed by a dimension line), and its lines. */
  obstacles: readonly (Rect & { dashed?: boolean })[];
  lines?: readonly { a: Pt; b: Pt }[];
  /** The lines across its rooms a sheet draws (`acrossLinesOf`): a room's figure keeps off them where it can. */
  acrossLines?: readonly { a: Pt; b: Pt }[];
  /** Those of them a sheet draws on past the building, to the letters beyond the dimensions: the sections' cut lines (`sectionCutLines`). */
  cutLines?: readonly { a: Pt; b: Pt }[];
  /** The next id of a draft. */
  newId: () => string;
  book: StyleBook;
  /** Drawing units per paper millimetre where the view is drawn. */
  paperUnit: number;
  /** Paper millimetres from the building to the first string (the dimension style's offset). */
  firstMm?: number | undefined;
  settings: { textHeight: number; textStyle: string; dimStyle: string };
  /** The language and "Units and numbers" the figures are printed in; default English, the style's own unit. */
  locale?: SheetLocale;
  /** The GlobalId of a plan part, to stamp on the dimension that measures it. */
  guidOf?: (partId: number) => string | null;
  reader: DraftReader;
  rectsOf: RectsOf;
  /** Set on a detail at a detail scale (1:50 and finer): what the cut is dimensioned through, not the facades of a building (`detail.ts`). */
  detail?: DetailInputs;
  /** Set on a whole section: the heights beside it are dimensioned (`section-plan.ts`); its crop is all the drawing shows. */
  section?: DetailInputs | undefined;
}

/** The keys DIMALL says things with; the app's catalogue has them (`drafting.msg.dimAll*`). */
export type DimAllKey = 'drafting.msg.dimAllNone' | 'drafting.msg.dimAllNoRooms' | 'drafting.msg.dimAllHave' | 'drafting.msg.dimAllDone' | 'drafting.msg.dimAllDropped' | 'drafting.msg.dimAllTagsMoved' | 'drafting.msg.dimAllOpenings' | 'drafting.msg.dimAllHeads';

export interface DimAllMessage {
  key: DimAllKey;
  params?: Record<string, number>;
}

export interface DimAllResult {
  /** The dimensions to add. */
  add: DraftEntity[];
  /** Tags that slid clear of the strings, by draft id: the shape each takes. */
  update: Map<string, EntityShape>;
  messages: DimAllMessage[];
}

/** How far past the building a cut line may run to its letter, beyond every dimension string (paper millimetres). */
const CUT_REACH_MM = 100;

/** What a run of DIMALL on the plan adds, moves and says. A second run adds only what is missing. */
export function planDimAll(inputs: DimAllInputs): DimAllResult {
  if (inputs.detail) return planDetailDimAll(inputs);
  if (inputs.section) return planSectionDimAll(inputs);
  const { placed, settings, reader, rectsOf } = inputs;
  const none = new Map<string, EntityShape>();
  const link = (d: DraftEntity) => reader.sectionLink(d) === null;
  // Tags, notes and labels already on the plan (TAGALL runs first): the strings stand beyond the ones in front of a facade. A section symbol is its own case (`stringsThroughHeads`), dimensions are what is being drawn.
  const clear = rectsOf(placed.filter((d) => d.shape.type !== 'dimension' && link(d)));
  const plan = planDimensions(inputs.parts, { paperUnit: inputs.paperUnit, textHeight: settings.textHeight, ...(inputs.firstMm !== undefined ? { firstMm: inputs.firstMm } : {}), clear, lines: [...(inputs.lines ?? []), ...(inputs.acrossLines ?? [])] });
  // A tag out on its leader in front of a facade slides along it clear of the strings' extension lines.
  const tags = placed.filter((d) => d.shape.type !== 'dimension' && link(d));
  const moves = clearTags(plan, tags, [...rectsOf(placed.filter((d) => d.shape.type !== 'text' || !d.shape.leader)), ...inputs.obstacles], settings.textHeight, reader);
  let moved = moves.size ? placed.map((d) => (moves.has(d.id) ? { ...d, shape: moves.get(d.id)! } : d)) : placed;
  // The rooms of the plan, from the model's spaces: each gets its clear width and depth, placed clear of everything the view carries (its own earlier room dimensions are what is being redrawn).
  let others = moved.filter((d) => !isRoomDim(d));
  const pieces = symbolPieces(others, reader);
  const scene = roomScene(inputs, pieces);
  const planRooms = (kept: readonly DraftEntity[]) => scene.plan(kept);
  let rooms = planRooms(others);
  // A name in the way of its room's dimensions steps aside, in a room that has no place for one the view does not carry yet.
  const have = new Set([...rooms.chains.map((c) => c.key), ...placed.filter(isRoomDim).map((d) => String(d.params.dimAll).split('|')[0])]);
  const aside = roomLabelMoves({
    rooms: inputs.rooms.filter((r) => ['x', 'y'].some((dir) => !have.has(`room:${r.guid}:${dir}`))),
    drafts: others, rectsOf: scene.rectsOf, blocked: inputs.obstacles, lines: inputs.lines ?? [], acrossLines: inputs.acrossLines ?? [], height: settings.textHeight,
    missingIn: (room) => { const local = scene.around(room); return (drafts) => local.plan(drafts).dropped; },
  });
  if (aside.size > 0) {
    for (const [id, shape] of aside) moves.set(id, shape);
    const now = (d: DraftEntity) => (aside.has(d.id) ? { ...d, shape: aside.get(d.id)! } : d);
    [moved, others] = [moved.map(now), others.map(now)];
    rooms = planRooms(others);
  }
  // A room dimension of an earlier run that this plan no longer draws (the model was reloaded with a wall moved) stays where it is, and the new one keeps clear of it (#967).
  const current = new Set(rooms.chains.map(roomStamp));
  const stale = moved.filter((d) => isRoomDim(d) && !current.has(String(d.params.dimAll)));
  if (stale.length > 0) rooms = planRooms([...others, ...stale]);
  if (plan.strings.length === 0 && rooms.chains.length === 0) {
    return { add: [], update: none, messages: [{ key: 'drafting.msg.dimAllNone' }, ...(rooms.noRooms ? [{ key: 'drafting.msg.dimAllNoRooms' as const }] : [])] };
  }
  const target = {
    viewId: inputs.viewId, layerId: inputs.layerId, textHeight: settings.textHeight, textStyle: settings.textStyle, dimStyle: settings.dimStyle,
    newId: inputs.newId, book: inputs.book, paperUnit: inputs.paperUnit, reader,
    ...(inputs.locale !== undefined ? { locale: inputs.locale } : {}),
    ...(inputs.guidOf ? { guidOf: inputs.guidOf } : {}),
    clear: rectsOf(moved.filter((d) => d.shape.type !== 'dimension' && link(d))),
  };
  const add = [...dimensionDrafts(plan, target, placed.filter(isDimAll), placed), ...roomDrafts(rooms, target, placed.filter(isDimAll), placed, new Map(inputs.rooms.map((r) => [r.guid, r.ring])))];
  // What a line across the plan runs through all the same has paper behind it.
  const across = [...(inputs.acrossLines ?? []), ...[...(inputs.cutLines ?? []), ...pieces.filter((p) => p.kind === 'cut')].map((l) => drawnOut(l, CUT_REACH_MM * inputs.paperUnit))];
  for (const d of moved) {
    if (d.params.atype !== 'tagall-room') continue;
    const shape = maskedOver(d.shape, across, reader.measure);
    if (shape !== d.shape) moves.set(d.id, shape);
  }
  if (add.length === 0) return { add, update: none, messages: [{ key: 'drafting.msg.dimAllHave' }] };
  const crossed = stringsThroughHeads(plan.strings, symbolPieces(placed, reader), settings.textHeight);
  const left = plan.droppedStrings + rooms.dropped;
  const messages: DimAllMessage[] = [{ key: 'drafting.msg.dimAllDone', params: { count: add.length, strings: plan.strings.length + rooms.chains.length, skipped: plan.skippedFacades } }];
  if (left > 0) messages.push({ key: 'drafting.msg.dimAllDropped', params: { count: left } });
  if (moves.size > 0) messages.push({ key: 'drafting.msg.dimAllTagsMoved', params: { count: moves.size } });
  if (rooms.noRooms) messages.push({ key: 'drafting.msg.dimAllNoRooms' });
  if (plan.droppedOpenings > 0) messages.push({ key: 'drafting.msg.dimAllOpenings', params: { count: plan.droppedOpenings } });
  if (crossed > 0) messages.push({ key: 'drafting.msg.dimAllHeads', params: { count: crossed } });
  return { add: maskOverLines(add, across, reader.measure), update: moves, messages };
}
