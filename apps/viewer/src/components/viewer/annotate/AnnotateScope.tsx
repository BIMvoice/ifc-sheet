/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What Annotate runs on (#989): this drawing, this sheet, chosen drawings or the whole set, and the drawings to tick for the third. */

import { useTranslation, type TranslationKey } from '@/i18n';
import { chooseScope, effectiveScope, tickDrawing, tickableBySheet, useAnnotateScope, useAnnotateWhere, type AnnotateScope } from '@/annotate-set/scope';
import { useProjectStore } from '@/project/project-store';

const OPTIONS: readonly { scope: AnnotateScope; label: TranslationKey }[] = [
  { scope: 'drawing', label: 'wall.annotateScope.drawing' },
  { scope: 'sheet', label: 'wall.annotateScope.sheet' },
  { scope: 'chosen', label: 'wall.annotateScope.chosen' },
  { scope: 'set', label: 'wall.annotateScope.set' },
];

/** The run button's words for a scope. */
export const RUN_LABEL: Record<AnnotateScope, TranslationKey> = {
  drawing: 'wall.annotateScope.run.drawing',
  sheet: 'wall.annotateScope.run.sheet',
  chosen: 'wall.annotateScope.run.chosen',
  set: 'wall.annotate.run',
};

export function AnnotateScopeChoice({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const where = useAnnotateWhere();
  const { scope: picked, chosen } = useAnnotateScope();
  const views = useProjectStore((s) => s.views);
  const sheets = useProjectStore((s) => s.sheets);
  const scope = effectiveScope(picked, where);
  const available = (s: AnnotateScope): boolean => (s === 'drawing' ? where.drawingIds.length > 0 : s === 'sheet' ? where.sheetId !== null : true);
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0" disabled={disabled} data-testid="annotate-scope">
      <legend className="mb-1 p-0 text-xs text-sky-200">{t('wall.annotateScope.legend')}</legend>
      {OPTIONS.map(({ scope: option, label }) => (
        <label key={option} className={`flex items-center gap-2 text-sm ${available(option) ? 'text-white' : 'text-sky-200/50'}`}>
          <input type="radio" name="annotate-scope" value={option} checked={scope === option} disabled={!available(option)} onChange={() => chooseScope(option)} />
          <span className="min-w-0">{t(label)}</span>
        </label>
      ))}
      {scope === 'chosen' ? (
        <div className="ml-6 flex min-w-0 flex-col gap-1.5" data-testid="annotate-chosen">
          {tickableBySheet(views, sheets).map((group) => (
            <div key={group.sheet?.id ?? 'loose'} className="flex min-w-0 flex-col gap-1">
              <p className="m-0 truncate text-xs text-sky-200">{group.sheet ? `${group.sheet.number} ${group.sheet.name}` : t('wall.annotateScope.loose')}</p>
              {group.views.map((v) => (
                <label key={v.id} className="ml-3 flex items-center gap-2 text-xs text-sky-100">
                  <input type="checkbox" checked={chosen.has(v.id)} onChange={(e) => tickDrawing(v.id, e.target.checked)} />
                  <span className="min-w-0 truncate">{v.name}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}
