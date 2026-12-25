/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a label may carry for a model that does not say enough: a running
 * number for an element with neither Tag nor Name (`numbered`), and an area
 * taken from the room's footprint for a room with no area quantity
 * (`computedArea`, square metres, read in a template as `{Computed.Area}`).
 * Both are stamped on the label and used only where the model gives nothing,
 * so the label still follows the model the moment it does.
 */

import type { DraftParamValue } from '../draft-types.js';
import { resolveTemplate, type LabelElement } from './label-resolve.js';
import type { ParsedTemplate } from './label-template.js';
import type { MissingMode } from './label-resolve.js';
import type { SheetLocale } from '../names.js';
import { asReflowMode, reflowText, type ReflowMode } from './label-reflow.js';
import { asCompactMode, compactTemplate, type CompactMode } from './label-compact.js';

export interface LabelExtras {
  numbered?: number;
  computedArea?: number;
  /** A room tag cut down to fit its room (`label-compact.ts`): the template's lines without the name, or its number alone. */
  compact?: CompactMode;
  /** A section's room tag broken onto more lines, or put on one, to stand in a narrow room (`label-reflow.ts`). */
  reflow?: ReflowMode;
}

export const COMPUTED_SET = 'Computed';
export const COMPUTED_AREA = 'Area';

export function extrasOf(params: Readonly<Record<string, DraftParamValue>>): LabelExtras {
  return {
    ...(typeof params.numbered === 'number' ? { numbered: params.numbered } : {}),
    ...(typeof params.computedArea === 'number' ? { computedArea: params.computedArea } : {}),
    ...(asCompactMode(params.compact) ? { compact: asCompactMode(params.compact) } : {}),
    ...(asReflowMode(params.reflow) ? { reflow: asReflowMode(params.reflow) } : {}),
  };
}

function withComputedArea(el: LabelElement, area: number): LabelElement {
  return { ...el, quantitySets: () => [...el.quantitySets(), { name: COMPUTED_SET, quantities: [{ name: COMPUTED_AREA, value: area }] }] };
}

/** The text of a label for `el`: the template read from the element, else (where it comes out empty) the running number. */
export function resolveWithExtras(template: ParsedTemplate, el: LabelElement, locale: SheetLocale, missing: MissingMode, extras: LabelExtras = {}): string {
  const shownTemplate = (extras.compact && compactTemplate(template, extras.compact)) || template;
  const text = resolveTemplate(shownTemplate, extras.computedArea === undefined ? el : withComputedArea(el, extras.computedArea), locale, missing);
  // A room without a number leaves its first line empty: a label does not start with a blank line.
  const shown = text.replace(/^\s*\n/, '');
  if (shown === '' && extras.numbered !== undefined) return String(extras.numbered);
  return extras.reflow ? reflowText(shown, extras.reflow) : shown;
}
