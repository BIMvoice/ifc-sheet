/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room's name in the middle of a narrow room leaves no place for the room's dimensions beside it: a kitchen of 2.15 m had its
 * width and no depth. The name steps aside (or breaks in two lines), the shortest way within its room that lets the most of the room's dimensions stand.
 * Only the tags "Annotate the set" placed move, only when that gains a dimension, and a name out on a leader stays.
 */

import type { DraftEntity, EntityShape, Pt } from '../draft-types.js';
import type { Rect } from '../text-leader.js';
import { boxOf, pointInRing } from './outline.js';
import { segmentHitsRect } from './tag-clear.js';

type Seg = { a: Pt; b: Pt };
type TextShape = Extract<EntityShape, { type: 'text' }>;

/** The most places a name is tried at in one room. */
const MAX_PLACES = 300;

export interface RoomLabelInputs {
  /** The rooms a dimension is missing in: GlobalId and outline. */
  rooms: readonly { guid: string; ring: readonly Pt[] }[];
  /** The drafts of the view. */
  drafts: readonly DraftEntity[];
  /** The space a draft takes, a text with the clearance round it. */
  rectsOf: (drafts: readonly DraftEntity[]) => Rect[];
  /** What else a name keeps off: symbols, and the drawing's lines. */
  blocked: readonly Rect[];
  lines: readonly Seg[];
  /** The lines across the rooms (a section's cut line): a place clear of them comes first. */
  acrossLines: readonly Seg[];
  height: number;
  /** For a room, how many of its dimensions are left out with these drafts in and round it. */
  missingIn: (room: { guid: string; ring: readonly Pt[] }) => (drafts: readonly DraftEntity[]) => number;
}

const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The text as it is and, when its first line has two words or more, with that line's last word on a line of its own. */
function brokenToo(shape: TextShape): TextShape[] {
  const [first, ...rest] = shape.text.split('\n');
  const at = first.trimEnd().lastIndexOf(' ');
  return at > 0 ? [shape, { ...shape, text: [first.slice(0, at), first.slice(at + 1), ...rest].join('\n') }] : [shape];
}

/** The names that step aside, by draft id, each with the shape it takes. */
export function roomLabelMoves(o: RoomLabelInputs): Map<string, EntityShape> {
  const out = new Map<string, EntityShape>();
  let drafts = [...o.drafts];
  for (const room of o.rooms) {
    const label = drafts.find((d) => d.params.atype === 'tagall-room' && d.params.labelOf === room.guid && d.shape.type === 'text' && !d.shape.leader);
    if (!label) continue;
    const area = boxOf(room.ring);
    const round: Rect = { x0: area.x0 - 1, y0: area.y0 - 1, x1: area.x1 + 1, y1: area.y1 + 1 };
    const others = drafts.filter((d) => d !== label && o.rectsOf([d]).some((r) => meet(r, round)));
    const missing = o.missingIn(room);
    const now = missing([...others, label]), least = missing(others);
    if (least >= now) continue;
    const near = <T,>(list: readonly T[], box: (t: T) => Rect) => list.filter((t) => meet(box(t), area));
    const boxes = near([...o.rectsOf(others), ...o.blocked], (r) => r);
    const segBox = (l: Seg): Rect => { const b = boxOf([l.a, l.b]); return { x0: b.x0 - 1e-6, y0: b.y0 - 1e-6, x1: b.x1 + 1e-6, y1: b.y1 + 1e-6 }; };
    const lines = near(o.lines, segBox), across = near(o.acrossLines, segBox);
    const inside = (r: Rect) => [r.x0, (r.x0 + r.x1) / 2, r.x1].every((x) => [r.y0, (r.y0 + r.y1) / 2, r.y1].every((y) => pointInRing({ x, y }, room.ring)));
    const step = Math.max(0.2 * o.height, Math.min(area.x1 - area.x0, area.y1 - area.y0) / 20);
    let best: { left: number; to: DraftEntity } | null = null;
    // As it reads now, then its name broken in two, which a narrow room may have space for beside a dimension.
    for (const shape of brokenToo(label.shape as TextShape)) {
      const [here] = o.rectsOf([{ ...label, shape }]);
      const places: { dx: number; dy: number; crossed: number; far: number }[] = [];
      // Steps from where it stands, and right at the room's sides, where a narrow room has its only place.
      const shifts = (from: number, to: number) => [from + 1e-3, ...Array.from({ length: Math.max(0, Math.floor(to / step) - Math.ceil(from / step) + 1) }, (_, k) => (Math.ceil(from / step) + k) * step), to - 1e-3];
      for (const dx of shifts(area.x0 - here.x0, area.x1 - here.x1)) {
        for (const dy of shifts(area.y0 - here.y0, area.y1 - here.y1)) {
          const r: Rect = { x0: here.x0 + dx, y0: here.y0 + dy, x1: here.x1 + dx, y1: here.y1 + dy };
          if (!inside(r) || boxes.some((b) => meet(b, r)) || lines.some((l) => segmentHitsRect(l, r, 0))) continue;
          places.push({ dx, dy, crossed: across.filter((l) => segmentHitsRect(l, r, 0)).length, far: Math.hypot(dx, dy) });
        }
      }
      places.sort((a, b) => a.crossed - b.crossed || a.far - b.far);
      for (const { dx, dy } of places.slice(0, MAX_PLACES)) {
        const to = { ...label, shape: { ...shape, p: { x: shape.p.x + dx, y: shape.p.y + dy } } };
        const left = missing([...others, to]);
        if (left < (best?.left ?? now)) best = { left, to };
        if (left <= least) break;
      }
      if (best && best.left <= least) break;
    }
    if (!best) continue;
    const { to } = best;
    out.set(label.id, to.shape);
    drafts = drafts.map((d) => (d === label ? to : d));
  }
  return out;
}
