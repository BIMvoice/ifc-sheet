/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Wall while there is no set to hang: "Reading the model…" during the load, and once the load is over with
 * nothing to draw (no geometry, or every model failed), the reason and the way on. That last page used to be one
 * line of text with no control on it, so the only next step was to find "Open a model" in the top bar.
 *
 * `message` alone fills the `<output>`: it is what a screen reader is told, and what the tests read.
 */

import { useState } from 'react';
import { useTranslation } from '@/i18n';
import { openDemoModel } from '../ifcsheet/demo-model';
import { IFC_FILE_EXTENSIONS, IFC_FORMATS, openIfcFiles } from './wall-open-files';

const openDemo = (): void => void openDemoModel().catch((err: unknown) => console.warn('[ifcsheet] could not open the demo project', err));

/** `stuck`: the load is over and nothing will be drawn from what was opened. */
export function WallNoSet({ message, stuck }: { message: string; stuck: boolean }) {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <div data-wall-no-set className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-8 text-center">
      <output className="text-base text-sky-200/80">{message}</output>
      {stuck ? (
        <>
          <p className="m-0 max-w-xl text-sm leading-relaxed text-sky-100/80">{t('wallNoSet.next')}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <label className="cursor-pointer rounded-md bg-sky-600 px-5 py-2.5 text-base text-white hover:bg-sky-500 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sky-300">
              {t('wallNoSet.choose')}
              <input
                type="file"
                accept={IFC_FILE_EXTENSIONS.join(',')}
                multiple
                className="sr-only"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  if (files.length > 0) setRefused(openIfcFiles(files));
                }}
              />
            </label>
            <button type="button" className="rounded-md border border-sky-300/40 px-5 py-2.5 text-base text-sky-100 hover:border-sky-300/80 hover:text-white" onClick={openDemo}>{t('wallNoSet.demo')}</button>
          </div>
          {refused ? <p role="alert" className="m-0 text-sm text-amber-300">{t('wall.start.notIfc', { name: refused, formats: IFC_FORMATS })}</p> : null}
        </>
      ) : null}
    </div>
  );
}
