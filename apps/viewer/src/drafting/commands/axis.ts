/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { entitySkeleton, nextAxisLabel } from '../annotation';
import type { TranslationKey } from '@/i18n';
import type { AxisShape, Pt } from '../types';
import { addAnnotation as add } from './annotate-add';
import type { DraftCommandDef, DraftContext } from './types';

const skeleton = entitySkeleton;

/** The options AXIS offers as buttons: the label and size (each typed next), the bubble, its ends and the line; what is in effect shows pressed. */
function axisChoices(s: DraftContext['settings']) {
  const one = (value: string, labelKey: TranslationKey, chosen?: boolean) => ({ value, labelKey, ...(chosen !== undefined ? { chosen } : {}) });
  return [
    one('L', 'axisChoices.label'), one('SIZE', 'axisChoices.size'),
    one('C', 'axisChoices.circle', s.axisBubble === 'circle'), one('S', 'axisChoices.square', s.axisBubble === 'square'),
    one('BOTH', 'axisChoices.both', s.axisEnds === 'both'), one('START', 'axisChoices.atStart', s.axisEnds === 'start'),
    one('END', 'axisChoices.atEnd', s.axisEnds === 'end'), one('NONE', 'axisChoices.none', s.axisEnds === 'none'),
    one('DASHDOT', 'axisChoices.dashdot', s.axisLineType === 'dashdot'), one('DASHED', 'axisChoices.dashed', s.axisLineType === 'dashed'),
    one('DOTTED', 'axisChoices.dotted', s.axisLineType === 'dotted'), one('CONTINUOUS', 'axisChoices.continuous', s.axisLineType === 'continuous'),
  ];
}

const AXIS_KEYWORDS: Record<string, (s: DraftContext['settings']) => void> = {
  C: (s) => { s.axisBubble = 'circle'; }, CIRCLE: (s) => { s.axisBubble = 'circle'; },
  S: (s) => { s.axisBubble = 'square'; }, SQUARE: (s) => { s.axisBubble = 'square'; },
  BOTH: (s) => { s.axisEnds = 'both'; }, START: (s) => { s.axisEnds = 'start'; }, END: (s) => { s.axisEnds = 'end'; }, NONE: (s) => { s.axisEnds = 'none'; },
  DASHDOT: (s) => { s.axisLineType = 'dashdot'; }, DASHED: (s) => { s.axisLineType = 'dashed'; },
  DOTTED: (s) => { s.axisLineType = 'dotted'; }, CONTINUOUS: (s) => { s.axisLineType = 'continuous'; },
};

/**
 * AXIS: grid axis lines — two points each, the label in a bubble (circle or
 * square) at the chosen ends, dash-dot by default. Labels count on from one
 * axis to the next (1, 2, 3… or A, B, C…); L types the next label, SIZE a
 * bubble size, C / S the bubble, BOTH / START / END / NONE its ends,
 * DASHDOT / DASHED / DOTTED / CONTINUOUS the line.
 */
export const axisCommand: DraftCommandDef = {
  id: 'axis',
  aliases: ['AXIS', 'AX', 'GRIDLINE'],
  labelKey: 'drafting.cmd.axis',
  create(ctx) {
    const s = ctx.settings;
    let start: Pt | null = null;
    let pending: 'label' | 'size' | null = null;
    const shape = (a: Pt, b: Pt): AxisShape => ({
      type: 'axis', a, b, label: s.axisLabel, bubble: s.axisBubble, ends: s.axisEnds,
      size: s.axisSize ?? s.textHeight * 4, height: s.textHeight, lineType: s.axisLineType,
    });
    return {
      prompt: () => ({
        key: pending === 'label' ? 'drafting.prompt.axisLabel' : pending === 'size' ? 'drafting.prompt.axisSize' : start ? 'drafting.prompt.axisEnd' : 'drafting.prompt.axisStart',
        params: { label: s.axisLabel, bubble: s.axisBubble.toUpperCase(), ends: s.axisEnds.toUpperCase() },
        // Clicked as well as typed before an axis is started: with AutoCAD mode off there is no field to type the keywords in.
        ...(!start && !pending ? { choices: axisChoices(s) } : {}),
      }),
      input: () => 'point',
      basePoint: () => start,
      onPoint(p) {
        if (!start) {
          start = p;
          return 'continue';
        }
        if (Math.hypot(p.x - start.x, p.y - start.y) < 1e-6) return 'continue';
        add(ctx, shape(start, p));
        s.axisLabel = nextAxisLabel(s.axisLabel);
        start = null;
        return 'continue';
      },
      wantsText: () => pending === 'label',
      onText(text) {
        if (text.trim()) s.axisLabel = text.trim();
        pending = null;
        return 'continue';
      },
      wantsValue: () => pending === 'size',
      onValue(v) {
        if (v > 0) s.axisSize = v;
        pending = null;
        return 'continue';
      },
      onKeyword(word) {
        if (word === 'L' || word === 'LABEL') { pending = 'label'; return 'continue'; }
        if (word === 'SIZE' || word === 'D') { pending = 'size'; return 'continue'; }
        const set = AXIS_KEYWORDS[word];
        if (!set) return undefined;
        set(s);
        return 'continue';
      },
      onEnter() {
        // Enter drops a started axis; a second Enter ends the command.
        if (!start) return 'done';
        start = null;
        return 'continue';
      },
      preview: (cursor) => (start ? skeleton(shape(start, cursor)) : []),
    };
  },
};
