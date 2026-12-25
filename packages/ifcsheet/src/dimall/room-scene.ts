/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the room dimensions of a plan (`rooms.ts`) keep clear of, read once from what DIMALL is given: the drawing's lines, its
 * symbols and the drafts of the view. `around` is the same scene cut down to one room, for the places its name is tried at
 * (`room-labels.ts`): with the whole floor in every trial, a building of several hundred rooms took three times as long.
 */

import { lookOf } from '../draft-look.js';
import type { DraftEntity, Pt, TextAlign } from '../draft-types.js';
import { textLeaderOf, type Rect } from '../text-leader.js';
import { pieceRects, type SymbolPiece } from './avoid.js';
import type { DimAllInputs } from './dimall.js';
import { printedFigureWidth } from './measure.js';
import { boxOf, rotate } from './outline.js';
import { readPlan } from './read.js';
import { planRoomChains, type RoomPlan } from './rooms.js';

type Room = DimAllInputs['rooms'][number];

export interface RoomScene {
  /** The space each draft takes, a text with the clearance round it. */
  rectsOf: (kept: readonly DraftEntity[]) => Rect[];
  /** The room dimensions with `kept` on the view. */
  plan: (kept: readonly DraftEntity[]) => RoomPlan;
  /** The scene of one room alone, with what stands in and round it. */
  around: (room: Room) => RoomScene;
}

/** How far round a room (metres) what stands there can matter to its dimensions, which lie inside it. */
const ROUND = 1;

const near = (box: Rect, r: Rect) => r.x0 <= box.x1 && box.x0 <= r.x1 && r.y0 <= box.y1 && box.y0 <= r.y1;
const grown = (ring: readonly Pt[]): Rect => { const b = boxOf(ring); return { x0: b.x0 - ROUND, y0: b.y0 - ROUND, x1: b.x1 + ROUND, y1: b.y1 + ROUND }; };

export function roomScene(inputs: DimAllInputs, pieces: readonly SymbolPiece[], read = readPlan(inputs.parts)): RoomScene {
  const { settings, reader, rectsOf } = inputs;
  const { up, right } = reader.measure.frame;
  // The PDF's face is wider than the table the texts are measured by, and a dimension line at a word's edge reads as a letter of it.
  const spaced = (r: Rect, align: TextAlign | undefined): Rect => {
    const m = 0.2 * settings.textHeight, wider = 0.06 * (r.x1 - r.x0), before = align === 'right' ? 1 : align === 'center' ? 0.5 : 0;
    const [x0, x1] = right > 0 ? [before, 1 - before] : [1 - before, before];
    return { x0: r.x0 - m - wider * x0, y0: r.y0, x1: r.x1 + m + wider * x1, y1: r.y1 };
  };
  // A tag out on its leader is its box and the thin leader, not the box round both: between the two there is space for a room's figure.
  const rects = (kept: readonly DraftEntity[]): Rect[] => kept.flatMap((d): Rect[] => {
    if (d.shape.type !== 'text') return rectsOf([d]);
    const { leader: tip, ...text } = d.shape;
    const leader = tip ? textLeaderOf(d.shape, up, reader.measure.widthOf, right) : null;
    if (!leader) return rectsOf([d]).map((r) => (text.frame ? r : spaced(r, text.align)));
    return [...rectsOf([{ ...d, shape: text }]), ...pieceRects([{ kind: 'head', a: leader.from, b: leader.tip }], settings.textHeight * 0.4)];
  });
  const rooms = inputs.rooms.map((r) => ({ id: r.guid, ring: [...r.ring] }));
  const base = {
    textHeight: settings.textHeight,
    measure: reader.measure,
    figureWidth: printedFigureWidth(reader.measure, inputs.book, settings.dimStyle, inputs.locale ?? 'en'),
    figureAbove: lookOf(inputs.book, { dimStyle: settings.dimStyle }).dim.placement === 'above',
    // The drawing's own lines and the cut lines of the section marks: a figure keeps clear of them, a dimension line may cross them.
    lines: [...(inputs.lines ?? []), ...pieces.filter((p) => p.kind === 'cut').map((p) => ({ a: p.a, b: p.b }))],
    ...(inputs.acrossLines ? { acrossLines: inputs.acrossLines } : {}),
  };
  const standing = [
    ...pieceRects(pieces.filter((p) => p.kind === 'head'), settings.textHeight * 0.2),
    ...inputs.obstacles.map(({ dashed, ...r }) => ({ ...r, ...(dashed ? { crossable: true } : {}) })),
  ];
  return {
    rectsOf: rects,
    plan: (kept) => planRoomChains(inputs.parts, rooms, { ...base, obstacles: [...rects(kept), ...standing] }, read),
    around: (room) => {
      const area = grown(room.ring), inFrame = grown(room.ring.map((p) => rotate(p, -read.angle)));
      const lines = <T extends { a: Pt; b: Pt }>(list: readonly T[]): T[] => list.filter((l) => near(area, boxOf([l.a, l.b])));
      return roomScene({
        ...inputs, rooms: [room], obstacles: inputs.obstacles.filter((r) => near(area, r)),
        ...(inputs.lines ? { lines: lines(inputs.lines) } : {}), ...(inputs.acrossLines ? { acrossLines: lines(inputs.acrossLines) } : {}),
      }, pieces.filter((p) => near(area, boxOf(p.box ?? [p.a, p.b]))), {
        ...read,
        wallBoxes: read.wallBoxes.filter((b) => near(inFrame, b)), bridged: read.bridged.filter((o) => near(inFrame, o.box)), offAxis: read.offAxis.filter((r) => near(inFrame, boxOf(r))),
      });
    },
  };
}
