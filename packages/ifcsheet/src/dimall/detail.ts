/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DIMALL on a detail (1:50 and finer): the chains across the thickness of what the cut passes through, the reveals of its doors and
 * windows, and the sill and head heights on a section or elevation (`detail-plan.ts`). The strings are drawn, kept clear of the view's
 * tags and of one another, and stamped for a second run exactly as the strings round a plan are (`apply.ts`).
 */

import type { EntityShape } from '../draft-types.js';
import { dimensionDrafts, isDimAll } from './apply.js';
import { planDetailDimensions } from './detail-plan.js';
import { planSectionDimensions } from './section-plan.js';
import type { DimensionPlan } from './types.js';
import type { Rect } from '../text-leader.js';
import type { DimAllInputs, DimAllMessage, DimAllResult } from './dimall.js';
import { pieceRects } from './avoid.js';
import { boxOf } from './outline.js';
import type { Pt } from '../draft-types.js';

/** The scales a detail is dimensioned through its thickness at: 1:50 and finer. A larger one is a plan of the whole, not a detail of one wall. */
export const DETAIL_SCALE_MAX = 50;

export const isDetailScale = (scale: number | undefined): boolean => (scale ?? 100) <= DETAIL_SCALE_MAX;

/** The part of the segment `a`..`b` inside the box (Liang-Barsky), or null. */
function clipped(a: Pt, b: Pt, c: { min: Pt; max: Pt }): [Pt, Pt] | null {
  let [t0, t1] = [0, 1];
  for (const [p, q, lo, hi] of [[a.x, b.x, c.min.x, c.max.x], [a.y, b.y, c.min.y, c.max.y]] as const) {
    const d = q - p;
    if (Math.abs(d) < 1e-12) { if (p < lo || p > hi) return null; continue; }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    [t0, t1] = [Math.max(t0, Math.min(u, v)), Math.min(t1, Math.max(u, v))];
  }
  return t0 > t1 ? null : [{ x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 }, { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 }];
}

/** What a run of DIMALL adds to a detail. Needs `inputs.detail`. */
export function planDetailDimAll(inputs: DimAllInputs): DimAllResult {
  const { detail, placed, settings, reader, rectsOf } = inputs;
  const none = new Map<string, EntityShape>();
  if (!detail) return { add: [], update: none, messages: [{ key: 'drafting.msg.dimAllNone' }] };
  const carried = rectsOf(placed.filter((d) => d.shape.type !== 'dimension' && reader.sectionLink(d) === null));
  const frame = detail.frame ?? (detail.kind === 'plan' ? undefined : reader.measure.frame);
  const plan = planDetailDimensions(inputs.parts, { ...detail, ...(frame ? { frame } : {}) }, {
    paperUnit: inputs.paperUnit, textHeight: settings.textHeight, ...(inputs.firstMm !== undefined ? { firstMm: inputs.firstMm } : {}),
    clear: carried.map((r) => boxOf([{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }])),
  });
  // A figure keeps off the tags and notes, off the drawing's lines inside the crop (a dimension line may cross them), and off the symbols of the doors and windows.
  const lineRects = pieceRects((inputs.lines ?? []).flatMap((l) => { const c = clipped(l.a, l.b, detail.crop); return c ? [{ kind: 'cut' as const, a: c[0], b: c[1] }] : []; }), settings.textHeight * 0.25);
  return draftedStrings(inputs, plan, [...carried, ...lineRects, ...inputs.obstacles.map(({ dashed: _dashed, ...r }) => r)]);
}

/** What a run of DIMALL adds to a whole section: the heights beside it (`section-plan.ts`). Needs `inputs.section`. */
export function planSectionDimAll(inputs: DimAllInputs): DimAllResult {
  const { section, placed, settings, reader, rectsOf } = inputs;
  if (!section) return { add: [], update: new Map(), messages: [{ key: 'drafting.msg.dimAllNone' }] };
  const carried = rectsOf(placed.filter((d) => d.shape.type !== 'dimension' && d.shape.type !== 'level' && reader.sectionLink(d) === null));
  const plan = planSectionDimensions(inputs.parts, { ...section, frame: section.frame ?? reader.measure.frame }, {
    paperUnit: inputs.paperUnit, textHeight: settings.textHeight, ...(inputs.firstMm !== undefined ? { firstMm: inputs.firstMm } : {}),
    clear: carried.map((r) => boxOf([{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }])),
    marks: placed.flatMap((d) => (d.shape.type === 'level' ? [d.shape.p] : [])),
  });
  return draftedStrings(inputs, plan, carried);
}

/** The strings of `plan` the view does not carry yet, as dimensions with their figures clear of `avoid`, and what the run says. */
function draftedStrings(inputs: DimAllInputs, plan: DimensionPlan, avoid: readonly Rect[]): DimAllResult {
  const { placed, settings, reader } = inputs;
  const none = new Map<string, EntityShape>();
  if (plan.strings.length === 0) return { add: [], update: none, messages: [{ key: 'drafting.msg.dimAllNone' }] };
  const add = dimensionDrafts(plan, {
    viewId: inputs.viewId, layerId: inputs.layerId, textHeight: settings.textHeight, textStyle: settings.textStyle, dimStyle: settings.dimStyle,
    newId: inputs.newId, book: inputs.book, paperUnit: inputs.paperUnit, reader,
    ...(inputs.locale !== undefined ? { locale: inputs.locale } : {}),
    clear: avoid,
  }, placed.filter(isDimAll), placed);
  if (add.length === 0) return { add, update: none, messages: [{ key: 'drafting.msg.dimAllHave' }] };
  const messages: DimAllMessage[] = [{ key: 'drafting.msg.dimAllDone', params: { count: add.length, strings: plan.strings.length, skipped: 0 } }];
  if (plan.droppedStrings > 0) messages.push({ key: 'drafting.msg.dimAllDropped', params: { count: plan.droppedStrings } });
  return { add, update: none, messages };
}
