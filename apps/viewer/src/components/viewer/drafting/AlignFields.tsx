/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Choosing an alignment (#977): left, centre, right. One segmented control for the style editors and the properties panel, and three
 * icon buttons for the bar over the selection. A text, a tag and a leader align their lines; a linear dimension its figure along its line.
 */

import { AlignCenter, AlignLeft, AlignRight } from 'lucide-react';
import { TEXT_ALIGNS, asTextAlign, type TextAlign } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { annotationScreenRight } from '@/drafting/annotation';
import { leaderTextRight } from '@/drafting/leader-segments';
import type { DimStyle, TextStyle } from '@/drafting/styles';
import type { AnnotationShape } from '@/drafting/types';

const ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;

/** What an annotation aligns and where it stands now; null for one whose text has a place of its own (a level mark, a grid axis, a radius). */
export function alignmentOf(shape: AnnotationShape, look: { text: TextStyle; dim: DimStyle }): { field: 'align' | 'figureAlign'; value: TextAlign } | null {
  switch (shape.type) {
    case 'text': return { field: 'align', value: asTextAlign(look.text.align) ?? 'left' };
    // A leader with no alignment of its own reads towards its line.
    case 'leader': return { field: 'align', value: asTextAlign(look.text.align) ?? (leaderTextRight(shape.pts, annotationScreenRight()) ? 'left' : 'right') };
    case 'dimension': return { field: 'figureAlign', value: asTextAlign(look.dim.figureAlign) ?? 'center' };
    default: return null;
  }
}

export const alignLabelKey = (field: 'align' | 'figureAlign'): TranslationKey => (field === 'align' ? 'textAlign.label' : 'textAlign.figure');

export function AlignSegments({ field, value, onChange }: { field: 'align' | 'figureAlign'; value: TextAlign; onChange: (v: TextAlign) => void }) {
  const { t } = useTranslation();
  return (
    <SegmentedControl size="sm" label={t(alignLabelKey(field))} value={value} onValueChange={onChange}
      options={TEXT_ALIGNS.map((a) => ({ value: a, label: t(`textAlign.${a}`) }))} />
  );
}

export function AlignButtons({ field, value, onChange }: { field: 'align' | 'figureAlign'; value: TextAlign; onChange: (v: TextAlign) => void }) {
  const { t } = useTranslation();
  return (
    <>
      {TEXT_ALIGNS.map((a) => {
        const Icon = ICON[a];
        return (
          <IconButton key={a} label={`${t(alignLabelKey(field))}: ${t(`textAlign.${a}`)}`} className="size-7" aria-pressed={value === a} onClick={() => onChange(a)}>
            <Icon className="size-3.5" />
          </IconButton>
        );
      })}
    </>
  );
}
