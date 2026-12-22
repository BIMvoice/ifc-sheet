/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * IfcSheet's face over the engine, or the reason it is not there. The face (`IfcSheetShell`) is laid out for a wide
 * window and is not mounted in the engine's mobile layout (under 768 px). A window dragged narrow in the middle of
 * the work therefore lost the drawing set, the sheets and Issue at once: the engine's 3D viewer stood in their place
 * without a word, and the work looked gone. That window now says what happened and that the work is kept.
 *
 * A window that was narrow from the start (a phone) gets the engine's mobile viewer, with one line above its toolbar
 * (`PhoneDrawingsLine`) saying that the drawings need a wider screen. The line stands in the page's flow, as the
 * safe-mode notice does: it pushes the viewer down rather than lying over it, so it covers no control and takes no tap
 * meant for the viewer. Put away, it stays away in this browser.
 */

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { isDocsEdition } from '@/edition';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { safeStorage } from '@/project/project-saved';
import { useViewerStore } from '@/store';
import { mobileViewportNow } from '@/hooks/useMobileLayoutMode';
import { coverViewport } from '../viewport-cover';
import { IfcSheetShell } from './IfcSheetShell';

/** The notice in a window too narrow for the face. It covers the engine (which is inert meanwhile) until it is put away. */
function NarrowWindowNotice({ onShow3d }: { onShow3d: () => void }) {
  const { t } = useTranslation();
  const hasSheets = useProjectStore((s) => s.sheets.length > 0);
  // Nobody can see the 3D viewport behind the notice: it holds its rendering, and the engine takes no Tab stop (#154, #295).
  useEffect(() => coverViewport(), []);
  return (
    <div data-narrow-window role="alert" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-[#061a36] p-6 text-center text-sky-50">
      <h1 className="m-0 text-2xl font-light text-white">{t('narrowWindow.title')}</h1>
      <p className="m-0 max-w-md text-sm leading-relaxed text-sky-100/90">{t('narrowWindow.body')}</p>
      {hasSheets ? <p className="m-0 max-w-md text-sm font-medium text-sky-200">{t('narrowWindow.kept')}</p> : null}
      <button type="button" className="rounded-md border border-sky-300/40 px-4 py-2 text-sm text-sky-100 hover:border-sky-300/80 hover:text-white" onClick={onShow3d}>{t('narrowWindow.show3d')}</button>
    </div>
  );
}

export function IfcSheetFace() {
  const narrow = useViewerStore((s) => s.isMobile);
  // Whether the face has been up in a wide window in this visit: only then is there something to explain when it goes. Read
  // from the window itself: the store's `isMobile` starts false and turns true only after the layout hook's first effect, so
  // a phone would otherwise count as seen wide on its first render and get the notice over its 3D viewer.
  const [seenWide, setSeenWide] = useState(() => !narrow && !mobileViewportNow());
  const [show3d, setShow3d] = useState(false);
  // The answer holds for this narrow spell only: a window widened and narrowed again is told again.
  useEffect(() => {
    if (narrow || mobileViewportNow()) return;
    setSeenWide(true);
    setShow3d(false);
  }, [narrow]);
  if (!narrow) return <IfcSheetShell />;
  return seenWide && !show3d ? <NarrowWindowNotice onShow3d={() => setShow3d(true)} /> : null;
}

/** Where the line's dismissal is kept for this browser. */
export const PHONE_LINE_DISMISSED_KEY = 'ifcsheet:phone-drawings-line:dismissed';

function dismissedBefore(): boolean {
  try {
    return safeStorage()?.getItem(PHONE_LINE_DISMISSED_KEY) === '1';
  } catch (err) {
    console.warn('[ifcsheet] could not read whether the phone line was put away', err);
    return false;
  }
}

function keepDismissed(): void {
  try {
    safeStorage()?.setItem(PHONE_LINE_DISMISSED_KEY, '1');
  } catch (err) {
    console.warn('[ifcsheet] could not keep the phone line put away; it shows again on the next visit', err);
  }
}

/** The line on a phone, in IfcSheet's edition only; the engine's own edition has no drawings to point to. */
export function PhoneDrawingsLine() {
  const { t } = useTranslation();
  const [shown, setShown] = useState(() => !dismissedBefore());
  if (!shown || !isDocsEdition()) return null;
  return (
    <div data-phone-drawings-line className="flex shrink-0 items-center gap-2 border-b border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs text-sky-900 dark:text-sky-100">
      <output className="min-w-0 flex-1">{t('narrowWindow.phoneLine')}</output>
      <button
        type="button"
        aria-label={t('narrowWindow.phoneLineDismiss')}
        title={t('narrowWindow.phoneLineDismiss')}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-current"
        onClick={() => { keepDismissed(); setShown(false); }}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}
