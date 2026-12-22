/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The issued PDF's page streams, compressed as each page is finished and not all at once when the file is written.
 *
 * jsPDF keeps every page as its list of strings until `output()`, and there joins, deflates and re-reads each of them
 * in one go: on a large set that held the page for seconds at the very end of the issue, with every sheet's whole
 * content still in memory. Here a finished page is deflated at once, a slice at a time with a turn of the event loop
 * between slices, and its strings are let go; jsPDF keeps a one-line stand-in for it, and when it writes the file it
 * is handed the bytes already made.
 *
 * The deflating itself is done by a worker where one can run (`pdf-deflate.worker.ts`): the page only turns the
 * strings to bytes, a batch at a time with a turn after each, and hands them over. Where none can run (Node, where the
 * tests drive this) or the worker fails, the page deflates them itself, a slice at a time with a turn between slices.
 * Both feed the deflater the same way (`pdf-deflate.ts`), so the stream is the same bytes whichever made it.
 *
 * Once a page is handed over the page only waits, and the wait is bounded: a worker that says nothing for
 * `DEFLATE_WORKER_TIMEOUT_MS` while it owes an answer is taken for failed (the page then deflates that page and the rest
 * itself), and a Cancel ends the wait at once. After the last batch of a page no turn is taken, so without these a
 * worker that hung without an error would have held the issue for good, with Cancel unable to end it.
 *
 * The file is the same to a reader: each stream inflates to exactly the bytes jsPDF would have deflated (the page's
 * strings joined by a line feed, a byte a character), at the same level, as one zlib stream under `/FlateDecode`.
 * The deflated bytes themselves can differ by a few from jsPDF's, since a stream fed in pieces ends its blocks elsewhere.
 */

import type { jsPDF } from 'jspdf';
import { CHUNK, zlibFeed, type DeflateWorker, type ZlibFeed } from './pdf-deflate';
import { abortError, isAbort, pageTurn, stopIfAborted, type Turn } from './turns';

/** The bytes the page deflates between two turns of the event loop: two units of work, some milliseconds. */
export const SLICE_BYTES = 2 * CHUNK;
/** The bytes the page hands the worker at a time, with a turn after each: only turned from characters here, not deflated. */
export const WORKER_BATCH_BYTES = 4 * CHUNK;
/** The characters of the written file turned to bytes between two turns. */
const OUTPUT_SLICE = 4 * 1024 * 1024;
/** What a finished page holds in jsPDF in place of its content: a PDF comment no drawing writes. */
const STAND_IN = '%ifcsheet-page-stream ';

/** Bytes as jsPDF holds them: a string of one character a byte. */
function binary(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return parts.join('');
}

/**
 * `strings` joined by line feeds as bytes (a byte a character, as jsPDF reads a page), handed to `take` a full
 * `batch` at a time and then what is left, even nothing, as the last. `fresh`: each batch is a buffer of its own,
 * for a taker that keeps it or gives it away.
 */
async function inBatches(strings: readonly string[], batch: number, fresh: boolean, take: (bytes: Uint8Array, final: boolean) => Promise<void>): Promise<void> {
  let buffer = new Uint8Array(batch);
  let fill = 0;
  const full = async () => {
    await take(buffer, false);
    if (fresh) buffer = new Uint8Array(batch);
    fill = 0;
  };
  for (let n = 0; n < strings.length; n++) {
    if (n > 0) {
      buffer[fill++] = 10;
      if (fill === batch) await full();
    }
    const s = strings[n];
    for (let i = 0; i < s.length;) {
      const end = Math.min(s.length, i + batch - fill);
      while (i < end) buffer[fill++] = s.charCodeAt(i++);
      if (fill === batch) await full();
    }
  }
  await take(buffer.subarray(0, fill), true);
}

/**
 * `strings` joined by line feeds, deflated here as one zlib stream, with a turn of the event loop after every
 * `sliceBytes` of them. Returns the stream as a string of one character a byte. `feed` is the stream being written.
 */
export async function deflateStrings(strings: readonly string[], turn: Turn = pageTurn, sliceBytes = SLICE_BYTES, feed: ZlibFeed = zlibFeed()): Promise<string> {
  const out: string[] = [];
  let sinceTurn = 0;
  await inBatches(strings, CHUNK, false, async (bytes, final) => {
    out.push(binary(feed(bytes, final)));
    if (final) return;
    sinceTurn += bytes.length;
    if (sinceTurn >= sliceBytes) {
      sinceTurn = 0;
      await turn();
    }
  });
  return out.join('');
}

