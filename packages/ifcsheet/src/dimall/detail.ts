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
import type { DimAllInputs, DimAllMessage, DimAllResult } from './dimall.js';
import { boxOf } from './outline.js';

/** The scales a detail is dimensioned through its thickness at: 1:50 and finer. A larger one is a plan of the whole, not a detail of one wall. */
export const DETAIL_SCALE_MAX = 50;

export const isDetailScale = (scale: number | undefined): boolean => (scale ?? 100) <= DETAIL_SCALE_MAX;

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
  if (plan.strings.length === 0) return { add: [], update: none, messages: [{ key: 'drafting.msg.dimAllNone' }] };
  const add = dimensionDrafts(plan, {
    viewId: inputs.viewId, layerId: inputs.layerId, textHeight: settings.textHeight, textStyle: settings.textStyle, dimStyle: settings.dimStyle,
    newId: inputs.newId, book: inputs.book, paperUnit: inputs.paperUnit, reader,
    ...(inputs.locale !== undefined ? { locale: inputs.locale } : {}),
    clear: carried,
  }, placed.filter(isDimAll), placed);
  if (add.length === 0) return { add, update: none, messages: [{ key: 'drafting.msg.dimAllHave' }] };
  const messages: DimAllMessage[] = [{ key: 'drafting.msg.dimAllDone', params: { count: add.length, strings: plan.strings.length, skipped: 0 } }];
  if (plan.droppedStrings > 0) messages.push({ key: 'drafting.msg.dimAllDropped', params: { count: plan.droppedStrings } });
  return { add, update: none, messages };
}
