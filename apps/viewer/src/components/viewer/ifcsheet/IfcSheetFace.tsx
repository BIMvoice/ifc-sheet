/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * IfcSheet's face over the engine, or the reason it is not there. The face (`IfcSheetShell`) is laid out for a wide
 * window and is not mounted in the engine's mobile layout (under 768 px). A window dragged narrow in the middle of
 * the work therefore lost the drawing set, the sheets and Issue at once: the engine's 3D viewer stood in their place
 * without a word, and the work looked gone. That window now says what happened and that the work is kept.
 *
 * A window that was narrow from the start (a phone) gets the engine's mobile viewer as before, with no notice: that
 * layout is the engine's own and its mobile specs drive it.
 */

import { useEffect, useState } from 'react';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { useViewerStore } from '@/store';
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
  // Whether the face has been up in this visit: only then is there something to explain when it goes.
  const [seenWide, setSeenWide] = useState(!narrow);
  const [show3d, setShow3d] = useState(false);
  // The answer holds for this narrow spell only: a window widened and narrowed again is told again.
  useEffect(() => {
    if (narrow) return;
    setSeenWide(true);
    setShow3d(false);
  }, [narrow]);
  if (!narrow) return <IfcSheetShell />;
  return seenWide && !show3d ? <NarrowWindowNotice onShow3d={() => setShow3d(true)} /> : null;
}
