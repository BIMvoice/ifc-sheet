/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Whether the top of the building in a view is the top of a parapet: the model says so with a wall there of the
 * predefined type PARAPET, or named as one. Nothing is guessed from shapes: a wall that only happens to stand highest
 * (a gable, a lift shaft) leaves the mark with its figure alone. Pure.
 */

import type { LabelElement } from '../labels/label-resolve.js';

/** What the model says of an element. */
export interface ElementWords {
  className: string;
  name: string;
  predefinedType: string;
}

/** The words of an element as both hosts read elements for their tags; null for one the model no longer has. */
export function elementWords(e: Pick<LabelElement, 'className' | 'attribute'> | null): ElementWords | null {
  return e && { className: e.className(), name: e.attribute('Name'), predefinedType: e.attribute('PredefinedType') };
}

/** A parapet can end this far under the building's top (metres): the coping on it stands higher. */
const COPING = 0.15;
/** "Parapet" as models name the wall, in the languages the app's models come in; a word of the name, not a part of one. */
const PARAPET = /(^|[^\p{L}])(parapet|parapetto|atic|attika|attica|acrot[eè]re|dakrand|dakopstand)($|[^\p{L}])/iu;

export function parapetAtTop(elements: readonly { renderId?: number; top: number }[], top: number, describe: ((renderId: number) => ElementWords | null) | undefined): boolean {
  if (!describe) return false;
  return elements.some((e) => {
    if (e.renderId === undefined || top - e.top > COPING) return false;
    const words = describe(e.renderId);
    return !!words && /^IFCWALL/i.test(words.className) && (words.predefinedType.toUpperCase() === 'PARAPET' || PARAPET.test(words.name));
  });
}
