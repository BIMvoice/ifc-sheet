/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Writes the annotated copy of an IFC off the main thread; see `annotated-ifc-work.ts` and `annotated-ifc-client.ts`. One request a worker. */

import { answerAnnotatedIfc, type AnnotatedIfcReply, type AnnotatedIfcRequest } from './annotated-ifc-work';

const scope = self as unknown as {
  onmessage: ((event: { data: AnnotatedIfcRequest }) => void) | null;
  postMessage(message: AnnotatedIfcReply, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  // Said before the work: the page then knows the worker runs, and gives the work the time its size needs.
  scope.postMessage({ started: true });
  void answerAnnotatedIfc(data).then((reply) => scope.postMessage(reply, 'result' in reply ? [reply.result.bytes.buffer as ArrayBuffer] : []));
};
