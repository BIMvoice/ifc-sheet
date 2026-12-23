/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The status printed on every sheet, chosen where the set is issued: one of the usual ones, or words of one's own. The sheets
 * show it at once, and it stays with the project until it is changed (`project/sheet-status-actions.ts`).
 */

import { useEffect, useState } from 'react';
import { SHEET_STATUS_MAX } from '@bimvoice/ifcsheet';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { setSheetStatus } from '@/project/sheet-status-actions';
import type { SetSkin } from './set-skin';

/** The usual statuses, in the order a set goes through them. */
const PRESETS = ['preliminary', 'information', 'approval', 'tender', 'notForConstruction', 'construction', 'asBuilt'] as const;
const OWN = 'own';

export function SheetStatusField({ skin }: { skin: SetSkin }) {
  const { t } = useTranslation();
  const status = useProjectStore((s) => s.sheetStatus) ?? '';
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(status);
  // Undo, or another project: the field shows what the project has.
  useEffect(() => { setDraft(status); setWriting(false); }, [status]);
  const preset = PRESETS.find((p) => t(`sheetStatus.${p}`) === status);
  const own = writing || (status !== '' && !preset);
  const choose = (value: string): void => {
    const chosen = PRESETS.find((p) => p === value);
    setWriting(value === OWN);
    if (value !== OWN) setSheetStatus(chosen ? t(`sheetStatus.${chosen}`) : '');
  };
  return (
    <div className="flex flex-col gap-1">
      <label className={skin.note} htmlFor="sheet-status">{t('sheetStatus.label')}</label>
      <select id="sheet-status" aria-describedby="sheet-status-hint" className={skin.input} value={own ? OWN : preset ?? ''} onChange={(e) => choose(e.target.value)}>
        <option value="" className="text-black">{t('sheetStatus.none')}</option>
        {PRESETS.map((p) => <option key={p} value={p} className="text-black">{t(`sheetStatus.${p}`)}</option>)}
        <option value={OWN} className="text-black">{t('sheetStatus.own')}</option>
      </select>
      {own ? (
        <input aria-label={t('sheetStatus.ownText')} placeholder={t('sheetStatus.ownText')} className={skin.input} maxLength={SHEET_STATUS_MAX} value={draft} onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setSheetStatus(draft)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      ) : null}
      <p id="sheet-status-hint" className={skin.note}>{t('sheetStatus.hint')}</p>
    </div>
  );
}
