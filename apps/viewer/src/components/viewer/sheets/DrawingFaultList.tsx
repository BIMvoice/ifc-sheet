/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting faults of the sheets (#994), under what is missing from the set: the engine's drawing check, run when asked (it
 * draws every sheet, so it does not follow the set as the list above does). Each fault says its kind, its place on the paper and the
 * engine's sentence for it, under its sheet; a click goes to its annotation, else to its sheet. One button applies the safe fixes
 * as one undo step. The check and the fixes are `check/drawing-faults.ts`, which calls the engine for both.
 */

import { useEffect, useRef, useState } from 'react';
import { describeDrawingFault, type DrawingFault } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { checkAppDrawings, faultsBySheet, fixAppDrawings, forgetDrawnSheets, goToFault, type DrawingCheckDone, type DrawingCheckRefusal, type DrawingFixDone } from '@/check/drawing-faults';
import type { FindingNav } from '@/check/go';
import type { SetSkin } from './set-skin';

interface Props {
  nav: FindingNav;
  skin: SetSkin;
  /** The surface moves on to the place (a panel that covers the drawing closes). */
  onLeave?: () => void;
}

type Shown =
  | { state: 'idle' }
  | { state: 'refused'; why: DrawingCheckRefusal }
  | { state: 'failed'; reason: string }
  | { state: 'done'; result: DrawingCheckDone; fixed?: Pick<DrawingFixDone, 'applied' | 'reverted'> };

const keyOfFault = (f: DrawingFault, i: number): string => `${f.kind}-${f.at.x}-${f.at.y}-${i}`;

export function DrawingFaultList({ nav, skin, onLeave }: Props) {
  const { t, locale } = useTranslation();
  const [shown, setShown] = useState<Shown>({ state: 'idle' });
  const [busy, setBusy] = useState(false);
  // A check that ends after the list is gone, or after a later one was asked for, shows nothing.
  const asked = useRef(0);
  useEffect(() => () => { asked.current = -1; forgetDrawnSheets(); }, []);

  const run = async (work: () => Promise<Shown>) => {
    const mine = ++asked.current;
    setBusy(true);
    let next: Shown;
    try {
      next = await work();
    } catch (error) {
      console.warn('[drawing check] failed', error);
      next = { state: 'failed', reason: error instanceof Error ? error.message : String(error) };
    }
    if (asked.current !== mine) return;
    setShown(next);
    setBusy(false);
  };
  const check = () => run(async () => {
    const result = await checkAppDrawings();
    return 'refused' in result ? { state: 'refused', why: result.refused } : { state: 'done', result };
  });
  const fix = () => run(async () => {
    const result = await fixAppDrawings();
    return 'refused' in result ? { state: 'refused', why: result.refused } : { state: 'done', result, fixed: { applied: result.applied, reverted: result.reverted } };
  });

  const faults = shown.state === 'done' ? shown.result.faults : [];
  const safe = faults.filter((f) => f.safeFix).length;
  return (
    <section aria-label={t('drawingCheck.section')} className="mt-2 flex flex-col gap-1">
      <p className={skin.heading}>{t('drawingCheck.section')}</p>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={skin.button} disabled={busy} onClick={() => void check()}>{t('drawingCheck.run')}</button>
        {safe > 0 ? <button type="button" className={skin.button} disabled={busy} title={t('drawingCheck.fixHint')} onClick={() => void fix()}>{t('drawingCheck.fix', { count: safe })}</button> : null}
      </div>
      {busy ? <p role="status" className={skin.note}>{t('drawingCheck.busy')}</p> : null}
      {shown.state === 'refused' ? <p role="alert" className={skin.note}>{t(`drawingCheck.refused.${shown.why}` as TranslationKey)}</p> : null}
      {shown.state === 'failed' ? <p role="alert" className={skin.note}>{t('drawingCheck.failed', { reason: shown.reason })}</p> : null}
      {shown.state === 'done' ? (
        <>
          {shown.fixed ? (
            <p role="status" className={skin.note}>
              {shown.fixed.applied.length > 0 ? t('drawingCheck.fixed', { count: shown.fixed.applied.length }) : t('drawingCheck.nothingFixed')}
              {shown.fixed.reverted.length > 0 ? ` ${t('drawingCheck.reverted', { count: shown.fixed.reverted.length })}` : ''}
            </p>
          ) : null}
          <p className={skin.note}>{faults.length === 0 ? t('drawingCheck.none', { count: shown.result.sheets }) : t('drawingCheck.count', { count: faults.length })}</p>
          {faultsBySheet(faults).map((g) => (
            <div key={g.sheetId} className="mb-2">
              <p className={skin.heading}>{g.title}</p>
              <ul className="m-0 list-none p-0">
                {g.faults.map((f, i) => (
                  <li key={keyOfFault(f, i)} data-fault-kind={f.kind} className="py-0.5">
                    <button type="button" className={skin.link} onClick={() => { if (goToFault(f, nav)) onLeave?.(); }}>{describeDrawingFault(f, locale)}</button>
                    <span className={`${skin.note} block text-xs`} title={t('drawingCheck.whereHint')}>
                      {t('drawingCheck.where', { kind: t(`drawingCheck.kind.${f.kind}` as TranslationKey), x: f.at.x, y: f.at.y })}
                      {f.safeFix ? ` · ${t('drawingCheck.safe')}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {shown.result.leftOut.length > 0 ? <p className={skin.note}>{t('drawingCheck.leftOut', { list: shown.result.leftOut.join('; ') })}</p> : null}
        </>
      ) : null}
    </section>
  );
}
