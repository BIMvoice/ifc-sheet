/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Saved A-101 Floor plans 1.dxf": the line that says an export is done, with the file's name (the walk of a new user found that
 * a DXF, an issued PDF and a zipped DXF set each saved a file and the app said nothing; only the browser's own bar did). Every
 * save goes through `download.ts`, which raises `EVENT_FILE_SAVED`; the files of one export (an issue's PDF and its drawing list)
 * arrive together and are named together. The line sits in the face's footer, in the flow of the page, so it covers nothing, and
 * it is a polite live region, so a screen reader announces it. It goes after a while: it says what was just done.
 */

import { useEffect, useState } from 'react';
import { useTranslation } from '@/i18n';
import { EVENT_FILE_SAVED } from '@/lib/export/download';

/** Files saved within this many milliseconds of the one before are one export, named on one line. */
export const SAVED_TOGETHER_MS = 2000;
/** How long the line stays after the last file of an export. */
export const SAVED_LINE_MS = 20000;

export function SavedFileLine({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<{ names: string[]; at: number }>({ names: [], at: 0 });
  useEffect(() => {
    const onSaved = (event: Event) => {
      const filename = (event as CustomEvent<{ filename?: unknown }>).detail?.filename;
      if (typeof filename !== 'string' || filename === '') return;
      const now = Date.now();
      setFiles((held) => ({ names: held.names.length > 0 && now - held.at < SAVED_TOGETHER_MS ? [...held.names, filename] : [filename], at: now }));
    };
    window.addEventListener(EVENT_FILE_SAVED, onSaved);
    return () => window.removeEventListener(EVENT_FILE_SAVED, onSaved);
  }, []);
  useEffect(() => {
    if (files.names.length === 0) return;
    const timer = window.setTimeout(() => setFiles({ names: [], at: 0 }), SAVED_LINE_MS);
    return () => window.clearTimeout(timer);
  }, [files]);
  return (
    <output aria-live="polite" data-saved-file-line className={className}>
      {files.names.length > 0 ? t('savedFile.line', { count: files.names.length, files: files.names.join(', ') }) : ''}
    </output>
  );
}
