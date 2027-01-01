/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A turn of the event loop inside a long piece of work on the page, for every such piece: an issue, a schedule's views, drawings cut without the worker. */

/** Gives the page a turn of the event loop. */
export type Turn = () => Promise<void>;

/**
 * A turn of the event loop. A message, not a timer: timers set one from another wait 4 ms each, which over the
 * hundreds of slices of a large set is seconds of doing nothing, and a browser holds the timers of a tab in the
 * background back to one a second, later one a minute, so an export would stop when the person looks at another tab.
 */
export const pageTurn: Turn = () => new Promise<void>((resolve) => {
  if (typeof MessageChannel === 'undefined') {
    setTimeout(resolve, 0);
    return;
  }
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    resolve();
  };
  channel.port2.postMessage(null);
});
