/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Deflates the issued PDF's page streams off the main thread; see `pdf-deflate.ts`. */

import { deflateAnswers, type DeflateReply, type DeflateRequest } from './pdf-deflate';

const scope = self as unknown as {
  onmessage: ((event: { data: DeflateRequest }) => void) | null;
  postMessage(message: DeflateReply, transfer?: Transferable[]): void;
};

const answer = deflateAnswers();

scope.onmessage = ({ data }) => {
  const reply = answer(data);
  scope.postMessage(reply, 'data' in reply ? [reply.data.buffer as ArrayBuffer] : []);
};
