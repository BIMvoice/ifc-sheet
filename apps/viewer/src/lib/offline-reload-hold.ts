/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A tab that runs from its offline files does not reload itself (#993). The version-skew recoveries
 * (./chunk-version-skew.ts, ./wasm-version-skew.ts) answer a missing file with a reload, because online that gets the
 * current deployment. Offline it gets the same files again and throws away what is open, so here the user is told
 * instead and decides. Who tells is `../offline/offline.boot.ts`: this file imports nothing, so neither do they.
 */

export const RELOAD_HELD_EVENT = 'ifcsheet:reload-held';

export function holdAutomaticReload(): boolean {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return false;
  window.dispatchEvent(new Event(RELOAD_HELD_EVENT));
  return true;
}