/**
 * How long the worker may go without a word while it owes the page an answer; it is then taken for failed. As long as
 * the pens worker is given for a whole view's merge (`PENS_WORKER_TIMEOUT_MS`), though one answer here is one batch,
 * milliseconds of work: only a worker that has hung runs out of it.
 */
export const DEFLATE_WORKER_TIMEOUT_MS = 10_000;

/** What ends the page's wait for the worker, besides the worker's own answers. */
export interface DeflateWait {
  /** A Cancel: the wait ends at once with an `AbortError`. */
  signal?: AbortSignal;
  /** How long the worker may go without answering while it owes an answer (`DEFLATE_WORKER_TIMEOUT_MS`). */
  timeoutMs?: number;
}

/**
 * The same stream as {@link deflateStrings}, deflated by `worker`: the page turns the strings to bytes a batch of
 * `WORKER_BATCH_BYTES` at a time, gives each away and takes a turn, and joins what the worker sends back. Rejects
 * when the worker fails, when it owes an answer and says nothing for `timeoutMs`, and when `turn` does or `signal`
 * is aborted (a Cancel, also while the page only waits for the last answers); the worker is then in the middle of a
 * stream and must be ended.
 */
export async function deflateStringsOffThread(strings: readonly string[], worker: DeflateWorker, turn: Turn = pageTurn, { signal, timeoutMs = DEFLATE_WORKER_TIMEOUT_MS }: DeflateWait = {}): Promise<string> {
  stopIfAborted(signal);
  const out: string[] = [];
  let posted = 0;
  let answered = 0;
  let ended = false;
  let failure: Error | null = null;
  let resolveAnswers!: () => void;
  let rejectAnswers!: (why: Error) => void;
  const answers = new Promise<void>((resolve, reject) => {
    resolveAnswers = resolve;
    rejectAnswers = reject;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fail = (why: Error) => {
    clearTimeout(timer);
    rejectAnswers((failure ??= why));
  };
  // The clock runs while the worker owes an answer: from the first one owed, then from the last one it gave.
  const clock = () => {
    clearTimeout(timer);
    timer = answered < posted ? setTimeout(() => fail(new Error(`The worker that compresses the PDF did not answer in ${timeoutMs} ms.`)), timeoutMs) : undefined;
  };
  const cancel = () => fail(abortError());
  signal?.addEventListener('abort', cancel, { once: true });
  worker.onmessage = ({ data }) => {
    if ('error' in data) return fail(new Error(data.error));
    out.push(binary(data.data));
    answered++;
    clock();
    if (ended && answered === posted) resolveAnswers();
  };
  worker.onerror = (event) => fail(new Error(event.message ?? 'The worker that compresses the PDF failed.'));
  const handed = inBatches(strings, WORKER_BATCH_BYTES, true, async (bytes, final) => {
    // The worker has failed, or the issue was cancelled: nothing more is handed to it.
    if (failure) throw failure;
    posted++;
    ended = final;
    worker.postMessage({ bytes, final }, [bytes.buffer as ArrayBuffer]);
    // The first answer owed starts the clock; one already running goes on from the worker's last answer.
    if (posted - answered === 1) clock();
    if (!final) await turn();
  });
  try {
    await Promise.all([handed, answers]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    worker.onmessage = null;
    worker.onerror = null;
  }
  return out.join('');
}

let makeWorker: (() => DeflateWorker) | null = typeof Worker === 'undefined'
  ? null
  : () => new Worker(new URL('./pdf-deflate.worker.ts', import.meta.url), { type: 'module' }) as unknown as DeflateWorker;
let workerTimeoutMs = DEFLATE_WORKER_TIMEOUT_MS;

/**
 * For tests: replace how the worker is made (`null` = none can run) and how long it may go without answering
 * (`DEFLATE_WORKER_TIMEOUT_MS` when not given). Returns the way back.
 */
export function setDeflateWorkerFactoryForTests(factory: (() => DeflateWorker) | null, options: { timeoutMs?: number } = {}): () => void {
  const before = { makeWorker, workerTimeoutMs };
  makeWorker = factory;
  workerTimeoutMs = options.timeoutMs ?? DEFLATE_WORKER_TIMEOUT_MS;
  return () => {
    makeWorker = before.makeWorker;
    workerTimeoutMs = before.workerTimeoutMs;
  };
}

interface Filtered { data: string; reverseChain: string }
/** jsPDF's stream filters (`jsPDF.API`): every stream of the file goes through this as it is written. */
export interface StreamFilters { processDataByFilters(data: string, chain: string | string[]): Filtered }

export interface PageStreams {
  /** Deflate page `n` (from 1) now, in slices; nothing may be drawn on it afterwards. A page already finished is left. */
  finish(n: number): Promise<void>;
  /** The file's bytes: what `doc.output('arraybuffer')` gives, with the finished pages' streams as they were made. */
  output(): Promise<Uint8Array>;
  /** Ends the worker, if one was started. `output` does it too; this is for a set that is stopped before its file is written. */
  dispose(): void;
}

const flateOnly = (chain: string | string[]) => Array.isArray(chain) && chain.length === 1 && chain[0] === 'FlateEncode';

/**
 * The page streams of `doc`, a document made with `compress: true`; `filters` is its class's `jsPDF.API`. `signal`
 * (a Cancel) also ends a wait for the worker in which the page takes no turn.
 */
export function pageStreams(doc: jsPDF, filters: StreamFilters, turn: Turn = pageTurn, signal?: AbortSignal): PageStreams {
  const pages = (doc.internal as unknown as { pages: string[][] }).pages;
  /** A finished page's stand-in, with its page and its stream. */
  const made = new Map<string, { n: number; stream: string }>();
  /** How a worker is made, until one fails: the rest of the set is then compressed here. */
  let factory = makeWorker;
  let worker: DeflateWorker | null = null;
  const dispose = () => {
    worker?.terminate();
    worker = null;
  };
  /** The page's stream from the worker; null when none can run, it failed or it went silent, and the page compresses it itself. */
  const offThread = async (page: readonly string[]): Promise<string | null> => {
    if (!factory) return null;
    try {
      worker ??= factory();
      return await deflateStringsOffThread(page, worker, turn, { signal, timeoutMs: workerTimeoutMs });
    } catch (err) {
      // Stopped in the middle of a stream: the worker is ended, and the next page starts another.
      dispose();
      if (isAbort(err)) throw err;
      console.warn('[issue] the PDF compression worker failed, compressing on the page', err);
      factory = null;
      return null;
    }
  };
  return {
    dispose,
    async finish(n) {
      const page = pages[n];
      if (!page || (page.length === 1 && made.has(page[0]))) return;
      const standIn = `${STAND_IN}${n}`;
      made.set(standIn, { n, stream: (await offThread(page)) ?? (await deflateStrings(page, turn)) });
      // In place: jsPDF holds this very list as the page.
      page.length = 0;
      page.push(standIn);
    },
    async output() {
      // Every page is finished by now: the worker has nothing left to do.
      dispose();
      const drawnOn = () => new Error('A PDF page was drawn on after it was finished, or the document is not compressed.');
      for (const [standIn, { n }] of made) if (pages[n].length !== 1 || pages[n][0] !== standIn) throw drawnOn();
      const own = filters.processDataByFilters;
      // jsPDF reports an error thrown while it writes the file to the console and goes on, so one is kept and thrown after.
      let failed = false;
      let text: unknown;
      // Only while jsPDF writes the file, which it does in one go: the class is every document's.
      filters.processDataByFilters = (data, chain) => {
        if (typeof data !== 'string' || !data.startsWith(STAND_IN)) return own.call(filters, data, chain);
        const page = made.get(data);
        if (page !== undefined && flateOnly(chain)) return { data: page.stream, reverseChain: '/FlateDecode' };
        failed = true;
        return own.call(filters, data, chain);
      };
      try {
        text = doc.output();
      } finally {
        filters.processDataByFilters = own;
      }
      if (failed || typeof text !== 'string') throw drawnOn();
      const bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length;) {
        const end = Math.min(text.length, i + OUTPUT_SLICE);
        while (i < end) {
          bytes[i] = text.charCodeAt(i);
          i++;
        }
        if (i < text.length) await turn();
      }
      return bytes;
    },
  };
}
