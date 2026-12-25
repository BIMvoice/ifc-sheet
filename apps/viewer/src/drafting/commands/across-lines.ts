/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The lines that run across the plan a command is on, which TAGALL's tags and DIMALL's room figures keep off where they can. */

import { sectionCutLines } from '@bimvoice/ifcsheet';
import { useProjectStore } from '@/project/project-store';
import type { Pt } from '../types';
import type { DraftContext } from './types';

/** The plan's dashed lines and the cut lines a sheet draws over it, as far as its drawing reaches. */
export const acrossLinesOf = (ctx: DraftContext): { a: Pt; b: Pt }[] => [...(ctx.planLines?.() ?? []).filter((l) => l.dashed), ...cutLinesOf(ctx)];

/** The sections' cut lines among them. */
export function cutLinesOf(ctx: DraftContext): { a: Pt; b: Pt }[] {
  const lines = ctx.planLines?.() ?? [], view = ctx.view(), plane = ctx.plane?.();
  if (!view || !plane || lines.length === 0) return [];
  const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
  for (const l of lines) for (const p of [l.a, l.b]) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y);
  }
  return sectionCutLines(view, useProjectStore.getState().views, ctx.entities(), plane, { min, max });
}
