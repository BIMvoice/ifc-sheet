/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Issuing the set from a panel: run it in the chosen format, say what happened, hand the result over. */

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/i18n';
import { scheduleWorkbooks } from '@/issue/handover-collect';
import { useScheduleExportLabels } from '../wall/ScheduleExportButtons';
import { takeStarReminder } from '@/lib/star';
import { deliver, runIssue, type IssueFormat, type IssueProgress } from '@/issue/run';
import { settleDimensions } from '@/issue/dimensions';
import type { DimensionsQuestion } from './IssueDimensionsAsk';
import { isAbort } from '@/issue/turns';

export interface IssueState {
  busy: boolean;
  /** Where the running issue is; null when none runs. */
  progress: IssueProgress | null;
  /** Stops the running issue, while its sheets are drawn or its PDF is written: nothing is saved and nothing is recorded. */
  cancel: () => void;
  /** Dimensions that no longer match the model, and what to do with them: the issue waits for the answer. */
  question: DimensionsQuestion | null;
  /** What was said, in words. */
  lines: string[];
  /** The one star reminder is due under the result: a first successful issue in this browser (#655). */
  star: boolean;
  closeStar: () => void;
  issue: (format: IssueFormat, options: { name: string; date?: string; listFirst: boolean; archival: boolean; currentCloudsOnly?: boolean; book?: string }) => Promise<void>;
}

export function useIssue(): IssueState {
  const { t } = useTranslation();
  const labels = useScheduleExportLabels();
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [star, setStar] = useState(false);
  const [progress, setProgress] = useState<IssueProgress | null>(null);
  const [question, setQuestion] = useState<DimensionsQuestion | null>(null);
  const running = useRef<AbortController | null>(null);
  // Until the dimensions are settled nothing has started: a form that is closed then takes its question with it, and nothing goes out.
  const settling = useRef<AbortController | null>(null);
  useEffect(() => () => settling.current?.abort(), []);
  const issue: IssueState['issue'] = async (format, options) => {
    const control = new AbortController();
    running.current = control;
    setBusy(true);
    setLines([]);
    setStar(false);
    try {
      settling.current = control;
      setProgress({ stage: 'dimensions' });
      const settled = await settleDimensions((off) => new Promise((resolve) => {
        const answer: DimensionsQuestion['answer'] = (choice) => { setQuestion(null); setProgress(choice === 'measuredAgain' ? { stage: 'dimensions' } : null); resolve(choice); };
        control.signal.addEventListener('abort', () => answer(null), { once: true });
        setProgress(null);
        setQuestion({ count: off.removed, views: off.views.join(', '), answer });
      }), control.signal);
      settling.current = null;
      if (!settled.go) { setLines([t('issue.msg.cancelled')]); return; }
      const result = await runIssue({ format, ...options, dimensions: settled, handoverSchedules: () => scheduleWorkbooks(labels), onProgress: setProgress, signal: control.signal });
      setLines([...result.lines.map((l) => t(l.key, l.params)), ...(result.files ? [t('handover.msg.done', { count: result.files.length, name: result.plan.name })] : [])]);
      if (result.lines.at(-1)?.key === 'issue.msg.done') {
        deliver(result, format);
        setStar(takeStarReminder());
      }
    } catch (err) {
      // A Cancel is said as one, not as something that went wrong.
      setLines([isAbort(err) ? t('issue.msg.cancelled') : err instanceof Error ? err.message : String(err)]);
    } finally {
      running.current = null;
      settling.current = null;
      setProgress(null);
      setBusy(false);
    }
  };
  return { busy, progress, question, cancel: () => running.current?.abort(), lines, issue, star, closeStar: () => setStar(false) };
}
