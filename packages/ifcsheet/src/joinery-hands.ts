/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The opening of a group of doors without a configured type, which is a group by size alone: its doors can be hinged on either side. A group
 * with one hand prints its name; one with both printed "hinges right + hinges left", which ordered no door. It prints how many of each.
 */

import type { PanelOperation } from '@ifc-lite/create';
import type { DoorOperation } from './door-operation.js';
import type { ScheduleOccurrence } from './joinery-schedule.js';

/** What the model states of a door's hand: its swing operation, or `other` for one that has no hand (sliding, folding, a pair of leaves). */
export type DoorHand = 'swing-left' | 'swing-right' | 'double-acting-left' | 'double-acting-right' | 'other';
/** The short words of a count: a hand, a door that opens another way, a door the model states nothing for. */
export type HandWord = 'left' | 'right' | 'other' | 'unknown';

export const HAND_WORDS: Record<HandWord, string> = { right: 'right', left: 'left', other: 'other', unknown: 'not known' };

const ORDER = ['swing-right', 'swing-left', 'double-acting-right', 'double-acting-left', 'other', undefined] as const;

export const doorHandOf = (stated: Pick<DoorOperation, 'hinge' | 'doubleActing'> | null): DoorHand | undefined =>
  (!stated ? undefined : stated.hinge ? `${stated.doubleActing ? 'double-acting' : 'swing'}-${stated.hinge}` : 'other');

/** The opening cell of such a group; null when the model states a hand for none of its doors. */
export function handsText(
  occurrences: readonly Pick<ScheduleOccurrence, 'hand'>[], labels: { op: (op: PanelOperation) => string; hand?: (word: HandWord) => string },
): string | null {
  const word = labels.hand ?? ((w: HandWord) => HAND_WORDS[w]);
  const met = ORDER.map((hand) => ({ hand, count: occurrences.filter((o) => o.hand === hand).length })).filter((m) => m.count > 0);
  if (met.every((m) => m.hand === 'other' || m.hand === undefined)) return null;
  const named = (hand: DoorHand | undefined): string => {
    if (hand === undefined) return word('unknown');
    if (hand === 'other') return word('other');
    return hand === 'swing-right' ? word('right') : hand === 'swing-left' ? word('left') : labels.op(hand);
  };
  const [only] = met;
  if (met.length === 1 && only.hand && only.hand !== 'other') return labels.op(only.hand);
  return met.map((m) => `${named(m.hand)} ${m.count}`).join(' / ');
}
