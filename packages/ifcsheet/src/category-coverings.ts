/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Coverings (#960) and then foundations became categories of their own. Before, IfcCovering, IfcFooting and IfcPile sat in
 * `other`, so a saved view, template or library that hid or restyled `other` did it to them too, and must keep drawing them so.
 *
 * The one rule, per category, read by every reader (`readGraphics`: the project, .bvlib and .bvset all come through it, as do
 * the CLI and MCP):
 *
 *   - a categories table that has an `other` entry and no key for the category is from before: the category is a copy of `other`;
 *   - a table with the key, even an empty one, is from after: it is read as written.
 *
 * What is written after must therefore never leave `other` without both keys, or a reopened file would take the empty word
 * for the old one and hide them with `other`. `withCoveringsMark` is that step; the app's category edits call it.
 */

import type { CategoryGraphics } from './view-graphics-types.js';

type Categories = Record<string, CategoryGraphics>;

function inheritOther(categories: Categories, id: string, hadKey: boolean): Categories {
  if (hadKey) return categories[id] ? categories : { ...categories, [id]: {} };
  return categories.other ? { ...categories, [id]: { ...categories.other } } : categories;
}

/** The table as an older build wrote it (an `other` entry, no `coverings` key): the coverings follow `other`, as they did. */
export const inheritOldCoverings = (categories: Categories, hadCoveringsKey: boolean): Categories => inheritOther(categories, 'coverings', hadCoveringsKey);

/** The same for footings and piles and the `foundation` key. */
export const inheritOldFoundation = (categories: Categories, hadFoundationKey: boolean): Categories => inheritOther(categories, 'foundation', hadFoundationKey);

/** `categories` with the `coverings` and `foundation` keys a table that has `other` must carry (empty when they are as the default). */
export function withCoveringsMark(categories: Categories): Categories {
  if (!categories.other || (categories.coverings && categories.foundation)) return categories;
  return { ...categories, coverings: categories.coverings ?? {}, foundation: categories.foundation ?? {} };
}
