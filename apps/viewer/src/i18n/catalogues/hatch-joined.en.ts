/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { TranslationValue } from '../types';

/** One hatch over joined cut elements or a material (#985), changing joined hatches together (#984), hatches that follow the model (#988). */
export const hatchJoinedEn = {
  'hatchJoined.prompt.joined': 'Pick a cut element: it and every cut element joined to it take one hatch [pattern {pattern} · Scale {scale} · Angle {angle}°] — AREA, JOINED or MATERIAL chooses what a click fills, Enter to finish:',
  'hatchJoined.prompt.material': 'Pick a cut element: every cut face of its material on this drawing takes one hatch [pattern {pattern} · Scale {scale} · Angle {angle}°] — AREA, JOINED or MATERIAL chooses what a click fills, Enter to finish:',
  'hatchJoined.msg.noCut': 'No cut element there. Click inside a cut wall, slab or column, or choose This area to fill a closed area.',
  'hatchJoined.msg.noMaterial': 'The element there has no material. Choose All joined or This area.',
  'hatchJoined.msg.made': { one: 'One hatch over {count} element. It follows the element when the model is reloaded.', other: 'One hatch over {count} elements. It follows them when the model is reloaded.' },
  'hatchJoined.scope.label': 'A click fills',
  'hatchJoined.scope.area': 'This area',
  'hatchJoined.scope.joined': 'All joined',
  'hatchJoined.scope.material': 'Same material',
  'hatchJoined.auto': 'Cut elements can also hatch by their material on every drawing, with nothing to click.',
  'hatchJoined.autoLink': 'Materials',
  'hatchJoined.change.label': 'Change',
  'hatchJoined.change.this': { one: 'This hatch', other: 'These {count} hatches' },
  'hatchJoined.change.joined': 'All joined ({count})',
  'hatchJoined.change.material': 'Same material ({count})',
  'hatchJoined.change.pattern': 'Same pattern ({count})',
  'hatchJoined.change.note': { one: 'The pattern, scale and angle below change this hatch.', other: 'The pattern, scale and angle below change these {count} hatches in one step.' },
  'hatchJoined.follows': { one: 'Made from {count} cut element: it follows it when the model is reloaded.', other: 'Made from {count} cut elements: it follows them when the model is reloaded.' },
  'check.what.hatch': { one: 'Hatch', other: 'Hatches' },
} as const satisfies Record<string, TranslationValue>;
