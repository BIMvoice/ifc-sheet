/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "Right click while drawing: finish the tool / open the menu" in the keyboard settings (#983).
 * A choice kept in this browser (`drafting/right-click-pref.ts`); its change is announced through the panel's status.
 */

import { useTranslation } from '@/i18n';
import { setRightClickMode, useRightClickPref, type RightClickMode } from '@/drafting/right-click-pref';

export function RightClickSetting({ onChanged }: { onChanged: (text: string) => void }) {
  const { t } = useTranslation();
  const mode = useRightClickPref((s) => s.mode);
  const choose = (next: string) => {
    if (next !== 'finish' && next !== 'menu') return;
    setRightClickMode(next satisfies RightClickMode);
    onChanged(t(next === 'finish' ? 'wall.keys.rightClick.setFinish' : 'wall.keys.rightClick.setMenu'));
  };
  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-center gap-2">
        <span>{t('wall.keys.rightClick.label')}</span>
        <select value={mode} aria-describedby="right-click-hint" className="rounded border border-border bg-background px-2 py-1" onChange={(e) => choose(e.target.value)}>
          <option value="finish">{t('wall.keys.rightClick.finish')}</option>
          <option value="menu">{t('wall.keys.rightClick.menu')}</option>
        </select>
      </label>
      <p id="right-click-hint" className="m-0 text-xs text-muted-foreground">{t('wall.keys.rightClick.hint')}</p>
    </div>
  );
}
