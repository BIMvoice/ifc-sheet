/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The sentence a drawing fault is told in (#994), English and Romanian, as the command line and the MCP tool give it. */

import { fillTemplate } from './boq-words.js';
import type { DrawingFixChange } from './drawing-fix.js';
import type { DrawingFault, DrawingFaultItem, DrawingFaultKind } from './drawing-check-types.js';

const EN: Record<DrawingFaultKind, string> = {
  'text-over-text': '{a} is printed over {b}.',
  'text-over-dimension-line': '{a} is printed over a line of another dimension.',
  'text-over-level-line': '{a} is printed over the line of a level mark.',
  'text-over-cut': '{a} is printed over the outline of a cut face.',
  'over-neighbour-drawing': '{a} is printed over the drawing of another view.',
  'outside-frame': '{a} is printed outside the frame of the sheet.',
  'over-title-block': '{a} is printed over the title block.',
  'mark-without-figure': 'The ticks or the triangle of {a} are printed without their figure.',
  'long-leader': '{a} is {value} mm from its dimension line.',
  'text-too-small': '{a} is {value} mm high on paper; the smallest is {min} mm.',
};

const RO: Record<DrawingFaultKind, string> = {
  'text-over-text': '{a} este tipărit peste {b}.',
  'text-over-dimension-line': '{a} este tipărit peste o linie a altei cote.',
  'text-over-level-line': '{a} este tipărit peste linia unui semn de nivel.',
  'text-over-cut': '{a} este tipărit peste conturul unei fețe tăiate.',
  'over-neighbour-drawing': '{a} este tipărit peste desenul altei vederi.',
  'outside-frame': '{a} este tipărit în afara chenarului planșei.',
  'over-title-block': '{a} este tipărit peste cartuș.',
  'mark-without-figure': 'Săgețile sau triunghiul din {a} sunt tipărite fără cifra lor.',
  'long-leader': '{a} este la {value} mm de linia de cotă.',
  'text-too-small': '{a} are {value} mm înălțime pe hârtie; minimul este {min} mm.',
};

const WHAT_EN = { text: 'the text', dimension: 'a dimension', level: 'a level mark', cut: 'a cut outline', viewport: 'a drawing', stroke: 'a line' } as const;
const WHAT_RO = { text: 'textul', dimension: 'o cotă', level: 'un semn de nivel', cut: 'un contur tăiat', viewport: 'un desen', stroke: 'o linie' } as const;

function name(item: DrawingFaultItem | undefined, ro: boolean): string {
  if (!item) return '';
  const words = ro ? WHAT_RO : WHAT_EN;
  if (item.what === 'text') return `${words.text} "${item.text ?? ''}"`;
  const shape = item.shape === 'dimension' ? words.dimension : item.shape === 'level' ? words.level : undefined;
  return shape ?? words[item.what];
}

/** `fault` as one sentence in `language` (`ro`, else English). `minMm` is the smallest text height the check ran with. */
export function describeDrawingFault(fault: DrawingFault, language: string, minMm = 1.8): string {
  const ro = /^ro\b/i.test(language);
  const [a, b] = fault.items;
  const text = fillTemplate((ro ? RO : EN)[fault.kind], { a: name(a, ro), b: name(b, ro), value: fault.value ?? '', min: minMm });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** What a fix changed, as one sentence in `language` (`ro`, else English). */
export function describeFixChange(change: DrawingFixChange, language: string): string {
  const ro = /^ro\b/i.test(language);
  if (change.do === 'default-figure-place') return ro ? 'Cifra cotei a revenit la locul ei pe linia de cotă.' : 'The dimension figure is back at its own place on the line.';
  const [x, y] = [change.byMm?.x ?? 0, change.byMm?.y ?? 0];
  return ro ? `Textul a fost mutat cu ${x}, ${y} mm pe hârtie, într-un loc liber.` : `The text is moved ${x}, ${y} mm on the paper, to a free place.`;
}
