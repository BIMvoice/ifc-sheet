/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The DXF button's card on a stepped-into sheet (#1055): the sheet panel's own export options (`DxfOptions`:
 * layers by pen or element, units of the paper or the model), then the export. The options are the shared
 * `useDxfExportOptions` state, which `exportSheetDxf` reads.
 */

import { useTranslation } from '@/i18n';
import type { ProjectSheet } from '@/project/types';
import { DxfOptions } from '../sheets/DxfOptions';
import { exportSheetDxf } from '../sheets/sheet-dxf';
import { exportSheetSvg } from '../sheets/sheet-export';
import { whenPensDrawn } from '../sheets/pens-on-paper';
import { WALL_CARD, WALL_PILL } from './wall-type';

export function DxfCard({ sheet, paper, onClose }: { sheet: ProjectSheet; paper: SVGSVGElement | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <aside aria-label={t('wall.dxf.title')} data-owns-keys className={WALL_CARD}>
      <p className="m-0 text-2xs font-medium uppercase tracking-widest text-cyan-400">{t('wall.dxf.title')}</p>
      <p className="mb-3 mt-2 text-sm leading-relaxed text-sky-200">{t('wall.dxf.hint', { number: sheet.number })}</p>
      <section aria-label={t('wall.export.dxf')} className="rounded border border-sky-800/60 p-2">
        <p className="m-0 mb-1 text-2xs font-medium uppercase tracking-widest text-sky-300">{t('wall.export.dxf')}</p>
        <div className="text-xs text-sky-100"><DxfOptions /></div>
        <button type="button" className={`${WALL_PILL} mt-2`} onClick={() => { if (paper) whenPensDrawn(paper, 'dxf', () => exportSheetDxf(paper, sheet)); onClose(); }}>{t('wall.dxf.export')}</button>
      </section>
      <p className="mb-0 mt-3 text-xs leading-relaxed text-sky-300">{t('wall.svg.hint')}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" className={WALL_PILL} onClick={() => { if (paper) whenPensDrawn(paper, 'svg', () => exportSheetSvg(paper, sheet)); onClose(); }}>{t('wall.svg.export')}</button>
        <button type="button" className={WALL_PILL} onClick={onClose}>{t('wall.tool.done')}</button>
      </div>
    </aside>
  );
}
