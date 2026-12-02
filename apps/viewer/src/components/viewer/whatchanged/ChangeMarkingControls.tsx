/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How what changed is shown (#972), on the Revisions card and in What changed, next to the cloud controls: the choice a
 * reload or a run follows (clouds, highlight on screen only, nothing; saved with the project) and, for the highlight,
 * Changes: Show, Hide, Clear. The highlight is the app's only; the note says so. The work is `@/whatchanged/marking`.
 */

import { useTranslation } from '@/i18n';
import { useProjectStore } from '@/project/project-store';
import { useWhatChanged } from '@/whatchanged/baseline';
import { CHANGE_MARKINGS, changeMarkingOf, clearHighlight, setChangeMarking, showHighlight } from '@/whatchanged/marking';
import { WALL_PILL } from '../wall/wall-type';

export function ChangeMarkingControls() {
  const { t } = useTranslation();
  const marking = changeMarkingOf({ changeMarking: useProjectStore((s) => s.changeMarking) });
  const count = useWhatChanged((s) => s.highlightGuids.size);
  const shown = useWhatChanged((s) => s.highlightShown);

  return (
    <section aria-label={t('changemark.title')} className="mt-4 border-t border-sky-300/10 pt-3">
      <p className="m-0 text-2xs font-medium uppercase tracking-widest text-cyan-400">{t('changemark.title')}</p>
      <fieldset aria-label={t('changemark.title')} className="m-0 mt-2 flex flex-wrap gap-1.5 border-0 p-0">
        {CHANGE_MARKINGS.map((mode) => (
          <button key={mode} type="button" className={WALL_PILL} aria-pressed={marking === mode} onClick={() => setChangeMarking(mode)}>{t(`changemark.${mode}`)}</button>
        ))}
      </fieldset>
      <p className="m-0 mt-1.5 text-xs text-sky-300/80">{t('changemark.note')}</p>
      <fieldset aria-label={t('changemark.changes')} className="m-0 mt-2 flex flex-wrap items-center gap-1.5 border-0 p-0">
        <span className="text-sm text-sky-100">{t('changemark.changes')}:</span>
        <button type="button" className={WALL_PILL} aria-pressed={count > 0 && shown} disabled={count === 0} onClick={() => showHighlight(true)}>{t('changemark.show')}</button>
        <button type="button" className={WALL_PILL} aria-pressed={count > 0 && !shown} disabled={count === 0} onClick={() => showHighlight(false)}>{t('changemark.hide')}</button>
        <button type="button" className={WALL_PILL} disabled={count === 0} onClick={clearHighlight}>{t('changemark.clear')}</button>
      </fieldset>
      <p aria-live="polite" className="m-0 mt-1.5 text-xs text-sky-100">{count === 0 ? t('changemark.empty') : t('changemark.count', { count })}</p>
    </section>
  );
}
