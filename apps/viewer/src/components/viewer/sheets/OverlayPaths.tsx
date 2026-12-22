/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A plan's overlays (`project/plan-overlays.ts`) as SVG: one tagged path per pen, labels as text. */

import { centredTextDrop } from '@bimvoice/ifcsheet';
import type { PlanOverlay } from '@/project/plan-overlays';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import { shapePath } from '../drafting/DraftOverlay';
import { dashOf } from '@/drafting/styles';
import { penTags } from './dxf-tags';

/** Label size, paper millimetres. */
const LABEL_MM = 2.5;

/** An overlay's shapes, one part per door or window symbol when it carries them (the DXF writes each as a block); else one part. */
function byOwner(o: PlanOverlay): { owner?: string; shapes: PlanOverlay['shapes'] }[] {
  if (!o.owners) return [{ shapes: o.shapes }];
  const parts = new Map<string, PlanOverlay['shapes']>();
  o.shapes.forEach((s, i) => { const owner = o.owners![i]; parts.set(owner, [...(parts.get(owner) ?? []), s]); });
  return [...parts].map(([owner, shapes]) => ({ owner, shapes }));
}

export function OverlayPaths({ overlays, transform, axis, textScale = 1, ink = '#000' }: {
  overlays: readonly PlanOverlay[]; transform: ViewTransform; axis: SectionAxisName;
  /** Paper millimetres → the SVG's units for labels (1 on a sheet). */
  textScale?: number;
  /** Stroke and text colour (a sheet prints black; a live view takes its theme's ink). */
  ink?: string;
}) {
  return (
    <>
      {overlays.map((o, i) => {
        // A window's panes (#980): one solid fill, under the linework, written to the DXF as a solid hatch.
        if (o.fill) {
          return (
            <g key={i} {...penTags(o.layer, o.width, 'continuous', o.fill, o.ifcType ? { ifcType: o.ifcType } : {})}>
              <path d={o.shapes.map((s) => shapePath(s, transform, axis)).join('')} fill={o.fill} fillRule="evenodd" stroke="none" data-dxf-fill="solid" data-pane-fill="" />
            </g>
          );
        }
        const lineType = o.lineType ?? (o.dashed ? 'dashed' : 'continuous');
        const dash = dashOf(lineType).map((d) => d * textScale).join(' ');
        return (
        <g key={i} {...penTags(o.layer, o.width, lineType, undefined, o.ifcType ? { ifcType: o.ifcType } : {})}>
          {byOwner(o).map((part, k) => (
            <path key={k} d={part.shapes.map((s) => shapePath(s, transform, axis)).join('')} stroke={ink} strokeWidth={o.width * textScale} strokeDasharray={dash || undefined} fill="none" data-dxf-block={part.owner} />
          ))}
          {o.texts?.map((l, k) => {
            const p = drawingToScreen(l.at, transform, axis);
            const size = LABEL_MM * textScale;
            // Centred by its baseline, not `dominant-baseline`: the PDF and DXF writers read only `y`.
            return <text key={k} x={p.x} y={p.y + centredTextDrop(size)} fontSize={size} textAnchor="middle" fill={ink} stroke="none" fontFamily="sans-serif" transform={l.angle ? `rotate(${l.angle} ${p.x} ${p.y})` : undefined}>{l.text}</text>;
          })}
        </g>
        );
      })}
    </>
  );
}
