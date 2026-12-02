/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a right click does while a tool runs (#983): "finish" ends it as Enter does, "menu" opens the
 * menu of the drawing instead. A per-user preference, kept in this browser and not in the project
 * (a way of working, like tracking, `tracking-pref.ts`). Finish by default: it is what drawing tools
 * have taught people to expect.
 */

import { create } from 'zustand';

export type RightClickMode = 'finish' | 'menu';

export const RIGHT_CLICK_KEY = 'ifcsheet.drafting.right-click';

function read(): RightClickMode {
  try {
    return globalThis.localStorage?.getItem(RIGHT_CLICK_KEY) === 'menu' ? 'menu' : 'finish';
  } catch (err) {
    console.warn('Right click preference could not be read; it stays on "finish".', err);
    return 'finish';
  }
}

export const useRightClickPref = create<{ mode: RightClickMode }>()(() => ({ mode: read() }));

export function setRightClickMode(mode: RightClickMode): void {
  try {
    globalThis.localStorage?.setItem(RIGHT_CLICK_KEY, mode);
  } catch (err) {
    console.warn('Right click preference could not be saved; it holds for this session only.', err);
  }
  useRightClickPref.setState({ mode });
}
