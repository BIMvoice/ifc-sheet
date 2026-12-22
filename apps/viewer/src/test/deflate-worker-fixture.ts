/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * For the tests of the issued PDF's compression worker (`issue/pdf-streams.ts`): a worker in the test's own process that
 * runs what `issue/pdf-deflate.worker.ts` runs (`deflateAnswers`), behind the hand-over a real one has: the bytes are
 * transferred, and the answer comes on a later task. It can fail on a given request, go silent from one on (as a worker
 * that hangs with no error), or hold its answers until the test lets them go.
 */

import { deflateAnswers, type DeflateRequest, type DeflateWorker } from '@/issue/pdf-deflate';

export interface DeflateLog {
  /** The length of each request's bytes, in the order the page handed them over. */
  posts: number[];
  /** Whether each request ended its stream. */
  finals: boolean[];
  /** What the worker sent back, in order: each answer's bytes, and whether its request ended a stream. */
  answers: { data: Uint8Array; final: boolean }[];
  /** Requests handed over and turns taken, as the test that counts turns writes them. */
  events: ('post' | 'turn')[];
  /** Workers ended (`terminate`). */
  ended: number;
  /** Workers made. */
  made: number;
}

export const newDeflateLog = (): DeflateLog => ({ posts: [], finals: [], answers: [], events: [], ended: 0, made: 0 });

/** The streams the worker wrote whole, each as the bytes it sent back for it. */
export function workerStreams(log: DeflateLog): Uint8Array[] {
  const streams: Uint8Array[] = [];
  let parts: Uint8Array[] = [];
  for (const { data, final } of log.answers) {
    parts.push(data);
    if (!final) continue;
    streams.push(Uint8Array.from(Buffer.concat(parts)));
    parts = [];
  }
  return streams;
}

export interface DeflateWorkerOptions {
  /** The request (from 1) the worker fails on: with an `error` event, or with a reply that says what went wrong. */
  fail?: { at: number; how: 'error' | 'reply' };
  /** The request (from 1) from which the worker answers nothing more, and says nothing: a worker that hung. */
  silentFrom?: number;
  /** The answers wait until `release` is called; from then on they come as a running worker's do. */
  held?: boolean;
}

export interface InProcessDeflateWorker extends DeflateWorker {
  /** Lets the held answers go, in order, and answers whatever comes after as it comes. */
  release(): void;
}

let working = false;

/** Whether the in-process worker is deflating right now: what a test counts as the worker's work and not the page's. */
export const inDeflateWorker = (): boolean => working;

/** A worker that answers on a later task and is given the buffer, as a real one is; `log` records what passes. */
export function inProcessDeflateWorker(log: DeflateLog, options: DeflateWorkerOptions = {}): InProcessDeflateWorker {
  const answer = deflateAnswers();
  let over = false;
  let held = options.held === true;
  const waiting: (() => void)[] = [];
  log.made++;
  const w: InProcessDeflateWorker = {
    onmessage: null,
    onerror: null,
    terminate: () => {
      over = true;
      log.ended++;
    },
    release: () => {
      held = false;
      for (const run of waiting.splice(0)) setTimeout(run, 0);
    },
    postMessage(message: DeflateRequest, transfer?: Transferable[]) {
      log.posts.push(message.bytes.length);
      log.finals.push(message.final);
      log.events.push('post');
      const nth = log.posts.length;
      const request = structuredClone(message, { transfer });
      const run = () => {
        if (over) return;
        if (options.silentFrom !== undefined && nth >= options.silentFrom) return;
        const fail = options.fail;
        if (fail?.at === nth) return void (fail.how === 'error' ? w.onerror?.({ message: 'boom' }) : w.onmessage?.({ data: { error: 'bad' } }));
        // `deflateAnswers` answers a failure as a reply and does not throw.
        working = true;
        const reply = answer(request);
        working = false;
        if ('data' in reply) log.answers.push({ data: reply.data.slice(), final: request.final });
        w.onmessage?.({ data: reply });
      };
      if (held) waiting.push(run);
      else setTimeout(run, 0);
    },
  };
  return w;
}
