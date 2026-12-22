/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * For the tests of the issue's ZIP worker (`issue/issue-zip-client.ts`): a worker in the test's own process that runs
 * what `issue/issue-zip.worker.ts` runs (`answerZipRequest`), behind the hand-over a real one has: the files are
 * transferred, it says it has them on a later task, and the ZIP comes back, transferred, on a task after that. It can
 * fail, go silent before or after it says it is at work, or take its time over the answer.
 */

import { answerZipRequest, type IssueZipReply, type IssueZipRequest, type IssueZipWorker } from '@/issue/issue-zip';

export interface ZipLog {
  /** Each request as the worker received it: a model held in blocks is there as its blocks, not inflated. */
  requests: IssueZipRequest[];
  /** For each request, whether every one of its buffers was handed over (transferred, so the sender holds it no more) and not cloned. */
  transferred: boolean[];
  /** Workers made. */
  made: number;
  /** Workers ended (`terminate`). */
  ended: number;
}

export const newZipLog = (): ZipLog => ({ requests: [], transferred: [], made: 0, ended: 0 });

export interface ZipWorkerOptions {
  /** How it fails: an `error` event before a word (its script failed), or a reply saying what went wrong after it said it was at work. */
  fail?: 'error' | 'reply';
  /** From here it says nothing more: before it says it has the files (it never ran), or after (it hung in the work). */
  silent?: 'before-start' | 'after-start';
  /** How long after saying it is at work the ZIP comes back (a task later when absent). */
  answerAfterMs?: number;
  /** Called in the sender's task as the request is handed over: where a test places a Cancel. */
  onPost?: () => void;
}

/** A worker that answers on later tasks and is given the buffers, as a real one is; `log` records what passes. */
export function inProcessZipWorker(log: ZipLog, options: ZipWorkerOptions = {}): IssueZipWorker {
  let over = false;
  log.made++;
  const later = (run: () => void, ms = 0) => { setTimeout(() => { if (!over) run(); }, ms); };
  const w: IssueZipWorker = {
    onmessage: null,
    onerror: null,
    terminate: () => {
      over = true;
      log.ended++;
    },
    postMessage(message: IssueZipRequest, transfer: Transferable[]) {
      const request = structuredClone(message, { transfer });
      log.requests.push(request);
      // A transferred buffer is left empty on the sender's side; a cloned one keeps its bytes. A model held in blocks goes as its blocks and their layout.
      log.transferred.push(message.files.every(([, content]) => ('kind' in content ? [content.blocks, content.index, content.storedMask] : [content]).every((a) => a.byteLength === 0)));
      options.onPost?.();
      if (options.silent === 'before-start') return;
      later(() => {
        if (options.fail === 'error') return void w.onerror?.({ message: 'the worker script failed' });
        w.onmessage?.({ data: { started: true } });
        if (options.silent === 'after-start') return;
        later(() => {
          const reply: IssueZipReply = options.fail === 'reply' ? { error: 'out of memory' } : answerZipRequest(request);
          w.onmessage?.({ data: structuredClone(reply, { transfer: 'zip' in reply ? [reply.zip.buffer as ArrayBuffer] : [] }) });
        }, options.answerAfterMs ?? 0);
      });
    },
  };
  return w;
}
