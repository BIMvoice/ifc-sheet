/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Choosing an alignment (#977): left, centre, right, and justified for a text with a width (#978). One segmented control for the style
 * editors and the properties panel, and icon buttons for the bar over the selection. A text, a tag and a leader align their lines; a
 * linear dimension its figure along its line.
 */

import { AlignCenter, AlignJustify, AlignLeft, AlignRight, type LucideIcon } from 'lucide-react';
import { LINE_ALIGNS, TEXT_ALIGNS, anchorAlign, asLineAlign, asTextAlign, type LineAlign, type TextAlign } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { annotationScreenRight } from '@/drafting/annotation';
import { leaderTextRight } from '@/drafting/leader-segments';
import type { DimStyle, TextStyle } from '@/drafting/styles';
import type { AnnotationShape } from '@/drafting/types';

const ICON: Record<LineAlign, LucideIcon> = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

/** What an annotation aligns, where it stands now and the choices; null for one whose text has a place of its own (a level mark, a grid axis, a radius). */
export interface Alignment {
  field: 'align' | 'figureAlign';
  value: LineAlign;
  /** Justified only for a text with a width, which is all it changes (#978). */
  options?: readonly LineAlign[];
}

export function alignmentOf(shape: AnnotationShape, look: { text: TextStyle; dim: DimStyle }): Alignment | null {
  switch (shape.type) {
    case 'text': {
      const value = asLineAlign(look.text.align);
      return shape.width === undefined ? { field: 'align', value: anchorAlign(value) ?? 'left' } : { field: 'align', value: value ?? 'left', options: LINE_ALIGNS };
    }
    // A leader with no alignment of its own reads towards its line.
    case 'leader': return { field: 'align', value: asTextAlign(look.text.align) ?? (leaderTextRight(shape.pts, annotationScreenRight()) ? 'left' : 'right') };
    case 'dimension': return { field: 'figureAlign', value: asTextAlign(look.dim.figureAlign) ?? 'center' };
    default: return null;
  }
}

export const alignLabelKey = (field: 'align' | 'figureAlign'): TranslationKey => (field === 'align' ? 'textAlign.label' : 'textAlign.figure');

/** `options`: left, centre and right when absent; a style or a dimension figure offers only those, so it gets only those back. */
interface AlignProps<A extends LineAlign> {
  field: 'align' | 'figureAlign';
  value: A;
  onChange: (v: A) => void;
  options?: readonly A[];
}

const PLAIN: readonly TextAlign[] = TEXT_ALIGNS;

export function AlignSegments<A extends LineAlign>({ field, value, onChange, options = PLAIN as readonly A[] }: AlignProps<A>) {
  const { t } = useTranslation();
  return (
    <SegmentedControl size="sm" label={t(alignLabelKey(field))} value={value} onValueChange={onChange}
      options={options.map((a) => ({ value: a, label: t(`textAlign.${a}`) }))} />
  );
}

export function AlignButtons<A extends LineAlign>({ field, value, onChange, options = PLAIN as readonly A[] }: AlignProps<A>) {
  const { t } = useTranslation();
  return (
    <>
      {options.map((a) => {
        const Icon: LucideIcon = ICON[a];
        return (
          <IconButton key={a} label={`${t(alignLabelKey(field))}: ${t(`textAlign.${a}`)}`} className="size-7" aria-pressed={value === a} onClick={() => onChange(a)}>
            <Icon className="size-3.5" />
          </IconButton>
        );
      })}
    </>
  );
}
