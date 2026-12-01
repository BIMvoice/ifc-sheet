/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Coverings became a category of their own (#960). Before, IfcCovering sat in `other`, so a saved view, template or library
 * that hid or restyled `other` did it to the coverings too, and must keep drawing them so.
 *
 * The one rule, read by every reader (`readGraphics`: the project, .bvlib and .bvset all come through it, as do the CLI and MCP):
 *
 *   - a categories table that has an `other` entry and no `coverings` key is from before: its `coverings` is a copy of `other`;
 *   - a table with a `coverings` key, even an empty one, is from after: it is read as written.
 *
 * What is written after must therefore never leave `other` without a `coverings` key, or a reopened file would take the empty
 * word for the old one and hide the coverings with `other`. `withCoveringsMark` is that step; the app's category edits call it.
 */

import type { CategoryGraphics } from './view-graphics-types.js';

/** The table as an older build wrote it (an `other` entry, no `coverings` key): the coverings follow `other`, as they did. */
export function inheritOldCoverings(categories: Record<string, CategoryGraphics>, hadCoveringsKey: boolean): Record<string, CategoryGraphics> {
  if (hadCoveringsKey) return categories.coverings ? categories : { ...categories, coverings: {} };
  return categories.other ? { ...categories, coverings: { ...categories.other } } : categories;
}

/** `categories` with the `coverings` key a table that has `other` must carry (empty when the coverings are as the default). */
export function withCoveringsMark(categories: Record<string, CategoryGraphics>): Record<string, CategoryGraphics> {
  return categories.other && !categories.coverings ? { ...categories, coverings: {} } : categories;
}
