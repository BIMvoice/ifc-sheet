/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The sums of a bill of quantities over a model's entity tables. Apart from `cli-boq.ts` (which reads files) so the sheets that print
 * a bill (`project-sheets.ts`) can be laid out where there are no files: in the app, for the drawing check.
 */

import { boqPropertyNames, type BoqArticle } from './boq.js';
import { computeBoq, type BoqResult } from './boq-compute.js';
import { readBoqElements, storeSource } from './boq-read.js';
import type { OpenedModel } from './model.js';

/** The sums of `articles` over a model's entity tables: the one computation of `ifcsheet boq` and the MCP schedule. */
export function boqResult(dataStore: OpenedModel['dataStore'], articles: readonly BoqArticle[]): BoqResult {
  return computeBoq(readBoqElements(storeSource('model', dataStore), new Set(boqPropertyNames(articles))), articles);
}
