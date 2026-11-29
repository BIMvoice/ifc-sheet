/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { ProjectDocument } from '../types';

/** Two books that share a sheet, one in an order of its own: the round trip test (`../project-roundtrip.test.ts`) puts every field's sample in one project. */
export const sample = {
  books: [
    { id: 'book-1', name: 'Electrician', sheetIds: ['sheet-2', 'sheet-1'] },
    { id: 'book-2', name: 'Finishes', sheetIds: ['sheet-1'] },
  ],
} satisfies Required<Pick<ProjectDocument, 'books'>>;
