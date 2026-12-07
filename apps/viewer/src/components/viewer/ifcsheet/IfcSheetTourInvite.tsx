/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The soft first-run invite to the IfcSheet tour, under the Wall's demo button:
 * one line, one start button, one dismiss X. The tour never starts by itself
 * (PostHog, 3 to 6 Dec 2026: 30 starts, 9 closed on the first step, 5 aborted
 * when a phone turned the layout mobile). Gone for good once dismissed or once
 * the tour has ended (`IFCSHEET_TOUR_SEEN`), and never shown on a phone, where
 * the tour does not run.
 */

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { trackUiEvent } from '@/lib/analytics';
import { dismissNotice, isNoticeDismissed } from '@/lib/tours/storage';
import { useTourStore } from '@/lib/tours/tour-store';
import { IFCSHEET_TOUR_ID } from '@/lib/tours/tours/ifcsheet';
import { useViewerStore } from '@/store';
import { IFCSHEET_TOUR_SEEN } from './useIfcSheetTour';

export function IfcSheetTourInvite({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation();
  const isMobile = useViewerStore((s) => s.isMobile);
  const [hidden, setHidden] = useState(() => isNoticeDismissed(IFCSHEET_TOUR_SEEN));
  // Ending the tour (finished or closed) stores "seen" (see `useIfcSheetTour`); the invite goes with it.
  useEffect(
    () => useTourStore.subscribe((s, prev) => {
      if (prev.tourId === IFCSHEET_TOUR_ID && prev.status === 'running' && s.status !== 'running') setHidden(true);
    }),
    [],
  );

  if (hidden || isMobile) return null;

  return (
    <div role="note" className="absolute right-0 top-full z-10 mt-1 flex w-max max-w-[min(22rem,90vw)] items-center gap-1.5 rounded-md border border-sky-300/20 bg-[#0a2a52] px-2.5 py-1.5 text-xs text-sky-100 shadow-lg">
      <span>{t('ifcsheetTour.invite.prompt')}</span>
      <button
        type="button"
        // Text-line height alone is ~16px tall, under the WCAG 2.2 2.5.8 24px target minimum: 4px of slop above and below reaches it, none sideways (the row's gap is 6px).
        className="relative whitespace-nowrap font-medium text-sky-300 underline-offset-2 hover:underline after:absolute after:inset-x-0 after:-top-1 after:-bottom-1 after:content-[''] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300"
        onClick={() => {
          trackUiEvent('onboarding_surface', { surface: 'ifcsheet_tour_invite', action: 'start_tour' });
          onStart();
        }}
      >
        {t('ifcsheetTour.invite.start')}
      </button>
      <button
        type="button"
        aria-label={t('ifcsheetTour.invite.dismiss')}
        // 16x16: 4px of slop on every side reaches 24 and stays clear of the start button's 6px gap.
        className="relative ml-0.5 rounded p-0.5 text-sky-200/70 hover:bg-sky-300/10 hover:text-sky-100 after:absolute after:-inset-1 after:content-[''] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-300"
        onClick={() => {
          trackUiEvent('onboarding_surface', { surface: 'ifcsheet_tour_invite', action: 'dismiss' });
          dismissNotice(IFCSHEET_TOUR_SEEN);
          setHidden(true);
        }}
      >
        <X aria-hidden className="size-3" />
      </button>
    </div>
  );
}
