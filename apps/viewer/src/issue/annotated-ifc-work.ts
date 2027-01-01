/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The annotated copy of one IFC, kept free of the page and of the rest of the issue so a worker can load it alone
 * (`annotated-ifc.worker.ts`; the page's side is `annotated-ifc-client.ts`). There is one writer, the engine's
 * `buildAnnotatedIfc`; the page and the worker both call it.
 */

import { buildAnnotatedIfc, type AnnotatedIfcInput, type AnnotatedIfcResult } from '@bimvoice/ifcsheet/annotated-ifc';
import { sourceBytesFromTransferable } from '@ifc-lite/parser';
import type { BlockedSource, RequestWorker, WorkerReply } from './off-thread';

/** What is written into the copy, without the model itself. */
export type Annotations = Omit<AnnotatedIfcInput, 'source'>;

/** What the worker is handed: the model's bytes, or its compressed blocks to inflate, and what to write into the copy. */
export interface AnnotatedIfcRequest { source: Uint8Array | BlockedSource; annotations: Annotations }

export type AnnotatedIfcReply = WorkerReply<{ result: AnnotatedIfcResult }>;

/** The worker as the page uses it; a test installs an in-process one. */
export type AnnotatedIfcWorker = RequestWorker<AnnotatedIfcRequest, { result: AnnotatedIfcResult }>;

/** What the worker answers once it is at work: the copy and what became of each annotation, or what stopped it. */
export async function answerAnnotatedIfc({ source, annotations }: AnnotatedIfcRequest): Promise<AnnotatedIfcReply> {
  try {
    const bytes = 'kind' in source ? sourceBytesFromTransferable(source).materialize() : source;
    return { result: await buildAnnotatedIfc({ ...annotations, source: bytes }) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
