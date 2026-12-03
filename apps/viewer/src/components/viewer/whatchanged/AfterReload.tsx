/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a reload leaves to decide, in the What changed panel: the new rooms, doors and windows that a drawing could tag, with
 * the one click that tags them (#991), and the values typed over a tag that the model now contradicts, with both values and
 * "Keep typed" / "Use model value" (#992). Each part shows only when it has something.
 */

import { useState } from 'react';
import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { useWhatChanged } from '@/whatchanged/baseline';
import { currentOffer, tagFreshElements } from '@/whatchanged/tag-new-say';
import { bothValues, keepTypedValue, takeModelValues } from '@/whatchanged/typed-values';
import { useTypedDifferences } from '@/whatchanged/use-typed-differences';
import { WALL_PILL } from '../wall/wall-type';

export function AfterReload({ busy }: { busy: boolean }) {
  const { t } = useTranslation();
  const fresh = useWhatChanged((s) => s.fresh);
  const views = useProjectStore((s) => s.views);
  const typed = useTypedDifferences();
  const [said, setSaid] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const offer = fresh.length > 0 ? currentOffer() : null;

  const tag = (): void => {
    setWorking(true);
    void tagFreshElements().then(setSaid).finally(() => setWorking(false));
  };

  return (
    <>
      {offer || said ? (
        <section aria-label={t('afterReload.newTitle')} className="mb-2 rounded-md border border-sky-300/20 p-2">
          <h3 className="m-0 mb-1 text-2xs font-medium uppercase tracking-widest text-cyan-400">{t('afterReload.newTitle')}</h3>
          <p className="m-0 mb-1.5 text-sm text-sky-100">{working ? t('afterReload.working') : (said ?? offer?.text)}</p>
          {offer && !said ? <button type="button" className={`${WALL_PILL} disabled:opacity-40`} disabled={busy || working} onClick={tag}>{t('afterReload.tag')}</button> : null}
        </section>
      ) : null}
      {typed.length > 0 ? (
        <section aria-label={t('afterReload.typedTitle')} className="mb-2 rounded-md border border-amber-300/30 p-2">
          <h3 className="m-0 mb-1 text-2xs font-medium uppercase tracking-widest text-amber-300">{t('afterReload.typedTitle')}</h3>
          <p className="m-0 mb-1.5 text-xs text-sky-200/80">{t('afterReload.typedIntro')}</p>
          <ul className="m-0 mb-1.5 list-none p-0">
            {typed.map((d) => (
              <li key={d.draftId} className="mb-1.5">
                <p className="m-0 text-sm text-sky-50">{t('afterReload.typedRow', { view: views.find((v) => v.id === d.viewId)?.name ?? '', ...bothValues(d) })}</p>
                <span className="flex gap-1.5 pt-0.5">
                  <button type="button" className={WALL_PILL} onClick={() => keepTypedValue(d.draftId)}>{t('afterReload.keep')}</button>
                  <button type="button" className={WALL_PILL} onClick={() => takeModelValues(new Set([d.draftId]))}>{t('afterReload.useModel')}</button>
                </span>
              </li>
            ))}
          </ul>
          {typed.length > 1 ? <button type="button" className={WALL_PILL} onClick={() => takeModelValues(new Set(typed.map((d) => d.draftId)))}>{t('afterReload.useModelAll')}</button> : null}
        </section>
      ) : null}
    </>
  );
}
