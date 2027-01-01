/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One request to a worker of the issue's, and the bounded wait for its answer: what the ZIP (`issue-zip-client.ts`) and
 * the annotated IFC (`annotated-ifc-client.ts`) share. The worker says at once that it has the work (`started`), then
 * what it made or what stopped it (`error`).
 *
 * What is handed over is a copy, transferred and not cloned: the page keeps its own, and nothing is copied a second
 * time. A model's IFC goes as the model holds it: resident, a copy of its bytes; compressed in blocks, a copy of its
 * blocks, which the worker inflates, so the page never reads such a model whole.
 */

import type { IfcSourceBytes, IfcSourceTransfer } from '@ifc-lite/parser';
import { abortError } from './turns';

/** A model's IFC held compressed in blocks, as the parser describes it to a worker (`IfcSourceBytes.toTransferable`). */
export type BlockedSource = Extract<IfcSourceTransfer, { kind: 'blocked' }>;

/** What a worker says: that it has the work, what it made, or what went wrong. */
export type WorkerReply<Made> = { started: true } | Made | { error: string };

/** A worker as the page uses it; a test installs an in-process one. */
export interface RequestWorker<Request, Made> {
  postMessage(message: Request, transfer: Transferable[]): void;
  onmessage: ((event: { data: WorkerReply<Made> }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  terminate(): void;
}

/** What a file holds, as it can cross to a worker: bytes, or the parser's description of a model's IFC (`toTransferable`). */
const described = (content: Uint8Array | IfcSourceBytes): Uint8Array | IfcSourceTransfer => (content instanceof Uint8Array ? content : content.toTransferable());

/**
 * A copy of what a file holds, to give away, and the buffers it is given away in: its bytes, or a model's compressed
 * blocks, never inflated here. The model's own arrays are never in the list: transferred, they would be gone from it.
 */
export function handedOver(content: Uint8Array | IfcSourceBytes): { content: Uint8Array | BlockedSource; buffers: ArrayBuffer[] } {
  const d = described(content);
  if (d instanceof Uint8Array || d.kind === 'contiguous') {
    const copy = (d instanceof Uint8Array ? d : d.bytes).slice();
    return { content: copy, buffers: [copy.buffer as ArrayBuffer] };
  }
  const copy: BlockedSource = { ...d, blocks: d.blocks.slice(), index: d.index.slice(), storedMask: d.storedMask.slice() };
  return { content: copy, buffers: [copy.blocks.buffer as ArrayBuffer, copy.index.buffer as ArrayBuffer, copy.storedMask.buffer as ArrayBuffer] };
}

/** The request, how long its answer is waited for, and what ends the wait. */
export interface Asked<Request> {
  /** Makes the request and the buffers it gives away; called once the wait has begun, so what it throws ends the worker too. */
  request: () => { message: Request; buffers: ArrayBuffer[] };
  /** What the worker does, for the error of one that is given up: "writes the issue's ZIP". */
  does: string;
  /** How long it may take to say it has the work. */
  startMs: number;
  /** How long it may take after that. */
  workMs: number;
  signal?: AbortSignal;
}

/**
 * What `worker` makes of the request. Every way this ends, the worker is ended with it: with what it made; rejected
 * when it fails, answers with an error, or stays silent past its bound; rejected with an `AbortError` the moment
 * `signal` is aborted.
 */
export function askWorker<Request, Made extends object>(worker: RequestWorker<Request, Made>, asked: Asked<Request>): Promise<Made> {
  const { signal } = asked;
  return new Promise<Made>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const settle = (end: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      end();
    };
    const fail = (why: Error) => settle(() => reject(why));
    const cancel = () => fail(abortError());
    const silentFor = (ms: number, what: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => fail(new Error(`The worker that ${asked.does} ${what} in ${ms} ms.`)), ms);
    };
    signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      if ('started' in data) return silentFor(asked.workMs, 'did not finish');
      if ('error' in data) return fail(new Error(data.error));
      settle(() => resolve(data));
    };
    worker.onerror = (event) => fail(new Error(event.message ?? `The worker that ${asked.does} failed.`));
    silentFor(asked.startMs, 'did not start');
    try {
      const { message, buffers } = asked.request();
      worker.postMessage(message, buffers);
    } catch (err) {
      fail(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
