/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The width a text wraps in (#978), in the properties panel: in millimetres on the paper, as its height is, and stored in the drawing's
 * metres on the text. Empty, or "No width", and the text is one line per line typed again.
 */

import { X } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { IconButton } from '@/components/ui/icon-button';
import { setTextWidth } from '@/drafting/text-wrap-edit';
import type { AnnotationShape, DraftEntity } from '@/drafting/types';
import { paperUnitOf } from '@/project/drafting-standards';

const INPUT = 'h-6 w-24 rounded-sm border border-zinc-300 dark:border-zinc-700 bg-transparent px-1 text-right';

export function TextWidthField({ entity, shape }: { entity: DraftEntity; shape: Extract<AnnotationShape, { type: 'text' }> }) {
  const { t } = useTranslation();
  const unit = paperUnitOf(entity.viewId);
  const mm = shape.width === undefined ? undefined : Math.round((shape.width / unit) * 100) / 100;
  const label = t('textWrap.width');
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={mm === undefined ? 'text-zinc-500' : 'font-medium'}>{label}</span>
      <div className="flex items-center gap-1">
        <input type="number" aria-label={label} className={INPUT} min={1} step={1} placeholder={t('textWrap.none')} defaultValue={mm ?? ''} key={mm ?? 'none'}
          onBlur={(e) => {
            const v = e.target.value === '' ? undefined : Number(e.target.value);
            if (v !== mm && (v === undefined || v > 0)) setTextWidth(entity.id, v === undefined ? undefined : v * unit);
          }} />
        <IconButton label={t('textWrap.none')} className="size-5" disabled={mm === undefined} onClick={() => setTextWidth(entity.id, undefined)}>
          <X className="size-3" />
        </IconButton>
      </div>
    </div>
  );
}
