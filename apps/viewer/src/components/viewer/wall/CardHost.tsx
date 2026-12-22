/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the card at the side of a sheet sits (`WALL_CARD_HOST`), and the button that puts it away. The card floats
 * over the right of the sheet or the drawing. A tool's card covered up to 40% of the drawing at 1024 px, and a point
 * under it could not be clicked: the click went to the card. On a narrow window the drawing's own card covered the
 * resize handles on its right. The card can now be hidden and brought back; it stays mounted while hidden, so a
 * field half typed keeps its text.
 *
 * Hidden is remembered per subject (a tool, or the sheet's own cards): putting the Dimension card away does not
 * also hide the card of the drawing chosen afterwards, and Dimension started again is still out of the way.
 */

import { forwardRef, type ReactNode } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { create } from 'zustand';
import { useTranslation } from '@/i18n';
import { WALL_CARD_HOST, WALL_PILL } from './wall-type';

/** The subject of the sheet's own cards (drawing, paper, title block, revisions, DXF, hatch). A tool's subject is its command. */
export const SHEET_CARD = 'sheet';

const useCardFold = create<{ hidden: readonly string[] }>()(() => ({ hidden: [] }));

/** Every card shows again (the tests start from this; nothing in the app needs it). */
export const showEveryCard = (): void => useCardFold.setState({ hidden: [] });

const toggle = (subject: string): void => useCardFold.setState(({ hidden }) => ({ hidden: hidden.includes(subject) ? hidden.filter((s) => s !== subject) : [...hidden, subject] }));

// Inline, not a class: the host's own `flex` class would win over a `hidden` class or attribute.
const HIDDEN = { display: 'none' } as const;

interface CardHostProps {
  /** What the card in the host is about; `null` when the host is empty, and then there is nothing to hide. */
  subject: string | null;
  children: ReactNode;
}

export const CardHost = forwardRef<HTMLDivElement, CardHostProps>(function CardHost({ subject, children }, host) {
  const { t } = useTranslation();
  const hidden = useCardFold((s) => subject !== null && s.hidden.includes(subject));
  return (
    <>
      <div ref={host} data-wall-card-host className={WALL_CARD_HOST} style={hidden ? HIDDEN : undefined}>{children}</div>
      {subject === null ? null : hidden ? (
        <button type="button" data-card-fold aria-expanded={false} className={`${WALL_PILL} absolute right-3 top-3 inline-flex items-center gap-1.5 bg-[#0b2348]/95 shadow-lg`} onClick={() => toggle(subject)}>
          <PanelRightOpen aria-hidden className="size-4" />
          {t('cardFold.show')}
        </button>
      ) : (
        // Beside the card's left edge, never over its fields: the card is 340 px wide and 0.75 rem from the right.
        <button type="button" data-card-fold aria-expanded aria-label={t('cardFold.hide')} title={t('cardFold.hideTitle')} className="absolute right-[calc(340px+1rem)] top-3 inline-flex size-7 items-center justify-center rounded-full border border-sky-300/30 bg-[#0b2348]/95 text-sky-100 shadow-lg hover:border-sky-300/70" onClick={() => toggle(subject)}>
          <PanelRightClose aria-hidden className="size-4" />
        </button>
      )}
    </>
  );
});
