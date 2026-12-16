/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What an elevation draws below its ground line: the dashed outline, every hidden line, or nothing. One select for a drawing's card and a view template. */

import { BELOW_GROUND, type BelowGround } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { WALL_FIELD } from './wall-type';

const SMALL = `${WALL_FIELD} !mt-0 !w-auto !py-0.5 !text-xs`;

export function BelowGroundSelect({ value, onChange }: { value: BelowGround; onChange: (value: BelowGround) => void }) {
  const { t } = useTranslation();
  return (
    <div className="mt-3 flex items-center gap-1.5 text-xs text-sky-200">
      <span>{t('belowGround.label')}</span>
      <select aria-label={t('belowGround.label')} className={SMALL} value={value} onChange={(e) => { const next = BELOW_GROUND.find((b) => b === e.target.value); if (next) onChange(next); }}>
        {BELOW_GROUND.map((b) => <option key={b} value={b}>{t(`belowGround.${b}` as TranslationKey)}</option>)}
      </select>
    </div>
  );
}
