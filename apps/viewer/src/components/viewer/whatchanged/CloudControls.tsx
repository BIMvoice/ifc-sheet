/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The switch and the delete for revision clouds (#970, #971), on the sheet's Revisions card and in What changed: hide or
 * show the clouds of one sheet or of every drawing, and delete them, by WHATCHANGED alone or with the ones drawn by hand.
 * Without a sheet in front (`sheetId` null) only "all drawings" is offered. The work is `@/project/revision-clouds`.
 */

import { useState } from 'react';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { ALL_CLOUDS, cloudsHidden, cloudsIn, deleteClouds, setCloudsHidden, sheetCloudScope, type CloudScope } from '@/project/revision-clouds';
import { WALL_PILL } from '../wall/wall-type';

export function CloudControls({ sheetId }: { sheetId: string | null }) {
  const { t } = useTranslation();
  // Re-read whenever the drawings or the clouds change.
  useProjectStore((s) => s.views);
  useProjectStore((s) => s.drafts);
  useProjectStore((s) => s.sheets);
  const [byHand, setByHand] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const scopes: { key: 'Sheet' | 'All'; scope: CloudScope }[] = [
    ...(sheetId ? [{ key: 'Sheet' as const, scope: sheetCloudScope(sheetId) }] : []),
    { key: 'All', scope: ALL_CLOUDS },
  ];
  const remove = (scope: CloudScope): void => {
    setAsking(false);
    const count = deleteClouds(scope, byHand);
    setSaid(count === 0 ? t('revclouds.none') : t('revclouds.deleted', { count }));
  };
  const askBeforeAll = cloudsIn(ALL_CLOUDS, true).length;

  return (
    <section aria-label={t('revclouds.title')} className="mt-4 border-t border-sky-300/10 pt-3">
      <p className="m-0 text-2xs font-medium uppercase tracking-widest text-cyan-400">{t('revclouds.title')}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {scopes.map(({ key, scope }) => {
          const hidden = cloudsHidden(scope);
          return (
            <button key={key} type="button" className={WALL_PILL} aria-pressed={hidden} onClick={() => { setSaid(null); setCloudsHidden(scope, !hidden); }}>
              {key === 'Sheet' ? t(hidden ? 'revclouds.showSheet' : 'revclouds.hideSheet') : t(hidden ? 'revclouds.showAll' : 'revclouds.hideAll')}
            </button>
          );
        })}
      </div>
      <p className="m-0 mt-1.5 text-xs text-sky-300/80">{t('revclouds.hiddenNote')}</p>
      <label className="mt-3 flex items-center gap-2 text-sm text-sky-100">
        <input type="checkbox" checked={byHand} onChange={(e) => { setByHand(e.target.checked); setAsking(false); setSaid(null); }} />
        {t('revclouds.byHand')}
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {scopes.map(({ key, scope }) => (
          <button key={key} type="button" className={WALL_PILL} onClick={() => (key === 'All' && byHand && askBeforeAll > 0 ? setAsking(true) : remove(scope))}>
            {key === 'Sheet' ? t('revclouds.deleteSheet') : t('revclouds.deleteAll')}
          </button>
        ))}
      </div>
      {asking ? (
        <fieldset aria-label={t('revclouds.deleteAll')} className="m-0 mt-2 border-0 p-0">
          <p className="m-0 text-xs text-amber-300">{t('revclouds.sure', { count: askBeforeAll })}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={WALL_PILL} onClick={() => remove(ALL_CLOUDS)}>{t('revclouds.sure.yes')}</button>
            <button type="button" className={WALL_PILL} onClick={() => setAsking(false)}>{t('revclouds.sure.no')}</button>
          </div>
        </fieldset>
      ) : null}
      <output className="m-0 mt-2 block text-sm text-sky-100">{said}</output>
    </section>
  );
}
