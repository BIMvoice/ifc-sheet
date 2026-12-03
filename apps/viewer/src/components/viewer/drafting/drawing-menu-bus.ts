/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How the context-menu key and Shift+F10 reach the drawing's menu (#983): the drawing in front
 * registers how it opens its menu, and the drafting keys (`useDraftingKeys.ts`, one handler for every
 * drawing) call it. The same shape as `registerRailStart` (`../wall/repeat-tool.ts`).
 */

let opener: (() => void) | null = null;

/** The drawing's own menu opener; returns what to call on unmount. */
export function registerDrawingMenu(open: () => void): () => void {
  opener = open;
  return () => { if (opener === open) opener = null; };
}

/** Open the menu of the drawing in front; false when no drawing is in front. */
export function openDrawingMenu(): boolean {
  if (!opener) return false;
  opener();
  return true;
}
