/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotated copy of an IFC, written off the main thread. The engine reads the whole model again and writes it out
 * whole, and on the page that held it still for the length of the work: a quarter of a second on the 3 MB demo, longer
 * with every megabyte.
 *
 * The page hands the worker a copy of the model as the model holds it and waits, within a bound (`off-thread.ts`). A
 * worker that cannot be made, fails, or says nothing in time is ended and the page writes the copy itself, as it did
 * before, and says so in the console. The engine is loaded by whoever writes, so the page loads it only then.
 */

import type { AnnotatedIfcResult } from '@bimvoice/ifcsheet/annotated-ifc';
import type { IfcSourceBytes } from '@ifc-lite/parser';
import { askWorker, handedOver } from './off-thread';
import type { AnnotatedIfcWorker, Annotations } from './annotated-ifc-work';

/** How long the worker may take to say it has the model, and the time it is given for any model besides its size's. */
const START_MS = 10_000;
/** What the worker is given for each megabyte of the model once it is at work: about twenty times what a laptop needs. */
const MS_PER_MB = 1_000;
const MB = 1024 * 1024;

const writeOnPage = async (source: IfcSourceBytes, annotations: Annotations): Promise<AnnotatedIfcResult> =>
  // materialize(): the bytes as loaded; the engine parses a copy of them and never writes to them.
  (await import('@bimvoice/ifcsheet/annotated-ifc')).buildAnnotatedIfc({ ...annotations, source: source.materialize() });

let makeWorker: (() => AnnotatedIfcWorker) | null = typeof Worker === 'undefined'
  ? null
  : () => new Worker(new URL('./annotated-ifc.worker.ts', import.meta.url), { type: 'module' }) as unknown as AnnotatedIfcWorker;
let onPage = writeOnPage;
let startMs = START_MS;

/** For tests: replace how the worker is made, how the page writes the copy and the first bound. Returns the way back. */
export function setAnnotatedIfcWorkerForTests(seams: { worker: (() => AnnotatedIfcWorker) | null; onPage?: typeof writeOnPage; startMs?: number }): () => void {
  const before = { makeWorker, onPage, startMs };
  makeWorker = seams.worker;
  onPage = seams.onPage ?? writeOnPage;
  startMs = seams.startMs ?? START_MS;
  return () => ({ makeWorker, onPage, startMs } = before);
}

/** The annotated copy of `source`: written by a worker where one can run, by the page where none can or the worker lets it down. */
export async function annotateOffThread(source: IfcSourceBytes, annotations: Annotations): Promise<AnnotatedIfcResult> {
  if (!makeWorker) return onPage(source, annotations);
  try {
    const { result } = await askWorker(makeWorker(), {
      does: 'writes the annotated IFC',
      startMs,
      workMs: startMs + Math.ceil((source.byteLength / MB) * MS_PER_MB),
      request: () => {
        const given = handedOver(source);
        return { message: { source: given.content, annotations }, buffers: given.buffers };
      },
    });
    return result;
  } catch (err) {
    console.warn('[issue] the worker for the annotated IFC failed, writing it on the page', err);
    return onPage(source, annotations);
  }
}
