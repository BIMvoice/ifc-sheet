/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where the references stand on the app's drawn sheet, for the links of the issued PDF. Which sheet a reference opens, and how a link is
 * written, are the engine's (`pdf-links.ts`), which the command line's PDF uses too.
 */

import { LINK_PAD, sheetNamed, type LinkBox, type SheetLink } from '@bimvoice/ifcsheet/pdf-links';
import type { ProjectSheet } from '@/project/types';
import { floats } from './pdf-direct-walk';

export { pageLinks, type LinkBox, type PageLinks, type SheetLink } from '@bimvoice/ifcsheet/pdf-links';

type Target = Pick<ProjectSheet, 'id' | 'number' | 'viewports'>;

const numberOf = (el: Element, name: string): number => Number(el.getAttribute(name) ?? 0);

/** The box of a mark's text as `AnnotationGraphics` draws it: anchored, as wide as its `textLength`, in a group that turns it about a point. */
function textBoxOf(text: Element): LinkBox {
  const size = numberOf(text, 'font-size'), width = numberOf(text, 'textLength') || size * 0.6;
  const anchor = text.getAttribute('text-anchor');
  const x = numberOf(text, 'x') - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0), y = numberOf(text, 'y');
  // `rotate(degrees x y) translate(0 shift)`
  const [deg = 0, cx = 0, cy = 0, , shift = 0] = floats(text.parentElement?.getAttribute('transform') ?? '');
  const cos = Math.cos((deg * Math.PI) / 180), sin = Math.sin((deg * Math.PI) / 180);
  const corners = [x - LINK_PAD * size, x + width + LINK_PAD * size].flatMap((px) => [y - size * (0.75 + LINK_PAD), y + size * LINK_PAD].map((py) => {
    const dx = px - cx, dy = py + shift - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  }));
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** Whether the middle of `box` is inside every viewport's crop round `el`: a reference cut off the paper is no link. */
function shown(el: Element, box: LinkBox, root: Element): boolean {
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  for (let g = el.closest('[clip-path]'); g; g = g.parentElement?.closest('[clip-path]') ?? null) {
    const id = /url\(#(.+)\)/.exec(g.getAttribute('clip-path') ?? '')?.[1];
    const crop = Array.from(root.getElementsByTagName('clipPath')).find((c) => c.id === id)?.querySelector('rect');
    if (!crop) continue;
    const left = numberOf(crop, 'x'), top = numberOf(crop, 'y');
    if (x < left || x > left + numberOf(crop, 'width') || y < top || y > top + numberOf(crop, 'height')) return false;
  }
  return true;
}

/** The links on a sheet's drawing: each reference whose sheet, the one its text names, is among `issued`. */
export function referenceLinks(root: Element, issued: readonly Target[]): SheetLink[] {
  return Array.from(root.querySelectorAll('[data-names-view]')).flatMap((mark) => {
    const target = sheetNamed(mark.textContent ?? '', mark.getAttribute('data-names-view') ?? '', issued);
    if (!target) return [];
    return Array.from(mark.querySelectorAll('text')).map((t) => ({ sheetId: target.id, box: textBoxOf(t) })).filter(({ box }) => shown(mark, box, root));
  });
}
