/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the DXF reads of a colour scheme's hatch (#493). The pen's strokes draw the pattern on the sheet and are skipped by the DXF
 * (`dxfIgnore`); this invisible path holds the rooms they fill, tagged with the pattern, so the DXF writes them as a real HATCH of
 * that pattern (`sheet-dxf.ts`), which a CAD program can edit, instead of thousands of lines.
 *
 * A cut face hatched with a pattern (its material's, its category's or its own) goes the same way: its strokes stay on the sheet, and
 * each face is an invisible path the DXF writes as one HATCH of the pattern, laid where the strokes lay it (`Pen.patterns`), as the
 * engine's sheets write it (`sheetGraphicToDxf`). The paths stand in a group that carries the pen's tags, so they go on the pen's layer.
 */

import { penTags } from './dxf-tags';
import type { Pen } from './viewport-pens';

/**
 * The attribute that keeps a pattern hatch's strokes out of the DXF. A cut face's strokes are marked `pattern`: with the DXF option
 * `hatches: 'strokes'` they are written as lines and its pattern HATCH is not (`sheet-dxf.ts`).
 */
export const dxfIgnore = (pen: Pen): { 'data-export-ignore-dxf'?: 'true' | 'pattern' } =>
  pen.schemeHatch || pen.surface ? { 'data-export-ignore-dxf': 'true' } : pen.patterns?.length ? { 'data-export-ignore-dxf': 'pattern' } : {};

export function SchemeHatchDxf({ pen }: { pen: Pen }) {
  if (pen.patterns?.length) {
    return (
      <g {...penTags(pen.layer, pen.width, false, pen.stroke ?? '#000000', pen)}>
        {pen.patterns.map((h, i) => <path key={i} data-dxf-pattern={h.name} data-dxf-pattern-axes={h.axes} data-dxf-pattern-regions={h.regions.join(' ')} d={h.outline} fill="none" stroke="none" />)}
      </g>
    );
  }
  if (!pen.schemeHatch) return null;
  const { name, outline, unit } = pen.schemeHatch;
  return <path data-dxf-pattern={name} data-dxf-pattern-unit={unit} data-dxf-layer={pen.layer} data-dxf-color={pen.stroke ?? '#000000'} d={outline} fill="none" stroke="none" />;
}
