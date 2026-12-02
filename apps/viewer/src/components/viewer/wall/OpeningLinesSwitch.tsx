/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether an elevation or section draws the opening lines of its doors and windows (#965). One switch for a drawing's card and a view
 * template; the caller says where the change is written.
 */

import { useTranslation } from '@/i18n';

export function OpeningLinesSwitch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <label className="mt-3 flex items-start gap-2 text-xs text-sky-200">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} data-opening-lines />
      <span>{t('wall.openingLines')}<span className="block text-sky-200/70">{t('wall.openingLinesHint')}</span></span>
    </label>
  );
}
