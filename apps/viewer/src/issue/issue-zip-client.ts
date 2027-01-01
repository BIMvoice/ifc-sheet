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

import { askWorker, handedOver } from './off-thread';
import { isAbort, stopIfAborted } from './turns';
import { zipIssueFiles, type IssueZip, type IssueZipRequest, type IssueZipWorker, type ZipContent, type ZipDate, type ZipFile, type ZipLevel } from './issue-zip';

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

/** The ZIP from `worker`, which is ended with the wait however it ends (`askWorker`). */
async function fromWorker(worker: IssueZipWorker, zip: PageZip, signal: AbortSignal | undefined): Promise<Uint8Array> {
  // A model's IFC counts whole, however it is held: the worker inflates it and deflates all of it.
  const megabytes = zip.files.reduce((n, [, content]) => n + content.byteLength, 0) / MB;
  const made = await askWorker(worker, {
    does: 'writes the issue\'s ZIP',
    startMs: timeoutMs,
    workMs: timeoutMs + Math.ceil(megabytes * msPerMb),
    signal,
    request: () => {
      // A copy of each file, given away: the page keeps its own, and a transfer copies nothing more.
      const given = zip.files.map(([name, content, level]) => ({ name, level, ...handedOver(content) }));
      return {
        message: { date: zip.date, files: given.map((g): IssueZipRequest['files'][number] => [g.name, g.content, g.level]) },
        buffers: given.flatMap((g) => g.buffers),
      };
    },
  });
  return made.zip;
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
