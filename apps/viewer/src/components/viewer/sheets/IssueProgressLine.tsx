/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A running issue in words, "Drawing sheet 7 of 29 (A-107)…", with the button that stops it: a large set takes minutes.
 * The button stays while the files are written: the PDF of a large set is most of that time, and it stops too.
 */
import { useTranslation } from '@/i18n';
import type { IssueProgress } from '@/issue/run';

export function IssueProgressLine({ progress, onCancel, className, buttonClassName }: { progress: IssueProgress | null; onCancel: () => void; className?: string; buttonClassName?: string }) {
  const { t } = useTranslation();
  if (!progress) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-issue-progress>
      <output aria-live="polite" className={className}>
        {progress.stage === 'sheet' ? t('issue.progress.sheet', { place: progress.place, total: progress.total, number: progress.number }) : t(progress.stage === 'files' ? 'issue.progress.files' : 'renewedDimensions.looking')}
      </output>
      <button type="button" className={buttonClassName} onClick={onCancel}>{t('issue.cancel')}</button>
    </div>
  );
}
