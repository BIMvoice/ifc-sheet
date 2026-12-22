/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Writes an issue's ZIP off the main thread; see `issue-zip.ts` and `issue-zip-client.ts`. One request a worker. */

import { answerZipRequest, type IssueZipReply, type IssueZipRequest } from './issue-zip';

const scope = self as unknown as {
  onmessage: ((event: { data: IssueZipRequest }) => void) | null;
  postMessage(message: IssueZipReply, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  // Said before the work: the page then knows the worker runs, and gives the work the time its size needs.
  scope.postMessage({ started: true });
  const reply = answerZipRequest(data);
  scope.postMessage(reply, 'zip' in reply ? [reply.zip.buffer as ArrayBuffer] : []);
};
