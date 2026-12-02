/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * "My template" (#987): which of the kept templates (`./store.ts`) is the office's own, and whether new projects start
 * from it. Kept in this browser, as the kept templates are; the file is what travels.
 */

import { create } from 'zustand';
import type { SetTemplate } from '@bimvoice/ifcsheet';
import { isNewProject } from './office';
import { browserStorage, keepTemplate, useSetTemplates } from './store';

const MINE_KEY = 'ifcsheet.myTemplate';

interface Mine {
  name: string;
  /** New projects start from it. */
  on: boolean;
}

export function readMine(storage: Pick<Storage, 'getItem'> | undefined): Mine | null {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(MINE_KEY) ?? 'null');
    const o = raw as { name?: unknown; on?: unknown } | null;
    return o && typeof o === 'object' && typeof o.name === 'string' && o.name !== '' ? { name: o.name, on: o.on === true } : null;
  } catch (error) {
    console.warn('[ifcsheet] which template is mine could not be read', error);
    return null;
  }
}

export const useMine = create<{ mine: Mine | null }>(() => ({ mine: readMine(browserStorage()) }));

/** False when this browser did not keep it (its storage is off or full): it lasts until the page is closed. */
function setMine(mine: Mine): boolean {
  useMine.setState({ mine });
  const storage = browserStorage();
  try {
    storage?.setItem(MINE_KEY, JSON.stringify(mine));
    return storage !== undefined;
  } catch (error) {
    console.warn('[ifcsheet] my template could not be kept in this browser', error);
    return false;
  }
}

/** The template that is mine, while it is kept. */
export function myTemplate(): SetTemplate | null {
  const { mine } = useMine.getState();
  return (mine && useSetTemplates.getState().kept.find((k) => k.template.name === mine.name)?.template) ?? null;
}

/** Keep `template` as mine, over one of its name; whether new projects start from mine stays as it was. Returns false when the browser did not keep it. */
export function saveMine(template: SetTemplate): boolean {
  const kept = keepTemplate(template);
  return setMine({ name: template.name, on: useMine.getState().mine?.on ?? false }) && kept;
}

/** "Use for new projects", on or off. */
export function startNewFromMine(on: boolean): void {
  const { mine } = useMine.getState();
  if (mine) setMine({ ...mine, on });
}

/** The template a new project starts from when none was chosen for it: mine, while that is on and the project in front is a new one (never one restored or opened from a file). */
export const defaultTemplate = (): SetTemplate | null => (useMine.getState().mine?.on && isNewProject() ? myTemplate() : null);
