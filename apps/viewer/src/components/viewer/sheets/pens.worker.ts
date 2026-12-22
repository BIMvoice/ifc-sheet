/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Merges a view's lines off the main thread; see `pens-ahead.ts`. */

import { buffersOf } from '@bimvoice/ifcsheet/line-overlap-plan';
import { answerPensRequest, type PensReply, type PensRequest } from './pens-protocol';

const scope = self as unknown as {
  onmessage: ((event: { data: PensRequest }) => void) | null;
  postMessage(message: PensReply, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  const reply = answerPensRequest(data);
  scope.postMessage(reply, 'plan' in reply ? buffersOf(reply.plan) : []);
};
