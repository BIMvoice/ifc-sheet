/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The symbol a section line leaves on its plan: the cut line, a view arrow at
 * each end pointing at the side the section looks toward, and the section's
 * name beside each stem. Plain drafted shapes, so the symbol prints, selects,
 * moves and undoes like any other drawing.
 */

import { markHeadReach, sectionLink, sectionNormal, sectionSymbolShapes as engineSectionSymbolShapes, withoutSectionLink, type MarkStyle } from '@bimvoice/ifcsheet';
import { registeredTranslations, resolveName } from '@/i18n/registry';
import type { AnnotationShape, DraftEntity, DraftShape, Pt } from './types';
import { nextAxisLabel, textBox } from './annotation';
import { detailLink, isDetailMark } from './detail-mark';

// The head sizes, the way the section looks, how far a head reaches past the letter and the symbol itself are the engine's (`cross-ref/section-symbol.ts`), so the references under the letters stand clear of the symbol, and the section lines the engine derives for a section the set proposed look the same, in the PDF as in the app.
export { markHeadReach, sectionLink, sectionNormal, withoutSectionLink };

/**
 * The symbol of a section: the cut line a-b, then a pole at each end toward the side the section looks, ending in a
 * head (the engine's `sectionSymbolShapes`, measured with the app's text).
 */
export function sectionSymbolShapes(a: Pt, b: Pt, side: Pt, name: string, height: number, style: MarkStyle = 'arrow'): (DraftShape | AnnotationShape)[] {
  return engineSectionSymbolShapes(a, b, side, name, height, style, (p, text, h, rotation) => textBox(p, text, h, rotation));
}

/** `Section A-A`: how drawings name a section view. */
export function sectionViewName(mark: string): string {
  return resolveName('names.view.section', { mark });
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The words before `{mark}` in `names.view.section` in every registered language (`Section`, `Secțiunea`, …). */
function sectionPrefixes(): string[] {
  const prefixes = registeredTranslations('names.view.section').map((template) => template.split('{mark}')[0].trim());
  return [...new Set(prefixes.filter((p) => p.length > 0))];
}

/** The mark a view name shows on the symbol: `Section A-A` (or the same name in any registered language) → `A`; any other name is shown whole. */
export function sectionMarkOf(name: string): string {
  const prefix = sectionPrefixes().map(escapeRegExp).join('|');
  const m = new RegExp(`^(?:(?:${prefix})\\s+)?(.+?)\\s*-\\s*\\1$`).exec(name.trim());
  return m ? m[1] : name;
}

/** The first mark (A, B, … Z, AA …) no section view uses yet. */
export function nextSectionMark(views: readonly { kind: string; name: string }[]): string {
  const taken = new Set(views.filter((v) => v.kind === 'section').map((v) => sectionMarkOf(v.name).toLowerCase()));
  let mark = 'A';
  while (taken.has(mark.toLowerCase())) mark = nextAxisLabel(mark);
  return mark;
}

/** A shape of the symbol of a section view that still exists. Such shapes are locked to their section. */
export function isSectionSymbol(e: Pick<DraftEntity, 'params'>, views: readonly { id: string }[]): boolean {
  const id = sectionLink(e);
  return id !== null && views.some((v) => v.id === id);
}

/**
 * A shape locked to a view it belongs to: a section's symbol, or a detail's
 * mark. Such shapes cannot be moved, reshaped or edited (a detail's mark has
 * grips that change the detail's area instead).
 */
export function isLockedToView(e: Pick<DraftEntity, 'params'>, views: readonly { id: string }[]): boolean {
  return isSectionSymbol(e, views) || isDetailMark(e, views);
}

/** `ids` plus every other part of any section symbol they touch: the parts act as one thing. */
export function withSectionParts(ids: ReadonlySet<string>, entities: readonly DraftEntity[]): Set<string> {
  const sections = new Set<string>();
  for (const e of entities) {
    const link = sectionLink(e) ?? detailLink(e);
    if (link && ids.has(e.id)) sections.add(link);
  }
  const out = new Set(ids);
  for (const e of entities) {
    const link = sectionLink(e) ?? detailLink(e);
    if (link && sections.has(link)) out.add(e.id);
  }
  return out;
}

/** The drafts with the symbol of `viewId` showing the mark of `name`. Unchanged (same array) when nothing shows it. */
export function relabelSectionSymbol(drafts: DraftEntity[], viewId: string, name: string): DraftEntity[] {
  const mark = sectionMarkOf(name);
  if (!drafts.some((d) => d.shape.type === 'text' && sectionLink(d) === viewId && d.shape.text !== mark)) return drafts;
  return drafts.map((d) => (d.shape.type === 'text' && sectionLink(d) === viewId ? { ...d, shape: { ...d.shape, text: mark } } : d));
}
