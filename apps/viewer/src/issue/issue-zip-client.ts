/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * An issue's ZIP, written off the main thread. A handover package holds the model's IFC as loaded, tens of megabytes on
 * a large model, and deflating it on the page held the page for seconds at the end of the issue, Cancel included.
 *
 * The page hands the files to a worker (`issue-zip.worker.ts`) and waits; the worker runs the one writer of the ZIP
 * (`zipIssueFiles` in `issue-zip.ts`), the one the page runs where no worker can, so the ZIP is the same bytes either way.
 * What is handed over is a copy of each file, transferred and not cloned: the page keeps its own (the model's bytes stay
 * the model's, and the page still has the files if the worker lets it down), and nothing is copied a second time. A
 * model's IFC goes as the model holds it: resident, a copy of its bytes; compressed in blocks, a copy of its blocks,
 * which the worker inflates. The page never reads such a model whole, unless it writes the ZIP itself.
 *
 * The wait is bounded and a Cancel ends it. The worker says at once that it has the files; one that says nothing for
 * `ZIP_WORKER_TIMEOUT_MS` never ran. Then it has that time again and `ZIP_WORKER_MS_PER_MB` for each megabyte it was
 * given, enough for a machine twenty times slower than a laptop; one that runs out of it has hung. Either way, and when
 * it cannot be made, fails or answers with an error, it is ended and the page writes the ZIP itself, the same bytes, and
 * says so in the console. A Cancel ends the worker and the wait at once with an `AbortError`, and nothing is written.
 */

import type { IfcSourceTransfer } from '@ifc-lite/parser';
import { abortError, isAbort, stopIfAborted } from './turns';
import { zipIssueFiles, type BlockedSource, type IssueZip, type IssueZipRequest, type IssueZipWorker, type ZipContent, type ZipDate, type ZipFile, type ZipLevel } from './issue-zip';

/** The ZIP as the page asks for it: the files, each its bytes or a model's IFC as the model holds it, and the date they carry. */
export interface PageZip {
  files: [name: string, content: ZipContent, level?: ZipLevel][];
  date: ZipDate;
}

/** How long the worker may take to say it has the files, and the time it is given for any ZIP besides its size's. */
const ZIP_WORKER_TIMEOUT_MS = 10_000;
/** What the worker is given for each megabyte it was handed, once it has said it is at work: a megabyte a second. */
const ZIP_WORKER_MS_PER_MB = 1_000;
const MB = 1024 * 1024;

let makeWorker: (() => IssueZipWorker) | null = typeof Worker === 'undefined'
  ? null
  : () => new Worker(new URL('./issue-zip.worker.ts', import.meta.url), { type: 'module' }) as unknown as IssueZipWorker;
/** The ZIP written on the page: where no worker can run, or the worker let the page down. */
let zipOnPage: (zip: IssueZip) => Uint8Array = zipIssueFiles;
let timeoutMs = ZIP_WORKER_TIMEOUT_MS;
let msPerMb = ZIP_WORKER_MS_PER_MB;

interface IssueZipSeams {
  /** How the worker is made; `null`: none can run. Left as it is when absent. */
  worker?: (() => IssueZipWorker) | null;
  /** Writes the ZIP on the page (`zipIssueFiles` when absent): a test counts its calls. */
  onPage?: (zip: IssueZip) => Uint8Array;
  timeoutMs?: number;
  msPerMb?: number;
}

/** For tests: replace how the worker is made, how the page writes the ZIP, and the bounds of the wait. Returns the way back. */
export function setIssueZipForTests(seams: IssueZipSeams): () => void {
  const before = { makeWorker, zipOnPage, timeoutMs, msPerMb };
  if (seams.worker !== undefined) makeWorker = seams.worker;
  zipOnPage = seams.onPage ?? zipIssueFiles;
  timeoutMs = seams.timeoutMs ?? ZIP_WORKER_TIMEOUT_MS;
  msPerMb = seams.msPerMb ?? ZIP_WORKER_MS_PER_MB;
  return () => {
    makeWorker = before.makeWorker;
    zipOnPage = before.zipOnPage;
    timeoutMs = before.timeoutMs;
    msPerMb = before.msPerMb;
  };
}

/** The bytes of every file, a model's IFC read whole: what the page zips when it writes the ZIP itself. */
const onThePage = (zip: PageZip): IssueZip => ({
  date: zip.date,
  files: zip.files.map(([name, content, level]): ZipFile => [name, content instanceof Uint8Array ? content : content.materialize(), level]),
});

/** What a file holds, as it can cross to a worker: bytes, or the parser's description of a model's IFC (`toTransferable`). */
const described = (content: ZipContent): Uint8Array | IfcSourceTransfer => (content instanceof Uint8Array ? content : content.toTransferable());

/**
 * A copy of what a file holds, to give away, and the buffers it is given away in: its bytes, or a model's compressed
 * blocks, never inflated here. The model's own arrays are never in the list: transferred, they would be gone from it.
 */
function handedOver(content: ZipContent): { content: Uint8Array | BlockedSource; buffers: ArrayBuffer[] } {
  const d = described(content);
  if (d instanceof Uint8Array || d.kind === 'contiguous') {
    const copy = (d instanceof Uint8Array ? d : d.bytes).slice();
    return { content: copy, buffers: [copy.buffer as ArrayBuffer] };
  }
  const copy: BlockedSource = { ...d, blocks: d.blocks.slice(), index: d.index.slice(), storedMask: d.storedMask.slice() };
  return { content: copy, buffers: [copy.blocks.buffer as ArrayBuffer, copy.index.buffer as ArrayBuffer, copy.storedMask.buffer as ArrayBuffer] };
}

/**
 * The ZIP from `worker`. Every way this ends, the worker is ended with it: with the ZIP; rejected when it fails, answers
 * with an error, or stays silent past its bound; rejected with an `AbortError` the moment `signal` is aborted.
 */
function fromWorker(worker: IssueZipWorker, zip: PageZip, signal: AbortSignal | undefined): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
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
      timer = setTimeout(() => fail(new Error(`The worker that writes the issue's ZIP ${what} in ${ms} ms.`)), ms);
    };
    // A model's IFC counts whole, however it is held: the worker inflates it and deflates all of it.
    const megabytes = zip.files.reduce((n, [, content]) => n + content.byteLength, 0) / MB;
    signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      if ('started' in data) return silentFor(timeoutMs + Math.ceil(megabytes * msPerMb), 'did not finish');
      if ('error' in data) return fail(new Error(data.error));
      settle(() => resolve(data.zip));
    };
    worker.onerror = (event) => fail(new Error(event.message ?? 'The worker that writes the issue\'s ZIP failed.'));
    silentFor(timeoutMs, 'did not start');
    try {
      // A copy of each file, given away: the page keeps its own, and a transfer copies nothing more.
      const given = zip.files.map(([name, content, level]) => ({ name, level, ...handedOver(content) }));
      const request: IssueZipRequest = { date: zip.date, files: given.map((g): IssueZipRequest['files'][number] => [g.name, g.content, g.level]) };
      worker.postMessage(request, given.flatMap((g) => g.buffers));
    } catch (err) {
      fail(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * The ZIP of `zip`: written by a worker where one can run, by the page where none can or the worker lets it down; the
 * same bytes either way (`zipIssueFiles`). Rejects with an `AbortError`, writing nothing, once `signal` is aborted,
 * before the files are handed over or while the worker writes them.
 */
export async function zipOffThread(zip: PageZip, signal?: AbortSignal): Promise<Uint8Array> {
  stopIfAborted(signal);
  if (!makeWorker) return zipOnPage(onThePage(zip));
  let worker: IssueZipWorker;
  try {
    worker = makeWorker();
  } catch (err) {
    console.warn('[issue] the ZIP worker could not be started, writing the ZIP on the page', err);
    return zipOnPage(onThePage(zip));
  }
  try {
    return await fromWorker(worker, zip, signal);
  } catch (err) {
    if (isAbort(err)) throw err;
    console.warn('[issue] the ZIP worker failed, writing the ZIP on the page', err);
    return zipOnPage(onThePage(zip));
  }
}
