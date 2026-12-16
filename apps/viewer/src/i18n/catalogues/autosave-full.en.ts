/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** The notice when the browser's storage for IfcSheet is full and the autosave cannot be written even after making room (#1066). */
export const autosaveFullEn = {
  'autosaveFull.notice': 'The browser\'s storage for IfcSheet is full, so your drawings are no longer autosaved. Save the project to a file now to keep your work. Saving also lets IfcSheet clear older autosaves to make room.',
  'autosaveFull.sign': 'Not autosaved',
  'autosaveFull.signTitle': 'Your latest changes are not autosaved: the browser refused to keep them, usually because its storage for IfcSheet is full. Click to save the project to a file.',
} as const satisfies Record<string, TranslationValue>;
