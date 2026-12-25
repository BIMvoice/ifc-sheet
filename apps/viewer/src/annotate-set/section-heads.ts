/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The heads of the set's own sections, taken out past the dimensions "Annotate the set" placed. The app keeps the symbol of a section it
 * proposed on the ground plan, where a person can drag it, and it stood there before the plan had dimensions: its letters ended up among
 * their figures. Each symbol is lengthened to where the engine draws that section's line on every other plan (`sectionLineEnds`), never
 * shortened. A symbol a person drew with the SECTION command stays where they put it.
 */

import { graphicStandardOf, markStyleOf, placementOf, sectionLineEnds, symbolParts, turnOf, type Pt } from '@bimvoice/ifcsheet';
import type { Drawing2D } from '@ifc-lite/drawing-2d';
import { editDrafts } from '@/drafting/draft-store';
import { viewScreenUp } from '@/project/view-screen-up';
import { redrawSymbol } from '@/drafting/section-link';
import { sectionMarkOf } from '@/drafting/section-symbol';
import { textWidthEm } from '@/drafting/text-width';
import type { EntityShape } from '@/drafting/types';
import { useProjectStore } from '@/project/project-store';

/** The end of a line furthest out along it: `own`, or `clear` where that lies beyond it seen from `other`. */
const further = (own: Pt, clear: Pt, other: Pt): Pt => {
  const len = Math.hypot(own.x - other.x, own.y - other.y);
  const past = ((clear.x - own.x) * (own.x - other.x) + (clear.y - own.y) * (own.y - other.y)) / len;
  return past > 0 ? { x: own.x + ((own.x - other.x) * past) / len, y: own.y + ((own.y - other.y) * past) / len } : own;
};

/** Take the heads of the proposed sections on the plans of `drawings` (by view id) out past the plans' dimensions. */
export function clearSectionHeads(drawings: ReadonlyMap<string, Drawing2D>): void {
  const { views, sheets, drafts, graphicStandard } = useProjectStore.getState();
  const markStyle = markStyleOf(graphicStandardOf(graphicStandard));
  const update = new Map<string, EntityShape>();
  for (const section of views) {
    if (section.kind !== 'section' || !section.through) continue;
    const parts = symbolParts(drafts, section.id);
    const plan = views.find((v) => v.id === parts[0]?.viewId);
    const drawing = plan && drawings.get(plan.id);
    const at = placementOf(parts);
    if (plan?.kind !== 'plan' || !drawing || !at) continue;
    const up = viewScreenUp(plan.id);
    const ends = sectionLineEnds({
      drafts: drafts.filter((d) => d.viewId === plan.id), view: plan, views, sheets, groundPlanId: undefined, bounds: drawing.bounds, viewportScale: plan.scale ?? 100,
      markStyle, turn: turnOf(drawing.config.plane), measure: { widthOf: textWidthEm, frame: { up, right: 1 } },
    }, section.id);
    if (!ends) continue;
    // The engine's line may run the other way: each end is matched to the one on its own side.
    const swap = (at.b.x - at.a.x) * (ends.b.x - ends.a.x) + (at.b.y - at.a.y) * (ends.b.y - ends.a.y) < 0;
    const a = further(at.a, swap ? ends.b : ends.a, at.b);
    const b = further(at.b, swap ? ends.a : ends.b, at.a);
    const redrawn = redrawSymbol(parts, { a, b, side: at.side }, sectionMarkOf(section.name), up, markStyle);
    for (const part of redrawn ?? []) update.set(part.id, part.shape);
  }
  if (update.size > 0) editDrafts({ update });
}
