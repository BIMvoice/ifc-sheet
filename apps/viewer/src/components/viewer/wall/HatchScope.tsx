/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The two choices of joined hatching. In the Hatch tool's card: what a click fills, the closed area there, all joined cut elements or
 * every cut face of the material (#985), with a line that the materials can hatch cut elements by themselves. In the card of a hatch
 * already drawn: which hatches its pattern, scale and angle change, this one, all joined, all of its material, all with its pattern
 * (#984).
 */

import { HATCH_SCOPES, type HatchScope } from '@bimvoice/ifcsheet/hatch';
import { useTranslation, type TranslationKey } from '@/i18n';
import { baseDraftSettings, patchDraftSettings, useDraftingSession } from '@/drafting/session';
import { HATCH_CHANGE_SCOPES, type HatchChangeScope } from '@/drafting/hatch/hatch-scope';
import { setSectionOpen } from './card-section-state';
import { setPanel } from './wall-nav';

const CHOICE = 'flex items-center gap-2 text-sm text-sky-100';

/** Open the project drawer at its Materials section. */
function openMaterials(): void {
  setSectionOpen('drawer.materials', true);
  setPanel('drawer');
}

export function HatchToolScope() {
  const { t } = useTranslation();
  useDraftingSession((s) => s.revision);
  const scope = baseDraftSettings().hatchScope;
  return (
    <>
      <fieldset className="m-0 mt-3 border-0 p-0" data-hatch-scope>
        <legend className="mb-1 p-0 text-xs text-sky-200">{t('hatchJoined.scope.label')}</legend>
        {HATCH_SCOPES.map((s: HatchScope) => (
          <label key={s} className={CHOICE}>
            <input type="radio" name="hatch-scope" value={s} checked={scope === s} onChange={() => patchDraftSettings({ hatchScope: s })} />
            {t(`hatchJoined.scope.${s}` as TranslationKey)}
          </label>
        ))}
      </fieldset>
      <p className="mb-0 mt-2 text-xs text-sky-200">
        {t('hatchJoined.auto')}
        {' '}
        <button type="button" className="underline hover:text-white" onClick={openMaterials}>{t('hatchJoined.autoLink')}</button>
      </p>
    </>
  );
}

/** `counts`: how many hatches each choice reaches; `this` is the hatches chosen. */
export function HatchChangeScopeChooser({ scope, counts, onScope }: { scope: HatchChangeScope; counts: Readonly<Record<HatchChangeScope, number>>; onScope: (s: HatchChangeScope) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <fieldset className="m-0 mt-3 border-0 p-0" data-hatch-change-scope>
        <legend className="mb-1 p-0 text-xs text-sky-200">{t('hatchJoined.change.label')}</legend>
        {HATCH_CHANGE_SCOPES.map((s) => (
          <label key={s} className={CHOICE}>
            <input type="radio" name="hatch-change-scope" value={s} checked={scope === s} onChange={() => onScope(s)} />
            {t(`hatchJoined.change.${s}` as TranslationKey, { count: counts[s] })}
          </label>
        ))}
      </fieldset>
      <p className="mb-0 mt-2 text-xs text-sky-200">{t('hatchJoined.change.note', { count: counts[scope] })}</p>
    </>
  );
}
