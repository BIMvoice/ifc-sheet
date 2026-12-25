/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Which fix a fault of the drawing check has that is safe to apply by itself (#994), found on the printed sheet (`drawing-fix.ts` applies
 * it to the drafts):
 * - a dimension figure moved so far from its line that the leader is too long goes back to its own place on the line, when no other text
 *   stands there;
 * - a plain text printed over another text moves to the nearest free place on the paper: the engine's `freeSpot` (`free-spot.ts`, which
 *   places a site plan's north arrow and scale bar) over the candidate places round where the text is, nearest first, against every other
 *   text, every line the check judges, the title block, the other views' drawings, and the frame.
 * A text whose draft has a leader is not moved by this (`SheetRef.paper` is set for a plain text only).
 * Pure and deterministic.
 */

import type { Point2D } from '@ifc-lite/drawing-2d';
import { freeSpot, type Obstacle } from './free-spot.js';
import { RectIndex } from './labels/rect-index.js';
import { boxOfPoints } from './drawing-check-geometry.js';
import type { SheetScene } from './drawing-check-rules.js';
import type { DrawingFix, FoundFault } from './drawing-check-types.js';
import type { PaperBox } from './title-clear.js';

/** How far a text may be moved, paper mm, and the steps it is tried by. */
const REACH_MM = 20;
const STEP_MM = 0.5;
/** What the moved text keeps clear of everything by, and of the frame line by. */
const CLEAR_MM = 0.3;
const FRAME_MM = 1;

const round = (v: number, per: number): number => Math.round(v * per) / per + 0;

/** The candidate moves, nearest first, then in a fixed order. */
const MOVES: Point2D[] = (() => {
  const out: Point2D[] = [];
  const n = Math.round(REACH_MM / STEP_MM);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if ((i !== 0 || j !== 0) && Math.hypot(i, j) <= n) out.push({ x: i * STEP_MM, y: j * STEP_MM });
  return out.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || a.y - b.y || a.x - b.x);
})();

export interface TextMove {
  /** On the paper, mm. */
  byMm: Point2D;
  /** In the view's drawing metres. */
  by: Point2D;
}

type Tag = { entity?: string };

