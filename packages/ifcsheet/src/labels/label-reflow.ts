/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room tag's lines laid out again for a narrow room on a section, nothing left out (unlike `label-compact.ts`): `narrow` breaks
 * them between words, as narrow as the longest word allows (a line that starts with a figure, the area, stays whole: the figure
 * keeps its unit); `one-line` joins them, for a tag turned upright in a shaft. The mode is stamped on the label
 * (`LabelExtras.reflow`), so the label keeps following the model. Pure.
 */

import { wrapLines, wrapWidthEm } from '../text-wrap.js';

export type ReflowMode = 'narrow' | 'one-line';
export const asReflowMode = (v: unknown): ReflowMode | undefined => (v === 'narrow' || v === 'one-line' ? v : undefined);

const wholeLine = (line: string): boolean => /^\s*[\d.,]/.test(line);

export function reflowText(text: string, mode: ReflowMode): string {
  const lines = text.split('\n');
  if (mode === 'one-line') return lines.map((l) => l.trim()).filter(Boolean).join(' ');
  const width = Math.max(...lines.flatMap((l) => (wholeLine(l) ? [l] : l.split(' '))).map((w) => wrapWidthEm(w)));
  return lines.flatMap((l) => (wholeLine(l) ? [l] : wrapLines(l, width).map((w) => w.text))).join('\n');
}
