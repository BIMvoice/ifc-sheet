/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A turn of the page's event loop inside a long piece of work on the main thread (the drawing check draws every sheet there), so
 * the page repaints its progress line and reads a click on Cancel between two pieces.
 */

/** Gives the page a turn of the event loop. */
export type Turn = () => Promise<void>;

/**
 * A turn of the event loop. A message, not a timer: timers set one from another wait 4 ms each, which over the views and sheets
 * of a large set is seconds of doing nothing.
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
