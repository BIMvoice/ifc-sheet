/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Before a set goes out with dimensions that no longer match the model: how many, and the person's choice (`issue/dimensions.ts`). */

import { useTranslation } from '@/i18n';
import type { IssuedDimensions } from '@/issue/dimensions';

export interface DimensionsQuestion { count: number; views: string; answer: (choice: IssuedDimensions | null) => void }

export function IssueDimensionsAsk({ question, className, buttonClassName }: { question: DimensionsQuestion | null; className?: string; buttonClassName?: string }) {
  const { t } = useTranslation();
  if (!question) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-issue-dimensions>
      <p role="alert" className={className}>{t('renewedDimensions.beforeIssue', { count: question.count, views: question.views })}</p>
      <button type="button" className={buttonClassName} onClick={() => question.answer('measuredAgain')}>{t('renewedDimensions.again')}</button>
      <button type="button" className={buttonClassName} onClick={() => question.answer('asIs')}>{t('renewedDimensions.asIs')}</button>
      <button type="button" className={buttonClassName} onClick={() => question.answer(null)}>{t('issue.cancel')}</button>
    </div>
  );
}
