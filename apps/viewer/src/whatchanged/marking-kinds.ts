/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** How what changed is shown (#972). A light module: the project field reads it. */
export const CHANGE_MARKINGS = ['clouds', 'highlight', 'none'] as const;
export type ChangeMarking = (typeof CHANGE_MARKINGS)[number];
