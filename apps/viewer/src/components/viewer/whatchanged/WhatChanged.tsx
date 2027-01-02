/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The "What changed" entry in IfcSheet's top bar, and the panel it opens. */

import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from '@/i18n';
import { useWhatChanged } from '@/whatchanged/baseline';
import { closeFrontPanel, setPanel, useWallNav } from '../wall/wall-nav';
import { HEADER_PILL } from '../wall/wall-type';

const Panel = lazy(() => import('./WhatChangedPanel').then((m) => ({ default: m.WhatChangedPanel })));

const quiet = HEADER_PILL;

export function WhatChanged() {
  const { t } = useTranslation();
  // One of the Wall's panels: opening it closes the others, and Esc closes it (#296).
  const open = useWallNav((s) => s.panel === 'changed');
  const measuring = useWhatChanged((s) => s.measuring);
  // The model the dimensions are measured on is kept from the first one on, so a newer version has something to be compared with.
  useEffect(() => {
    let stop: (() => void) | null = null, gone = false;
    import('@/whatchanged/reference')
      .then(({ watchForReference }) => { if (!gone) stop = watchForReference(undefined, () => {
        import('@/whatchanged/measure-again')
          .then(({ offerToMeasure }) => offerToMeasure(() => setPanel('changed')))
          .catch((err: unknown) => console.warn('[whatchanged] the dimensions nobody measured on this model could not be said', err));
      }); })
      .catch((err: unknown) => console.warn('[whatchanged] the model the dimensions are measured on is not recorded', err));
    return () => { gone = true; stop?.(); };
  }, []);
  return (
    <>
      <button type="button" aria-pressed={open} className={quiet} onClick={() => setPanel(open ? null : 'changed')}>{t(measuring ? 'renewedDimensions.measuring' : 'whatchanged.ui.open')}</button>
      {open ? <Suspense fallback={null}><Panel onClose={closeFrontPanel} /></Suspense> : null}
    </>
  );
}
