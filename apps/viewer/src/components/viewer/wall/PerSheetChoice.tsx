/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** How many drawings a sheet of the set that has just arrived holds: two, or as many as fit. Gone once somebody has worked on the set. */

import { DRAWINGS_PER_SHEET } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import type { ModelExtent } from '@/project/drawing-set';
import { drawingsPerSheet, setDrawingsPerSheet } from '@/project/drawings-per-sheet';
import { useProjectStore } from '@/project/project-store';

export function PerSheetChoice({ extent }: { extent: ModelExtent }) {
  const { t } = useTranslation();
  const chosen = useProjectStore(drawingsPerSheet);
  if (chosen === null) return null;
  return (
    // Its radios keep their own keys: the intro's Enter and arrow hang the set.
    <fieldset className="m-0 mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-0 p-0 text-sm text-sky-100" data-owns-keys data-testid="per-sheet">
      <legend className="float-left m-0 mr-4 p-0 text-sky-200/80">{t('wall.perSheet.label')}</legend>
      {DRAWINGS_PER_SHEET.map((choice) => (
        <label key={choice} className="flex cursor-pointer items-center gap-1.5">
          <input type="radio" name="drawings-per-sheet" className="accent-sky-500" checked={chosen === choice} onChange={() => setDrawingsPerSheet(choice, extent)} />
          {t(`wall.perSheet.${choice}`)}
        </label>
      ))}
    </fieldset>
  );
}
