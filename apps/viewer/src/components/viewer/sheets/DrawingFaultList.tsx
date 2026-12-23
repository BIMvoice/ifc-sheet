/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The drafting faults of the sheets (#994), under what is missing from the set: the engine's drawing check, run when asked (it
 * draws every sheet, so it does not follow the set as the list above does). Each fault says its kind, its place on the paper and the
 * engine's sentence for it, under its sheet; a click goes to its annotation, else to its sheet. One button applies the safe fixes
 * as one undo step. The check and the fixes are `check/drawing-faults.ts`, which calls the engine for both.
 *
 * The engine draws in the page's own thread, a turn of the event loop given back before each view and each sheet: while it works
 * the list says "Checking…" with how far it is, and Cancel (or leaving the list) stops it at the next turn.
 */

import { useEffect, useRef, useState } from 'react';
import { describeDrawingFault } from '@bimvoice/ifcsheet';
import { useTranslation, type TranslationKey } from '@/i18n';
import { checkAppDrawings, faultKeys, faultsBySheet, fixAppDrawings, goToFault, holdDrawnSheets, type DrawingCheckDone, type DrawingCheckProgress, type DrawingCheckRefusal, type DrawingCheckRun, type DrawingFixDone } from '@/check/drawing-faults';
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
  | { state: 'stopped' }
  | { state: 'refused'; why: DrawingCheckRefusal }
  | { state: 'failed'; reason: string }
  | { state: 'done'; result: DrawingCheckDone; fixed?: Pick<DrawingFixDone, 'applied' | 'reverted'> };

export function DrawingFaultList({ nav, skin, onLeave }: Props) {
  const { t, locale } = useTranslation();
  const [shown, setShown] = useState<Shown>({ state: 'idle' });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DrawingCheckProgress | null>(null);
  // The check or fix under way. Cancel, a later one and the list going away stop it: it draws nothing more, keeps nothing and puts nothing on the project.
  const running = useRef<AbortController | null>(null);
  useEffect(() => {
    const release = holdDrawnSheets();
    return () => {
      running.current?.abort();
      running.current = null;
      release();
    };
  }, []);

  const run = async (work: (how: DrawingCheckRun) => Promise<Shown>) => {
    running.current?.abort();
    const mine = new AbortController();
    running.current = mine;
    setBusy(true);
    setProgress(null);
    let next: Shown;
    try {
      next = await work({ signal: mine.signal, onProgress: setProgress });
    } catch (error) {
      if (mine.signal.aborted) {
        next = { state: 'stopped' };
      } else {
        console.warn('[drawing check] failed', error);
        next = { state: 'failed', reason: error instanceof Error ? error.message : String(error) };
      }
    }
    // The list is gone, or a later run took over: this one shows nothing.
    if (running.current !== mine) return;
    running.current = null;
    setShown(next);
    setBusy(false);
    setProgress(null);
  };
  const check = () => run(async (how) => {
    const result = await checkAppDrawings(how);
    return 'refused' in result ? { state: 'refused', why: result.refused } : { state: 'done', result };
  });
  const fix = () => run(async (how) => {
    const result = await fixAppDrawings(how);
    return 'refused' in result ? { state: 'refused', why: result.refused } : { state: 'done', result, fixed: { applied: result.applied, reverted: result.reverted } };
  });

  const faults = shown.state === 'done' ? shown.result.faults : [];
  const safe = faults.filter((f) => f.safeFix).length;
  const names = faultKeys(faults);
  const keys = new Map(faults.map((f, i) => [f, names[i]]));
  return (
    <section aria-label={t('drawingCheck.section')} className="mt-2 flex flex-col gap-1">
      <p className={skin.heading}>{t('drawingCheck.section')}</p>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={skin.button} disabled={busy} onClick={() => void check()}>{t('drawingCheck.run')}</button>
        {safe > 0 ? <button type="button" className={skin.button} disabled={busy} title={t('drawingCheck.fixHint')} onClick={() => void fix()}>{t('drawingCheck.fix', { count: safe })}</button> : null}
      </div>
      {busy ? (
        <div className={`${skin.note} flex flex-wrap items-center gap-2`}>
          {/* Cancel leads the row. After the progress line it moved each time the line's width changed, several times a second,
              and a click aimed at it could land beside it. */}
          <button type="button" className={skin.button} onClick={() => running.current?.abort()}>{t('drawingCheck.cancel')}</button>
          <output>{progress ? t(`drawingCheck.progress.${progress.phase}` as TranslationKey, { done: Math.min(progress.done + 1, progress.total), total: progress.total }) : t('drawingCheck.busy')}</output>
        </div>
      ) : null}
      {shown.state === 'stopped' && !busy ? <output className={`${skin.note} block`}>{t('drawingCheck.stopped')}</output> : null}
      {shown.state === 'refused' ? <p role="alert" className={skin.note}>{t(`drawingCheck.refused.${shown.why}` as TranslationKey)}</p> : null}
      {shown.state === 'failed' ? <p role="alert" className={skin.note}>{t('drawingCheck.failed', { reason: shown.reason })}</p> : null}
      {shown.state === 'done' ? (
        <>
          {shown.fixed ? (
            <output className={`${skin.note} block`}>
              {shown.fixed.applied.length > 0 ? t('drawingCheck.fixed', { count: shown.fixed.applied.length }) : t('drawingCheck.nothingFixed')}
              {shown.fixed.reverted.length > 0 ? ` ${t('drawingCheck.reverted', { count: shown.fixed.reverted.length })}` : ''}
            </output>
          ) : null}
          {shown.result.models.length > 1 ? <p className={skin.note} data-fault-models>{t('drawingCheckModels.together', { list: shown.result.models.join(', ') })}</p> : null}
          <p className={skin.note}>{faults.length === 0 ? t('drawingCheck.none', { count: shown.result.sheets }) : t('drawingCheck.count', { count: faults.length })}</p>
          {faultsBySheet(faults).map((g) => (
            <div key={g.sheetId} data-fault-sheet={g.title} className="mb-2">
              <p className={skin.heading}>{g.title}</p>
              <ul className="m-0 list-none p-0">
                {g.faults.map((f) => (
                  <li key={keys.get(f)} data-fault-kind={f.kind} className="py-0.5">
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
