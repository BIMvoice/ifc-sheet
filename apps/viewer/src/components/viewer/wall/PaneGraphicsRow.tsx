/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What the glass of the windows is painted with in elevations and sections (#980): blank, a colour, a hatch pattern and its scale. The
 * row under the Windows category of the graphics list, for a drawing's card and a view template alike; it only reports the change
 * (`onChange`, a patch of the category), the caller says where it is written.
 */

import { useMemo } from 'react';
import { hatchDefaults } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import { builtInPatterns } from '@/drafting/hatch/library';
import { parsePat } from '@/drafting/hatch/pattern';
import { useProjectStore } from '@/project/project-store';
import type { CategoryGraphics } from '@/project/types';
import { WALL_FIELD } from './wall-type';

const NONE = '';
const SMALL = `${WALL_FIELD} !mt-0 !w-28 !py-0.5 !text-xs`;

export function PaneGraphicsRow({ name, graphics, onChange }: { name: string; graphics: CategoryGraphics | undefined; onChange: (patch: Partial<CategoryGraphics>) => void }) {
  const { t } = useTranslation();
  const patternText = useProjectStore((s) => s.hatchPatterns ?? '');
  const patterns = useMemo(() => [...builtInPatterns(), ...parsePat(patternText).patterns].map((p) => p.name), [patternText]);
  const hatch = graphics?.paneHatch;
  return (
    <div className="ml-6 mt-1 flex flex-wrap items-center gap-2 text-xs text-sky-100" data-pane-graphics>
      <span className="text-sky-200/80">{t('wall.pane.title')}</span>
      <input
        type="color" aria-label={t('wall.pane.fillOf', { category: name })} className="h-6 w-8 cursor-pointer rounded-sm border border-sky-300/30 bg-transparent"
        value={graphics?.paneFill ?? '#a8d0e6'} onChange={(e) => onChange({ paneFill: e.target.value })}
      />
      {graphics?.paneFill ? <button type="button" className="text-2xs text-sky-200 hover:underline" onClick={() => onChange({ paneFill: undefined })}>{t('wall.pane.noFill')}</button> : <span className="text-2xs text-sky-200/60">{t('wall.pane.blank')}</span>}
      <select
        aria-label={t('wall.pane.hatchOf', { category: name })} className={SMALL} value={hatch ?? NONE}
        onChange={(e) => onChange(e.target.value ? { paneHatch: e.target.value } : { paneHatch: undefined, paneHatchScale: undefined })}
      >
        <option value={NONE}>{t('wall.pane.noHatch')}</option>
        {patterns.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
      <input
        type="number" min={0.05} step={0.1} aria-label={t('wall.pane.scaleOf', { category: name })} disabled={!hatch}
        className="h-6 w-14 rounded-sm border border-sky-300/30 bg-[#061a36] px-1 text-right tabular-nums text-white"
        value={hatch ? graphics?.paneHatchScale ?? hatchDefaults(hatch).scale : ''}
        onChange={(e) => { const v = Number(e.target.value); if (v > 0) onChange({ paneHatchScale: v }); }}
      />
    </div>
  );
}
