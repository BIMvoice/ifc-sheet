/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The "What's new" log: the merged pull requests a user would notice, by ISO week, newest first. The file is written
 * by `scripts/generate-whats-new.mjs` (rules in `scripts/lib/whats-new.mjs`) and read by this tab and by the user
 * guide's /docs/whats-new/ page, so the two show one list.
 */
import changesFile from './changes.json';

export type ChangeCategory = 'New' | 'Fixed' | 'Drawings' | 'Engine/CLI';

export interface Change {
  number: number;
  date: string;
  title: string;
  category: ChangeCategory;
}

export interface ChangeWeek {
  /** `2026-W50`. */
  week: string;
  /** The Monday the week starts on, `2026-12-07`. */
  monday: string;
  items: Change[];
}

export interface WhatsNewData {
  since: string;
  weeks: ChangeWeek[];
}

export const WHATS_NEW: WhatsNewData = changesFile as WhatsNewData;
