/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Runs `work` and counts the turns it gives the page with `pageTurn`: each is a message on a channel of its own. Counted there and
 * not by other tasks getting in between, since Node handles several waiting messages in one go where a browser runs each as a task.
 */
export async function countingTurns<T>(work: () => Promise<T>): Promise<{ result: T; turns: number }> {
  const Real = globalThis.MessageChannel;
  let turns = 0;
  globalThis.MessageChannel = class extends Real {
    constructor() {
      super();
      turns++;
    }
  };
  try {
    return { result: await work(), turns };
  } finally {
    globalThis.MessageChannel = Real;
  }
}
