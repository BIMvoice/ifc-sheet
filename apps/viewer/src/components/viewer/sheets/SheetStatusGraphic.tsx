/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { SHEET_STATUS_LINE_MM, sheetStatusLayout } from '@bimvoice/ifcsheet';
import { useProjectStore } from '@/project/project-store';
import type { ProjectSheet } from '@/project/types';
import { penTags } from './dxf-tags';

/** The set's status in its box beside the title block, where the engine's PDF and DXF put it (`sheetStatusLayout`); nothing when the project has none. */
export function SheetStatusGraphic({ sheet }: { sheet: ProjectSheet }) {
  const layout = sheetStatusLayout(sheet, useProjectStore((s) => s.sheetStatus));
  if (!layout) return null;
  const { box, lines } = layout;
  return (
    <g data-sheet-status="" {...penTags('VIEWPORT-LABELS', SHEET_STATUS_LINE_MM)}>
      {box ? <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#000" strokeWidth={SHEET_STATUS_LINE_MM} /> : null}
      {lines.map((l) => <text key={l.at.y} x={l.at.x} y={l.at.y} fontSize={l.size} fontWeight={700} textAnchor="middle" fontFamily="ui-sans-serif, system-ui, sans-serif" fill="#000">{l.text}</text>)}
    </g>
  );
}