/** The move of the text draft `entity`, or null when it has none (it is not a plain text, or nowhere within reach is free). */
export function textMover(scene: SheetScene): (entity: string) => TextMove | null {
  const texts = new RectIndex<Tag & { box: PaperBox }>(5);
  for (const e of scene.texts) texts.add(e.box, { entity: e.text.ref?.entity, box: e.box });
  const lines = new RectIndex<Tag & { a: Point2D; b: Point2D }>(5);
  const addRun = (run: readonly Point2D[], entity?: string): void => {
    for (let i = 0; i < Math.max(run.length - 1, 1); i++) {
      const [a, b] = [run[i], run[i + 1] ?? run[i]];
      lines.add(boxOfPoints([a, b]), { entity, a, b });
    }
  };
  for (const run of scene.sheet.cut) addRun(run);
  for (const s of scene.strokes) if (s.ref && s.ref.kind !== 'symbol' && s.ref.kind !== 'hatch') for (const run of s.runs) addRun(run, s.ref.entity);
  const rooms = scene.sheet.viewports.map((v) => ({ viewId: v.viewId, box: { x0: v.box.x, y0: v.box.y, x1: v.box.x + v.box.w, y1: v.box.y + v.box.h } }));
  const inner = scene.frame ? { x0: scene.frame.x0 + FRAME_MM, y0: scene.frame.y0 + FRAME_MM, x1: scene.frame.x1 - FRAME_MM, y1: scene.frame.y1 - FRAME_MM } : null;
  const done = new Map<string, TextMove | null>();

  return (entity) => {
    const known = done.get(entity);
    if (known !== undefined) return known;
    const group = scene.texts.filter((e) => e.text.ref?.entity === entity);
    const jac = group[0]?.text.ref?.paper;
    let result: TextMove | null = null;
    if (jac && group.every((e) => e.text.ref?.paper)) {
      const box = boxOfPoints(group.flatMap((e) => [{ x: e.box.x0, y: e.box.y0 }, { x: e.box.x1, y: e.box.y1 }]));
      const size = { w: box.x1 - box.x0, h: box.y1 - box.y0 };
      const region = { x0: box.x0 - REACH_MM - CLEAR_MM, y0: box.y0 - REACH_MM - CLEAR_MM, x1: box.x1 + REACH_MM + CLEAR_MM, y1: box.y1 + REACH_MM + CLEAR_MM };
      const obstacles: Obstacle[] = [];
      texts.query(region, (_, t) => { if (t.entity !== entity) obstacles.push({ kind: 'box', box: t.box }); });
      lines.query(region, (_, s) => { if (s.entity !== entity) obstacles.push({ kind: 'segment', a: s.a, b: s.b }); });
      if (scene.titleBlock) obstacles.push({ kind: 'box', box: scene.titleBlock });
      for (const r of rooms) if (r.viewId !== group[0].text.ref!.viewId) obstacles.push({ kind: 'box', box: r.box });
      const moves = MOVES.filter((m) => !inner || (box.x0 + m.x >= inner.x0 && box.y0 + m.y >= inner.y0 && box.x1 + m.x <= inner.x1 && box.y1 + m.y <= inner.y1));
      const spot = freeSpot(size, moves.map((m) => ({ x: box.x0 + m.x, y: box.y0 + m.y })), obstacles, CLEAR_MM);
      const det = jac.ex.x * jac.ey.y - jac.ey.x * jac.ex.y;
      if (spot && Math.abs(det) > 1e-9) {
        const byMm = { x: round(spot.x - box.x0, 100), y: round(spot.y - box.y0, 100) };
        // The paper move is `ex * dx + ey * dy`: solve it for the drawing's move.
        result = { byMm, by: { x: round((byMm.x * jac.ey.y - byMm.y * jac.ey.x) / det, 1e5), y: round((jac.ex.x * byMm.y - jac.ex.y * byMm.x) / det, 1e5) } };
      }
    }
    done.set(entity, result);
    return result;
  };
}

/** Whether another text stands where the moved figure of the dimension `entity` belongs: going back there would print one over the other. */
function homeTaken(entity: string, texts: SheetScene['texts']): boolean {
  const figure = texts.find((e) => e.text.ref?.entity === entity && e.text.ref.home);
  const by = figure?.text.ref?.home;
  if (!figure || !by) return false;
  const home = { x0: figure.box.x0 + by.x, y0: figure.box.y0 + by.y, x1: figure.box.x1 + by.x, y1: figure.box.y1 + by.y };
  return texts.some((e) => e.text.ref?.entity !== entity && e.box.x0 < home.x1 && home.x0 < e.box.x1 && e.box.y0 < home.y1 && home.y0 < e.box.y1);
}

/** The safe fix of a fault the rules found, if it has one. */
export function fixOf(fault: FoundFault, moveOf: (entity: string) => TextMove | null, texts: SheetScene['texts'] = []): DrawingFix | undefined {
  if (fault.kind === 'long-leader') {
    const item = fault.items[0];
    return item?.shape === 'dimension' && item.part === 'figure' && item.entity && !homeTaken(item.entity, texts) ? { do: 'default-figure-place', entity: item.entity } : undefined;
  }
  if (fault.kind !== 'text-over-text') return undefined;
  const moves = fault.items.flatMap((i) => {
    const m = i.shape === 'text' && i.entity ? moveOf(i.entity) : null;
    return m && i.entity ? [{ entity: i.entity, ...m }] : [];
  });
  // The shorter move; the later text of the two when they are as short.
  const best = moves.reduce<(typeof moves)[number] | undefined>((b, m) => (!b || Math.hypot(m.byMm.x, m.byMm.y) <= Math.hypot(b.byMm.x, b.byMm.y) ? m : b), undefined);
  return best ? { do: 'move-text', entity: best.entity, byMm: best.byMm, by: best.by } : undefined;
}
