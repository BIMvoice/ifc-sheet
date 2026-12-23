/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { DETAIL_LINK } from '@bimvoice/ifcsheet';
import type { DraftEntity } from './types';

/** The parameter naming the section on the reference beside its letter (the engine's `SECTION_REFERENCE`). */
const SECTION_REFERENCE = 'referenceOf';
/** An elevation mark's label, made with the view it names in its id (`elevationMarkDrafts`). */
const ELEVATION_LABEL = /:elevation:(.+)~xref:label$/;

/**
 * The view whose place a mark's text prints ("1 / A-301", "1/A-901"): the reference beside a section's letter, an elevation
 * mark's label, a detail mark's label. Undefined for every other text and for the marks' lines. The sheet's paper tags the text
 * with it (`data-names-view`), and the issued PDF makes the text a link (`issue/pdf-links.ts`).
 */
export function namedView(e: Pick<DraftEntity, 'id' | 'shape' | 'params'>): string | undefined {
  if (e.shape.type !== 'text') return undefined;
  const id = e.params[SECTION_REFERENCE] ?? e.params[DETAIL_LINK] ?? ELEVATION_LABEL.exec(e.id)?.[1];
  return typeof id === 'string' && id ? id : undefined;
}
