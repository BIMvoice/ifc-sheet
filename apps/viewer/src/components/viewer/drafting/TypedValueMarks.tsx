/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A small mark at the corner of a tag whose typed text the model now contradicts (#992), on the screen only (it is no part
 * of the drawing and never prints). Clicking it says both values and offers "Keep typed" or "Use model value", each one
 * undo step. The same list is in the What changed panel (`AfterReload`).
 */

import { useState } from 'react';
import { useTranslation } from '@/i18n';
import { entityBounds } from '@/drafting/annotation';
import { drawingToScreen, type SectionAxisName, type ViewTransform } from '@/drafting/frame';
import type { DraftEntity } from '@/drafting/types';
import { bothValues, keepTypedValue, takeModelValues } from '@/whatchanged/typed-values';
import { useTypedDifferences } from '@/whatchanged/use-typed-differences';

const BUTTON = 'h-7 whitespace-nowrap rounded-sm px-1.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800';

export function TypedValueMarks({ viewId, entities, transform, axis }: { viewId: string; entities: readonly DraftEntity[]; transform: ViewTransform; axis: SectionAxisName }) {
  const { t } = useTranslation();
  const differences = useTypedDifferences(viewId);
  const [open, setOpen] = useState<string | null>(null);
  if (differences.length === 0) return null;
  return (
    <>
      {differences.map((d) => {
        const entity = entities.find((e) => e.id === d.draftId);
        if (!entity) return null;
        const b = entityBounds(entity.shape);
        const corners = [b.min, b.max, { x: b.min.x, y: b.max.y }, { x: b.max.x, y: b.min.y }].map((p) => drawingToScreen(p, transform, axis));
        const left = Math.max(...corners.map((p) => p.x));
        const top = Math.min(...corners.map((p) => p.y));
        const text = t('afterReload.mark', { ...bothValues(d) });
        const done = (): void => setOpen(null);
        return (
          <div key={d.draftId} className="absolute z-20 cursor-auto" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label={text}
              title={text}
              aria-expanded={open === d.draftId}
              onClick={() => setOpen(open === d.draftId ? null : d.draftId)}
              className="-translate-x-1/2 -translate-y-1/2 size-4 rounded-full border border-white bg-amber-500 text-2xs font-bold leading-none text-white shadow"
            >
              !
            </button>
            {open === d.draftId ? (
              <section aria-label={text} className="absolute left-0 top-3 z-30 w-56 rounded-md border border-zinc-200 bg-white p-2 text-xs text-zinc-900 shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                <p className="m-0 mb-1.5">{text}</p>
                <div className="flex gap-1">
                  <button type="button" className={BUTTON} onClick={() => { keepTypedValue(d.draftId); done(); }}>{t('afterReload.keep')}</button>
                  <button type="button" className={BUTTON} onClick={() => { takeModelValues(new Set([d.draftId])); done(); }}>{t('afterReload.useModel')}</button>
                </div>
              </section>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
